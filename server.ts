import { GoogleGenAI, Type } from '@google/genai';
import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';
import {
  generateAgAttendancePdf,
  generateAgDossierPdf,
  generateAppelDeFondsPdf,
  generateReceiptPdf,
} from './server/pdfGenerator';
import {
  DEFAULT_FEATURE_FLAGS,
  PLAN_PRICING_DH,
  UPLOADS_DIR,
  appendAuditSql,
  createNotificationSql,
  getSqlite,
  getTenantSubscription,
  hashPasswordScrypt,
  listAllBuildings,
  listBillingInvoices,
  listTenantSubscriptions,
  loadBuildingDataset,
  recalculateBuildingTantiemesSql,
  resetSqliteDemo,
  verifyAuditChain,
  verifyPasswordScrypt,
  withTransaction,
} from './server/sqliteDb';
import {
  buildBootstrapForRole,
  computeBudgetAppelsPerLot,
  detectPotentialDuplicateTicket,
  inferTicketMetadataFallback,
  roundMoney,
} from './src/domain/coproRules';
import type {
  AgConfig,
  BillingStatus,
  BudgetLine,
  ExpenseEntry,
  FeatureFlagsMap,
  GedCategory,
  Lot,
  PaymentEntry,
  PaymentMethod,
  ProviderMandatePayload,
  RepartitionKey,
  Reservation,
  TenantPlan,
  Ticket,
  TicketUrgency,
  UserRole,
  WaterReading,
} from './src/types/darkoum';

const app = express();
app.use(express.json({ limit: '15mb' }));

// Initialize SQLite WAL database on startup (tables & seed idempotent)
getSqlite();

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const DEMO_SANDBOX_MODE = process.env.DEMO_SANDBOX_MODE === 'true';

interface SessionPayload {
  role: UserRole;
  lotId?: string;
  buildingId: string;
  name: string;
  authMethod: 'password_login' | 'demo_switch' | 'super_admin_claim' | 'syndic_claim';
  iat: number;
}

const VALID_ROLES: UserRole[] = [
  'super_admin',
  'syndic',
  'gardien',
  'coproprietaire',
  'locataire',
  'conseil_syndical',
  'prestataire',
];

function signToken(payloadObj: object): string {
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function readSessionFromRequest(req: Request): SessionPayload | null {
  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader.match(/(?:^|;\s*)darkoum_session=([^;]+)/);
  if (!match) return null;
  const parts = decodeURIComponent(match[1]).split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as SessionPayload;
    if (!VALID_ROLES.includes(parsed.role)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function isHttpsRequest(req: Request): boolean {
  return Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
}

function setSessionCookie(req: Request, res: Response, session: Omit<SessionPayload, 'iat'>) {
  const token = signToken({ ...session, iat: Date.now() });
  const securityFlags = isHttpsRequest(req)
    ? 'HttpOnly; Secure; SameSite=None; Partitioned'
    : 'HttpOnly; SameSite=Lax';
  res.setHeader(
    'Set-Cookie',
    `darkoum_session=${encodeURIComponent(token)}; Path=/; ${securityFlags}; Max-Age=86400`
  );
}

function clearSessionCookie(req: Request, res: Response) {
  const securityFlags = isHttpsRequest(req)
    ? 'HttpOnly; Secure; SameSite=None; Partitioned'
    : 'HttpOnly; SameSite=Lax';
  res.setHeader('Set-Cookie', `darkoum_session=; Path=/; ${securityFlags}; Max-Age=0`);
}

function requireSession(
  req: Request,
  res: Response,
  allowedRoles: UserRole[]
): SessionPayload | null {
  // Verify same-origin on browser state-changing requests when Origin header is sent
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && req.headers.origin) {
    try {
      const originHost = new URL(req.headers.origin).host;
      const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '');
      if (reqHost && originHost !== reqHost) {
        res.status(403).json({ error: 'Origine de requête non autorisée (CSRF).' });
        return null;
      }
    } catch {
      res.status(403).json({ error: 'En-tête Origin invalide.' });
      return null;
    }
  }

  const session = readSessionFromRequest(req);
  if (!session) {
    res.status(401).json({ error: 'Session expirée ou non authentifiée. Veuillez vous connecter.' });
    return null;
  }
  if (!allowedRoles.includes(session.role)) {
    res.status(403).json({ error: 'Action non autorisée pour ce profil (RBAC).' });
    return null;
  }
  return session;
}

function getEffectiveBuildingId(req: Request, session?: SessionPayload | null): string {
  const q = typeof req.query.buildingId === 'string' ? req.query.buildingId : undefined;
  const b = req.body && typeof req.body.buildingId === 'string' ? req.body.buildingId : undefined;
  return q || b || session?.buildingId || 'res-yasmin';
}

function csvCell(val: string | number | boolean | undefined): string {
  const str = String(val ?? '');
  return `"${str.replace(/"/g, '""')}"`;
}

// =========================================================================
// WebSocket Hub (Same Port 3000 HTTP Server)
// =========================================================================
interface WsClientMeta {
  ws: WebSocket;
  buildingId: string;
  role: UserRole;
}
const wsClients = new Set<WsClientMeta>();

function broadcastEvent(buildingId: string, type: string, payload: unknown) {
  const msg = JSON.stringify({ type, buildingId, payload, ts: Date.now() });
  for (const client of wsClients) {
    if (client.ws.readyState === WebSocket.OPEN && client.buildingId === buildingId) {
      client.ws.send(msg);
    }
  }
}

// =========================================================================
// Multer Upload Configuration + Magic Byte Validation
// =========================================================================
const ALLOWED_UPLOAD_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

function validateMagicBytes(buf: Buffer, mime: string): boolean {
  if (buf.length < 4) return false;
  if (mime === 'application/pdf') {
    return buf.subarray(0, 4).toString('ascii') === '%PDF';
  }
  if (mime === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mime === 'image/webp') {
    return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  return false;
}

function extForMime(mime: string): string {
  if (mime === 'application/pdf') return '.pdf';
  if (mime === 'image/png') return '.png';
  if (mime === 'image/webp') return '.webp';
  return '.jpg';
}

function saveValidatedBuffer(params: {
  buffer: Buffer;
  mimeType: string;
  originalName: string;
  buildingId?: string;
  uploadedBy: string;
}): { id: string; url: string; fileName: string; mimeType: string; sizeBytes: number } {
  const { buffer, mimeType, originalName, buildingId, uploadedBy } = params;
  if (!ALLOWED_UPLOAD_MIMES.has(mimeType) || !validateMagicBytes(buffer, mimeType)) {
    throw new Error('Format de fichier non autorisé ou corrompu (JPEG, PNG, WEBP ou PDF uniquement, max 8 Mo).');
  }
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const id = `fil-${crypto.randomUUID()}`;
  const safeExt = extForMime(mimeType);
  const storedName = `${id}${safeExt}`;
  const targetPath = path.resolve(UPLOADS_DIR, storedName);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Chemin fichier invalide.');
  }
  fs.writeFileSync(targetPath, buffer);
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const cleanName = path.basename(originalName || `piece${safeExt}`).replace(/[^a-zA-Z0-9._-]/g, '_');

  getSqlite()
    .prepare(
      `INSERT INTO uploaded_files (id, building_id, original_name, stored_name, mime_type, size_bytes, sha256, uploaded_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(id, buildingId || null, cleanName, storedName, mimeType, buffer.length, sha256, uploadedBy, new Date().toISOString());

  return {
    id,
    url: `/api/files/${id}`,
    fileName: cleanName,
    mimeType,
    sizeBytes: buffer.length,
  };
}

// =========================================================================
// WhatsApp Cloud API Helper
// =========================================================================
function isWhatsAppCloudConfigured(): boolean {
  return Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

function isCmiConfigured(): boolean {
  return Boolean(process.env.CMI_MERCHANT_ID && process.env.CMI_SECRET_KEY && process.env.CMI_GATEWAY_URL);
}

async function dispatchWhatsAppOutbound(params: {
  buildingId: string;
  phone: string;
  senderLabel: string;
  lotId?: string;
  language: 'fr' | 'darija';
  body: string;
  linkedTicketId?: string;
  templateName?: string;
  gatewayOnline: boolean;
}) {
  const { buildingId, phone, senderLabel, lotId, language, body, linkedTicketId, templateName, gatewayOnline } = params;
  const id = `wa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const timestamp = new Date().toISOString();
  let waMessageId: string | null = null;
  let deliveryStatus: 'envoyé' | 'echec' | 'repli_app' = gatewayOnline ? 'envoyé' : 'repli_app';
  let providerMode: 'meta_cloud_api' | 'interne_darkoum' = 'interne_darkoum';

  if (gatewayOnline && isWhatsAppCloudConfigured()) {
    providerMode = 'meta_cloud_api';
    try {
      const resp = await fetch(
        `https://graph.facebook.com/v20.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: phone.replace(/[^0-9]/g, ''),
            type: 'text',
            text: { body },
          }),
        }
      );
      if (resp.ok) {
        const json = (await resp.json()) as { messages?: Array<{ id: string }> };
        waMessageId = json.messages?.[0]?.id || null;
        deliveryStatus = 'envoyé';
      } else {
        deliveryStatus = 'echec';
      }
    } catch {
      deliveryStatus = 'repli_app';
    }
  }

  getSqlite()
    .prepare(
      `INSERT INTO whatsapp_messages (id, building_id, direction, phone, sender_label, lot_id, language, body, timestamp, linked_ticket_id, template_name, wa_message_id, provider_mode, delivery_status)
       VALUES (?, ?, 'outbound', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      buildingId,
      phone,
      senderLabel,
      lotId || null,
      language,
      body,
      timestamp,
      linkedTicketId || null,
      templateName || null,
      waMessageId,
      providerMode,
      deliveryStatus
    );

  broadcastEvent(buildingId, 'whatsapp:updated', { id, deliveryStatus });
  return { id, waMessageId, deliveryStatus, providerMode };
}

// =========================================================================
// Health & Auth Routes
// =========================================================================
app.get('/api/health', (_req, res) => {
  const buildings = listAllBuildings();
  res.json({
    ok: true,
    residencesCount: buildings.length,
    residence: buildings[0]?.name || 'Darkoum',
    demoSandboxMode: DEMO_SANDBOX_MODE,
  });
});

function timingSafeTextEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

app.get('/api/auth/session', (req, res) => {
  const session = readSessionFromRequest(req);
  const sql = getSqlite();
  const claimedAdmin = sql
    .prepare(`SELECT id FROM portal_accounts WHERE role = 'super_admin' LIMIT 1`)
    .get();
  const claimedSyndic = sql
    .prepare(`SELECT id FROM portal_accounts WHERE role = 'syndic' LIMIT 1`)
    .get();
  const customerCountRow = sql
    .prepare(`SELECT COUNT(*) AS cnt FROM portal_accounts WHERE role IN ('coproprietaire', 'locataire')`)
    .get() as { cnt: number };

  const buildings = listAllBuildings().map((b) => {
    const lots = (
      sql
        .prepare(`SELECT id, numero, etage FROM lots WHERE building_id = ? ORDER BY floor_index ASC, numero ASC`)
        .all(b.id) as Array<{ id: string; numero: string; etage: string }>
    ).map((l) => ({ id: l.id, numero: l.numero, etage: l.etage }));
    return { id: b.id, name: b.name, city: b.city, lots };
  });

  res.json({
    authenticated: Boolean(session),
    user: session
      ? {
          role: session.role,
          lotId: session.lotId,
          buildingId: session.buildingId,
          name: session.name,
          authMethod: session.authMethod,
        }
      : null,
    demoSandboxMode: DEMO_SANDBOX_MODE,
    superAdminPasscodeConfigured: Boolean((process.env.SUPER_ADMIN_PASSCODE || '').trim()),
    superAdminClaimed: Boolean(claimedAdmin),
    syndicPasscodeConfigured: Boolean((process.env.SYNDIC_ADMIN_PASSCODE || '').trim()),
    syndicClaimed: Boolean(claimedSyndic),
    customerAccountsCount: Number(customerCountRow?.cnt || 0),
    buildings,
  });
});

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.post('/api/session/switch-building', (req, res) => {
  const session = requireSession(req, res, ['syndic', 'super_admin']);
  if (!session) return;
  const { buildingId } = req.body as { buildingId?: string };
  if (!buildingId) {
    res.status(400).json({ error: 'Identifiant résidence requis.' });
    return;
  }
  const dataset = loadBuildingDataset(buildingId);
  setSessionCookie(req, res, {
    role: session.role,
    lotId: undefined,
    buildingId: dataset.building.id,
    name: session.name,
    authMethod: session.authMethod,
  });
  res.json({ ok: true, buildingId: dataset.building.id });
});

app.post('/api/auth/demo-session', (_req, res) => {
  res.status(403).json({
    error: 'Connexion instantanée désactivée. Connectez-vous avec votre email ou nom d’utilisateur et mot de passe.',
  });
});

app.post('/api/auth/login', (req, res) => {
  const { identifier, email, username, password, portal } = req.body as {
    identifier?: string;
    email?: string;
    username?: string;
    password?: string;
    portal?: 'customer' | 'syndic' | 'super_admin';
  };
  const lookup = (identifier || email || username || '').trim().toLowerCase();
  if (!lookup || !password) {
    res.status(400).json({ error: 'Nom d’utilisateur ou email et mot de passe requis.' });
    return;
  }

  // Optional environment-configured credentials per portal (never hardcoded)
  if (portal === 'syndic') {
    const envSynPass = (process.env.SYNDIC_ADMIN_PASSCODE || '').trim();
    const envSynEmail = (process.env.SYNDIC_ADMIN_EMAIL || '').trim().toLowerCase();
    const envSynUser = (process.env.SYNDIC_ADMIN_USERNAME || '').trim().toLowerCase();
    if (envSynPass) {
      const idMatches =
        (!envSynEmail && !envSynUser) ||
        (envSynEmail !== '' && timingSafeTextEqual(lookup, envSynEmail)) ||
        (envSynUser !== '' && timingSafeTextEqual(lookup, envSynUser));
      if (idMatches && timingSafeTextEqual(password, envSynPass)) {
        setSessionCookie(req, res, {
          role: 'syndic',
          buildingId: 'res-yasmin',
          name: 'Admin Syndicat',
          authMethod: 'password_login',
        });
        res.json({ ok: true, role: 'syndic', buildingId: 'res-yasmin', name: 'Admin Syndicat' });
        return;
      }
    }
  }

  if (portal === 'customer') {
    const envCustPass = (process.env.CUSTOMER_PASSCODE || '').trim();
    const envCustEmail = (process.env.CUSTOMER_EMAIL || '').trim().toLowerCase();
    const envCustUser = (process.env.CUSTOMER_USERNAME || '').trim().toLowerCase();
    if (envCustPass && (envCustEmail || envCustUser)) {
      const idMatches =
        (envCustEmail !== '' && timingSafeTextEqual(lookup, envCustEmail)) ||
        (envCustUser !== '' && timingSafeTextEqual(lookup, envCustUser));
      if (idMatches && timingSafeTextEqual(password, envCustPass)) {
        setSessionCookie(req, res, {
          role: 'coproprietaire',
          buildingId: 'res-yasmin',
          lotId: 'lot-c1',
          name: 'Client Résident',
          authMethod: 'password_login',
        });
        res.json({ ok: true, role: 'coproprietaire', buildingId: 'res-yasmin', lotId: 'lot-c1', name: 'Client Résident' });
        return;
      }
    }
  }

  const sql = getSqlite();
  const acct = sql
    .prepare(`SELECT * FROM portal_accounts WHERE LOWER(email) = ? OR LOWER(username) = ? LIMIT 1`)
    .get(lookup, lookup) as Record<string, unknown> | undefined;

  if (!acct || !verifyPasswordScrypt(password, String(acct.password_hash))) {
    res.status(401).json({ error: 'Identifiant ou mot de passe invalide.' });
    return;
  }

  const acctRole = String(acct.role) as UserRole;
  if (portal === 'customer' && acctRole !== 'coproprietaire' && acctRole !== 'locataire') {
    res.status(403).json({ error: 'Ce compte appartient à l’administration. Utilisez le portail dédié.' });
    return;
  }
  if (portal === 'syndic' && acctRole !== 'syndic' && acctRole !== 'conseil_syndical') {
    res.status(403).json({ error: 'Ce compte n’a pas les droits Admin Syndicat.' });
    return;
  }
  if (portal === 'super_admin' && acctRole !== 'super_admin') {
    res.status(403).json({ error: 'Accès réservé au Super-Admin Fournisseur.' });
    return;
  }

  const buildingId = String(acct.building_id);
  const lotId = acct.lot_id ? String(acct.lot_id) : undefined;
  const name = String(acct.name);

  setSessionCookie(req, res, {
    role: acctRole,
    lotId,
    buildingId,
    name,
    authMethod: 'password_login',
  });

  res.json({ ok: true, role: acctRole, lotId, buildingId, name });
});

app.post('/api/auth/register', (req, res) => {
  const { name, username, email, password, buildingId, lotId } = req.body as {
    name?: string;
    username?: string;
    email?: string;
    password?: string;
    buildingId?: string;
    lotId?: string;
  };
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanUsername = (username || '').trim().toLowerCase();
  const cleanName = (name || '').trim();
  if (!cleanName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ error: 'Nom complet et adresse email valide requis.' });
    return;
  }
  if (!cleanUsername || !/^[a-z0-9._-]{3,32}$/.test(cleanUsername)) {
    res.status(400).json({ error: 'Nom d’utilisateur requis (3–32 caractères : lettres, chiffres, . _ -).' });
    return;
  }
  if (!password || password.length < 8) {
    res.status(400).json({ error: 'Le mot de passe doit contenir au moins 8 caractères.' });
    return;
  }

  const sql = getSqlite();
  const existingEmail = sql.prepare(`SELECT id FROM portal_accounts WHERE LOWER(email) = ?`).get(cleanEmail);
  if (existingEmail) {
    res.status(409).json({ error: 'Un compte existe déjà avec cet email.' });
    return;
  }
  const existingUser = sql.prepare(`SELECT id FROM portal_accounts WHERE LOWER(username) = ?`).get(cleanUsername);
  if (existingUser) {
    res.status(409).json({ error: 'Ce nom d’utilisateur est déjà utilisé.' });
    return;
  }

  const dataset = loadBuildingDataset(buildingId);
  const chosenLot = dataset.lots.find((l) => l.id === lotId) || dataset.lots[0];
  if (!chosenLot) {
    res.status(400).json({ error: 'Aucun lot valide trouvé pour cette résidence.' });
    return;
  }

  const id = `acct-${crypto.randomUUID().slice(0, 10)}`;
  const passwordHash = hashPasswordScrypt(password);
  const now = new Date().toISOString();

  sql.prepare(
    `INSERT INTO portal_accounts (id, email, username, name, role, building_id, lot_id, password_hash, created_at)
     VALUES (?, ?, ?, ?, 'coproprietaire', ?, ?, ?, ?)`
  ).run(id, cleanEmail, cleanUsername, cleanName, dataset.building.id, chosenLot.id, passwordHash, now);

  setSessionCookie(req, res, {
    role: 'coproprietaire',
    lotId: chosenLot.id,
    buildingId: dataset.building.id,
    name: cleanName,
    authMethod: 'password_login',
  });

  res.status(201).json({
    ok: true,
    role: 'coproprietaire',
    lotId: chosenLot.id,
    buildingId: dataset.building.id,
    name: cleanName,
  });
});

app.post('/api/auth/claim-syndic', (req, res) => {
  if ((process.env.SYNDIC_ADMIN_PASSCODE || '').trim()) {
    res.status(403).json({ error: 'Accès Admin Syndicat déjà configuré via variable serveur.' });
    return;
  }
  const { name, username, email, password, buildingId } = req.body as {
    name?: string;
    username?: string;
    email?: string;
    password?: string;
    buildingId?: string;
  };
  const cleanName = (name || '').trim();
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanUsername = (username || '').trim().toLowerCase();
  if (!cleanName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ error: 'Nom complet et adresse email professionnelle valide requis.' });
    return;
  }
  if (!cleanUsername || !/^[a-z0-9._-]{3,32}$/.test(cleanUsername)) {
    res.status(400).json({ error: 'Nom d’utilisateur requis (3–32 caractères : lettres, chiffres, . _ -).' });
    return;
  }
  if (!password || password.length < 8) {
    res.status(400).json({ error: 'Choisissez un mot de passe d’au moins 8 caractères.' });
    return;
  }

  const dataset = loadBuildingDataset(buildingId);
  const outcome = withTransaction((db) => {
    const existingSyndic = db.prepare(`SELECT id FROM portal_accounts WHERE role = 'syndic' LIMIT 1`).get();
    if (existingSyndic) return 'already_claimed' as const;
    const dupEmail = db.prepare(`SELECT id FROM portal_accounts WHERE LOWER(email) = ?`).get(cleanEmail);
    if (dupEmail) return 'dup_email' as const;
    const dupUser = db.prepare(`SELECT id FROM portal_accounts WHERE LOWER(username) = ?`).get(cleanUsername);
    if (dupUser) return 'dup_user' as const;

    const id = `syn-${crypto.randomUUID().slice(0, 10)}`;
    const passwordHash = hashPasswordScrypt(password);
    db.prepare(
      `INSERT INTO portal_accounts (id, email, username, name, role, building_id, lot_id, password_hash, created_at)
       VALUES (?, ?, ?, ?, 'syndic', ?, NULL, ?, ?)`
    ).run(id, cleanEmail, cleanUsername, cleanName, dataset.building.id, passwordHash, new Date().toISOString());
    return 'ok' as const;
  });

  if (outcome === 'already_claimed') {
    res.status(409).json({ error: 'Le compte Admin Syndicat initial a déjà été activé. Connectez-vous.' });
    return;
  }
  if (outcome === 'dup_email') {
    res.status(409).json({ error: 'Cet email est déjà utilisé par un autre compte.' });
    return;
  }
  if (outcome === 'dup_user') {
    res.status(409).json({ error: 'Ce nom d’utilisateur est déjà pris.' });
    return;
  }

  setSessionCookie(req, res, {
    role: 'syndic',
    buildingId: dataset.building.id,
    name: cleanName,
    authMethod: 'syndic_claim',
  });
  res.status(201).json({ ok: true, role: 'syndic', buildingId: dataset.building.id, name: cleanName });
});

app.post('/api/auth/login-super-admin', (req, res) => {
  const { identifier, password } = req.body as { identifier?: string; password?: string };
  const lookup = (identifier || '').trim().toLowerCase();
  if (!password) {
    res.status(400).json({ error: 'Identifiant et mot de passe Super-Admin requis.' });
    return;
  }

  const envPass = (process.env.SUPER_ADMIN_PASSCODE || '').trim();
  if (envPass) {
    const envEmail = (process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
    const envUser = (process.env.SUPER_ADMIN_USERNAME || '').trim().toLowerCase();
    const idOk =
      (!envEmail && !envUser) ||
      (envEmail !== '' && timingSafeTextEqual(lookup, envEmail)) ||
      (envUser !== '' && timingSafeTextEqual(lookup, envUser));
    if (!idOk || !timingSafeTextEqual(password, envPass)) {
      res.status(401).json({ error: 'Identifiant ou mot de passe Super-Admin invalide.' });
      return;
    }
    setSessionCookie(req, res, {
      role: 'super_admin',
      buildingId: 'res-yasmin',
      name: 'Super-Admin SaaS Provider',
      authMethod: 'password_login',
    });
    res.json({ ok: true, role: 'super_admin', buildingId: 'res-yasmin', name: 'Super-Admin SaaS Provider' });
    return;
  }

  if (!lookup) {
    res.status(400).json({ error: 'Nom d’utilisateur ou email requis.' });
    return;
  }

  const sql = getSqlite();
  const claimed = sql
    .prepare(
      `SELECT * FROM portal_accounts WHERE role = 'super_admin' AND (LOWER(email) = ? OR LOWER(username) = ?) LIMIT 1`
    )
    .get(lookup, lookup) as Record<string, unknown> | undefined;

  if (!claimed || !verifyPasswordScrypt(password, String(claimed.password_hash))) {
    res.status(401).json({ error: 'Identifiant ou mot de passe Super-Admin invalide.' });
    return;
  }

  const name = String(claimed.name);
  setSessionCookie(req, res, {
    role: 'super_admin',
    buildingId: 'res-yasmin',
    name,
    authMethod: 'password_login',
  });
  res.json({ ok: true, role: 'super_admin', buildingId: 'res-yasmin', name });
});

app.post('/api/auth/claim-super-admin', (req, res) => {
  if ((process.env.SUPER_ADMIN_PASSCODE || '').trim()) {
    res.status(403).json({ error: 'Mot de passe Super-Admin déjà configuré via variable serveur.' });
    return;
  }
  const { name, username, email, password } = req.body as {
    name?: string;
    username?: string;
    email?: string;
    password?: string;
  };
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanUsername = (username || '').trim().toLowerCase();
  const cleanName = (name || '').trim();
  if (!cleanName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ error: 'Nom complet et adresse email valide requis.' });
    return;
  }
  if (!cleanUsername || !/^[a-z0-9._-]{3,32}$/.test(cleanUsername)) {
    res.status(400).json({ error: 'Nom d’utilisateur requis (3–32 caractères : lettres, chiffres, . _ -).' });
    return;
  }
  if (!password || password.length < 8) {
    res.status(400).json({ error: 'Choisissez un mot de passe d’au moins 8 caractères.' });
    return;
  }

  const outcome = withTransaction((db) => {
    const existing = db.prepare(`SELECT id FROM portal_accounts WHERE role = 'super_admin' LIMIT 1`).get();
    if (existing) return 'already_claimed' as const;
    const dupEmail = db.prepare(`SELECT id FROM portal_accounts WHERE LOWER(email) = ?`).get(cleanEmail);
    if (dupEmail) return 'dup_email' as const;
    const dupUser = db.prepare(`SELECT id FROM portal_accounts WHERE LOWER(username) = ?`).get(cleanUsername);
    if (dupUser) return 'dup_user' as const;
    const id = `sa-${crypto.randomUUID().slice(0, 10)}`;
    const passwordHash = hashPasswordScrypt(password);
    db.prepare(
      `INSERT INTO portal_accounts (id, email, username, name, role, building_id, lot_id, password_hash, created_at)
       VALUES (?, ?, ?, ?, 'super_admin', 'res-yasmin', NULL, ?, ?)`
    ).run(id, cleanEmail, cleanUsername, cleanName, passwordHash, new Date().toISOString());
    return 'ok' as const;
  });

  if (outcome === 'already_claimed') {
    res.status(409).json({ error: 'Le compte Super-Admin a déjà été activé.' });
    return;
  }
  if (outcome === 'dup_email') {
    res.status(409).json({ error: 'Cet email est déjà utilisé.' });
    return;
  }
  if (outcome === 'dup_user') {
    res.status(409).json({ error: 'Ce nom d’utilisateur est déjà utilisé.' });
    return;
  }

  setSessionCookie(req, res, {
    role: 'super_admin',
    buildingId: 'res-yasmin',
    name: cleanName,
    authMethod: 'super_admin_claim',
  });
  res.status(201).json({ ok: true, role: 'super_admin', buildingId: 'res-yasmin', name: cleanName });
});

// =========================================================================
// Portal Accounts Management (Admin Syndicat & Super-Admin)
// =========================================================================
app.get('/api/portal-accounts', (req, res) => {
  const session = requireSession(req, res, ['syndic', 'super_admin']);
  if (!session) return;

  const sql = getSqlite();
  const requestedBld = typeof req.query.buildingId === 'string' ? req.query.buildingId : session.buildingId;
  const rows =
    session.role === 'super_admin'
      ? (sql
          .prepare(
            `SELECT id, email, username, name, role, building_id, lot_id, created_at
             FROM portal_accounts
             ORDER BY created_at DESC`
          )
          .all() as Array<Record<string, unknown>>)
      : (sql
          .prepare(
            `SELECT id, email, username, name, role, building_id, lot_id, created_at
             FROM portal_accounts
             WHERE building_id = ? AND role != 'super_admin'
             ORDER BY created_at DESC`
          )
          .all(requestedBld) as Array<Record<string, unknown>>);

  res.json({
    accounts: rows.map((r) => ({
      id: String(r.id),
      email: String(r.email),
      username: r.username ? String(r.username) : '',
      name: String(r.name),
      role: String(r.role) as UserRole,
      buildingId: String(r.building_id),
      lotId: r.lot_id ? String(r.lot_id) : undefined,
      createdAt: String(r.created_at),
    })),
  });
});

app.post('/api/portal-accounts', (req, res) => {
  const session = requireSession(req, res, ['syndic', 'super_admin']);
  if (!session) return;

  const { name, username, email, password, role, buildingId, lotId } = req.body as {
    name?: string;
    username?: string;
    email?: string;
    password?: string;
    role?: UserRole;
    buildingId?: string;
    lotId?: string;
  };

  const cleanName = (name || '').trim();
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanUsername = (username || '').trim().toLowerCase();
  const targetRole: UserRole = role || 'coproprietaire';

  if (!cleanName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ error: 'Nom complet et adresse email valide requis.' });
    return;
  }
  if (!cleanUsername || !/^[a-z0-9._-]{3,32}$/.test(cleanUsername)) {
    res.status(400).json({ error: 'Nom d’utilisateur requis (3–32 caractères : lettres, chiffres, . _ -).' });
    return;
  }
  if (!password || password.length < 8) {
    res.status(400).json({ error: 'Mot de passe requis (8 caractères minimum).' });
    return;
  }

  // Strict RBAC on account creation
  const allowedByRole: UserRole[] =
    session.role === 'super_admin'
      ? ['syndic', 'conseil_syndical', 'coproprietaire', 'locataire']
      : ['coproprietaire', 'locataire'];

  if (!allowedByRole.includes(targetRole)) {
    res.status(403).json({ error: 'Vous ne pouvez pas créer un compte avec ce niveau de droits.' });
    return;
  }

  const targetBuildingId = session.role === 'super_admin' ? buildingId || session.buildingId : session.buildingId;
  const dataset = loadBuildingDataset(targetBuildingId);
  const chosenLot =
    targetRole === 'coproprietaire' || targetRole === 'locataire'
      ? dataset.lots.find((l) => l.id === lotId) || dataset.lots[0]
      : undefined;

  if ((targetRole === 'coproprietaire' || targetRole === 'locataire') && !chosenLot) {
    res.status(400).json({ error: 'Aucun lot valide trouvé pour ce compte client.' });
    return;
  }

  const sql = getSqlite();
  if (sql.prepare(`SELECT id FROM portal_accounts WHERE LOWER(email) = ?`).get(cleanEmail)) {
    res.status(409).json({ error: 'Un compte utilise déjà cette adresse email.' });
    return;
  }
  if (sql.prepare(`SELECT id FROM portal_accounts WHERE LOWER(username) = ?`).get(cleanUsername)) {
    res.status(409).json({ error: 'Ce nom d’utilisateur est déjà utilisé.' });
    return;
  }

  const id = `acct-${crypto.randomUUID().slice(0, 10)}`;
  const passwordHash = hashPasswordScrypt(password);
  const now = new Date().toISOString();

  sql.prepare(
    `INSERT INTO portal_accounts (id, email, username, name, role, building_id, lot_id, password_hash, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    cleanEmail,
    cleanUsername,
    cleanName,
    targetRole,
    dataset.building.id,
    chosenLot ? chosenLot.id : null,
    passwordHash,
    now
  );

  res.status(201).json({
    account: {
      id,
      email: cleanEmail,
      username: cleanUsername,
      name: cleanName,
      role: targetRole,
      buildingId: dataset.building.id,
      lotId: chosenLot?.id,
      createdAt: now,
    },
  });
});

app.delete('/api/portal-accounts/:id', (req, res) => {
  const session = requireSession(req, res, ['syndic', 'super_admin']);
  if (!session) return;

  const targetId = String(req.params.id || '');
  const sql = getSqlite();
  const row = sql.prepare(`SELECT * FROM portal_accounts WHERE id = ?`).get(targetId) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Compte introuvable.' });
    return;
  }
  if (String(row.role) === 'super_admin') {
    res.status(403).json({ error: 'Suppression du compte Super-Admin protégée.' });
    return;
  }
  if (session.role === 'syndic' && (String(row.building_id) !== session.buildingId || String(row.role) === 'syndic')) {
    res.status(403).json({ error: 'Accès refusé pour ce compte.' });
    return;
  }

  sql.prepare(`DELETE FROM portal_accounts WHERE id = ?`).run(targetId);
  res.json({ ok: true });
});

// =========================================================================
// Bootstrap (Strict Cookie RBAC)
// =========================================================================
app.get('/api/bootstrap', (req, res) => {
  const session = readSessionFromRequest(req);
  if (!session) {
    res.status(401).json({ error: 'Authentification requise.' });
    return;
  }

  const safeRole: UserRole = VALID_ROLES.includes(session.role) ? session.role : 'coproprietaire';
  const buildingIdParam =
    safeRole === 'super_admin' || safeRole === 'syndic'
      ? typeof req.query.buildingId === 'string'
        ? req.query.buildingId
        : session.buildingId
      : session.buildingId;
  const lotIdParam = session.lotId;

  const buildings = listAllBuildings();
  const dataset = loadBuildingDataset(buildingIdParam);
  const subscription = getTenantSubscription(dataset.building.id);
  const featureFlags = subscription?.featureFlags || DEFAULT_FEATURE_FLAGS;

  let superAdminData:
    | {
        tenants: ReturnType<typeof listTenantSubscriptions>;
        invoices: ReturnType<typeof listBillingInvoices>;
        mrrDh: number;
      }
    | undefined;
  if (safeRole === 'super_admin') {
    const tenants = listTenantSubscriptions();
    const invoices = listBillingInvoices();
    const mrrDh = tenants
      .filter((t) => t.billingStatus === 'actif' || t.billingStatus === 'impaye')
      .reduce((s, t) => s + t.monthlyPriceDh, 0);
    superAdminData = { tenants, invoices, mrrDh };
  }

  const payload = buildBootstrapForRole({
    role: safeRole,
    lotId: lotIdParam,
    building: dataset.building,
    buildings,
    profiles: dataset.profiles,
    lots: dataset.lots,
    lotMutations: dataset.lotMutations,
    tickets: dataset.tickets,
    expenses: dataset.expenses,
    payments: dataset.payments,
    budgets: dataset.budgets,
    appelsDeFonds: dataset.appelsDeFonds,
    gedDocuments: dataset.gedDocuments,
    notifications: dataset.notifications,
    waterReadings: dataset.waterReadings,
    equipment: dataset.equipment,
    whatsappMessages: dataset.whatsappMessages,
    whatsappGatewayOnline: dataset.whatsappGatewayOnline,
    whatsappCloudConfigured: isWhatsAppCloudConfigured(),
    cmiConfigured: isCmiConfigured(),
    featureFlags,
    subscription,
    superAdminData,
    agConfig: dataset.agConfig,
    agResolutions: dataset.agResolutions,
    reservations: dataset.reservations,
    auditLog: dataset.auditLog,
    providers: dataset.providers,
  });

  if (
    session?.name &&
    (session.authMethod === 'password_login' ||
      session.authMethod === 'super_admin_claim' ||
      session.authMethod === 'syndic_claim')
  ) {
    payload.currentUser = {
      ...payload.currentUser,
      name: session.name,
      ...(session.lotId ? { lotId: session.lotId } : {}),
    };
  }

  res.json(payload);
});

// =========================================================================
// Real File Upload & Secure Serving
// =========================================================================
app.post('/api/files', upload.single('file'), (req, res) => {
  const session = requireSession(req, res, VALID_ROLES);
  if (!session) return;

  try {
    const buildingId = getEffectiveBuildingId(req, session);
    if (req.file) {
      const saved = saveValidatedBuffer({
        buffer: req.file.buffer,
        mimeType: req.file.mimetype,
        originalName: req.file.originalname,
        buildingId,
        uploadedBy: session.name,
      });
      res.status(201).json(saved);
      return;
    }

    const { dataBase64, mimeType, fileName } = req.body as {
      dataBase64?: string;
      mimeType?: string;
      fileName?: string;
    };
    if (!dataBase64 || !mimeType) {
      res.status(400).json({ error: 'Fichier manquant.' });
      return;
    }
    const cleanB64 = dataBase64.includes(',') ? dataBase64.split(',')[1] : dataBase64;
    const buffer = Buffer.from(cleanB64, 'base64');
    if (buffer.length > 8 * 1024 * 1024) {
      res.status(413).json({ error: 'Fichier supérieur à 8 Mo.' });
      return;
    }
    const saved = saveValidatedBuffer({
      buffer,
      mimeType,
      originalName: fileName || 'piece-jointe',
      buildingId,
      uploadedBy: session.name,
    });
    res.status(201).json(saved);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur téléchargement.' });
  }
});

app.get('/api/files/:id', (req, res) => {
  const fileId = req.params.id;
  if (!/^[a-zA-Z0-9_-]+$/.test(fileId)) {
    res.status(400).json({ error: 'Identifiant fichier invalide.' });
    return;
  }
  const row = getSqlite().prepare(`SELECT * FROM uploaded_files WHERE id = ?`).get(fileId) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Fichier introuvable.' });
    return;
  }
  const targetPath = path.resolve(UPLOADS_DIR, String(row.stored_name));
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(targetPath)) {
    res.status(404).json({ error: 'Contenu fichier manquant sur le disque.' });
    return;
  }
  res.setHeader('Content-Type', String(row.mime_type));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `inline; filename="${String(row.original_name)}"`);
  res.sendFile(targetPath);
});

// =========================================================================
// Multi-Residence Portfolio & Onboarding Wizard
// =========================================================================
app.get('/api/buildings', (_req, res) => {
  res.json(listAllBuildings());
});

app.post('/api/buildings', (req, res) => {
  const session = requireSession(req, res, ['syndic']);
  if (!session) return;

  const { name, address, city, waterUtility, lotsInput } = req.body as {
    name?: string;
    address?: string;
    city?: string;
    waterUtility?: string;
    lotsInput?: Array<{
      numero: string;
      etage: string;
      floorIndex: number;
      type: 'Appartement' | 'Commerce';
      surfaceM2: number;
      general: number;
      ascenseur: number;
      eau: number;
      ownerName: string;
      ownerType: 'occupant' | 'bailleur_mre';
      ownerPhone: string;
      annualAppelChargesDh: number;
    }>;
  };

  if (!name?.trim() || !address?.trim() || !city?.trim()) {
    res.status(400).json({ error: 'Nom, adresse et ville de la résidence requis.' });
    return;
  }

  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
  const bId = `res-${slug}-${Date.now().toString().slice(-4)}`;
  const now = new Date().toISOString();

  const initialLots =
    lotsInput && lotsInput.length > 0
      ? lotsInput
      : [
          {
            numero: 'A1',
            etage: '1er étage',
            floorIndex: 1,
            type: 'Appartement' as const,
            surfaceM2: 95,
            general: 500,
            ascenseur: 500,
            eau: 500,
            ownerName: 'Copropriétaire 1',
            ownerType: 'occupant' as const,
            ownerPhone: '+212661000101',
            annualAppelChargesDh: 4800,
          },
          {
            numero: 'A2',
            etage: '2e étage',
            floorIndex: 2,
            type: 'Appartement' as const,
            surfaceM2: 95,
            general: 500,
            ascenseur: 500,
            eau: 500,
            ownerName: 'Copropriétaire 2',
            ownerType: 'occupant' as const,
            ownerPhone: '+212661000102',
            annualAppelChargesDh: 4800,
          },
        ];

  const totalG = initialLots.reduce((s, l) => s + Number(l.general || 0), 0) || 1000;
  const totalA = initialLots.reduce((s, l) => s + Number(l.ascenseur || 0), 0) || 1000;
  const totalE = initialLots.reduce((s, l) => s + Number(l.eau || 0), 0) || 1000;

  withTransaction((sql) => {
    sql.prepare(
      `INSERT INTO buildings (id, name, address, city, water_utility, total_lots, total_tantiemes_general, total_tantiemes_ascenseur, total_tantiemes_eau, image_url, whatsapp_gateway_online, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(
      bId,
      name.trim(),
      address.trim(),
      city.trim(),
      (waterUtility || `SRM ${city.trim()}`).trim(),
      initialLots.length,
      totalG,
      totalA,
      totalE,
      '/src/assets/images/building_al_yasmin_1795563917611.jpg',
      now
    );

    const createdLotIds: string[] = [];
    for (const [idx, l] of initialLots.entries()) {
      const lotId = `lot-${bId}-${idx + 1}`;
      createdLotIds.push(lotId);
      sql.prepare(
        `INSERT INTO lots (id, building_id, numero, etage, floor_index, type, surface_m2, t_general, t_ascenseur, t_eau, owner_name, owner_type, owner_phone, annual_appel_charges_dh)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        lotId,
        bId,
        l.numero.trim(),
        l.etage.trim(),
        Number(l.floorIndex || 1),
        l.type,
        Number(l.surfaceM2 || 90),
        Number(l.general || 0),
        Number(l.ascenseur || 0),
        Number(l.eau || 0),
        l.ownerName.trim(),
        l.ownerType,
        l.ownerPhone.trim(),
        Number(l.annualAppelChargesDh || 4800)
      );
    }

    // Create default profiles & provider for this building
    sql.prepare(
      `INSERT INTO profiles (id, building_id, name, role, phone, lot_id) VALUES (?, ?, ?, ?, ?, ?)`
    ).run(`prof-${bId}-syn`, bId, session.name, 'syndic', '+212661001001', null);
    sql.prepare(
      `INSERT INTO profiles (id, building_id, name, role, phone, lot_id) VALUES (?, ?, ?, ?, ?, ?)`
    ).run(`prof-${bId}-gar`, bId, 'Gardien Résidence', 'gardien', '+212661002099', null);
    sql.prepare(
      `INSERT INTO profiles (id, building_id, name, role, phone, lot_id) VALUES (?, ?, ?, ?, ?, ?)`
    ).run(`prof-${bId}-cop`, bId, initialLots[0].ownerName, 'coproprietaire', initialLots[0].ownerPhone, createdLotIds[0]);
    sql.prepare(
      `INSERT INTO profiles (id, building_id, name, role, phone, lot_id) VALUES (?, ?, ?, ?, ?, ?)`
    ).run(`prof-${bId}-cs`, bId, initialLots[initialLots.length - 1].ownerName, 'conseil_syndical', initialLots[initialLots.length - 1].ownerPhone, createdLotIds[createdLotIds.length - 1]);
    sql.prepare(
      `INSERT INTO profiles (id, building_id, name, role, phone, lot_id) VALUES (?, ?, ?, ?, ?, ?)`
    ).run(`prof-${bId}-loc`, bId, 'Locataire Résident', 'locataire', '+212661008899', createdLotIds[0]);
    sql.prepare(
      `INSERT INTO profiles (id, building_id, name, role, phone, company_name, trade) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(`prov-${bId}-plomb`, bId, 'Multi-Services Maroc', 'prestataire', '+212522123456', 'Multi-Services Maroc', 'Plombier');

    sql.prepare(`INSERT INTO providers (id, building_id, name, trade, phone) VALUES (?, ?, ?, ?, ?)`).run(
      `prov-${bId}-plomb`,
      bId,
      'Multi-Services Maroc',
      'Plombier',
      '+212522123456'
    );

    const defaultAg: AgConfig = {
      lawFramework: 'Loi 18-00 modifiée par 106-12 & Loi 41.25',
      quorumFirstCallPct: 50,
      quorumSecondCallPct: 25,
      syndicElectionMajority: 'absolue',
      worksFundRatePct: 5,
      mandateDurationMonths: 24,
      remoteParticipationEnabled: false,
      requireNotarialProxy: true,
      nextAgDate: `${new Date().getFullYear()}-12-20`,
      juristNotice: `Paramètres configurés pour ${name.trim()}.`,
    };
    sql.prepare(`INSERT INTO ag_configs (building_id, config_json) VALUES (?, ?)`).run(bId, JSON.stringify(defaultAg));

    sql.prepare(
      `INSERT INTO ag_resolutions (id, building_id, sort_order, title, description, required_majority, estimated_budget_dh, repartition_key, intents_json)
       VALUES (?, ?, 1, ?, ?, 'simple', 24000, 'general', '[]')`
    ).run(
      `res-${bId}-1`,
      bId,
      `Approbation du premier budget annuel — ${name.trim()}`,
      'Budget de fonctionnement initial et constitution du fonds de réserve.',
    );

    sql.prepare(`INSERT INTO profiles (id, building_id, name, role, phone, lot_id) VALUES (?, ?, ?, ?, ?, ?)`).run(
      `prof-${bId}-sa`,
      bId,
      'Yassine El Jebari (Platform)',
      'super_admin',
      '+212660000000',
      null
    );

    sql.prepare(
      `INSERT INTO tenant_subscriptions (building_id, syndic_name, syndic_phone, plan, monthly_price_dh, billing_status, next_billing_date, feature_flags_json, created_at)
       VALUES (?, ?, ?, 'pro', ?, 'essai', ?, ?, ?)`
    ).run(
      bId,
      session.name,
      '+212661001001',
      PLAN_PRICING_DH.pro,
      '2027-01-05',
      JSON.stringify(DEFAULT_FEATURE_FLAGS),
      now
    );

    appendAuditSql(sql, bId, session.name, 'syndic', 'RESIDENCE_CREEE', 'Building', bId, `Résidence "${name.trim()}" (${city.trim()}) créée avec ${initialLots.length} lots.`);
  });

  res.status(201).json({ id: bId, name: name.trim() });
});

// =========================================================================
// Super-Admin Portal APIs (Tenant Onboarding, Subscription Billing, Feature Flags)
// =========================================================================
app.post('/api/super-admin/tenants', (req, res) => {
  const session = requireSession(req, res, ['super_admin']);
  if (!session) return;

  const {
    name,
    address,
    city,
    waterUtility,
    syndicName,
    syndicPhone,
    plan,
    billingStatus,
    starterLotsCount,
  } = req.body as {
    name?: string;
    address?: string;
    city?: string;
    waterUtility?: string;
    syndicName?: string;
    syndicPhone?: string;
    plan?: TenantPlan;
    billingStatus?: BillingStatus;
    starterLotsCount?: number;
  };

  if (!name?.trim() || !city?.trim() || !syndicName?.trim() || !syndicPhone?.trim()) {
    res.status(400).json({ error: 'Nom immeuble, ville, nom et téléphone du syndic requis.' });
    return;
  }

  const chosenPlan: TenantPlan = plan && PLAN_PRICING_DH[plan] ? plan : 'pro';
  const monthlyPrice = PLAN_PRICING_DH[chosenPlan];
  const chosenBilling: BillingStatus =
    billingStatus && ['actif', 'essai', 'impaye', 'suspendu'].includes(billingStatus)
      ? billingStatus
      : 'actif';
  const lotsCount = Math.min(20, Math.max(2, Number(starterLotsCount || 6)));

  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 22);
  const bId = `res-${slug || 'imm'}-${Date.now().toString().slice(-4)}`;
  const now = new Date().toISOString();

  // Compute balanced 1000‰ tantièmes across starter lots
  const baseShare = Math.floor(1000 / lotsCount);
  const remainder = 1000 - baseShare * lotsCount;

  withTransaction((tx) => {
    tx.prepare(
      `INSERT INTO buildings (id, name, address, city, water_utility, total_lots, total_tantiemes_general, total_tantiemes_ascenseur, total_tantiemes_eau, image_url, whatsapp_gateway_online, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1000, 1000, 1000, ?, 1, ?)`
    ).run(
      bId,
      name.trim(),
      (address || `${city.trim()} Centre`).trim(),
      city.trim(),
      (waterUtility || `SRM ${city.trim()}`).trim(),
      lotsCount,
      '/src/assets/images/building_al_yasmin_1795563917611.jpg',
      now
    );

    let firstLotId = '';
    for (let i = 0; i < lotsCount; i++) {
      const lotId = `lot-${bId}-${i + 1}`;
      if (i === 0) firstLotId = lotId;
      const share = baseShare + (i === lotsCount - 1 ? remainder : 0);
      const numero = `L${i + 1}`;
      const floorIdx = Math.min(4, Math.floor(i / 2) + 1);
      const etage = `${floorIdx}${floorIdx === 1 ? 'er' : 'e'} étage`;
      tx.prepare(
        `INSERT INTO lots (id, building_id, numero, etage, floor_index, type, surface_m2, t_general, t_ascenseur, t_eau, owner_name, owner_type, owner_phone, annual_appel_charges_dh)
         VALUES (?, ?, ?, ?, ?, 'Appartement', 95, ?, ?, ?, ?, 'occupant', ?, 4800)`
      ).run(
        lotId,
        bId,
        numero,
        etage,
        floorIdx,
        share,
        share,
        share,
        `Copropriétaire ${numero}`,
        `+212661${String(100100 + i)}`
      );
    }

    tx.prepare(`INSERT INTO profiles (id, building_id, name, role, phone, lot_id) VALUES (?, ?, ?, ?, ?, ?)`).run(
      `prof-${bId}-sa`,
      bId,
      session.name,
      'super_admin',
      '+212660000000',
      null
    );
    tx.prepare(`INSERT INTO profiles (id, building_id, name, role, phone, lot_id) VALUES (?, ?, ?, ?, ?, ?)`).run(
      `prof-${bId}-syn`,
      bId,
      syndicName.trim(),
      'syndic',
      syndicPhone.trim(),
      null
    );
    tx.prepare(`INSERT INTO profiles (id, building_id, name, role, phone, lot_id) VALUES (?, ?, ?, ?, ?, ?)`).run(
      `prof-${bId}-cop`,
      bId,
      `Copropriétaire L1`,
      'coproprietaire',
      '+212661100100',
      firstLotId
    );
    tx.prepare(`INSERT INTO providers (id, building_id, name, trade, phone) VALUES (?, ?, ?, ?, ?)`).run(
      `prov-${bId}-gen`,
      bId,
      'Maintenance Générale Maroc',
      'Multi-services',
      '+212522998877'
    );

    tx.prepare(
      `INSERT INTO tenant_subscriptions (building_id, syndic_name, syndic_phone, plan, monthly_price_dh, billing_status, next_billing_date, feature_flags_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      bId,
      syndicName.trim(),
      syndicPhone.trim(),
      chosenPlan,
      monthlyPrice,
      chosenBilling,
      '2027-01-05',
      JSON.stringify(DEFAULT_FEATURE_FLAGS),
      now
    );

    tx.prepare(
      `INSERT INTO subscription_invoices (id, building_id, invoice_number, period_label, amount_dh, status, paid_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `sinv-${bId}-${Date.now()}`,
      bId,
      `SAAS-${now.slice(0, 7).replace('-', '')}-${bId.slice(-4).toUpperCase()}`,
      'Mois en cours',
      monthlyPrice,
      chosenBilling === 'actif' ? 'paye' : 'en_attente',
      chosenBilling === 'actif' ? now : null,
      now
    );

    tx.prepare(`INSERT INTO ag_configs (building_id, config_json) VALUES (?, ?)`).run(
      bId,
      JSON.stringify({
        lawFramework: 'Loi 18-00 / 41.25',
        quorumFirstCallPct: 50,
        quorumSecondCallPct: 25,
        syndicElectionMajority: 'absolue',
        worksFundRatePct: 5,
        mandateDurationMonths: 24,
        remoteParticipationEnabled: false,
        requireNotarialProxy: true,
        nextAgDate: '2026-12-28',
        juristNotice: `Immeuble onboardé via Portail Super-Admin.`,
      })
    );

    appendAuditSql(
      tx,
      bId,
      session.name,
      'super_admin',
      'TENANT_ONBOARDED',
      'TenantSubscription',
      bId,
      `Résidence "${name.trim()}" (${city.trim()}) onboardée sur forfait ${chosenPlan} (${monthlyPrice} DH/mois) avec ${lotsCount} lots.`
    );
  });

  res.status(201).json({ ok: true, buildingId: bId, plan: chosenPlan, monthlyPriceDh: monthlyPrice });
});

app.patch('/api/super-admin/tenants/:buildingId/billing', (req, res) => {
  const session = requireSession(req, res, ['super_admin']);
  if (!session) return;
  const buildingId = req.params.buildingId;
  const { plan, billingStatus, invoiceId, generateInvoice } = req.body as {
    plan?: TenantPlan;
    billingStatus?: BillingStatus;
    invoiceId?: string;
    generateInvoice?: boolean;
  };

  const existing = getTenantSubscription(buildingId);
  if (!existing) {
    res.status(404).json({ error: 'Locataire / immeuble introuvable.' });
    return;
  }

  const nextPlan = plan && PLAN_PRICING_DH[plan] ? plan : existing.plan;
  const nextPrice = PLAN_PRICING_DH[nextPlan];
  const nextStatus =
    billingStatus && ['actif', 'essai', 'impaye', 'suspendu'].includes(billingStatus)
      ? billingStatus
      : existing.billingStatus;
  const now = new Date().toISOString();

  withTransaction((tx) => {
    tx.prepare(
      `UPDATE tenant_subscriptions SET plan = ?, monthly_price_dh = ?, billing_status = ? WHERE building_id = ?`
    ).run(nextPlan, nextPrice, nextStatus, buildingId);

    if (invoiceId) {
      tx.prepare(`UPDATE subscription_invoices SET status = 'paye', paid_at = ? WHERE id = ? AND building_id = ?`).run(
        now,
        invoiceId,
        buildingId
      );
    }

    if (generateInvoice) {
      tx.prepare(
        `INSERT INTO subscription_invoices (id, building_id, invoice_number, period_label, amount_dh, status, paid_at, created_at)
         VALUES (?, ?, ?, ?, ?, 'en_attente', NULL, ?)`
      ).run(
        `sinv-${buildingId}-${Date.now()}`,
        buildingId,
        `SAAS-${now.slice(0, 7).replace('-', '')}-${String(Math.floor(100 + Math.random() * 900))}`,
        `Facturation ${now.slice(0, 7)}`,
        nextPrice,
        now
      );
    }

    appendAuditSql(
      tx,
      buildingId,
      session.name,
      'super_admin',
      'SAAS_BILLING_UPDATED',
      'TenantSubscription',
      buildingId,
      `Abonnement mis à jour : forfait ${nextPlan} (${nextPrice} DH/mois), statut "${nextStatus}"${invoiceId ? ` · Facture ${invoiceId} payée` : ''}.`
    );
  });

  broadcastEvent(buildingId, 'billing:updated', { buildingId, plan: nextPlan, billingStatus: nextStatus });
  res.json({ ok: true, plan: nextPlan, monthlyPriceDh: nextPrice, billingStatus: nextStatus });
});

app.patch('/api/super-admin/tenants/:buildingId/flags', (req, res) => {
  const session = requireSession(req, res, ['super_admin']);
  if (!session) return;
  const buildingId = req.params.buildingId;
  const { featureFlags } = req.body as { featureFlags?: Partial<FeatureFlagsMap> };
  const existing = getTenantSubscription(buildingId);
  if (!existing) {
    res.status(404).json({ error: 'Locataire / immeuble introuvable.' });
    return;
  }

  const merged: FeatureFlagsMap = { ...existing.featureFlags, ...(featureFlags || {}) };
  withTransaction((tx) => {
    tx.prepare(`UPDATE tenant_subscriptions SET feature_flags_json = ? WHERE building_id = ?`).run(
      JSON.stringify(merged),
      buildingId
    );
    appendAuditSql(
      tx,
      buildingId,
      session.name,
      'super_admin',
      'FEATURE_FLAGS_UPDATED',
      'TenantSubscription',
      buildingId,
      `Mise à jour des feature flags (${Object.entries(merged)
        .filter(([, v]) => v)
        .map(([k]) => k)
        .join(', ')}).`
    );
  });

  broadcastEvent(buildingId, 'flags:updated', { buildingId, featureFlags: merged });
  res.json({ ok: true, featureFlags: merged });
});

// =========================================================================
// Tantièmes Multi-Key Auto-Rebalance (to 1000‰)
// =========================================================================
app.post('/api/lots/rebalance', (req, res) => {
  const session = requireSession(req, res, ['syndic', 'super_admin']);
  if (!session) return;
  const buildingId = getEffectiveBuildingId(req, session);
  const { key, updates } = req.body as {
    key?: RepartitionKey;
    updates?: Array<{ lotId: string; value: number }>;
  };

  if (!key || !['general', 'ascenseur', 'eau'].includes(key) || !Array.isArray(updates) || updates.length === 0) {
    res.status(400).json({ error: 'Clé de répartition et valeurs par lot requises.' });
    return;
  }

  const colName = key === 'ascenseur' ? 't_ascenseur' : key === 'eau' ? 't_eau' : 't_general';
  withTransaction((tx) => {
    for (const u of updates) {
      const safeVal = Math.max(0, Math.round(Number(u.value || 0)));
      tx.prepare(`UPDATE lots SET ${colName} = ? WHERE id = ? AND building_id = ?`).run(
        safeVal,
        u.lotId,
        buildingId
      );
    }
    recalculateBuildingTantiemesSql(tx, buildingId);
    appendAuditSql(
      tx,
      buildingId,
      session.name,
      session.role,
      'TANTIEMES_RECALIBRES',
      'Building',
      buildingId,
      `Clé "${key}" recalibrée sur ${updates.length} lots (total 1000‰ vérifié).`
    );
  });

  broadcastEvent(buildingId, 'lots:updated', { key });
  res.json({ ok: true });
});

// =========================================================================
// Lots, Owner Contacts, Tantièmes CRUD & Ownership Mutations
// =========================================================================
app.post('/api/lots', (req, res) => {
  const session = requireSession(req, res, ['syndic']);
  if (!session) return;
  const buildingId = getEffectiveBuildingId(req, session);
  const body = req.body as Partial<Lot>;
  if (!body.numero?.trim() || !body.ownerName?.trim()) {
    res.status(400).json({ error: 'Numéro de lot et nom du propriétaire requis.' });
    return;
  }

  const lotId = `lot-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
  withTransaction((sql) => {
    sql.prepare(
      `INSERT INTO lots (id, building_id, numero, etage, floor_index, type, surface_m2, t_general, t_ascenseur, t_eau, owner_name, owner_type, owner_phone, tenant_name, tenant_phone, annual_appel_charges_dh)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      lotId,
      buildingId,
      body.numero!.trim(),
      (body.etage || '1er étage').trim(),
      Number(body.floorIndex ?? 1),
      body.type === 'Commerce' ? 'Commerce' : 'Appartement',
      Number(body.surfaceM2 || 90),
      Number(body.tantiemes?.general ?? 80),
      Number(body.tantiemes?.ascenseur ?? 80),
      Number(body.tantiemes?.eau ?? 80),
      body.ownerName!.trim(),
      body.ownerType === 'bailleur_mre' ? 'bailleur_mre' : 'occupant',
      (body.ownerPhone || '+212661000000').trim(),
      body.tenantName?.trim() || null,
      body.tenantPhone?.trim() || null,
      Number(body.annualAppelChargesDh ?? 4800)
    );
    recalculateBuildingTantiemesSql(sql, buildingId);
    appendAuditSql(
      sql,
      buildingId,
      session.name,
      'syndic',
      'LOT_CREE',
      'Lot',
      body.numero!.trim(),
      `Lot ${body.numero!.trim()} créé (${body.ownerName!.trim()}, ${body.tantiemes?.general ?? 80}‰ gén.).`
    );
  });

  broadcastEvent(buildingId, 'lots:updated', { lotId });
  res.status(201).json({ id: lotId });
});

app.patch('/api/lots/:id', (req, res) => {
  const session = requireSession(req, res, ['syndic']);
  if (!session) return;
  const lotId = req.params.id;
  const body = req.body as Partial<Lot>;
  const sql = getSqlite();
  const existing = sql.prepare(`SELECT * FROM lots WHERE id = ?`).get(lotId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Lot introuvable.' });
    return;
  }
  const buildingId = String(existing.building_id);

  withTransaction((tx) => {
    tx.prepare(
      `UPDATE lots SET numero = ?, etage = ?, floor_index = ?, type = ?, surface_m2 = ?, t_general = ?, t_ascenseur = ?, t_eau = ?, owner_name = ?, owner_type = ?, owner_phone = ?, tenant_name = ?, tenant_phone = ?, annual_appel_charges_dh = ?
       WHERE id = ?`
    ).run(
      body.numero?.trim() || String(existing.numero),
      body.etage?.trim() || String(existing.etage),
      body.floorIndex ?? Number(existing.floor_index),
      body.type || String(existing.type),
      body.surfaceM2 ?? Number(existing.surface_m2),
      body.tantiemes?.general ?? Number(existing.t_general),
      body.tantiemes?.ascenseur ?? Number(existing.t_ascenseur),
      body.tantiemes?.eau ?? Number(existing.t_eau),
      body.ownerName?.trim() || String(existing.owner_name),
      body.ownerType || String(existing.owner_type),
      body.ownerPhone?.trim() || String(existing.owner_phone),
      body.tenantName !== undefined
        ? body.tenantName.trim() || null
        : (existing.tenant_name as string | null) ?? null,
      body.tenantPhone !== undefined
        ? body.tenantPhone.trim() || null
        : (existing.tenant_phone as string | null) ?? null,
      body.annualAppelChargesDh ?? Number(existing.annual_appel_charges_dh),
      lotId
    );
    recalculateBuildingTantiemesSql(tx, buildingId);
    appendAuditSql(
      tx,
      buildingId,
      session.name,
      'syndic',
      'LOT_MODIFIE',
      'Lot',
      body.numero?.trim() || String(existing.numero),
      `Mise à jour lot ${body.numero?.trim() || existing.numero} (tantièmes / contacts).`
    );
  });

  broadcastEvent(buildingId, 'lots:updated', { lotId });
  res.json({ ok: true });
});

app.delete('/api/lots/:id', (req, res) => {
  const session = requireSession(req, res, ['syndic']);
  if (!session) return;
  const lotId = req.params.id;
  const sql = getSqlite();
  const existing = sql.prepare(`SELECT * FROM lots WHERE id = ?`).get(lotId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Lot introuvable.' });
    return;
  }
  const payCount = sql.prepare(`SELECT COUNT(*) as cnt FROM payments WHERE lot_id = ?`).get(lotId) as { cnt: number };
  if (payCount.cnt > 0) {
    res.status(400).json({ error: 'Suppression bloquée : des encaissements sont rattachés à ce lot.' });
    return;
  }

  const buildingId = String(existing.building_id);
  withTransaction((tx) => {
    tx.prepare(`DELETE FROM lots WHERE id = ?`).run(lotId);
    recalculateBuildingTantiemesSql(tx, buildingId);
    appendAuditSql(
      tx,
      buildingId,
      session.name,
      'syndic',
      'LOT_SUPPRIME',
      'Lot',
      String(existing.numero),
      `Lot ${existing.numero} retiré de la résidence.`
    );
  });

  broadcastEvent(buildingId, 'lots:updated', { lotId });
  res.json({ ok: true });
});

app.post('/api/lots/:id/mutate', (req, res) => {
  const session = requireSession(req, res, ['syndic']);
  if (!session) return;
  const lotId = req.params.id;
  const { newOwnerName, newOwnerPhone, newOwnerType, mutationDate, notaryReference } = req.body as {
    newOwnerName?: string;
    newOwnerPhone?: string;
    newOwnerType?: 'occupant' | 'bailleur_mre';
    mutationDate?: string;
    notaryReference?: string;
  };
  if (!newOwnerName?.trim() || !newOwnerPhone?.trim()) {
    res.status(400).json({ error: 'Nom et téléphone du nouveau copropriétaire requis.' });
    return;
  }

  const sql = getSqlite();
  const existing = sql.prepare(`SELECT * FROM lots WHERE id = ?`).get(lotId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Lot introuvable.' });
    return;
  }
  const buildingId = String(existing.building_id);
  const mutId = `mut-${Date.now()}`;
  const now = new Date().toISOString();

  withTransaction((tx) => {
    tx.prepare(
      `INSERT INTO lot_mutations (id, building_id, lot_id, lot_numero, previous_owner_name, previous_owner_phone, new_owner_name, new_owner_phone, new_owner_type, mutation_date, notary_reference, recorded_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      mutId,
      buildingId,
      lotId,
      String(existing.numero),
      String(existing.owner_name),
      String(existing.owner_phone),
      newOwnerName.trim(),
      newOwnerPhone.trim(),
      newOwnerType === 'bailleur_mre' ? 'bailleur_mre' : 'occupant',
      mutationDate || now.slice(0, 10),
      notaryReference?.trim() || null,
      session.name,
      now
    );

    tx.prepare(`UPDATE lots SET owner_name = ?, owner_phone = ?, owner_type = ? WHERE id = ?`).run(
      newOwnerName.trim(),
      newOwnerPhone.trim(),
      newOwnerType === 'bailleur_mre' ? 'bailleur_mre' : 'occupant',
      lotId
    );

    appendAuditSql(
      tx,
      buildingId,
      session.name,
      'syndic',
      'MUTATION_PROPRIETE',
      'Lot',
      String(existing.numero),
      `Mutation lot ${existing.numero} : ${existing.owner_name} -> ${newOwnerName.trim()} (${notaryReference?.trim() || 'sans réf.'}). Le solde reste attaché au lot.`
    );

    createNotificationSql(tx, {
      buildingId,
      targetRoles: ['syndic', 'conseil_syndical', 'coproprietaire'],
      targetLotId: lotId,
      titleFr: `Mutation enregistrée sur le lot ${existing.numero}`,
      titleAr: `تسجيل نقل ملكية الشقة ${existing.numero}`,
      bodyFr: `Nouveau copropriétaire : ${newOwnerName.trim()}. Historique et solde conservés sur le lot.`,
      bodyAr: `المالك الجديد: ${newOwnerName.trim()}. تم الاحتفاظ بسجل المساهمات المرتبط بالشقة.`,
      category: 'system',
    });
  });

  broadcastEvent(buildingId, 'lots:updated', { lotId, mutId });
  res.status(201).json({ id: mutId });
});

// =========================================================================
// Annual Budget & Appels de Fonds Generator
// =========================================================================
app.post('/api/budgets', (req, res) => {
  const session = requireSession(req, res, ['syndic']);
  if (!session) return;
  const buildingId = getEffectiveBuildingId(req, session);
  const { year, title, worksFundPct, lines, status } = req.body as {
    year?: number;
    title?: string;
    worksFundPct?: number;
    lines?: BudgetLine[];
    status?: 'brouillon' | 'vote_ag';
  };
  if (!title?.trim() || !Array.isArray(lines) || lines.length === 0) {
    res.status(400).json({ error: 'Titre et au moins une ligne budgétaire requis.' });
    return;
  }

  const linesSum = lines.reduce((s, l) => s + Number(l.annualAmountDh || 0), 0);
  const wfPct = Math.max(0, Number(worksFundPct ?? 5));
  const totalAnnualDh = roundMoney(linesSum + (linesSum * wfPct) / 100);
  const budId = `bud-${Date.now()}`;
  const now = new Date().toISOString();

  withTransaction((tx) => {
    tx.prepare(
      `INSERT INTO annual_budgets (id, building_id, year, title, status, works_fund_pct, lines_json, total_annual_dh, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      budId,
      buildingId,
      Number(year || new Date().getFullYear()),
      title.trim(),
      status === 'vote_ag' ? 'vote_ag' : 'brouillon',
      wfPct,
      JSON.stringify(lines),
      totalAnnualDh,
      session.name,
      now
    );
    appendAuditSql(
      tx,
      buildingId,
      session.name,
      'syndic',
      'BUDGET_ANNUEL_CREE',
      'AnnualBudget',
      budId,
      `Budget ${year || new Date().getFullYear()} "${title.trim()}" créé (${totalAnnualDh.toLocaleString('fr-FR')} DH TTC avec ${wfPct}% fonds travaux).`
    );
  });

  broadcastEvent(buildingId, 'budget:updated', { budId });
  res.status(201).json({ id: budId, totalAnnualDh });
});

app.patch('/api/budgets/:id/status', (req, res) => {
  const session = requireSession(req, res, ['syndic']);
  if (!session) return;
  const budId = req.params.id;
  const { status } = req.body as { status?: 'brouillon' | 'vote_ag' | 'cloture' };
  if (!status || !['brouillon', 'vote_ag', 'cloture'].includes(status)) {
    res.status(400).json({ error: 'Statut budgétaire invalide.' });
    return;
  }
  const row = getSqlite().prepare(`SELECT * FROM annual_budgets WHERE id = ?`).get(budId) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Budget introuvable.' });
    return;
  }
  const buildingId = String(row.building_id);
  withTransaction((tx) => {
    tx.prepare(`UPDATE annual_budgets SET status = ? WHERE id = ?`).run(status, budId);
    appendAuditSql(tx, buildingId, session.name, 'syndic', 'BUDGET_STATUT', 'AnnualBudget', budId, `Budget "${row.title}" passé au statut "${status}".`);
  });
  broadcastEvent(buildingId, 'budget:updated', { budId });
  res.json({ ok: true });
});

app.post('/api/budgets/:id/generate-appels', (req, res) => {
  const session = requireSession(req, res, ['syndic']);
  if (!session) return;
  const budId = req.params.id;
  const { quarters } = req.body as { quarters?: Array<'T1' | 'T2' | 'T3' | 'T4'> };
  const targetQuarters: Array<'T1' | 'T2' | 'T3' | 'T4'> =
    quarters && quarters.length > 0 ? quarters : ['T1', 'T2', 'T3', 'T4'];

  const row = getSqlite().prepare(`SELECT * FROM annual_budgets WHERE id = ?`).get(budId) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Budget introuvable.' });
    return;
  }

  const buildingId = String(row.building_id);
  const sub = getTenantSubscription(buildingId);
  if (sub && sub.featureFlags.automated_appels_gen === false) {
    res.status(403).json({
      error: 'Module « Générateur automatique d’appels de fonds » désactivé pour cette résidence par le Super-Admin.',
    });
    return;
  }
  const dataset = loadBuildingDataset(buildingId);
  const budget = dataset.budgets.find((b) => b.id === budId);
  if (!budget) {
    res.status(404).json({ error: 'Budget introuvable.' });
    return;
  }

  const perLot = computeBudgetAppelsPerLot(budget, dataset.lots);
  const now = new Date().toISOString();
  const dueDates: Record<'T1' | 'T2' | 'T3' | 'T4', string> = {
    T1: `${budget.year}-01-10`,
    T2: `${budget.year}-04-10`,
    T3: `${budget.year}-07-10`,
    T4: `${budget.year}-10-10`,
  };

  let createdCount = 0;
  withTransaction((tx) => {
    // Also mark budget voted when appels are issued
    tx.prepare(`UPDATE annual_budgets SET status = 'vote_ag' WHERE id = ?`).run(budId);

    for (const lotCalc of perLot) {
      // Update lot's annual appel charges from the voted budget split
      tx.prepare(`UPDATE lots SET annual_appel_charges_dh = ? WHERE id = ?`).run(
        lotCalc.annualAmountDh,
        lotCalc.lotId
      );

      for (const q of targetQuarters) {
        const appelId = `app-${budget.year}-${q.toLowerCase()}-${lotCalc.lotId}`;
        const existing = tx.prepare(`SELECT id FROM appels_de_fonds WHERE id = ?`).get(appelId);
        if (existing) {
          tx.prepare(`UPDATE appels_de_fonds SET amount_dh = ?, budget_id = ? WHERE id = ?`).run(
            lotCalc.quarterlyAmountDh,
            budId,
            appelId
          );
        } else {
          tx.prepare(
            `INSERT INTO appels_de_fonds (id, building_id, budget_id, year, quarter, lot_id, lot_numero, due_date, amount_dh, paid_dh, status, notice_number, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'a_payer', ?, ?)`
          ).run(
            appelId,
            buildingId,
            budId,
            budget.year,
            q,
            lotCalc.lotId,
            lotCalc.lotNumero,
            dueDates[q],
            lotCalc.quarterlyAmountDh,
            `AF-${budget.year}-${q}-${lotCalc.lotNumero}`,
            now
          );
        }
        createdCount++;
      }
    }

    appendAuditSql(
      tx,
      buildingId,
      session.name,
      'syndic',
      'APPELS_DE_FONDS_GENERES',
      'AnnualBudget',
      budId,
      `${createdCount} avis d'appel de fonds (${targetQuarters.join(', ')}) générés sur le budget ${budget.year}.`
    );

    const notif = createNotificationSql(tx, {
      buildingId,
      targetRoles: ['syndic', 'conseil_syndical', 'coproprietaire'],
      titleFr: `Appels de fonds ${budget.year} disponibles (${targetQuarters.join('/')})`,
      titleAr: `إشعارات أداء مساهمات ${budget.year} متوفرة الآن`,
      bodyFr: `Les avis trimestriels par lot ont été générés et sont téléchargeables en PDF.`,
      bodyAr: `تم إصدار إشعارات الأداء الفصلية حسب الشقة ويمكن تحميلها بصيغة PDF.`,
      category: 'budget',
    });
    broadcastEvent(buildingId, 'notification:new', notif);
  });

  broadcastEvent(buildingId, 'budget:updated', { budId, createdCount });
  res.status(201).json({ ok: true, createdCount });
});

// =========================================================================
// GED Document Vault
// =========================================================================
app.post('/api/documents', (req, res) => {
  const session = requireSession(req, res, ['syndic', 'conseil_syndical']);
  if (!session) return;
  const buildingId = getEffectiveBuildingId(req, session);
  const { title, category, fileId, fileName, mimeType, sizeBytes, fileUrl, visibility } = req.body as {
    title?: string;
    category?: GedCategory;
    fileId?: string;
    fileName?: string;
    mimeType?: string;
    sizeBytes?: number;
    fileUrl?: string;
    visibility?: 'tous' | 'coproprietaires' | 'syndic_cs';
  };

  if (!title?.trim() || !fileId || !fileUrl) {
    res.status(400).json({ error: 'Titre et fichier téléversé requis.' });
    return;
  }

  const docId = `ged-${Date.now()}`;
  const now = new Date().toISOString();

  withTransaction((tx) => {
    tx.prepare(
      `INSERT INTO ged_documents (id, building_id, title, category, file_id, file_name, mime_type, size_bytes, file_url, uploaded_by, uploaded_role, visibility, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      docId,
      buildingId,
      title.trim(),
      category || 'autre',
      fileId,
      fileName || 'document.pdf',
      mimeType || 'application/pdf',
      Number(sizeBytes || 0),
      fileUrl,
      session.name,
      session.role,
      visibility || 'coproprietaires',
      now
    );

    appendAuditSql(
      tx,
      buildingId,
      session.name,
      session.role,
      'DOCUMENT_GED_AJOUTE',
      'GedDocument',
      docId,
      `Document GED archivé : "${title.trim()}" (${category || 'autre'}).`
    );

    const notif = createNotificationSql(tx, {
      buildingId,
      targetRoles: visibility === 'tous' ? ['syndic', 'conseil_syndical', 'coproprietaire', 'locataire', 'gardien'] : ['syndic', 'conseil_syndical', 'coproprietaire'],
      titleFr: `Nouveau document archivé : ${title.trim()}`,
      titleAr: `وثيقة جديدة في الخزانة: ${title.trim()}`,
      bodyFr: `Disponible au téléchargement dans le coffre-fort GED.`,
      bodyAr: `متوفرة للتحميل في خزانة الوثائق.`,
      category: 'ged',
    });
    broadcastEvent(buildingId, 'notification:new', notif);
  });

  broadcastEvent(buildingId, 'ged:updated', { docId });
  res.status(201).json({ id: docId });
});

app.delete('/api/documents/:id', (req, res) => {
  const session = requireSession(req, res, ['syndic']);
  if (!session) return;
  const docId = req.params.id;
  const row = getSqlite().prepare(`SELECT * FROM ged_documents WHERE id = ?`).get(docId) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Document introuvable.' });
    return;
  }
  const buildingId = String(row.building_id);
  withTransaction((tx) => {
    tx.prepare(`DELETE FROM ged_documents WHERE id = ?`).run(docId);
    appendAuditSql(tx, buildingId, session.name, 'syndic', 'DOCUMENT_GED_RETIRE', 'GedDocument', docId, `Document retiré de l'index GED : "${row.title}".`);
  });
  broadcastEvent(buildingId, 'ged:updated', { docId });
  res.json({ ok: true });
});

// =========================================================================
// Binary PDF Endpoints (PDFKit)
// =========================================================================
app.get('/api/pdf/receipt/:paymentId', async (req, res) => {
  const row = getSqlite().prepare(`SELECT * FROM payments WHERE id = ?`).get(req.params.paymentId) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Paiement introuvable.' });
    return;
  }
  const dataset = loadBuildingDataset(String(row.building_id));
  const payment = dataset.payments.find((p) => p.id === req.params.paymentId);
  if (!payment) {
    res.status(404).json({ error: 'Paiement introuvable.' });
    return;
  }
  const lot = dataset.lots.find((l) => l.id === payment.lotId);
  const pdf = await generateReceiptPdf({ building: dataset.building, payment, lot });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${payment.receiptNumber}.pdf"`);
  res.send(pdf);
});

app.get('/api/pdf/appel/:appelId', async (req, res) => {
  const row = getSqlite().prepare(`SELECT * FROM appels_de_fonds WHERE id = ?`).get(req.params.appelId) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Avis introuvable.' });
    return;
  }
  const dataset = loadBuildingDataset(String(row.building_id));
  const appel = dataset.appelsDeFonds.find((a) => a.id === req.params.appelId);
  if (!appel) {
    res.status(404).json({ error: 'Avis introuvable.' });
    return;
  }
  const lot = dataset.lots.find((l) => l.id === appel.lotId);
  const pdf = await generateAppelDeFondsPdf({ building: dataset.building, appel, lot });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${appel.noticeNumber}.pdf"`);
  res.send(pdf);
});

app.get('/api/pdf/ag-dossier/:buildingId', async (req, res) => {
  const dataset = loadBuildingDataset(req.params.buildingId);
  const pdf = await generateAgDossierPdf({
    building: dataset.building,
    agConfig: dataset.agConfig,
    resolutions: dataset.agResolutions,
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="darkoum-dossier-ag-${dataset.building.id}.pdf"`);
  res.send(pdf);
});

app.get('/api/pdf/ag-attendance/:buildingId', async (req, res) => {
  const dataset = loadBuildingDataset(req.params.buildingId);
  const pdf = await generateAgAttendancePdf({
    building: dataset.building,
    agConfig: dataset.agConfig,
    lots: dataset.lots,
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="darkoum-feuille-presence-ag-${dataset.building.id}.pdf"`);
  res.send(pdf);
});

// =========================================================================
// Token-Gated Provider Mandate Portal (/api/mandat/:token)
// =========================================================================
app.get('/api/mandat/:token', (req, res) => {
  const token = req.params.token;
  const row = getSqlite().prepare(`SELECT * FROM tickets WHERE provider_token = ?`).get(token) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Jeton de mandat invalide ou expiré.' });
    return;
  }
  const dataset = loadBuildingDataset(String(row.building_id));
  const ticket = dataset.tickets.find((t) => t.providerToken === token);
  if (!ticket) {
    res.status(404).json({ error: 'Ticket mandaté introuvable.' });
    return;
  }
  const provider = dataset.providers.find((p) => p.id === ticket.assignedProviderId);
  const payload: ProviderMandatePayload = {
    token,
    building: {
      id: dataset.building.id,
      name: dataset.building.name,
      address: dataset.building.address,
      city: dataset.building.city,
    },
    provider,
    ticket,
  };
  res.json(payload);
});

app.post('/api/mandat/:token/accept', (req, res) => {
  const token = req.params.token;
  const row = getSqlite().prepare(`SELECT * FROM tickets WHERE provider_token = ?`).get(token) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Jeton de mandat introuvable.' });
    return;
  }
  const buildingId = String(row.building_id);
  const ticketId = String(row.id);
  const now = new Date().toISOString();

  withTransaction((tx) => {
    tx.prepare(`UPDATE tickets SET provider_accepted_at = ?, status = 'planifie', updated_at = ? WHERE id = ?`).run(
      now,
      now,
      ticketId
    );
    appendAuditSql(
      tx,
      buildingId,
      String(row.assigned_provider_name || 'Prestataire'),
      'prestataire',
      'MANDAT_ACCEPTE',
      'Ticket',
      String(row.reference),
      `Mandat ${row.reference} accepté par ${row.assigned_provider_name || 'le prestataire'} via le portail dédié.`
    );
    const notif = createNotificationSql(tx, {
      buildingId,
      targetRoles: ['syndic', 'gardien', 'coproprietaire'],
      targetLotId: row.lot_id ? String(row.lot_id) : undefined,
      titleFr: `Mandat ${row.reference} accepté par le prestataire`,
      titleAr: `قبل المزود مهمة التدخل ${row.reference}`,
      bodyFr: `${row.assigned_provider_name || 'Le prestataire'} a confirmé son passage (${row.promised_date_label}).`,
      bodyAr: `أكد مزود الخدمة حضوره لإنجاز التدخل.`,
      category: 'ticket',
    });
    broadcastEvent(buildingId, 'notification:new', notif);
  });

  broadcastEvent(buildingId, 'ticket:updated', { ticketId });
  res.json({ ok: true, acceptedAt: now });
});

app.post('/api/mandat/:token/quote', (req, res) => {
  const token = req.params.token;
  const { amountDh, estimatedDays, notes, attachmentUrl } = req.body as {
    amountDh?: number;
    estimatedDays?: number;
    notes?: string;
    attachmentUrl?: string;
  };
  if (typeof amountDh !== 'number' || amountDh <= 0 || !notes?.trim()) {
    res.status(400).json({ error: 'Montant HT/TTC et détail du devis requis.' });
    return;
  }
  const row = getSqlite().prepare(`SELECT * FROM tickets WHERE provider_token = ?`).get(token) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Jeton de mandat introuvable.' });
    return;
  }
  const buildingId = String(row.building_id);
  const ticketId = String(row.id);
  const quoteId = `qte-${Date.now()}`;
  const now = new Date().toISOString();

  withTransaction((tx) => {
    tx.prepare(
      `INSERT INTO provider_quotes (id, ticket_id, provider_id, provider_name, amount_dh, estimated_days, notes, attachment_url, status, submitted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'soumis', ?)`
    ).run(
      quoteId,
      ticketId,
      String(row.assigned_provider_id || 'prov'),
      String(row.assigned_provider_name || 'Prestataire'),
      amountDh,
      Number(estimatedDays || 2),
      notes.trim(),
      attachmentUrl || null,
      now
    );

    appendAuditSql(
      tx,
      buildingId,
      String(row.assigned_provider_name || 'Prestataire'),
      'prestataire',
      'DEVIS_SOUMIS',
      'Ticket',
      String(row.reference),
      `Devis de ${amountDh} DH soumis pour ${row.reference} (${notes.trim().slice(0, 60)}).`
    );

    const notif = createNotificationSql(tx, {
      buildingId,
      targetRoles: ['syndic', 'conseil_syndical'],
      titleFr: `Nouveau devis (${amountDh} DH) pour ${row.reference}`,
      titleAr: `عرض ثمن جديد (${amountDh} درهم) للتبليغ ${row.reference}`,
      bodyFr: `${row.assigned_provider_name || 'Prestataire'} a déposé un devis sur le portail mandat.`,
      bodyAr: `قام مزود الخدمة بإيداع عرض الثمن عبر بوابة المهام.`,
      category: 'ticket',
    });
    broadcastEvent(buildingId, 'notification:new', notif);
  });

  broadcastEvent(buildingId, 'ticket:updated', { ticketId });
  res.status(201).json({ id: quoteId });
});

app.post('/api/mandat/:token/upload', upload.single('file'), (req, res) => {
  const token = req.params.token;
  const row = getSqlite().prepare(`SELECT * FROM tickets WHERE provider_token = ?`).get(token) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Jeton de mandat introuvable.' });
    return;
  }
  try {
    if (!req.file) {
      res.status(400).json({ error: 'Fichier manquant.' });
      return;
    }
    const saved = saveValidatedBuffer({
      buffer: req.file.buffer,
      mimeType: req.file.mimetype,
      originalName: req.file.originalname,
      buildingId: String(row.building_id),
      uploadedBy: String(row.assigned_provider_name || 'Prestataire'),
    });
    res.status(201).json(saved);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur téléversement.' });
  }
});

app.post('/api/mandat/:token/photos', (req, res) => {
  const token = req.params.token;
  const { beforePhotoUrl, afterPhotoUrl } = req.body as {
    beforePhotoUrl?: string;
    afterPhotoUrl?: string;
  };
  const row = getSqlite().prepare(`SELECT * FROM tickets WHERE provider_token = ?`).get(token) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Jeton de mandat introuvable.' });
    return;
  }
  const buildingId = String(row.building_id);
  const ticketId = String(row.id);
  const now = new Date().toISOString();

  withTransaction((tx) => {
    tx.prepare(
      `UPDATE tickets SET before_photo_url = COALESCE(?, before_photo_url), after_photo_url = COALESCE(?, after_photo_url), updated_at = ? WHERE id = ?`
    ).run(beforePhotoUrl || null, afterPhotoUrl || null, now, ticketId);
  });

  broadcastEvent(buildingId, 'ticket:updated', { ticketId });
  res.json({ ok: true });
});

app.post('/api/mandat/:token/complete', (req, res) => {
  const token = req.params.token;
  const { report, afterPhotoUrl, invoiceFileUrl, invoiceAmountDh } = req.body as {
    report?: string;
    afterPhotoUrl?: string;
    invoiceFileUrl?: string;
    invoiceAmountDh?: number;
  };
  const row = getSqlite().prepare(`SELECT * FROM tickets WHERE provider_token = ?`).get(token) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Jeton de mandat introuvable.' });
    return;
  }
  const buildingId = String(row.building_id);
  const ticketId = String(row.id);
  const now = new Date();
  const dateLabel = now.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  const finalReport = (report || '').trim() || 'Intervention réalisée et vérifiée via le portail prestataire.';

  withTransaction((tx) => {
    tx.prepare(
      `UPDATE tickets SET status = 'termine', provider_report = ?, after_photo_url = COALESCE(?, after_photo_url), completion_photo_url = COALESCE(?, completion_photo_url), invoice_file_url = COALESCE(?, invoice_file_url), invoice_amount_dh = COALESCE(?, invoice_amount_dh), promised_date_label = ?, completed_at = ?, updated_at = ?, due_on_time = 1 WHERE id = ?`
    ).run(
      finalReport,
      afterPhotoUrl || null,
      afterPhotoUrl || null,
      invoiceFileUrl || null,
      typeof invoiceAmountDh === 'number' ? invoiceAmountDh : null,
      `Terminé le ${dateLabel}`,
      now.toISOString(),
      now.toISOString(),
      ticketId
    );

    appendAuditSql(
      tx,
      buildingId,
      String(row.assigned_provider_name || 'Prestataire'),
      'prestataire',
      'INTERVENTION_CLOTUREE',
      'Ticket',
      String(row.reference),
      `Clôture portail prestataire ${row.reference} : "${finalReport}"${invoiceFileUrl ? ' (facture jointe)' : ''}.`
    );

    const notif = createNotificationSql(tx, {
      buildingId,
      targetRoles: ['syndic', 'conseil_syndical', 'gardien', 'coproprietaire', 'locataire'],
      targetLotId: row.lot_id ? String(row.lot_id) : undefined,
      titleFr: `Intervention ${row.reference} terminée`,
      titleAr: `اكتمال التدخل ${row.reference}`,
      bodyFr: `${finalReport}`,
      bodyAr: `تمت معالجة المشكل وإيداع التقرير والصور.`,
      category: 'ticket',
    });
    broadcastEvent(buildingId, 'notification:new', notif);
  });

  broadcastEvent(buildingId, 'ticket:updated', { ticketId });
  res.json({ ok: true });
});

// Syndic approves/rejects a provider quote
app.patch('/api/tickets/:ticketId/quotes/:quoteId', (req, res) => {
  const session = requireSession(req, res, ['syndic']);
  if (!session) return;
  const { status } = req.body as { status?: 'approuve' | 'refuse' };
  if (status !== 'approuve' && status !== 'refuse') {
    res.status(400).json({ error: 'Statut devis invalide.' });
    return;
  }
  const sql = getSqlite();
  const ticket = sql.prepare(`SELECT * FROM tickets WHERE id = ?`).get(req.params.ticketId) as
    | Record<string, unknown>
    | undefined;
  if (!ticket) {
    res.status(404).json({ error: 'Ticket introuvable.' });
    return;
  }
  const buildingId = String(ticket.building_id);
  withTransaction((tx) => {
    tx.prepare(`UPDATE provider_quotes SET status = ? WHERE id = ? AND ticket_id = ?`).run(
      status,
      req.params.quoteId,
      req.params.ticketId
    );
    appendAuditSql(
      tx,
      buildingId,
      session.name,
      'syndic',
      status === 'approuve' ? 'DEVIS_APPROUVE' : 'DEVIS_REFUSE',
      'Ticket',
      String(ticket.reference),
      `Devis ${req.params.quoteId} ${status === 'approuve' ? 'approuvé' : 'refusé'} sur ${ticket.reference}.`
    );
  });
  broadcastEvent(buildingId, 'ticket:updated', { ticketId: req.params.ticketId });
  res.json({ ok: true });
});

// =========================================================================
// Gemini Vision & Tickets CRUD
// =========================================================================
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

app.post('/api/tickets/diagnose-photo', async (req, res) => {
  const { imageBase64, mimeType, locationLabel, floorIndex, buildingId } = req.body as {
    imageBase64?: string;
    mimeType?: string;
    locationLabel?: string;
    floorIndex?: number;
    buildingId?: string;
  };

  if (!imageBase64) {
    res.status(400).json({ error: 'Image manquante pour le diagnostic.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Service Gemini Vision non configuré. Utilisez le choix manuel ou la règle locale.',
      manualFallbackAvailable: true,
    });
    return;
  }

  try {
    const cleanBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          { inlineData: { mimeType: mimeType || 'image/jpeg', data: cleanBase64 } },
          {
            text: `Tu es l'assistant technique de Darkoum (copropriété au Maroc). Analyse cette photo prise dans "${locationLabel || 'parties communes'}" et déduis la catégorie, le corps de métier, l'urgence, un résumé court en français (max 18 mots) et une proposition de délai en jours (1 à 5).`,
          },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            category: { type: Type.STRING },
            trade: { type: Type.STRING },
            urgency: { type: Type.STRING },
            summary: { type: Type.STRING },
            suggestedDays: { type: Type.INTEGER },
            confidence: { type: Type.NUMBER },
          },
          required: ['category', 'trade', 'urgency', 'summary', 'suggestedDays', 'confidence'],
        },
      },
    });

    const parsed = JSON.parse((response.text || '{}').trim()) as {
      category: string;
      trade: string;
      urgency: string;
      summary: string;
      suggestedDays: number;
      confidence: number;
    };

    const dataset = loadBuildingDataset(buildingId);
    const duplicate = detectPotentialDuplicateTicket(
      dataset.tickets,
      typeof floorIndex === 'number' ? floorIndex : 0,
      parsed.category
    );

    res.json({ ...parsed, duplicateWarningOf: duplicate?.reference });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur Gemini Vision';
    res.status(502).json({
      error: `Diagnostic photo indisponible (${message}). Choisissez manuellement ou validez directement.`,
      manualFallbackAvailable: true,
    });
  }
});

app.post('/api/tickets', (req, res) => {
  const session = requireSession(req, res, VALID_ROLES);
  if (!session) return;
  const buildingId = getEffectiveBuildingId(req, session);
  const {
    lotId,
    locationLabel,
    floorIndex,
    description,
    photoUrl,
    manualCategory,
    manualTrade,
    manualUrgency,
    diagnosisSource,
    aiProposedNote,
  } = req.body as {
    lotId?: string;
    locationLabel?: string;
    floorIndex?: number;
    description?: string;
    photoUrl?: string;
    manualCategory?: string;
    manualTrade?: string;
    manualUrgency?: TicketUrgency;
    diagnosisSource?: Ticket['diagnosisSource'];
    aiProposedNote?: string;
  };

  const cleanLocation = (locationLabel || '').trim();
  const cleanDescription = (description || '').trim();
  if (!cleanLocation || !cleanDescription) {
    res.status(400).json({ error: 'Le lieu et la description sont obligatoires.' });
    return;
  }

  const dataset = loadBuildingDataset(buildingId);
  const inferred = inferTicketMetadataFallback(cleanDescription, cleanLocation);
  const category = manualCategory || inferred.category;
  const trade = manualTrade || inferred.trade;
  const urgency = manualUrgency || inferred.urgency;
  const floor = typeof floorIndex === 'number' ? floorIndex : 0;
  const duplicate = detectPotentialDuplicateTicket(dataset.tickets, floor, category);

  const nextNum = 101 + dataset.tickets.length;
  const now = new Date().toISOString();
  const newTicket: Ticket = {
    id: `tk-${nextNum}-${Date.now()}`,
    reference: `TK-${nextNum}`,
    buildingId,
    lotId: lotId || session.lotId,
    locationLabel: cleanLocation,
    floorIndex: floor,
    reporterName: session.name,
    reporterRole: session.role,
    description: cleanDescription,
    photoUrl: photoUrl || '/src/assets/images/leak_pipe_photo_1795563918805.jpg',
    category,
    trade,
    urgency,
    diagnosisSource: diagnosisSource || (manualCategory ? 'manuel' : 'regle_auto'),
    diagnosisConfidence: diagnosisSource === 'ia_gemini' ? 0.92 : 0.86,
    aiProposedNote,
    duplicateWarningOf: duplicate?.reference,
    status: 'nouveau',
    promisedDateLabel: inferred.promisedDateLabel,
    promisedDateIso: inferred.promisedDateIso,
    humanValidatedDelay: false,
    notifiedChannels: ['app'],
    createdAt: now,
    updatedAt: now,
    dueOnTime: true,
  };

  withTransaction((tx) => {
    tx.prepare(
      `INSERT INTO tickets (id, reference, building_id, lot_id, location_label, floor_index, reporter_name, reporter_role, description, photo_url, category, trade, urgency, diagnosis_source, diagnosis_confidence, ai_proposed_note, duplicate_warning_of, status, promised_date_label, promised_date_iso, human_validated_delay, notified_channels_json, created_at, updated_at, due_on_time)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 1)`
    ).run(
      newTicket.id,
      newTicket.reference,
      buildingId,
      newTicket.lotId || null,
      newTicket.locationLabel,
      newTicket.floorIndex,
      newTicket.reporterName,
      newTicket.reporterRole,
      newTicket.description,
      newTicket.photoUrl || null,
      newTicket.category,
      newTicket.trade,
      newTicket.urgency,
      newTicket.diagnosisSource,
      newTicket.diagnosisConfidence,
      newTicket.aiProposedNote || null,
      newTicket.duplicateWarningOf || null,
      newTicket.status,
      newTicket.promisedDateLabel,
      newTicket.promisedDateIso,
      JSON.stringify(newTicket.notifiedChannels),
      now,
      now
    );

    appendAuditSql(
      tx,
      buildingId,
      newTicket.reporterName,
      newTicket.reporterRole,
      'TICKET_CREE',
      'Ticket',
      newTicket.reference,
      `Signalement ${newTicket.reference} (${newTicket.category}) à "${newTicket.locationLabel}" — ${newTicket.promisedDateLabel}.`
    );

    const notif = createNotificationSql(tx, {
      buildingId,
      targetRoles: ['syndic', 'gardien', 'conseil_syndical'],
      titleFr: `Nouveau signalement ${newTicket.reference} (${newTicket.urgency})`,
      titleAr: `تبليغ جديد ${newTicket.reference} (${newTicket.category})`,
      bodyFr: `${newTicket.locationLabel} : ${newTicket.description.slice(0, 70)}`,
      bodyAr: `${newTicket.locationLabel} — ${newTicket.promisedDateLabel}`,
      category: 'ticket',
    });
    broadcastEvent(buildingId, 'notification:new', notif);
  });

  broadcastEvent(buildingId, 'ticket:created', newTicket);
  res.status(201).json(newTicket);
});

app.patch('/api/tickets/:id/dispatch', async (req, res) => {
  const session = requireSession(req, res, ['syndic']);
  if (!session) return;
  const { id } = req.params;
  const { providerId, promisedDateIso, notifyWhatsAppDarija } = req.body as {
    providerId?: string;
    promisedDateIso?: string;
    notifyWhatsAppDarija?: boolean;
  };

  const sql = getSqlite();
  const ticketRow = sql.prepare(`SELECT * FROM tickets WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!ticketRow) {
    res.status(404).json({ error: 'Ticket introuvable.' });
    return;
  }
  const buildingId = String(ticketRow.building_id);
  const dataset = loadBuildingDataset(buildingId);
  const provider = dataset.providers.find((p) => p.id === providerId);
  if (!provider) {
    res.status(400).json({ error: 'Veuillez sélectionner un prestataire.' });
    return;
  }
  if (!promisedDateIso) {
    res.status(400).json({ error: 'Une date d’intervention explicite est requise.' });
    return;
  }

  const parsedDate = new Date(`${promisedDateIso}T10:00:00`);
  const formatted = parsedDate.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  });
  const providerToken = String(ticketRow.provider_token || `mnd-${String(ticketRow.reference).toLowerCase()}-${Date.now().toString().slice(-4)}`);
  const promisedDateLabel = `Intervention prévue ${formatted}`;
  const channels: Array<'app' | 'whatsapp_darija'> = JSON.parse(String(ticketRow.notified_channels_json || '["app"]'));
  if (notifyWhatsAppDarija && !channels.includes('whatsapp_darija')) {
    channels.push('whatsapp_darija');
  }

  const now = new Date().toISOString();
  withTransaction((tx) => {
    tx.prepare(
      `UPDATE tickets SET assigned_provider_id = ?, assigned_provider_name = ?, provider_token = ?, promised_date_iso = ?, promised_date_label = ?, human_validated_delay = 1, status = 'mandate', notified_channels_json = ?, updated_at = ? WHERE id = ?`
    ).run(provider.id, provider.name, providerToken, promisedDateIso, promisedDateLabel, JSON.stringify(channels), now, id);

    appendAuditSql(
      tx,
      buildingId,
      session.name,
      'syndic',
      'TICKET_MANDATE',
      'Ticket',
      String(ticketRow.reference),
      `Mandat attribué à ${provider.name} pour ${ticketRow.reference} · ${promisedDateLabel} · Lien /mandat/${providerToken}.`
    );

    const notif = createNotificationSql(tx, {
      buildingId,
      targetRoles: ['syndic', 'gardien', 'coproprietaire', 'locataire', 'prestataire'],
      targetLotId: ticketRow.lot_id ? String(ticketRow.lot_id) : undefined,
      titleFr: `Mandat envoyé (${ticketRow.reference})`,
      titleAr: `تم إرسال مهمة التدخل (${ticketRow.reference})`,
      bodyFr: `${provider.name} mandaté · ${promisedDateLabel}.`,
      bodyAr: `المزود ${provider.name} · ${promisedDateLabel}`,
      category: 'ticket',
    });
    broadcastEvent(buildingId, 'notification:new', notif);
  });

  if (notifyWhatsAppDarija) {
    const lot = ticketRow.lot_id ? dataset.lots.find((l) => l.id === String(ticketRow.lot_id)) : undefined;
    await dispatchWhatsAppOutbound({
      buildingId,
      phone: lot?.tenantPhone || lot?.ownerPhone || '+212661000000',
      senderLabel: 'Darkoum · Syndic',
      lotId: lot?.id,
      language: 'darija',
      body: `Salam ${String(ticketRow.reporter_name).split(' ')[0]}, l-mâallem (${provider.name}) ghadi yji ${formatted} pour votre ticket ${ticketRow.reference}.`,
      linkedTicketId: id,
      templateName: 'mandat_prestataire_darija',
      gatewayOnline: dataset.whatsappGatewayOnline,
    });
  }

  broadcastEvent(buildingId, 'ticket:updated', { ticketId: id });
  res.json({
    id,
    reference: ticketRow.reference,
    assignedProviderId: provider.id,
    assignedProviderName: provider.name,
    providerToken,
    promisedDateIso,
    promisedDateLabel,
    status: 'mandate',
  });
});

app.patch('/api/tickets/:id/complete', (req, res) => {
  const session = requireSession(req, res, ['gardien', 'prestataire', 'syndic']);
  if (!session) return;
  const { id } = req.params;
  const { report } = req.body as { report?: string };

  const ticketRow = getSqlite().prepare(`SELECT * FROM tickets WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!ticketRow) {
    res.status(404).json({ error: 'Ticket introuvable.' });
    return;
  }
  const buildingId = String(ticketRow.building_id);
  const now = new Date();
  const dateLabel = now.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  const finalReport = (report || '').trim() || 'Intervention confirmée sur place.';

  withTransaction((tx) => {
    tx.prepare(
      `UPDATE tickets SET status = 'termine', provider_report = ?, promised_date_label = ?, completed_at = ?, updated_at = ?, due_on_time = 1 WHERE id = ?`
    ).run(finalReport, `Terminé le ${dateLabel}`, now.toISOString(), now.toISOString(), id);

    appendAuditSql(
      tx,
      buildingId,
      session.name,
      session.role,
      'INTERVENTION_CLOTUREE',
      'Ticket',
      String(ticketRow.reference),
      `Clôture ${ticketRow.reference} : "${finalReport}".`
    );

    const notif = createNotificationSql(tx, {
      buildingId,
      targetRoles: ['syndic', 'conseil_syndical', 'coproprietaire', 'locataire'],
      targetLotId: ticketRow.lot_id ? String(ticketRow.lot_id) : undefined,
      titleFr: `Ticket ${ticketRow.reference} clôturé`,
      titleAr: `تم إغلاق التبليغ ${ticketRow.reference}`,
      bodyFr: finalReport,
      bodyAr: finalReport,
      category: 'ticket',
    });
    broadcastEvent(buildingId, 'notification:new', notif);
  });

  broadcastEvent(buildingId, 'ticket:updated', { ticketId: id });
  res.json({ ok: true, id });
});

// =========================================================================
// Expenses (Real uploaded invoiceFileUrl, NO static hardcoded fallback)
// =========================================================================
app.post('/api/expenses', (req, res) => {
  const session = requireSession(req, res, ['syndic']);
  if (!session) return;
  const buildingId = getEffectiveBuildingId(req, session);
  const {
    label,
    vendor,
    category,
    repartitionKey,
    amountDh,
    budgetedDh,
    hasInvoice,
    invoiceUrl,
    invoiceNumber,
    reversesExpenseId,
  } = req.body as {
    label?: string;
    vendor?: string;
    category?: string;
    repartitionKey?: RepartitionKey;
    amountDh?: number;
    budgetedDh?: number;
    hasInvoice?: boolean;
    invoiceUrl?: string;
    invoiceNumber?: string;
    reversesExpenseId?: string;
  };

  if (!label || !vendor || typeof amountDh !== 'number' || Number.isNaN(amountDh)) {
    res.status(400).json({ error: 'Libellé, fournisseur et montant sont requis.' });
    return;
  }

  const dataset = loadBuildingDataset(buildingId);
  const nextNum = 41 + dataset.expenses.length;
  const reference = `DEP-2026-0${nextNum}`;
  const now = new Date().toISOString();
  const realInvoiceAttached = Boolean(hasInvoice && invoiceUrl);
  const expense: ExpenseEntry = {
    id: `exp-${Date.now()}`,
    buildingId,
    reference,
    date: now.slice(0, 10),
    label: label.trim(),
    vendor: vendor.trim(),
    category: category || 'Entretien',
    repartitionKey: repartitionKey || 'general',
    amountDh,
    budgetedDh: typeof budgetedDh === 'number' ? budgetedDh : Math.abs(amountDh),
    hasInvoice: Boolean(hasInvoice),
    invoiceUrl: realInvoiceAttached ? invoiceUrl : undefined,
    invoiceNumber: hasInvoice ? invoiceNumber || `FAC-${nextNum}` : undefined,
    isReversal: Boolean(reversesExpenseId),
    reversesExpenseId,
    createdBy: session.name,
    createdAt: now,
  };

  withTransaction((tx) => {
    tx.prepare(
      `INSERT INTO expenses (id, building_id, reference, date, label, vendor, category, repartition_key, amount_dh, budgeted_dh, has_invoice, invoice_url, invoice_number, is_reversal, reverses_expense_id, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      expense.id,
      buildingId,
      expense.reference,
      expense.date,
      expense.label,
      expense.vendor,
      expense.category,
      expense.repartitionKey,
      expense.amountDh,
      expense.budgetedDh,
      expense.hasInvoice ? 1 : 0,
      expense.invoiceUrl || null,
      expense.invoiceNumber || null,
      expense.isReversal ? 1 : 0,
      expense.reversesExpenseId || null,
      expense.createdBy,
      expense.createdAt
    );

    appendAuditSql(
      tx,
      buildingId,
      expense.createdBy,
      'syndic',
      expense.isReversal ? 'EXTOURNE_ECRITURE' : expense.hasInvoice ? 'DEPENSE_ENREGISTREE' : 'DEPENSE_SANS_PIECE',
      'Expense',
      expense.reference,
      `${expense.isReversal ? 'Extourne' : 'Dépense'} ${expense.amountDh} DH (${expense.vendor}) · Clé ${expense.repartitionKey} · ${expense.hasInvoice ? 'Facture jointe' : 'SANS pièce justificative'}.`
    );
  });

  broadcastEvent(buildingId, 'budget:updated', { expenseId: expense.id });
  res.status(201).json(expense);
});

// =========================================================================
// Payments, CMI Gateway Checkout/Callback & Bank Transfer Reconciliation
// =========================================================================
function applyPaymentToAppels(tx: ReturnType<typeof getSqlite>, lotId: string, amountDh: number) {
  let remaining = amountDh;
  const openAppels = tx
    .prepare(`SELECT * FROM appels_de_fonds WHERE lot_id = ? AND status != 'paye' ORDER BY year ASC, quarter ASC`)
    .all(lotId) as Array<Record<string, unknown>>;

  for (const appRow of openAppels) {
    if (remaining <= 0) break;
    const due = roundMoney(Number(appRow.amount_dh) - Number(appRow.paid_dh));
    const apply = Math.min(remaining, due);
    if (apply > 0) {
      const nextPaid = roundMoney(Number(appRow.paid_dh) + apply);
      const nextStatus = nextPaid >= Number(appRow.amount_dh) ? 'paye' : 'partiel';
      tx.prepare(`UPDATE appels_de_fonds SET paid_dh = ?, status = ? WHERE id = ?`).run(
        nextPaid,
        nextStatus,
        String(appRow.id)
      );
      remaining = roundMoney(remaining - apply);
    }
  }
}

// Syndic cash / check / immediate validated entry
app.post('/api/payments', (req, res) => {
  const session = requireSession(req, res, ['syndic']);
  if (!session) return;
  const buildingId = getEffectiveBuildingId(req, session);
  const { lotId, amountDh, method, referenceNote } = req.body as {
    lotId?: string;
    amountDh?: number;
    method?: PaymentMethod;
    referenceNote?: string;
  };

  const dataset = loadBuildingDataset(buildingId);
  const lot = dataset.lots.find((l) => l.id === lotId);
  if (!lot) {
    res.status(400).json({ error: 'Lot introuvable.' });
    return;
  }
  if (typeof amountDh !== 'number' || amountDh <= 0) {
    res.status(400).json({ error: 'Le montant doit être supérieur à 0 DH.' });
    return;
  }

  const now = new Date();
  const receiptNumber = `REC-2026-0${11 + dataset.payments.length}`;
  const chosenMethod: PaymentMethod = method || 'Espèces';
  const payment: PaymentEntry = {
    id: `pay-${Date.now()}`,
    buildingId,
    receiptNumber,
    lotId: lot.id,
    date: now.toISOString().slice(0, 10),
    recordedAt: now.toISOString(),
    amountDh,
    method: chosenMethod,
    status: 'valide',
    referenceNote: (referenceNote || '').trim() || `Règlement ${chosenMethod} lot ${lot.numero}`,
    recordedBy: session.name,
    hoursToRecord: 1,
    reconciledBy: session.name,
    reconciledAt: now.toISOString(),
  };

  withTransaction((tx) => {
    tx.prepare(
      `INSERT INTO payments (id, building_id, receipt_number, lot_id, date, recorded_at, amount_dh, method, status, reference_note, recorded_by, hours_to_record, reconciled_by, reconciled_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'valide', ?, ?, ?, ?, ?)`
    ).run(
      payment.id,
      buildingId,
      payment.receiptNumber,
      payment.lotId,
      payment.date,
      payment.recordedAt,
      payment.amountDh,
      payment.method,
      payment.referenceNote,
      payment.recordedBy,
      payment.hoursToRecord,
      payment.reconciledBy || null,
      payment.reconciledAt || null
    );
    applyPaymentToAppels(tx, lot.id, payment.amountDh);

    appendAuditSql(
      tx,
      buildingId,
      payment.recordedBy,
      'syndic',
      'ENCAISSEMENT_ENREGISTRE',
      'Payment',
      payment.receiptNumber,
      `Encaissement ${payment.amountDh} DH (${payment.method}) crédité au lot ${lot.numero} — Reçu ${payment.receiptNumber}.`
    );

    const notif = createNotificationSql(tx, {
      buildingId,
      targetRoles: ['syndic', 'conseil_syndical', 'coproprietaire'],
      targetLotId: lot.id,
      titleFr: `Quittance ${payment.receiptNumber} (${payment.amountDh} DH)`,
      titleAr: `إيصال الأداء ${payment.receiptNumber} (${payment.amountDh} درهم)`,
      bodyFr: `Lot ${lot.numero} crédité (${payment.method}). PDF prêt au téléchargement.`,
      bodyAr: `تم تسجيل الدفعة للشقة ${lot.numero} ويمكن تحميل الإيصال PDF.`,
      category: 'payment',
    });
    broadcastEvent(buildingId, 'notification:new', notif);
  });

  broadcastEvent(buildingId, 'payment:updated', payment);
  res.status(201).json(payment);
});

// CMI Step 1: Initiate pending CMI payment session with HMAC signature
app.post('/api/payments/cmi-initiate', (req, res) => {
  const session = requireSession(req, res, ['coproprietaire', 'syndic']);
  if (!session) return;
  const buildingId = getEffectiveBuildingId(req, session);
  const sub = getTenantSubscription(buildingId);
  if (sub && sub.featureFlags.cmi_online_payments === false) {
    res.status(403).json({
      error: 'Paiement en ligne CMI désactivé pour cette résidence par le Super-Admin.',
    });
    return;
  }
  const { lotId, amountDh } = req.body as { lotId?: string; amountDh?: number };

  const targetLotId = session.role === 'coproprietaire' ? session.lotId || lotId : lotId;
  const dataset = loadBuildingDataset(buildingId);
  const lot = dataset.lots.find((l) => l.id === targetLotId);
  if (!lot) {
    res.status(400).json({ error: 'Lot introuvable.' });
    return;
  }
  if (typeof amountDh !== 'number' || amountDh <= 0) {
    res.status(400).json({ error: 'Montant invalide.' });
    return;
  }

  const now = new Date();
  const cmiTransactionId = `CMI-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const receiptNumber = `REC-2026-0${11 + dataset.payments.length}`;
  const paymentId = `pay-${Date.now()}`;

  const cmiSecret = process.env.CMI_SECRET_KEY || SESSION_SECRET;
  const merchantId = process.env.CMI_MERCHANT_ID || 'DARKOUM_SANDBOX_CMI';
  const hmacToken = crypto
    .createHmac('sha256', cmiSecret)
    .update(`${merchantId}|${cmiTransactionId}|${amountDh}|${lot.id}`)
    .digest('hex');

  const pendingPayment: PaymentEntry = {
    id: paymentId,
    buildingId,
    receiptNumber,
    lotId: lot.id,
    date: now.toISOString().slice(0, 10),
    recordedAt: now.toISOString(),
    amountDh,
    method: 'CMI en ligne',
    status: 'en_attente_cmi',
    referenceNote: `Transaction CMI ${cmiTransactionId} (en attente confirmation)`,
    recordedBy: session.name,
    hoursToRecord: 0.1,
    cmiTransactionId,
  };

  withTransaction((tx) => {
    tx.prepare(
      `INSERT INTO payments (id, building_id, receipt_number, lot_id, date, recorded_at, amount_dh, method, status, reference_note, recorded_by, hours_to_record, cmi_transaction_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'CMI en ligne', 'en_attente_cmi', ?, ?, 0.1, ?)`
    ).run(
      pendingPayment.id,
      buildingId,
      pendingPayment.receiptNumber,
      pendingPayment.lotId,
      pendingPayment.date,
      pendingPayment.recordedAt,
      pendingPayment.amountDh,
      pendingPayment.referenceNote,
      pendingPayment.recordedBy,
      cmiTransactionId
    );
  });

  res.status(201).json({
    payment: pendingPayment,
    checkoutMode: isCmiConfigured() ? 'cmi_live' : 'cmi_sandbox',
    gatewayUrl: process.env.CMI_GATEWAY_URL || undefined,
    merchantId,
    cmiTransactionId,
    hmacToken,
  });
});

// CMI Step 2: Signed CMI Callback verification -> credits lot only after HMAC verification
app.post('/api/payments/cmi-callback', (req, res) => {
  const { paymentId, cmiTransactionId, hmacToken, status } = req.body as {
    paymentId?: string;
    cmiTransactionId?: string;
    hmacToken?: string;
    status?: 'ProcReturnCode=00' | 'FAILED';
  };
  const sql = getSqlite();
  const row = sql.prepare(`SELECT * FROM payments WHERE id = ? AND cmi_transaction_id = ?`).get(
    paymentId || '',
    cmiTransactionId || ''
  ) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Transaction CMI introuvable.' });
    return;
  }

  const cmiSecret = process.env.CMI_SECRET_KEY || SESSION_SECRET;
  const merchantId = process.env.CMI_MERCHANT_ID || 'DARKOUM_SANDBOX_CMI';
  const expectedHmac = crypto
    .createHmac('sha256', cmiSecret)
    .update(`${merchantId}|${cmiTransactionId}|${Number(row.amount_dh)}|${String(row.lot_id)}`)
    .digest('hex');

  const sigBuf = Buffer.from(hmacToken || '');
  const expBuf = Buffer.from(expectedHmac);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    res.status(403).json({ error: 'Signature HMAC CMI invalide.' });
    return;
  }

  const buildingId = String(row.building_id);
  const now = new Date().toISOString();
  const approved = status !== 'FAILED';

  withTransaction((tx) => {
    tx.prepare(
      `UPDATE payments SET status = ?, reference_note = ?, reconciled_by = 'Passerelle CMI', reconciled_at = ? WHERE id = ?`
    ).run(
      approved ? 'valide' : 'rejete',
      approved
        ? `Paiement CMI confirmé #${cmiTransactionId}`
        : `Paiement CMI refusé #${cmiTransactionId}`,
      now,
      String(row.id)
    );

    if (approved) {
      applyPaymentToAppels(tx, String(row.lot_id), Number(row.amount_dh));
      appendAuditSql(
        tx,
        buildingId,
        'Passerelle CMI',
        'coproprietaire',
        'PAIEMENT_CMI_CONFIRME',
        'Payment',
        String(row.receipt_number),
        `Paiement CMI ${row.amount_dh} DH vérifié (#${cmiTransactionId}) — Quittance ${row.receipt_number}.`
      );
      const notif = createNotificationSql(tx, {
        buildingId,
        targetRoles: ['syndic', 'conseil_syndical', 'coproprietaire'],
        targetLotId: String(row.lot_id),
        titleFr: `Paiement CMI confirmé (${row.amount_dh} DH)`,
        titleAr: `تأكيد الأداء الإلكتروني CMI (${row.amount_dh} درهم)`,
        bodyFr: `Quittance ${row.receipt_number} générée et créditée au lot.`,
        bodyAr: `تم إصدار الإيصال ${row.receipt_number} وتحديث الرصيد.`,
        category: 'payment',
      });
      broadcastEvent(buildingId, 'notification:new', notif);
    }
  });

  broadcastEvent(buildingId, 'payment:updated', { id: row.id, status: approved ? 'valide' : 'rejete' });
  const updated = loadBuildingDataset(buildingId).payments.find((p) => p.id === String(row.id));
  res.json({ ok: approved, payment: updated });
});

// Resident Bank Transfer declaration (waits for Syndic reconciliation)
app.post('/api/payments/bank-transfer', (req, res) => {
  const session = requireSession(req, res, ['coproprietaire', 'syndic']);
  if (!session) return;
  const buildingId = getEffectiveBuildingId(req, session);
  const { lotId, amountDh, referenceNote, proofFileUrl } = req.body as {
    lotId?: string;
    amountDh?: number;
    referenceNote?: string;
    proofFileUrl?: string;
  };
  const targetLotId = session.role === 'coproprietaire' ? session.lotId || lotId : lotId;
  const dataset = loadBuildingDataset(buildingId);
  const lot = dataset.lots.find((l) => l.id === targetLotId);
  if (!lot || typeof amountDh !== 'number' || amountDh <= 0) {
    res.status(400).json({ error: 'Lot et montant valides requis.' });
    return;
  }

  const now = new Date();
  const receiptNumber = `VIR-2026-0${11 + dataset.payments.length}`;
  const payment: PaymentEntry = {
    id: `pay-vir-${Date.now()}`,
    buildingId,
    receiptNumber,
    lotId: lot.id,
    date: now.toISOString().slice(0, 10),
    recordedAt: now.toISOString(),
    amountDh,
    method: 'Virement',
    status: 'en_attente_rapprochement',
    referenceNote: (referenceNote || '').trim() || `Virement déclaré par lot ${lot.numero}`,
    recordedBy: session.name,
    hoursToRecord: 0,
    proofFileUrl,
  };

  withTransaction((tx) => {
    tx.prepare(
      `INSERT INTO payments (id, building_id, receipt_number, lot_id, date, recorded_at, amount_dh, method, status, reference_note, recorded_by, hours_to_record, proof_file_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Virement', 'en_attente_rapprochement', ?, ?, 0, ?)`
    ).run(
      payment.id,
      buildingId,
      payment.receiptNumber,
      payment.lotId,
      payment.date,
      payment.recordedAt,
      payment.amountDh,
      payment.referenceNote,
      payment.recordedBy,
      payment.proofFileUrl || null
    );
    const notif = createNotificationSql(tx, {
      buildingId,
      targetRoles: ['syndic', 'conseil_syndical'],
      titleFr: `Virement déclaré à rapprocher · Lot ${lot.numero}`,
      titleAr: `تصريح بتحويل بنكي قيد المطابقة · الشقة ${lot.numero}`,
      bodyFr: `${payment.amountDh} DH (${payment.referenceNote}). Pointage bancaire requis.`,
      bodyAr: `مبلغ ${payment.amountDh} درهم بانتظار تأكيد السانديك.`,
      category: 'payment',
    });
    broadcastEvent(buildingId, 'notification:new', notif);
  });

  broadcastEvent(buildingId, 'payment:updated', payment);
  res.status(201).json(payment);
});

// Syndic reconciles pending bank transfer
app.patch('/api/payments/:id/reconcile', (req, res) => {
  const session = requireSession(req, res, ['syndic']);
  if (!session) return;
  const { decision } = req.body as { decision?: 'valide' | 'rejete' };
  if (decision !== 'valide' && decision !== 'rejete') {
    res.status(400).json({ error: 'Décision invalide.' });
    return;
  }
  const sql = getSqlite();
  const row = sql.prepare(`SELECT * FROM payments WHERE id = ?`).get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Encaissement introuvable.' });
    return;
  }
  const buildingId = String(row.building_id);
  const now = new Date().toISOString();

  withTransaction((tx) => {
    tx.prepare(`UPDATE payments SET status = ?, reconciled_by = ?, reconciled_at = ?, hours_to_record = 2 WHERE id = ?`).run(
      decision,
      session.name,
      now,
      req.params.id
    );
    if (decision === 'valide') {
      applyPaymentToAppels(tx, String(row.lot_id), Number(row.amount_dh));
    }
    appendAuditSql(
      tx,
      buildingId,
      session.name,
      'syndic',
      decision === 'valide' ? 'VIREMENT_RAPPROCHE' : 'VIREMENT_REJETE',
      'Payment',
      String(row.receipt_number),
      `Virement ${row.receipt_number} (${row.amount_dh} DH) ${decision === 'valide' ? 'rapproché et validé' : 'rejeté'} sur relevé bancaire.`
    );
  });

  broadcastEvent(buildingId, 'payment:updated', { id: req.params.id, status: decision });
  res.json({ ok: true, status: decision });
});

// =========================================================================
// Water SRM Readings
// =========================================================================
app.post('/api/water-readings', (req, res) => {
  const session = requireSession(req, res, ['syndic', 'gardien']);
  if (!session) return;
  const buildingId = getEffectiveBuildingId(req, session);
  const { month, consumptionM3, amountDh } = req.body as {
    month?: string;
    consumptionM3?: number;
    amountDh?: number;
  };
  if (!month || typeof consumptionM3 !== 'number' || consumptionM3 <= 0) {
    res.status(400).json({ error: 'Mois et consommation en m³ requis.' });
    return;
  }

  const dataset = loadBuildingDataset(buildingId);
  const prev = dataset.waterReadings[dataset.waterReadings.length - 1];
  const prevIndex = prev ? prev.indexM3 : 12400;
  const computedDh = typeof amountDh === 'number' && amountDh > 0 ? amountDh : Math.round(consumptionM3 * 9.03);

  const [y, m] = month.split('-');
  const monthNames = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];
  const monthLabel = m && y ? `${monthNames[Number(m) - 1] || m} ${y.slice(2)}` : month;

  const reading: WaterReading = {
    id: `srm-${Date.now()}`,
    buildingId,
    month,
    monthLabel,
    indexM3: prevIndex + consumptionM3,
    consumptionM3,
    amountDh: computedDh,
    source: 'SRM Casablanca-Settat (manuel)',
    recordedBy: session.name,
    recordedAt: new Date().toISOString().slice(0, 10),
  };

  withTransaction((tx) => {
    tx.prepare(
      `INSERT INTO water_readings (id, building_id, month, month_label, index_m3, consumption_m3, amount_dh, source, recorded_by, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(building_id, month) DO UPDATE SET month_label=excluded.month_label, index_m3=excluded.index_m3, consumption_m3=excluded.consumption_m3, amount_dh=excluded.amount_dh, recorded_by=excluded.recorded_by, recorded_at=excluded.recorded_at`
    ).run(
      reading.id,
      buildingId,
      reading.month,
      reading.monthLabel,
      reading.indexM3,
      reading.consumptionM3,
      reading.amountDh,
      reading.source,
      reading.recordedBy,
      reading.recordedAt
    );

    appendAuditSql(
      tx,
      buildingId,
      reading.recordedBy,
      session.role,
      'RELEVE_SRM_SAISI',
      'WaterReading',
      reading.month,
      `Relevé SRM ${reading.monthLabel} : ${reading.consumptionM3} m³ (${reading.amountDh} DH).`
    );

    const notif = createNotificationSql(tx, {
      buildingId,
      targetRoles: ['syndic', 'conseil_syndical', 'gardien', 'coproprietaire'],
      titleFr: `Relevé SRM ${reading.monthLabel} saisi (${reading.consumptionM3} m³)`,
      titleAr: `تسجيل قراءة عداد الماء ${reading.monthLabel} (${reading.consumptionM3} م³)`,
      bodyFr: `Facture ${reading.amountDh} DH enregistrée par ${reading.recordedBy}.`,
      bodyAr: `تم تسجيل فاتورة ${reading.amountDh} درهم.`,
      category: 'water',
    });
    broadcastEvent(buildingId, 'notification:new', notif);
  });

  broadcastEvent(buildingId, 'water:updated', reading);
  res.status(201).json(reading);
});

// =========================================================================
// WhatsApp Gateway, Cloud API Webhook & Conversion
// =========================================================================
app.post('/api/whatsapp/toggle', (req, res) => {
  const session = requireSession(req, res, ['syndic']);
  if (!session) return;
  const buildingId = getEffectiveBuildingId(req, session);
  const dataset = loadBuildingDataset(buildingId);
  const nextVal = !dataset.whatsappGatewayOnline;
  getSqlite()
    .prepare(`UPDATE buildings SET whatsapp_gateway_online = ? WHERE id = ?`)
    .run(nextVal ? 1 : 0, buildingId);
  broadcastEvent(buildingId, 'whatsapp:updated', { whatsappGatewayOnline: nextVal });
  res.json({ whatsappGatewayOnline: nextVal });
});

app.post('/api/whatsapp/ingest', async (req, res) => {
  const session = requireSession(req, res, ['syndic', 'gardien', 'coproprietaire']);
  if (!session) return;
  const buildingId = getEffectiveBuildingId(req, session);
  const { phone, senderLabel, lotId, language, body, direction } = req.body as {
    phone?: string;
    senderLabel?: string;
    lotId?: string;
    language?: 'fr' | 'darija';
    body?: string;
    direction?: 'inbound' | 'outbound';
  };
  if (!body || !body.trim()) {
    res.status(400).json({ error: 'Message vide.' });
    return;
  }

  const dataset = loadBuildingDataset(buildingId);
  if (direction === 'outbound') {
    const sub = getTenantSubscription(buildingId);
    if (sub && sub.featureFlags.whatsapp_darija_reminders === false) {
      res.status(403).json({
        error: 'Relances WhatsApp Darija désactivées pour cette résidence par le Super-Admin.',
      });
      return;
    }
    const out = await dispatchWhatsAppOutbound({
      buildingId,
      phone: phone || '+212661223302',
      senderLabel: senderLabel || 'Darkoum · Syndic',
      lotId,
      language: language || 'darija',
      body: body.trim(),
      gatewayOnline: dataset.whatsappGatewayOnline,
    });
    res.status(201).json(out);
    return;
  }

  const id = `wa-${Date.now()}`;
  const timestamp = new Date().toISOString();
  getSqlite()
    .prepare(
      `INSERT INTO whatsapp_messages (id, building_id, direction, phone, sender_label, lot_id, language, body, timestamp, provider_mode, delivery_status)
       VALUES (?, ?, 'inbound', ?, ?, ?, ?, ?, ?, 'interne_darkoum', 'reçu')`
    )
    .run(
      id,
      buildingId,
      phone || '+212661223302',
      senderLabel || session.name,
      lotId || null,
      language || 'darija',
      body.trim(),
      timestamp
    );

  broadcastEvent(buildingId, 'whatsapp:updated', { id });
  res.status(201).json({ id, body: body.trim(), timestamp });
});

app.post('/api/whatsapp/:id/convert', (req, res) => {
  const session = requireSession(req, res, ['syndic']);
  if (!session) return;
  const sql = getSqlite();
  const msg = sql.prepare(`SELECT * FROM whatsapp_messages WHERE id = ?`).get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!msg) {
    res.status(404).json({ error: 'Message introuvable.' });
    return;
  }
  const buildingId = String(msg.building_id);
  const dataset = loadBuildingDataset(buildingId);
  const lot = msg.lot_id ? dataset.lots.find((l) => l.id === String(msg.lot_id)) : undefined;
  const locationLabel = lot ? `Lot ${lot.numero} (${lot.etage})` : 'Parties communes';
  const inferred = inferTicketMetadataFallback(String(msg.body), locationLabel);
  const nextNum = 101 + dataset.tickets.length;
  const now = new Date().toISOString();

  const ticket: Ticket = {
    id: `tk-${nextNum}-${Date.now()}`,
    reference: `TK-${nextNum}`,
    buildingId,
    lotId: lot?.id,
    locationLabel,
    floorIndex: lot?.floorIndex ?? 0,
    reporterName: String(msg.sender_label),
    reporterRole: 'coproprietaire',
    description: `[Via WhatsApp ${String(msg.language).toUpperCase()}] ${msg.body}`,
    category: inferred.category,
    trade: inferred.trade,
    urgency: inferred.urgency,
    diagnosisSource: 'regle_auto',
    diagnosisConfidence: 0.85,
    status: 'nouveau',
    promisedDateLabel: inferred.promisedDateLabel,
    promisedDateIso: inferred.promisedDateIso,
    humanValidatedDelay: false,
    notifiedChannels: ['app', 'whatsapp_darija'],
    createdAt: now,
    updatedAt: now,
    dueOnTime: true,
  };

  withTransaction((tx) => {
    tx.prepare(
      `INSERT INTO tickets (id, reference, building_id, lot_id, location_label, floor_index, reporter_name, reporter_role, description, category, trade, urgency, diagnosis_source, diagnosis_confidence, status, promised_date_label, promised_date_iso, human_validated_delay, notified_channels_json, created_at, updated_at, due_on_time)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 1)`
    ).run(
      ticket.id,
      ticket.reference,
      buildingId,
      ticket.lotId || null,
      ticket.locationLabel,
      ticket.floorIndex,
      ticket.reporterName,
      ticket.reporterRole,
      ticket.description,
      ticket.category,
      ticket.trade,
      ticket.urgency,
      ticket.diagnosisSource,
      ticket.diagnosisConfidence,
      ticket.status,
      ticket.promisedDateLabel,
      ticket.promisedDateIso,
      JSON.stringify(ticket.notifiedChannels),
      now,
      now
    );

    tx.prepare(`UPDATE whatsapp_messages SET linked_ticket_id = ? WHERE id = ?`).run(ticket.id, String(msg.id));
    appendAuditSql(
      tx,
      buildingId,
      session.name,
      'syndic',
      'WHATSAPP_CLASSE_TICKET',
      'Ticket',
      ticket.reference,
      `Message WhatsApp de ${msg.sender_label} classé en ticket ${ticket.reference}.`
    );
  });

  broadcastEvent(buildingId, 'ticket:created', ticket);
  broadcastEvent(buildingId, 'whatsapp:updated', { id: msg.id });
  res.status(201).json(ticket);
});

// Meta WhatsApp Business Cloud API Webhook Verification & Status/Inbound Receiver
app.get('/api/webhooks/whatsapp', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  const expected = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  if (mode === 'subscribe' && expected && token === expected) {
    res.status(200).send(String(challenge || ''));
    return;
  }
  res.status(403).send('Forbidden');
});

app.post('/api/webhooks/whatsapp', (req, res) => {
  const payload = req.body as {
    entry?: Array<{
      changes?: Array<{
        value?: {
          statuses?: Array<{ id: string; status: 'sent' | 'delivered' | 'read' | 'failed' }>;
          messages?: Array<{ from: string; text?: { body?: string }; id?: string }>;
        };
      }>;
    }>;
  };
  const sql = getSqlite();

  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      const value = change.value;
      if (!value) continue;
      for (const st of value.statuses || []) {
        const mapped =
          st.status === 'delivered'
            ? 'livré'
            : st.status === 'read'
              ? 'lu'
              : st.status === 'failed'
                ? 'echec'
                : 'envoyé';
        sql.prepare(`UPDATE whatsapp_messages SET delivery_status = ? WHERE wa_message_id = ?`).run(mapped, st.id);
      }
      for (const inbound of value.messages || []) {
        if (!inbound.text?.body) continue;
        const phone = `+${inbound.from.replace(/[^0-9]/g, '')}`;
        const lot = sql
          .prepare(`SELECT * FROM lots WHERE REPLACE(owner_phone, ' ', '') = ? OR REPLACE(tenant_phone, ' ', '') = ? LIMIT 1`)
          .get(phone, phone) as Record<string, unknown> | undefined;
        const buildingId = lot?.building_id ? String(lot.building_id) : 'res-yasmin';
        sql.prepare(
          `INSERT INTO whatsapp_messages (id, building_id, direction, phone, sender_label, lot_id, language, body, timestamp, wa_message_id, provider_mode, delivery_status)
           VALUES (?, ?, 'inbound', ?, ?, ?, 'darija', ?, ?, ?, 'meta_cloud_api', 'reçu')`
        ).run(
          `wa-wh-${Date.now()}`,
          buildingId,
          phone,
          lot ? `${lot.owner_name} (${lot.numero})` : phone,
          lot ? String(lot.id) : null,
          inbound.text.body,
          new Date().toISOString(),
          inbound.id || null
        );
        broadcastEvent(buildingId, 'whatsapp:updated', { from: phone });
      }
    }
  }
  res.sendStatus(200);
});

// =========================================================================
// AG Configuration, Lot-Anchored Vote Intents, Reservations, Audit, CSV
// =========================================================================
app.patch('/api/ag/config', (req, res) => {
  const session = requireSession(req, res, ['syndic']);
  if (!session) return;
  const buildingId = getEffectiveBuildingId(req, session);
  const dataset = loadBuildingDataset(buildingId);
  const nextCfg: AgConfig = { ...dataset.agConfig, ...(req.body as Partial<AgConfig>) };

  withTransaction((tx) => {
    tx.prepare(`UPDATE ag_configs SET config_json = ? WHERE building_id = ?`).run(
      JSON.stringify(nextCfg),
      buildingId
    );
    appendAuditSql(
      tx,
      buildingId,
      session.name,
      'syndic',
      'AG_PARAMETRES_MODIFIES',
      'AgConfig',
      buildingId,
      `Paramètres AG mis à jour : majorité syndic=${nextCfg.syndicElectionMajority}, fonds travaux=${nextCfg.worksFundRatePct}%, procuration notariée=${nextCfg.requireNotarialProxy ? 'oui' : 'non'}.`
    );
  });

  res.json(nextCfg);
});

app.post('/api/ag/resolutions/:id/intent', (req, res) => {
  const session = requireSession(req, res, ['syndic', 'coproprietaire', 'conseil_syndical']);
  if (!session) return;
  const row = getSqlite().prepare(`SELECT * FROM ag_resolutions WHERE id = ?`).get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Résolution introuvable.' });
    return;
  }
  const buildingId = String(row.building_id);
  const { lotId, choice, proxyType, proxyReference } = req.body as {
    lotId?: string;
    choice?: 'pour' | 'contre' | 'abstention';
    proxyType?: 'direct' | 'procuration_notariee' | 'procuration_adoul';
    proxyReference?: string;
  };
  const dataset = loadBuildingDataset(buildingId);
  const targetLotId = session.role === 'coproprietaire' ? session.lotId || lotId : lotId;
  const lot = dataset.lots.find((l) => l.id === targetLotId);
  if (!lot || !choice) {
    res.status(400).json({ error: 'Lot et choix de vote requis.' });
    return;
  }

  const intents = JSON.parse(String(row.intents_json || '[]')) as Array<{
    lotId: string;
    lotNumero: string;
    tantiemesGeneral: number;
    choice: 'pour' | 'contre' | 'abstention';
    proxyType: 'direct' | 'procuration_notariee' | 'procuration_adoul';
    proxyReference?: string;
    updatedAt: string;
  }>;

  const intent = {
    lotId: lot.id,
    lotNumero: lot.numero,
    tantiemesGeneral: lot.tantiemes.general,
    choice,
    proxyType: proxyType || 'direct',
    proxyReference: proxyReference?.trim() || undefined,
    updatedAt: new Date().toISOString().slice(0, 10),
  };

  const idx = intents.findIndex((i) => i.lotId === lot.id);
  if (idx >= 0) intents[idx] = intent;
  else intents.push(intent);

  withTransaction((tx) => {
    tx.prepare(`UPDATE ag_resolutions SET intents_json = ? WHERE id = ?`).run(
      JSON.stringify(intents),
      req.params.id
    );
    appendAuditSql(
      tx,
      buildingId,
      session.name,
      session.role,
      'INTENTION_VOTE_LOT',
      'AgResolution',
      req.params.id,
      `Intention de vote "${choice}" enregistrée pour le lot ${lot.numero} (${lot.tantiemes.general} tantièmes, ${intent.proxyType}).`
    );
  });

  res.json({ id: req.params.id, intents });
});

app.post('/api/reservations', (req, res) => {
  const session = requireSession(req, res, ['locataire', 'coproprietaire', 'syndic', 'conseil_syndical']);
  if (!session) return;
  const buildingId = getEffectiveBuildingId(req, session);
  const { spaceName, lotId, date, slot } = req.body as {
    spaceName?: string;
    lotId?: string;
    date?: string;
    slot?: string;
  };
  if (!spaceName || !date || !slot) {
    res.status(400).json({ error: 'Espace, date et créneau requis.' });
    return;
  }
  const rsv: Reservation = {
    id: `rsv-${Date.now()}`,
    buildingId,
    spaceName,
    lotId: lotId || session.lotId || 'lot-a4',
    residentName: session.name,
    date,
    slot,
    status: 'Confirmée',
    createdAt: new Date().toISOString(),
  };

  getSqlite()
    .prepare(
      `INSERT INTO reservations (id, building_id, space_name, lot_id, resident_name, date, slot, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(rsv.id, buildingId, rsv.spaceName, rsv.lotId, rsv.residentName, rsv.date, rsv.slot, rsv.status, rsv.createdAt);

  res.status(201).json(rsv);
});

app.get('/api/audit/verify', (req, res) => {
  const buildingId = getEffectiveBuildingId(req);
  const dataset = loadBuildingDataset(buildingId);
  res.json(verifyAuditChain(dataset.auditLog));
});

app.get('/api/export/expenses.csv', (req, res) => {
  const buildingId = getEffectiveBuildingId(req);
  const dataset = loadBuildingDataset(buildingId);
  const header = ['Référence', 'Date', 'Libellé', 'Fournisseur', 'Clé', 'Montant_DH', 'Budget_DH', 'Facture_Jointe', 'Extourne'].join(';');
  const rows = dataset.expenses.map((e) =>
    [
      csvCell(e.reference),
      csvCell(e.date),
      csvCell(e.label),
      csvCell(e.vendor),
      csvCell(e.repartitionKey),
      csvCell(e.amountDh),
      csvCell(e.budgetedDh),
      csvCell(e.hasInvoice ? 'Oui' : 'Non'),
      csvCell(e.isReversal ? 'Oui' : 'Non'),
    ].join(';')
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="darkoum-depenses-2026.csv"');
  res.send(`\uFEFF${[header, ...rows].join('\n')}`);
});

app.get('/api/export/audit.csv', (req, res) => {
  const buildingId = getEffectiveBuildingId(req);
  const dataset = loadBuildingDataset(buildingId);
  const header = ['Séquence', 'Horodatage', 'Acteur', 'Rôle', 'Action', 'Entité', 'Résumé', 'Hash_SHA256'].join(';');
  const rows = dataset.auditLog.map((a) =>
    [
      csvCell(a.sequence),
      csvCell(a.timestamp),
      csvCell(a.actorName),
      csvCell(a.actorRole),
      csvCell(a.actionType),
      csvCell(a.entityId),
      csvCell(a.summary),
      csvCell(a.immutableHash),
    ].join(';')
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="darkoum-journal-audit.csv"');
  res.send(`\uFEFF${[header, ...rows].join('\n')}`);
});

app.post('/api/reset-demo', (req, res) => {
  if (!DEMO_SANDBOX_MODE) {
    res.status(403).json({ error: 'Réinitialisation interdite hors mode démonstration.' });
    return;
  }
  resetSqliteDemo();
  res.json({ ok: true });
});

// =========================================================================
// Server Boot (Express + Vite + WebSocket on Single Port 3000)
// =========================================================================
async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const distDir = path.resolve(process.cwd(), 'dist');

  if (process.env.NODE_ENV === 'production' && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const httpServer: http.Server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Darkoum server listening on http://localhost:${PORT}`);
  });

  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
  wss.on('connection', (ws, req) => {
    const reqUrl = new URL(req.url || '/ws', `http://localhost:${PORT}`);
    const buildingId = reqUrl.searchParams.get('buildingId') || 'res-yasmin';
    const roleParam = reqUrl.searchParams.get('role') as UserRole;
    const role: UserRole = VALID_ROLES.includes(roleParam) ? roleParam : 'coproprietaire';
    const meta: WsClientMeta = { ws, buildingId, role };
    wsClients.add(meta);

    ws.send(JSON.stringify({ type: 'ws:connected', buildingId, ts: Date.now() }));

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(raw.toString()) as { buildingId?: string; role?: UserRole };
        if (parsed.buildingId) meta.buildingId = parsed.buildingId;
        if (parsed.role && VALID_ROLES.includes(parsed.role)) meta.role = parsed.role;
      } catch {
        // ignore malformed frames
      }
    });

    ws.on('close', () => {
      wsClients.delete(meta);
    });
  });
}

startServer();
