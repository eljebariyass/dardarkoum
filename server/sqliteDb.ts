import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createSeedDatabase } from './store';
import type {
  AgConfig,
  AgResolution,
  AnnualBudget,
  AppelDeFonds,
  AppNotification,
  AuditEntry,
  BillingInvoice,
  BillingStatus,
  BuildingInfo,
  EquipmentItem,
  ExpenseEntry,
  FeatureFlagsMap,
  GedDocument,
  Lot,
  LotMutation,
  PaymentEntry,
  ProviderQuote,
  Reservation,
  TenantPlan,
  TenantSubscription,
  Ticket,
  UserProfile,
  UserRole,
  WaterReading,
  WhatsAppMessage,
} from '../src/types/darkoum';

export const DEFAULT_FEATURE_FLAGS: FeatureFlagsMap = {
  cmi_online_payments: true,
  whatsapp_darija_reminders: true,
  open_book_live_ledger: true,
  receipt_photo_upload: true,
  automated_appels_gen: true,
  offline_pwa_mode: true,
};

export const PLAN_PRICING_DH: Record<TenantPlan, number> = {
  starter: 290,
  pro: 490,
  multi_residence: 890,
};

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'darkoum.sqlite');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

export interface UploadedFileRecord {
  id: string;
  buildingId?: string;
  originalName: string;
  storedName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  uploadedBy: string;
  createdAt: string;
}

export interface BuildingDataset {
  building: BuildingInfo;
  profiles: UserProfile[];
  lots: Lot[];
  lotMutations: LotMutation[];
  tickets: Ticket[];
  expenses: ExpenseEntry[];
  payments: PaymentEntry[];
  budgets: AnnualBudget[];
  appelsDeFonds: AppelDeFonds[];
  gedDocuments: GedDocument[];
  notifications: AppNotification[];
  waterReadings: WaterReading[];
  equipment: EquipmentItem[];
  whatsappMessages: WhatsAppMessage[];
  whatsappGatewayOnline: boolean;
  agConfig: AgConfig;
  agResolutions: AgResolution[];
  reservations: Reservation[];
  auditLog: AuditEntry[];
  providers: Array<{ id: string; name: string; trade: string; phone: string }>;
}

export function computeEntryHash(prevHash: string, summary: string, timestamp: string): string {
  return crypto
    .createHash('sha256')
    .update(`${prevHash}|${timestamp}|${summary}`)
    .digest('hex')
    .slice(0, 16);
}

export function verifyAuditChain(auditLog: AuditEntry[]): {
  valid: boolean;
  checkedEntries: number;
  latestHash: string;
  brokenAtSequence?: number;
} {
  let prevHash = '0000000000000000';
  for (const entry of auditLog) {
    const expected = computeEntryHash(prevHash, entry.summary, entry.timestamp);
    if (expected !== entry.immutableHash) {
      return {
        valid: false,
        checkedEntries: auditLog.length,
        latestHash: prevHash,
        brokenAtSequence: entry.sequence,
      };
    }
    prevHash = entry.immutableHash;
  }
  return {
    valid: true,
    checkedEntries: auditLog.length,
    latestHash: prevHash,
  };
}

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (derivedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, expectedBuf);
}

let sqliteInstance: DatabaseSync | null = null;

export function getSqlite(): DatabaseSync {
  if (!sqliteInstance) {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    sqliteInstance = new DatabaseSync(DB_FILE);
    sqliteInstance.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;
    `);
    ensureSchema(sqliteInstance);
    ensureSeeded(sqliteInstance);
  }
  return sqliteInstance;
}

export function withTransaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getSqlite();
  db.exec('BEGIN IMMEDIATE');
  try {
    const res = fn(db);
    db.exec('COMMIT');
    return res;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    throw err;
  }
}

function ensureSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS buildings (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      address TEXT NOT NULL,
      city TEXT NOT NULL,
      water_utility TEXT NOT NULL,
      total_lots INTEGER NOT NULL,
      total_tantiemes_general INTEGER NOT NULL,
      total_tantiemes_ascenseur INTEGER NOT NULL,
      total_tantiemes_eau INTEGER NOT NULL,
      image_url TEXT NOT NULL,
      whatsapp_gateway_online INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      building_id TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      phone TEXT NOT NULL,
      lot_id TEXT,
      company_name TEXT,
      trade TEXT,
      FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS providers (
      id TEXT PRIMARY KEY,
      building_id TEXT NOT NULL,
      name TEXT NOT NULL,
      trade TEXT NOT NULL,
      phone TEXT NOT NULL,
      FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lots (
      id TEXT PRIMARY KEY,
      building_id TEXT NOT NULL,
      numero TEXT NOT NULL,
      etage TEXT NOT NULL,
      floor_index INTEGER NOT NULL,
      type TEXT NOT NULL,
      surface_m2 REAL NOT NULL,
      t_general INTEGER NOT NULL,
      t_ascenseur INTEGER NOT NULL,
      t_eau INTEGER NOT NULL,
      owner_name TEXT NOT NULL,
      owner_type TEXT NOT NULL,
      owner_phone TEXT NOT NULL,
      tenant_name TEXT,
      tenant_phone TEXT,
      annual_appel_charges_dh REAL NOT NULL DEFAULT 0,
      FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lot_mutations (
      id TEXT PRIMARY KEY,
      building_id TEXT NOT NULL,
      lot_id TEXT NOT NULL,
      lot_numero TEXT NOT NULL,
      previous_owner_name TEXT NOT NULL,
      previous_owner_phone TEXT NOT NULL,
      new_owner_name TEXT NOT NULL,
      new_owner_phone TEXT NOT NULL,
      new_owner_type TEXT NOT NULL,
      mutation_date TEXT NOT NULL,
      notary_reference TEXT,
      recorded_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS tickets (
      id TEXT PRIMARY KEY,
      reference TEXT NOT NULL,
      building_id TEXT NOT NULL,
      lot_id TEXT,
      location_label TEXT NOT NULL,
      floor_index INTEGER NOT NULL,
      reporter_name TEXT NOT NULL,
      reporter_role TEXT NOT NULL,
      description TEXT NOT NULL,
      photo_url TEXT,
      before_photo_url TEXT,
      after_photo_url TEXT,
      category TEXT NOT NULL,
      trade TEXT NOT NULL,
      urgency TEXT NOT NULL,
      diagnosis_source TEXT NOT NULL,
      diagnosis_confidence REAL NOT NULL,
      ai_proposed_note TEXT,
      duplicate_warning_of TEXT,
      status TEXT NOT NULL,
      promised_date_label TEXT NOT NULL,
      promised_date_iso TEXT NOT NULL,
      human_validated_delay INTEGER NOT NULL DEFAULT 0,
      assigned_provider_id TEXT,
      assigned_provider_name TEXT,
      provider_token TEXT UNIQUE,
      provider_accepted_at TEXT,
      provider_report TEXT,
      completion_photo_url TEXT,
      invoice_file_url TEXT,
      invoice_amount_dh REAL,
      notified_channels_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      completed_at TEXT,
      due_on_time INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS provider_quotes (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      provider_name TEXT NOT NULL,
      amount_dh REAL NOT NULL,
      estimated_days INTEGER NOT NULL,
      notes TEXT NOT NULL,
      attachment_url TEXT,
      status TEXT NOT NULL DEFAULT 'soumis',
      submitted_at TEXT NOT NULL,
      FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      building_id TEXT NOT NULL,
      reference TEXT NOT NULL,
      date TEXT NOT NULL,
      label TEXT NOT NULL,
      vendor TEXT NOT NULL,
      category TEXT NOT NULL,
      repartition_key TEXT NOT NULL,
      amount_dh REAL NOT NULL,
      budgeted_dh REAL NOT NULL,
      has_invoice INTEGER NOT NULL DEFAULT 0,
      invoice_url TEXT,
      invoice_number TEXT,
      is_reversal INTEGER NOT NULL DEFAULT 0,
      reverses_expense_id TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      building_id TEXT NOT NULL,
      receipt_number TEXT NOT NULL,
      lot_id TEXT NOT NULL,
      date TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      amount_dh REAL NOT NULL,
      method TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'valide',
      reference_note TEXT NOT NULL,
      recorded_by TEXT NOT NULL,
      hours_to_record REAL NOT NULL DEFAULT 1,
      cmi_transaction_id TEXT,
      reconciled_by TEXT,
      reconciled_at TEXT,
      proof_file_url TEXT,
      FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS annual_budgets (
      id TEXT PRIMARY KEY,
      building_id TEXT NOT NULL,
      year INTEGER NOT NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL,
      works_fund_pct REAL NOT NULL,
      lines_json TEXT NOT NULL,
      total_annual_dh REAL NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS appels_de_fonds (
      id TEXT PRIMARY KEY,
      building_id TEXT NOT NULL,
      budget_id TEXT NOT NULL,
      year INTEGER NOT NULL,
      quarter TEXT NOT NULL,
      lot_id TEXT NOT NULL,
      lot_numero TEXT NOT NULL,
      due_date TEXT NOT NULL,
      amount_dh REAL NOT NULL,
      paid_dh REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      notice_number TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS uploaded_files (
      id TEXT PRIMARY KEY,
      building_id TEXT,
      original_name TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      uploaded_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ged_documents (
      id TEXT PRIMARY KEY,
      building_id TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      file_id TEXT NOT NULL,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      file_url TEXT NOT NULL,
      uploaded_by TEXT NOT NULL,
      uploaded_role TEXT NOT NULL,
      visibility TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS water_readings (
      id TEXT PRIMARY KEY,
      building_id TEXT NOT NULL,
      month TEXT NOT NULL,
      month_label TEXT NOT NULL,
      index_m3 REAL NOT NULL,
      consumption_m3 REAL NOT NULL,
      amount_dh REAL NOT NULL,
      source TEXT NOT NULL,
      recorded_by TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      UNIQUE (building_id, month),
      FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS equipment (
      id TEXT PRIMARY KEY,
      building_id TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      floor_label TEXT NOT NULL,
      installed_year INTEGER NOT NULL,
      health_status TEXT NOT NULL,
      last_maintenance_date TEXT NOT NULL,
      next_due_date TEXT NOT NULL,
      cumulative_cost_dh REAL NOT NULL,
      vendor_name TEXT NOT NULL,
      FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS whatsapp_messages (
      id TEXT PRIMARY KEY,
      building_id TEXT NOT NULL,
      direction TEXT NOT NULL,
      phone TEXT NOT NULL,
      sender_label TEXT NOT NULL,
      lot_id TEXT,
      language TEXT NOT NULL,
      body TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      linked_ticket_id TEXT,
      template_name TEXT,
      wa_message_id TEXT,
      provider_mode TEXT NOT NULL DEFAULT 'interne_darkoum',
      delivery_status TEXT NOT NULL,
      FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ag_configs (
      building_id TEXT PRIMARY KEY,
      config_json TEXT NOT NULL,
      FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ag_resolutions (
      id TEXT PRIMARY KEY,
      building_id TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      required_majority TEXT NOT NULL,
      estimated_budget_dh REAL,
      repartition_key TEXT NOT NULL,
      intents_json TEXT NOT NULL,
      FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reservations (
      id TEXT PRIMARY KEY,
      building_id TEXT NOT NULL,
      space_name TEXT NOT NULL,
      lot_id TEXT NOT NULL,
      resident_name TEXT NOT NULL,
      date TEXT NOT NULL,
      slot TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      building_id TEXT NOT NULL,
      target_roles_json TEXT NOT NULL,
      target_lot_id TEXT,
      title_fr TEXT NOT NULL,
      title_ar TEXT NOT NULL,
      body_fr TEXT NOT NULL,
      body_ar TEXT NOT NULL,
      category TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS otp_challenges (
      phone TEXT PRIMARY KEY,
      code_hmac TEXT NOT NULL,
      role TEXT NOT NULL,
      lot_id TEXT,
      building_id TEXT NOT NULL,
      profile_name TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id TEXT PRIMARY KEY,
      building_id TEXT NOT NULL,
      sequence INTEGER NOT NULL,
      timestamp TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action_type TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      summary TEXT NOT NULL,
      immutable_hash TEXT NOT NULL,
      UNIQUE (building_id, sequence),
      FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS tenant_subscriptions (
      building_id TEXT PRIMARY KEY,
      syndic_name TEXT NOT NULL,
      syndic_phone TEXT NOT NULL,
      plan TEXT NOT NULL,
      monthly_price_dh REAL NOT NULL,
      billing_status TEXT NOT NULL,
      next_billing_date TEXT NOT NULL,
      feature_flags_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS subscription_invoices (
      id TEXT PRIMARY KEY,
      building_id TEXT NOT NULL,
      invoice_number TEXT NOT NULL,
      period_label TEXT NOT NULL,
      amount_dh REAL NOT NULL,
      status TEXT NOT NULL,
      paid_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS portal_accounts (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      username TEXT,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      building_id TEXT NOT NULL,
      lot_id TEXT,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  const cols = db.prepare(`PRAGMA table_info(portal_accounts)`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === 'username')) {
    db.exec(`ALTER TABLE portal_accounts ADD COLUMN username TEXT;`);
  }
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_portal_accounts_username ON portal_accounts(LOWER(username));`);
}

function seedPrimaryBuilding(db: DatabaseSync): void {
  const seed = createSeedDatabase();
  const bId = seed.building.id;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO buildings (id, name, address, city, water_utility, total_lots, total_tantiemes_general, total_tantiemes_ascenseur, total_tantiemes_eau, image_url, whatsapp_gateway_online, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    bId,
    seed.building.name,
    seed.building.address,
    seed.building.city,
    seed.building.waterUtility,
    seed.building.totalLots,
    seed.building.totalTantiemesGeneral,
    seed.building.totalTantiemesAscenseur,
    seed.building.totalTantiemesEau,
    seed.building.imageUrl,
    seed.whatsappGatewayOnline ? 1 : 0,
    now
  );

  for (const p of seed.profiles) {
    db.prepare(
      `INSERT INTO profiles (id, building_id, name, role, phone, lot_id, company_name, trade) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(p.id, bId, p.name, p.role, p.phone, p.lotId || null, p.companyName || null, p.trade || null);
  }

  for (const prov of seed.providers) {
    db.prepare(
      `INSERT INTO providers (id, building_id, name, trade, phone) VALUES (?, ?, ?, ?, ?)`
    ).run(prov.id, bId, prov.name, prov.trade, prov.phone);
  }

  for (const lot of seed.lots) {
    db.prepare(
      `INSERT INTO lots (id, building_id, numero, etage, floor_index, type, surface_m2, t_general, t_ascenseur, t_eau, owner_name, owner_type, owner_phone, tenant_name, tenant_phone, annual_appel_charges_dh)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      lot.id,
      bId,
      lot.numero,
      lot.etage,
      lot.floorIndex,
      lot.type,
      lot.surfaceM2,
      lot.tantiemes.general,
      lot.tantiemes.ascenseur,
      lot.tantiemes.eau,
      lot.ownerName,
      lot.ownerType,
      lot.ownerPhone,
      lot.tenantName || null,
      lot.tenantPhone || null,
      lot.annualAppelChargesDh
    );
  }

  // Initial ownership mutation record for Lot A4
  db.prepare(
    `INSERT INTO lot_mutations (id, building_id, lot_id, lot_numero, previous_owner_name, previous_owner_phone, new_owner_name, new_owner_phone, new_owner_type, mutation_date, notary_reference, recorded_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    'mut-1',
    bId,
    'lot-a4',
    'A4',
    'Abdelkrim Berrada',
    '+212661998877',
    'Omar Idrissi (Bailleur)',
    '+212661223304',
    'bailleur_mre',
    '2025-09-15',
    'Acte Notarié Me Tazi #2025-491',
    'Karim El Ouafi',
    '2025-09-16T10:00:00Z'
  );

  for (const t of seed.tickets) {
    db.prepare(
      `INSERT INTO tickets (id, reference, building_id, lot_id, location_label, floor_index, reporter_name, reporter_role, description, photo_url, category, trade, urgency, diagnosis_source, diagnosis_confidence, ai_proposed_note, duplicate_warning_of, status, promised_date_label, promised_date_iso, human_validated_delay, assigned_provider_id, assigned_provider_name, provider_token, provider_report, notified_channels_json, created_at, updated_at, completed_at, due_on_time)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      t.id,
      t.reference,
      bId,
      t.lotId || null,
      t.locationLabel,
      t.floorIndex,
      t.reporterName,
      t.reporterRole,
      t.description,
      t.photoUrl || null,
      t.category,
      t.trade,
      t.urgency,
      t.diagnosisSource,
      t.diagnosisConfidence,
      t.aiProposedNote || null,
      t.duplicateWarningOf || null,
      t.status,
      t.promisedDateLabel,
      t.promisedDateIso,
      t.humanValidatedDelay ? 1 : 0,
      t.assignedProviderId || null,
      t.assignedProviderName || null,
      t.providerToken || null,
      t.providerReport || null,
      JSON.stringify(t.notifiedChannels),
      t.createdAt,
      t.updatedAt,
      t.completedAt || null,
      t.dueOnTime === false ? 0 : 1
    );
  }

  for (const e of seed.expenses) {
    db.prepare(
      `INSERT INTO expenses (id, building_id, reference, date, label, vendor, category, repartition_key, amount_dh, budgeted_dh, has_invoice, invoice_url, invoice_number, is_reversal, reverses_expense_id, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      e.id,
      bId,
      e.reference,
      e.date,
      e.label,
      e.vendor,
      e.category,
      e.repartitionKey,
      e.amountDh,
      e.budgetedDh,
      e.hasInvoice ? 1 : 0,
      e.invoiceUrl || null,
      e.invoiceNumber || null,
      e.isReversal ? 1 : 0,
      e.reversesExpenseId || null,
      e.createdBy,
      e.createdAt
    );
  }

  for (const p of seed.payments) {
    db.prepare(
      `INSERT INTO payments (id, building_id, receipt_number, lot_id, date, recorded_at, amount_dh, method, status, reference_note, recorded_by, hours_to_record)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      p.id,
      bId,
      p.receiptNumber,
      p.lotId,
      p.date,
      p.recordedAt,
      p.amountDh,
      p.method,
      'valide',
      p.referenceNote,
      p.recordedBy,
      p.hoursToRecord
    );
  }

  // Add 1 pending bank transfer awaiting syndic reconciliation so reconciliation UI has immediate real state
  db.prepare(
    `INSERT INTO payments (id, building_id, receipt_number, lot_id, date, recorded_at, amount_dh, method, status, reference_note, recorded_by, hours_to_record)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    'pay-pending-1',
    bId,
    'VIR-2026-019',
    'lot-a2',
    '2026-11-24',
    '2026-11-24T11:30:00Z',
    1200,
    'Virement',
    'en_attente_rapprochement',
    'Virement CIH T4 — Réf CIH-99812 (en attente pointage relevé bancaire)',
    'Salma Bennani (Lot A2)',
    0
  );

  // Seed Annual Budget 2026 + T4 Appels de fonds
  const lines = [
    { id: 'bl-1', label: 'Gardiennage & CNSS', category: 'Gardiennage', repartitionKey: 'general', annualAmountDh: 46200 },
    { id: 'bl-2', label: 'Contrat maintenance ascenseur', category: 'Ascenseur', repartitionKey: 'ascenseur', annualAmountDh: 18000 },
    { id: 'bl-3', label: 'Eau parties communes (SRM)', category: 'Eau SRM', repartitionKey: 'eau', annualAmountDh: 19440 },
    { id: 'bl-4', label: 'Nettoyage, éclairage & assurance RC', category: 'Entretien', repartitionKey: 'general', annualAmountDh: 16360 },
  ];
  db.prepare(
    `INSERT INTO annual_budgets (id, building_id, year, title, status, works_fund_pct, lines_json, total_annual_dh, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    'bud-2026',
    bId,
    2026,
    'Budget prévisionnel voté — Exercice 2026',
    'vote_ag',
    5,
    JSON.stringify(lines),
    105000,
    'Karim El Ouafi',
    '2026-01-10T10:00:00Z'
  );

  for (const lot of seed.lots) {
    const qAmt = Math.round((lot.annualAppelChargesDh / 4) * 100) / 100;
    const paidAll = ['lot-a1', 'lot-c1', 'lot-a3', 'lot-a5', 'lot-a7', 'lot-a9'].includes(lot.id);
    db.prepare(
      `INSERT INTO appels_de_fonds (id, building_id, budget_id, year, quarter, lot_id, lot_numero, due_date, amount_dh, paid_dh, status, notice_number, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `app-2026-t4-${lot.id}`,
      bId,
      'bud-2026',
      2026,
      'T4',
      lot.id,
      lot.numero,
      '2026-10-05',
      qAmt,
      paidAll ? qAmt : 0,
      paidAll ? 'paye' : 'a_payer',
      `AF-2026-T4-${lot.numero}`,
      '2026-09-28T09:00:00Z'
    );
  }

  // Seed GED Vault Documents
  const gedSeeds: Array<Omit<GedDocument, 'buildingId'>> = [
    {
      id: 'ged-1',
      title: 'Règlement de copropriété authentifié — Résidence Al Yasmin',
      category: 'reglement',
      fileId: 'seed-reglement',
      fileName: 'reglement-copropriete-al-yasmin.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 184200,
      fileUrl: `/api/pdf/ag-dossier/${bId}`,
      uploadedBy: 'Karim El Ouafi',
      uploadedRole: 'syndic',
      visibility: 'tous',
      createdAt: '2026-01-15T10:00:00Z',
    },
    {
      id: 'ged-2',
      title: 'Attestation Assurance Multirisque Immeuble (2026)',
      category: 'assurance',
      fileId: 'seed-assurance',
      fileName: 'attestation-assurance-wafa-2026.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 827501,
      fileUrl: '/src/assets/images/invoice_plumbing_scan_1795563918659.jpg',
      uploadedBy: 'Karim El Ouafi',
      uploadedRole: 'syndic',
      visibility: 'coproprietaires',
      createdAt: '2026-02-01T14:20:00Z',
    },
    {
      id: 'ged-3',
      title: 'Contrat annuel Maghreb Ascenseurs',
      category: 'contrat',
      fileId: 'seed-contrat-asc',
      fileName: 'contrat-maghreb-ascenseurs-2026.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 142000,
      fileUrl: `/api/pdf/ag-attendance/${bId}`,
      uploadedBy: 'Karim El Ouafi',
      uploadedRole: 'syndic',
      visibility: 'coproprietaires',
      createdAt: '2026-03-04T09:10:00Z',
    },
  ];
  for (const g of gedSeeds) {
    db.prepare(
      `INSERT INTO ged_documents (id, building_id, title, category, file_id, file_name, mime_type, size_bytes, file_url, uploaded_by, uploaded_role, visibility, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      g.id,
      bId,
      g.title,
      g.category,
      g.fileId,
      g.fileName,
      g.mimeType,
      g.sizeBytes,
      g.fileUrl,
      g.uploadedBy,
      g.uploadedRole,
      g.visibility,
      g.createdAt
    );
  }

  for (const w of seed.waterReadings) {
    db.prepare(
      `INSERT INTO water_readings (id, building_id, month, month_label, index_m3, consumption_m3, amount_dh, source, recorded_by, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(w.id, bId, w.month, w.monthLabel, w.indexM3, w.consumptionM3, w.amountDh, w.source, w.recordedBy, w.recordedAt);
  }

  for (const eq of seed.equipment) {
    db.prepare(
      `INSERT INTO equipment (id, building_id, name, category, floor_label, installed_year, health_status, last_maintenance_date, next_due_date, cumulative_cost_dh, vendor_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      eq.id,
      bId,
      eq.name,
      eq.category,
      eq.floorLabel,
      eq.installedYear,
      eq.healthStatus,
      eq.lastMaintenanceDate,
      eq.nextDueDate,
      eq.cumulativeCostDh,
      eq.vendorName
    );
  }

  for (const m of seed.whatsappMessages) {
    db.prepare(
      `INSERT INTO whatsapp_messages (id, building_id, direction, phone, sender_label, lot_id, language, body, timestamp, linked_ticket_id, template_name, provider_mode, delivery_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      m.id,
      bId,
      m.direction,
      m.phone,
      m.senderLabel,
      m.lotId || null,
      m.language,
      m.body,
      m.timestamp,
      m.linkedTicketId || null,
      m.templateName || null,
      'interne_darkoum',
      m.deliveryStatus
    );
  }

  db.prepare(`INSERT INTO ag_configs (building_id, config_json) VALUES (?, ?)`).run(
    bId,
    JSON.stringify(seed.agConfig)
  );

  for (const r of seed.agResolutions) {
    db.prepare(
      `INSERT INTO ag_resolutions (id, building_id, sort_order, title, description, required_majority, estimated_budget_dh, repartition_key, intents_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      r.id,
      bId,
      r.order,
      r.title,
      r.description,
      r.requiredMajority,
      r.estimatedBudgetDh ?? null,
      r.repartitionKey,
      JSON.stringify(r.intents)
    );
  }

  for (const rsv of seed.reservations) {
    db.prepare(
      `INSERT INTO reservations (id, building_id, space_name, lot_id, resident_name, date, slot, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(rsv.id, bId, rsv.spaceName, rsv.lotId, rsv.residentName, rsv.date, rsv.slot, rsv.status, rsv.createdAt);
  }

  for (const aud of seed.auditLog) {
    db.prepare(
      `INSERT INTO audit_log (id, building_id, sequence, timestamp, actor_name, actor_role, action_type, entity_type, entity_id, summary, immutable_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      aud.id,
      bId,
      aud.sequence,
      aud.timestamp,
      aud.actorName,
      aud.actorRole,
      aud.actionType,
      aud.entityType,
      aud.entityId,
      aud.summary,
      aud.immutableHash
    );
  }

  // Seed initial notifications
  const notifSeeds: Array<Omit<AppNotification, 'buildingId'>> = [
    {
      id: 'notif-1',
      targetRoles: ['syndic', 'conseil_syndical', 'gardien', 'coproprietaire'],
      titleFr: 'Alerte dérive eau SRM (+1 450 DH/mois)',
      titleAr: 'تنبيه تسرب محتمل في استهلاك الماء (+1450 درهم/شهر)',
      bodyFr: 'Le relevé Nov 26 (340 m³) dépasse le seuil +25% sur la moyenne glissante.',
      bodyAr: 'تسجيل 340 م³ في نونبر يتجاوز عتبة +25% مقارنة بالمعدل السنوي.',
      category: 'water',
      createdAt: '2026-11-24T08:16:00Z',
    },
    {
      id: 'notif-2',
      targetRoles: ['syndic', 'coproprietaire', 'locataire', 'gardien'],
      targetLotId: 'lot-a4',
      titleFr: 'Mandat TK-101 envoyé à SARL Aqua-Maroc',
      titleAr: 'تم إسناد التبليغ TK-101 إلى شركة Aqua-Maroc',
      bodyFr: 'Intervention prévue jeudi 26 nov. Portail fournisseur actif.',
      bodyAr: 'التدخل مبرمج يوم الخميس 26 نونبر. بوابة مزود الخدمة مفعلة.',
      category: 'ticket',
      createdAt: '2026-11-23T10:03:00Z',
    },
  ];
  for (const n of notifSeeds) {
    db.prepare(
      `INSERT INTO notifications (id, building_id, target_roles_json, target_lot_id, title_fr, title_ar, body_fr, body_ar, category, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      n.id,
      bId,
      JSON.stringify(n.targetRoles),
      n.targetLotId || null,
      n.titleFr,
      n.titleAr,
      n.bodyFr,
      n.bodyAr,
      n.category,
      n.createdAt
    );
  }
}

function seedSecondResidence(db: DatabaseSync): void {
  const bId = 'res-palmiers';
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO buildings (id, name, address, city, water_utility, total_lots, total_tantiemes_general, total_tantiemes_ascenseur, total_tantiemes_eau, image_url, whatsapp_gateway_online, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    bId,
    'Résidence Les Palmiers',
    '42 Avenue Fal Ould Oumeir, Agdal',
    'Rabat',
    'SRM Rabat-Salé-Kénitra',
    6,
    1000,
    1000,
    1000,
    '/src/assets/images/building_al_yasmin_1795563917611.jpg',
    1,
    now
  );

  const profiles: UserProfile[] = [
    { id: 'prof-pal-syn', name: 'Karim El Ouafi', role: 'syndic', phone: '+212661001001' },
    { id: 'prof-pal-gar', name: 'Moulay Hassan (Gardien)', role: 'gardien', phone: '+212661009901' },
    { id: 'prof-pal-cop', name: 'Nawal Benali (Lot B2)', role: 'coproprietaire', phone: '+212661556602', lotId: 'lot-pal-b2' },
    { id: 'prof-pal-loc', name: 'Mehdi Chafik (Locataire B3)', role: 'locataire', phone: '+212661556603', lotId: 'lot-pal-b3' },
    { id: 'prof-pal-cs', name: 'Samira Guessous (CS)', role: 'conseil_syndical', phone: '+212661556604', lotId: 'lot-pal-b4' },
    { id: 'prof-pal-prov', name: 'Rabat Énergie Services', role: 'prestataire', phone: '+212537112233', companyName: 'Rabat Énergie Services', trade: 'Électricien' },
  ];
  for (const p of profiles) {
    db.prepare(
      `INSERT INTO profiles (id, building_id, name, role, phone, lot_id, company_name, trade) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(p.id, bId, p.name, p.role, p.phone, p.lotId || null, p.companyName || null, p.trade || null);
  }

  db.prepare(`INSERT INTO providers (id, building_id, name, trade, phone) VALUES (?, ?, ?, ?, ?)`).run(
    'prov-pal-elec',
    bId,
    'Rabat Énergie Services',
    'Électricien',
    '+212537112233'
  );

  const lotsData: Array<[string, string, string, number, 'Appartement' | 'Commerce', number, number, number, number, string, 'occupant' | 'bailleur_mre', string, string | null, string | null, number]> = [
    ['lot-pal-c1', 'C1', 'RDC Commerce', 0, 'Commerce', 85, 160, 0, 150, 'Fatima Zohra Ouali', 'bailleur_mre', '+33611223344', 'Pharmacie Agdal', '+212537778899', 5200],
    ['lot-pal-b1', 'B1', '1er étage', 1, 'Appartement', 110, 168, 200, 170, 'Yassine Bennouna', 'occupant', '+212661556601', null, null, 5400],
    ['lot-pal-b2', 'B2', '2e étage', 2, 'Appartement', 110, 168, 200, 170, 'Nawal Benali', 'occupant', '+212661556602', null, null, 5400],
    ['lot-pal-b3', 'B3', '3e étage', 3, 'Appartement', 110, 168, 200, 170, 'Rachid El Kadiri (MRE)', 'bailleur_mre', '+32477889900', 'Mehdi Chafik', '+212661556603', 5400],
    ['lot-pal-b4', 'B4', '4e étage', 4, 'Appartement', 115, 168, 200, 170, 'Samira Guessous', 'occupant', '+212661556604', null, null, 5600],
    ['lot-pal-b5', 'B5', '5e étage', 4, 'Appartement', 115, 168, 200, 170, 'Adil Benjelloun', 'occupant', '+212661556605', null, null, 5600],
  ];
  for (const l of lotsData) {
    db.prepare(
      `INSERT INTO lots (id, building_id, numero, etage, floor_index, type, surface_m2, t_general, t_ascenseur, t_eau, owner_name, owner_type, owner_phone, tenant_name, tenant_phone, annual_appel_charges_dh)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(l[0], bId, l[1], l[2], l[3], l[4], l[5], l[6], l[7], l[8], l[9], l[10], l[11], l[12], l[13], l[14]);
  }

  db.prepare(
    `INSERT INTO tickets (id, reference, building_id, lot_id, location_label, floor_index, reporter_name, reporter_role, description, category, trade, urgency, diagnosis_source, diagnosis_confidence, status, promised_date_label, promised_date_iso, human_validated_delay, assigned_provider_id, assigned_provider_name, provider_token, notified_channels_json, created_at, updated_at, due_on_time)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    'tk-pal-201',
    'TK-201',
    bId,
    'lot-pal-b2',
    'Tableau électrique Hall RDC',
    0,
    'Moulay Hassan (Gardien)',
    'gardien',
    'Disjoncteur différentiel du hall saute lors de la mise en route de l’éclairage extérieur.',
    'Électricité',
    'Électricien',
    'Urgente',
    'regle_auto',
    0.9,
    'mandate',
    'Intervention prévue vendredi 27 nov.',
    '2026-11-27',
    1,
    'prov-pal-elec',
    'Rabat Énergie Services',
    'mnd-201-rabat',
    JSON.stringify(['app']),
    now,
    now,
    1
  );

  const agCfg: AgConfig = {
    lawFramework: 'Loi 18-00 modifiée par 106-12 & Loi 41.25',
    quorumFirstCallPct: 50,
    quorumSecondCallPct: 25,
    syndicElectionMajority: 'absolue',
    worksFundRatePct: 5,
    mandateDurationMonths: 24,
    remoteParticipationEnabled: false,
    requireNotarialProxy: true,
    nextAgDate: '2026-12-22',
    juristNotice: 'Paramètres spécifiques à la Résidence Les Palmiers (Agdal, Rabat).',
  };
  db.prepare(`INSERT INTO ag_configs (building_id, config_json) VALUES (?, ?)`).run(bId, JSON.stringify(agCfg));

  db.prepare(
    `INSERT INTO ag_resolutions (id, building_id, sort_order, title, description, required_majority, estimated_budget_dh, repartition_key, intents_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    'res-pal-1',
    bId,
    1,
    'Rénovation éclairage LED solaire parking',
    'Installation de 8 projecteurs basse consommation avec détecteur crépusculaire.',
    'simple',
    9500,
    'general',
    JSON.stringify([])
  );

  const summary = 'Initialisation de la résidence Les Palmiers (Agdal, Rabat) dans Darkoum.';
  const hash = computeEntryHash('0000000000000000', summary, now);
  db.prepare(
    `INSERT INTO audit_log (id, building_id, sequence, timestamp, actor_name, actor_role, action_type, entity_type, entity_id, summary, immutable_hash)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run('aud-pal-1', bId, 1, now, 'Karim El Ouafi', 'syndic', 'RESIDENCE_CREEE', 'Building', bId, summary, hash);
}

function ensureSaasSubscriptionsSeeded(db: DatabaseSync): void {
  const bRows = db.prepare(`SELECT id, name, created_at FROM buildings`).all() as Array<{
    id: string;
    name: string;
    created_at: string;
  }>;
  for (const b of bRows) {
    const existingSub = db
      .prepare(`SELECT building_id FROM tenant_subscriptions WHERE building_id = ?`)
      .get(b.id);
    if (!existingSub) {
      const isPalmiers = b.id === 'res-palmiers';
      const plan: TenantPlan = isPalmiers ? 'multi_residence' : 'pro';
      const price = PLAN_PRICING_DH[plan];
      const syndicRow = db
        .prepare(`SELECT name, phone FROM profiles WHERE building_id = ? AND role = 'syndic' LIMIT 1`)
        .get(b.id) as { name?: string; phone?: string } | undefined;

      db.prepare(
        `INSERT INTO tenant_subscriptions (building_id, syndic_name, syndic_phone, plan, monthly_price_dh, billing_status, next_billing_date, feature_flags_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        b.id,
        syndicRow?.name || 'Karim El Ouafi',
        syndicRow?.phone || '+212661001001',
        plan,
        price,
        'actif',
        '2027-01-05',
        JSON.stringify(DEFAULT_FEATURE_FLAGS),
        b.created_at || new Date().toISOString()
      );
    }

    const invCount = db
      .prepare(`SELECT COUNT(*) as cnt FROM subscription_invoices WHERE building_id = ?`)
      .get(b.id) as { cnt: number };
    if (invCount.cnt === 0) {
      const isPalmiers = b.id === 'res-palmiers';
      const price = isPalmiers ? PLAN_PRICING_DH.multi_residence : PLAN_PRICING_DH.pro;
      db.prepare(
        `INSERT INTO subscription_invoices (id, building_id, invoice_number, period_label, amount_dh, status, paid_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `sinv-${b.id}-11`,
        b.id,
        `SAAS-2026-11-${b.id.slice(-4).toUpperCase()}`,
        'Novembre 2026',
        price,
        'paye',
        '2026-11-04T10:00:00Z',
        '2026-11-01T08:00:00Z'
      );
      db.prepare(
        `INSERT INTO subscription_invoices (id, building_id, invoice_number, period_label, amount_dh, status, paid_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `sinv-${b.id}-12`,
        b.id,
        `SAAS-2026-12-${b.id.slice(-4).toUpperCase()}`,
        'Décembre 2026',
        price,
        isPalmiers ? 'en_attente' : 'paye',
        isPalmiers ? null : '2026-12-02T09:30:00Z',
        '2026-12-01T08:00:00Z'
      );
    }

    const superAdminRow = db
      .prepare(`SELECT id FROM profiles WHERE building_id = ? AND role = 'super_admin' LIMIT 1`)
      .get(b.id);
    if (!superAdminRow) {
      db.prepare(
        `INSERT INTO profiles (id, building_id, name, role, phone, lot_id) VALUES (?, ?, ?, ?, ?, ?)`
      ).run(`prof-${b.id}-sa`, b.id, 'Yassine El Jebari (Platform)', 'super_admin', '+212660000000', null);
    }
  }
}

function ensureSeeded(db: DatabaseSync): void {
  const row = db.prepare(`SELECT COUNT(*) as cnt FROM buildings`).get() as { cnt: number };
  if (row.cnt === 0) {
    db.exec('BEGIN IMMEDIATE');
    try {
      seedPrimaryBuilding(db);
      seedSecondResidence(db);
      ensureSaasSubscriptionsSeeded(db);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    return;
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    ensureSaasSubscriptionsSeeded(db);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function resetSqliteDemo(): void {
  const db = getSqlite();
  db.exec(`
    BEGIN IMMEDIATE;
    DELETE FROM portal_accounts;
    DELETE FROM subscription_invoices;
    DELETE FROM tenant_subscriptions;
    DELETE FROM audit_log;
    DELETE FROM otp_challenges;
    DELETE FROM notifications;
    DELETE FROM reservations;
    DELETE FROM ag_resolutions;
    DELETE FROM ag_configs;
    DELETE FROM whatsapp_messages;
    DELETE FROM equipment;
    DELETE FROM water_readings;
    DELETE FROM ged_documents;
    DELETE FROM appels_de_fonds;
    DELETE FROM annual_budgets;
    DELETE FROM payments;
    DELETE FROM expenses;
    DELETE FROM provider_quotes;
    DELETE FROM tickets;
    DELETE FROM lot_mutations;
    DELETE FROM lots;
    DELETE FROM providers;
    DELETE FROM profiles;
    DELETE FROM buildings;
    COMMIT;
  `);
  db.exec('BEGIN IMMEDIATE');
  try {
    seedPrimaryBuilding(db);
    seedSecondResidence(db);
    ensureSaasSubscriptionsSeeded(db);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function listTenantSubscriptions(): TenantSubscription[] {
  const db = getSqlite();
  const rows = db
    .prepare(
      `SELECT ts.*, b.name as building_name, b.city as building_city, b.total_lots as lots_count
       FROM tenant_subscriptions ts
       JOIN buildings b ON ts.building_id = b.id
       ORDER BY ts.created_at ASC`
    )
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => {
    let parsedFlags: Partial<FeatureFlagsMap> = {};
    try {
      parsedFlags = JSON.parse(String(r.feature_flags_json || '{}'));
    } catch {
      parsedFlags = {};
    }
    return {
      buildingId: String(r.building_id),
      buildingName: String(r.building_name),
      city: String(r.building_city),
      syndicName: String(r.syndic_name),
      syndicPhone: String(r.syndic_phone),
      plan: String(r.plan) as TenantPlan,
      monthlyPriceDh: Number(r.monthly_price_dh),
      billingStatus: String(r.billing_status) as BillingStatus,
      nextBillingDate: String(r.next_billing_date),
      lotsCount: Number(r.lots_count),
      featureFlags: { ...DEFAULT_FEATURE_FLAGS, ...parsedFlags },
      createdAt: String(r.created_at),
    };
  });
}

export function getTenantSubscription(buildingId: string): TenantSubscription | undefined {
  return listTenantSubscriptions().find((s) => s.buildingId === buildingId);
}

export function listBillingInvoices(): BillingInvoice[] {
  const db = getSqlite();
  const rows = db
    .prepare(
      `SELECT si.*, b.name as building_name
       FROM subscription_invoices si
       JOIN buildings b ON si.building_id = b.id
       ORDER BY si.created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    buildingId: String(r.building_id),
    buildingName: String(r.building_name),
    invoiceNumber: String(r.invoice_number),
    periodLabel: String(r.period_label),
    amountDh: Number(r.amount_dh),
    status: String(r.status) as BillingInvoice['status'],
    paidAt: r.paid_at ? String(r.paid_at) : undefined,
    createdAt: String(r.created_at),
  }));
}

export function listAllBuildings(): BuildingInfo[] {
  const db = getSqlite();
  const rows = db.prepare(`SELECT * FROM buildings ORDER BY created_at ASC`).all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    address: String(r.address),
    city: String(r.city),
    waterUtility: String(r.water_utility),
    totalLots: Number(r.total_lots),
    totalTantiemesGeneral: Number(r.total_tantiemes_general),
    totalTantiemesAscenseur: Number(r.total_tantiemes_ascenseur),
    totalTantiemesEau: Number(r.total_tantiemes_eau),
    imageUrl: String(r.image_url),
  }));
}

export function loadBuildingDataset(buildingId?: string): BuildingDataset {
  const db = getSqlite();
  const buildings = listAllBuildings();
  const building = buildings.find((b) => b.id === buildingId) || buildings[0];
  const bId = building.id;

  const bRow = db.prepare(`SELECT whatsapp_gateway_online FROM buildings WHERE id = ?`).get(bId) as
    | { whatsapp_gateway_online: number }
    | undefined;

  const profiles = (
    db.prepare(`SELECT * FROM profiles WHERE building_id = ?`).all(bId) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    buildingId: bId,
    name: String(r.name),
    role: String(r.role) as UserRole,
    phone: String(r.phone),
    lotId: r.lot_id ? String(r.lot_id) : undefined,
    companyName: r.company_name ? String(r.company_name) : undefined,
    trade: r.trade ? String(r.trade) : undefined,
  }));

  const providers = (
    db.prepare(`SELECT * FROM providers WHERE building_id = ?`).all(bId) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    name: String(r.name),
    trade: String(r.trade),
    phone: String(r.phone),
  }));

  const lots: Lot[] = (
    db.prepare(`SELECT * FROM lots WHERE building_id = ? ORDER BY floor_index ASC, numero ASC`).all(bId) as Array<
      Record<string, unknown>
    >
  ).map((r) => ({
    id: String(r.id),
    buildingId: bId,
    numero: String(r.numero),
    etage: String(r.etage),
    floorIndex: Number(r.floor_index),
    type: String(r.type) as Lot['type'],
    surfaceM2: Number(r.surface_m2),
    tantiemes: {
      general: Number(r.t_general),
      ascenseur: Number(r.t_ascenseur),
      eau: Number(r.t_eau),
    },
    ownerName: String(r.owner_name),
    ownerType: String(r.owner_type) as Lot['ownerType'],
    ownerPhone: String(r.owner_phone),
    tenantName: r.tenant_name ? String(r.tenant_name) : undefined,
    tenantPhone: r.tenant_phone ? String(r.tenant_phone) : undefined,
    annualAppelChargesDh: Number(r.annual_appel_charges_dh),
  }));

  const lotMutations: LotMutation[] = (
    db.prepare(`SELECT * FROM lot_mutations WHERE building_id = ? ORDER BY created_at DESC`).all(bId) as Array<
      Record<string, unknown>
    >
  ).map((r) => ({
    id: String(r.id),
    buildingId: bId,
    lotId: String(r.lot_id),
    lotNumero: String(r.lot_numero),
    previousOwnerName: String(r.previous_owner_name),
    previousOwnerPhone: String(r.previous_owner_phone),
    newOwnerName: String(r.new_owner_name),
    newOwnerPhone: String(r.new_owner_phone),
    newOwnerType: String(r.new_owner_type) as LotMutation['newOwnerType'],
    mutationDate: String(r.mutation_date),
    notaryReference: r.notary_reference ? String(r.notary_reference) : undefined,
    recordedBy: String(r.recorded_by),
    createdAt: String(r.created_at),
  }));

  const quoteRows = db
    .prepare(
      `SELECT q.* FROM provider_quotes q JOIN tickets t ON q.ticket_id = t.id WHERE t.building_id = ? ORDER BY q.submitted_at DESC`
    )
    .all(bId) as Array<Record<string, unknown>>;

  const quotesByTicket = new Map<string, ProviderQuote[]>();
  for (const qr of quoteRows) {
    const tid = String(qr.ticket_id);
    const list = quotesByTicket.get(tid) || [];
    list.push({
      id: String(qr.id),
      ticketId: tid,
      providerId: String(qr.provider_id),
      providerName: String(qr.provider_name),
      amountDh: Number(qr.amount_dh),
      estimatedDays: Number(qr.estimated_days),
      notes: String(qr.notes),
      attachmentUrl: qr.attachment_url ? String(qr.attachment_url) : undefined,
      status: String(qr.status) as ProviderQuote['status'],
      submittedAt: String(qr.submitted_at),
    });
    quotesByTicket.set(tid, list);
  }

  const tickets: Ticket[] = (
    db.prepare(`SELECT * FROM tickets WHERE building_id = ? ORDER BY created_at DESC`).all(bId) as Array<
      Record<string, unknown>
    >
  ).map((r) => ({
    id: String(r.id),
    reference: String(r.reference),
    buildingId: bId,
    lotId: r.lot_id ? String(r.lot_id) : undefined,
    locationLabel: String(r.location_label),
    floorIndex: Number(r.floor_index),
    reporterName: String(r.reporter_name),
    reporterRole: String(r.reporter_role) as UserRole,
    description: String(r.description),
    photoUrl: r.photo_url ? String(r.photo_url) : undefined,
    beforePhotoUrl: r.before_photo_url ? String(r.before_photo_url) : undefined,
    afterPhotoUrl: r.after_photo_url ? String(r.after_photo_url) : undefined,
    category: String(r.category),
    trade: String(r.trade),
    urgency: String(r.urgency) as Ticket['urgency'],
    diagnosisSource: String(r.diagnosis_source) as Ticket['diagnosisSource'],
    diagnosisConfidence: Number(r.diagnosis_confidence),
    aiProposedNote: r.ai_proposed_note ? String(r.ai_proposed_note) : undefined,
    duplicateWarningOf: r.duplicate_warning_of ? String(r.duplicate_warning_of) : undefined,
    status: String(r.status) as Ticket['status'],
    promisedDateLabel: String(r.promised_date_label),
    promisedDateIso: String(r.promised_date_iso),
    humanValidatedDelay: Boolean(r.human_validated_delay),
    assignedProviderId: r.assigned_provider_id ? String(r.assigned_provider_id) : undefined,
    assignedProviderName: r.assigned_provider_name ? String(r.assigned_provider_name) : undefined,
    providerToken: r.provider_token ? String(r.provider_token) : undefined,
    providerAcceptedAt: r.provider_accepted_at ? String(r.provider_accepted_at) : undefined,
    providerReport: r.provider_report ? String(r.provider_report) : undefined,
    completionPhotoUrl: r.completion_photo_url ? String(r.completion_photo_url) : undefined,
    invoiceFileUrl: r.invoice_file_url ? String(r.invoice_file_url) : undefined,
    invoiceAmountDh: r.invoice_amount_dh != null ? Number(r.invoice_amount_dh) : undefined,
    providerQuotes: quotesByTicket.get(String(r.id)) || [],
    notifiedChannels: JSON.parse(String(r.notified_channels_json || '["app"]')),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    completedAt: r.completed_at ? String(r.completed_at) : undefined,
    dueOnTime: Boolean(r.due_on_time),
  }));

  const expenses: ExpenseEntry[] = (
    db.prepare(`SELECT * FROM expenses WHERE building_id = ? ORDER BY created_at DESC`).all(bId) as Array<
      Record<string, unknown>
    >
  ).map((r) => ({
    id: String(r.id),
    buildingId: bId,
    reference: String(r.reference),
    date: String(r.date),
    label: String(r.label),
    vendor: String(r.vendor),
    category: String(r.category),
    repartitionKey: String(r.repartition_key) as ExpenseEntry['repartitionKey'],
    amountDh: Number(r.amount_dh),
    budgetedDh: Number(r.budgeted_dh),
    hasInvoice: Boolean(r.has_invoice),
    invoiceUrl: r.invoice_url ? String(r.invoice_url) : undefined,
    invoiceNumber: r.invoice_number ? String(r.invoice_number) : undefined,
    isReversal: Boolean(r.is_reversal),
    reversesExpenseId: r.reverses_expense_id ? String(r.reverses_expense_id) : undefined,
    createdBy: String(r.created_by),
    createdAt: String(r.created_at),
  }));

  const payments: PaymentEntry[] = (
    db.prepare(`SELECT * FROM payments WHERE building_id = ? ORDER BY recorded_at DESC`).all(bId) as Array<
      Record<string, unknown>
    >
  ).map((r) => ({
    id: String(r.id),
    buildingId: bId,
    receiptNumber: String(r.receipt_number),
    lotId: String(r.lot_id),
    date: String(r.date),
    recordedAt: String(r.recorded_at),
    amountDh: Number(r.amount_dh),
    method: String(r.method) as PaymentEntry['method'],
    status: String(r.status) as PaymentEntry['status'],
    referenceNote: String(r.reference_note),
    recordedBy: String(r.recorded_by),
    hoursToRecord: Number(r.hours_to_record),
    cmiTransactionId: r.cmi_transaction_id ? String(r.cmi_transaction_id) : undefined,
    reconciledBy: r.reconciled_by ? String(r.reconciled_by) : undefined,
    reconciledAt: r.reconciled_at ? String(r.reconciled_at) : undefined,
    proofFileUrl: r.proof_file_url ? String(r.proof_file_url) : undefined,
  }));

  const budgets: AnnualBudget[] = (
    db.prepare(`SELECT * FROM annual_budgets WHERE building_id = ? ORDER BY year DESC`).all(bId) as Array<
      Record<string, unknown>
    >
  ).map((r) => ({
    id: String(r.id),
    buildingId: bId,
    year: Number(r.year),
    title: String(r.title),
    status: String(r.status) as AnnualBudget['status'],
    worksFundPct: Number(r.works_fund_pct),
    lines: JSON.parse(String(r.lines_json || '[]')),
    totalAnnualDh: Number(r.total_annual_dh),
    createdBy: String(r.created_by),
    createdAt: String(r.created_at),
  }));

  const appelsDeFonds: AppelDeFonds[] = (
    db.prepare(`SELECT * FROM appels_de_fonds WHERE building_id = ? ORDER BY year DESC, quarter DESC, lot_numero ASC`).all(bId) as Array<
      Record<string, unknown>
    >
  ).map((r) => ({
    id: String(r.id),
    buildingId: bId,
    budgetId: String(r.budget_id),
    year: Number(r.year),
    quarter: String(r.quarter) as AppelDeFonds['quarter'],
    lotId: String(r.lot_id),
    lotNumero: String(r.lot_numero),
    dueDate: String(r.due_date),
    amountDh: Number(r.amount_dh),
    paidDh: Number(r.paid_dh),
    status: String(r.status) as AppelDeFonds['status'],
    noticeNumber: String(r.notice_number),
    createdAt: String(r.created_at),
  }));

  const gedDocuments: GedDocument[] = (
    db.prepare(`SELECT * FROM ged_documents WHERE building_id = ? ORDER BY created_at DESC`).all(bId) as Array<
      Record<string, unknown>
    >
  ).map((r) => ({
    id: String(r.id),
    buildingId: bId,
    title: String(r.title),
    category: String(r.category) as GedDocument['category'],
    fileId: String(r.file_id),
    fileName: String(r.file_name),
    mimeType: String(r.mime_type),
    sizeBytes: Number(r.size_bytes),
    fileUrl: String(r.file_url),
    uploadedBy: String(r.uploaded_by),
    uploadedRole: String(r.uploaded_role) as UserRole,
    visibility: String(r.visibility) as GedDocument['visibility'],
    createdAt: String(r.created_at),
  }));

  const notifications: AppNotification[] = (
    db.prepare(`SELECT * FROM notifications WHERE building_id = ? ORDER BY created_at DESC LIMIT 50`).all(bId) as Array<
      Record<string, unknown>
    >
  ).map((r) => ({
    id: String(r.id),
    buildingId: bId,
    targetRoles: JSON.parse(String(r.target_roles_json || '[]')),
    targetLotId: r.target_lot_id ? String(r.target_lot_id) : undefined,
    titleFr: String(r.title_fr),
    titleAr: String(r.title_ar),
    bodyFr: String(r.body_fr),
    bodyAr: String(r.body_ar),
    category: String(r.category) as AppNotification['category'],
    createdAt: String(r.created_at),
  }));

  const waterReadings: WaterReading[] = (
    db.prepare(`SELECT * FROM water_readings WHERE building_id = ? ORDER BY month ASC`).all(bId) as Array<
      Record<string, unknown>
    >
  ).map((r) => ({
    id: String(r.id),
    buildingId: bId,
    month: String(r.month),
    monthLabel: String(r.month_label),
    indexM3: Number(r.index_m3),
    consumptionM3: Number(r.consumption_m3),
    amountDh: Number(r.amount_dh),
    source: 'SRM Casablanca-Settat (manuel)',
    recordedBy: String(r.recorded_by),
    recordedAt: String(r.recorded_at),
  }));

  const equipment: EquipmentItem[] = (
    db.prepare(`SELECT * FROM equipment WHERE building_id = ?`).all(bId) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    buildingId: bId,
    name: String(r.name),
    category: String(r.category),
    floorLabel: String(r.floor_label),
    installedYear: Number(r.installed_year),
    healthStatus: String(r.health_status) as EquipmentItem['healthStatus'],
    lastMaintenanceDate: String(r.last_maintenance_date),
    nextDueDate: String(r.next_due_date),
    cumulativeCostDh: Number(r.cumulative_cost_dh),
    vendorName: String(r.vendor_name),
  }));

  const whatsappMessages: WhatsAppMessage[] = (
    db.prepare(`SELECT * FROM whatsapp_messages WHERE building_id = ? ORDER BY timestamp DESC`).all(bId) as Array<
      Record<string, unknown>
    >
  ).map((r) => ({
    id: String(r.id),
    buildingId: bId,
    direction: String(r.direction) as WhatsAppMessage['direction'],
    phone: String(r.phone),
    senderLabel: String(r.sender_label),
    lotId: r.lot_id ? String(r.lot_id) : undefined,
    language: String(r.language) as WhatsAppMessage['language'],
    body: String(r.body),
    timestamp: String(r.timestamp),
    linkedTicketId: r.linked_ticket_id ? String(r.linked_ticket_id) : undefined,
    templateName: r.template_name ? String(r.template_name) : undefined,
    waMessageId: r.wa_message_id ? String(r.wa_message_id) : undefined,
    providerMode: (r.provider_mode ? String(r.provider_mode) : 'interne_darkoum') as WhatsAppMessage['providerMode'],
    deliveryStatus: String(r.delivery_status) as WhatsAppMessage['deliveryStatus'],
  }));

  const agRow = db.prepare(`SELECT config_json FROM ag_configs WHERE building_id = ?`).get(bId) as
    | { config_json: string }
    | undefined;
  const agConfig: AgConfig = agRow
    ? JSON.parse(agRow.config_json)
    : {
        lawFramework: 'Loi 18-00 / 41.25',
        quorumFirstCallPct: 50,
        quorumSecondCallPct: 25,
        syndicElectionMajority: 'absolue',
        worksFundRatePct: 5,
        mandateDurationMonths: 24,
        remoteParticipationEnabled: false,
        requireNotarialProxy: true,
        nextAgDate: '2026-12-20',
        juristNotice: 'Paramètres par immeuble.',
      };

  const agResolutions: AgResolution[] = (
    db.prepare(`SELECT * FROM ag_resolutions WHERE building_id = ? ORDER BY sort_order ASC`).all(bId) as Array<
      Record<string, unknown>
    >
  ).map((r) => ({
    id: String(r.id),
    order: Number(r.sort_order),
    title: String(r.title),
    description: String(r.description),
    requiredMajority: String(r.required_majority) as AgResolution['requiredMajority'],
    estimatedBudgetDh: r.estimated_budget_dh != null ? Number(r.estimated_budget_dh) : undefined,
    repartitionKey: String(r.repartition_key) as AgResolution['repartitionKey'],
    intents: JSON.parse(String(r.intents_json || '[]')),
  }));

  const reservations: Reservation[] = (
    db.prepare(`SELECT * FROM reservations WHERE building_id = ? ORDER BY created_at DESC`).all(bId) as Array<
      Record<string, unknown>
    >
  ).map((r) => ({
    id: String(r.id),
    buildingId: bId,
    spaceName: String(r.space_name),
    lotId: String(r.lot_id),
    residentName: String(r.resident_name),
    date: String(r.date),
    slot: String(r.slot),
    status: String(r.status) as Reservation['status'],
    createdAt: String(r.created_at),
  }));

  const auditLog: AuditEntry[] = (
    db.prepare(`SELECT * FROM audit_log WHERE building_id = ? ORDER BY sequence ASC`).all(bId) as Array<
      Record<string, unknown>
    >
  ).map((r) => ({
    id: String(r.id),
    buildingId: bId,
    sequence: Number(r.sequence),
    timestamp: String(r.timestamp),
    actorName: String(r.actor_name),
    actorRole: String(r.actor_role) as UserRole,
    actionType: String(r.action_type),
    entityType: String(r.entity_type),
    entityId: String(r.entity_id),
    summary: String(r.summary),
    immutableHash: String(r.immutable_hash),
  }));

  return {
    building,
    profiles,
    lots,
    lotMutations,
    tickets,
    expenses,
    payments,
    budgets,
    appelsDeFonds,
    gedDocuments,
    notifications,
    waterReadings,
    equipment,
    whatsappMessages,
    whatsappGatewayOnline: bRow ? Boolean(bRow.whatsapp_gateway_online) : true,
    agConfig,
    agResolutions,
    reservations,
    auditLog,
    providers,
  };
}

export function appendAuditSql(
  db: DatabaseSync,
  buildingId: string,
  actorName: string,
  actorRole: UserRole,
  actionType: string,
  entityType: string,
  entityId: string,
  summary: string
): AuditEntry {
  const timestamp = new Date().toISOString();
  const prev = db
    .prepare(`SELECT sequence, immutable_hash FROM audit_log WHERE building_id = ? ORDER BY sequence DESC LIMIT 1`)
    .get(buildingId) as { sequence: number; immutable_hash: string } | undefined;

  const prevHash = prev ? prev.immutable_hash : '0000000000000000';
  const sequence = prev ? prev.sequence + 1 : 1;
  const immutableHash = computeEntryHash(prevHash, summary, timestamp);
  const id = `aud-${buildingId}-${sequence}-${Date.now()}`;

  db.prepare(
    `INSERT INTO audit_log (id, building_id, sequence, timestamp, actor_name, actor_role, action_type, entity_type, entity_id, summary, immutable_hash)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, buildingId, sequence, timestamp, actorName, actorRole, actionType, entityType, entityId, summary, immutableHash);

  return {
    id,
    buildingId,
    sequence,
    timestamp,
    actorName,
    actorRole,
    actionType,
    entityType,
    entityId,
    summary,
    immutableHash,
  };
}

export function createNotificationSql(
  db: DatabaseSync,
  params: Omit<AppNotification, 'id' | 'createdAt'>
): AppNotification {
  const id = `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO notifications (id, building_id, target_roles_json, target_lot_id, title_fr, title_ar, body_fr, body_ar, category, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.buildingId,
    JSON.stringify(params.targetRoles),
    params.targetLotId || null,
    params.titleFr,
    params.titleAr,
    params.bodyFr,
    params.bodyAr,
    params.category,
    createdAt
  );
  return { id, createdAt, ...params };
}

export function recalculateBuildingTantiemesSql(db: DatabaseSync, buildingId: string): void {
  const row = db
    .prepare(
      `SELECT COUNT(*) as cnt, COALESCE(SUM(t_general), 0) as tg, COALESCE(SUM(t_ascenseur), 0) as ta, COALESCE(SUM(t_eau), 0) as te FROM lots WHERE building_id = ?`
    )
    .get(buildingId) as { cnt: number; tg: number; ta: number; te: number };

  db.prepare(
    `UPDATE buildings SET total_lots = ?, total_tantiemes_general = ?, total_tantiemes_ascenseur = ?, total_tantiemes_eau = ? WHERE id = ?`
  ).run(row.cnt, row.tg || 1000, row.ta || 1000, row.te || 1000, buildingId);
}
