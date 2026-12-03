import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AgConfig,
  AgResolution,
  AuditEntry,
  BuildingInfo,
  EquipmentItem,
  ExpenseEntry,
  Lot,
  PaymentEntry,
  Reservation,
  Ticket,
  UserProfile,
  UserRole,
  WaterReading,
  WhatsAppMessage,
} from '../src/types/darkoum';

export interface DarkoumDatabase {
  building: BuildingInfo;
  profiles: UserProfile[];
  lots: Lot[];
  tickets: Ticket[];
  expenses: ExpenseEntry[];
  payments: PaymentEntry[];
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

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'darkoum-state.json');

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

export function createSeedDatabase(): DarkoumDatabase {
  const building: BuildingInfo = {
    id: 'res-yasmin',
    name: 'Résidence Al Yasmin',
    address: '14 Rue Ibnou Sina, Maârif',
    city: 'Casablanca',
    waterUtility: 'SRM Casablanca-Settat',
    totalLots: 12,
    totalTantiemesGeneral: 1000,
    totalTantiemesAscenseur: 1000,
    totalTantiemesEau: 1000,
    imageUrl: '/src/assets/images/building_al_yasmin_1795563917611.jpg',
  };

  // 12 lots totalisant exactement 1000 tantièmes généraux, 1000 ascenseur (RDC/Commerces = 0), 1000 eau
  const lots: Lot[] = ([
    {
      id: 'lot-c1',
      numero: 'C1',
      etage: 'RDC Commerce',
      floorIndex: 0,
      type: 'Commerce',
      surfaceM2: 68,
      tantiemes: { general: 80, ascenseur: 0, eau: 60 },
      ownerName: 'Hassan Tazi (MRE)',
      ownerType: 'bailleur_mre',
      ownerPhone: '+33612457890',
      tenantName: 'Librairie Al Maârif',
      tenantPhone: '+212661112201',
      annualAppelChargesDh: 4200,
    },
    {
      id: 'lot-c2',
      numero: 'C2',
      etage: 'RDC Commerce',
      floorIndex: 0,
      type: 'Commerce',
      surfaceM2: 72,
      tantiemes: { general: 80, ascenseur: 0, eau: 80 },
      ownerName: 'Nadia Chraïbi',
      ownerType: 'bailleur_mre',
      ownerPhone: '+212661112202',
      tenantName: 'Café Al Mounir',
      tenantPhone: '+212661112299',
      annualAppelChargesDh: 4200,
    },
    {
      id: 'lot-a1',
      numero: 'A1',
      etage: '1er étage',
      floorIndex: 1,
      type: 'Appartement',
      surfaceM2: 96,
      tantiemes: { general: 82, ascenseur: 95, eau: 86 },
      ownerName: 'Rachid El Fassi',
      ownerType: 'occupant',
      ownerPhone: '+212661223301',
      annualAppelChargesDh: 4800,
    },
    {
      id: 'lot-a2',
      numero: 'A2',
      etage: '1er étage',
      floorIndex: 1,
      type: 'Appartement',
      surfaceM2: 98,
      tantiemes: { general: 84, ascenseur: 95, eau: 86 },
      ownerName: 'Salma Bennani',
      ownerType: 'occupant',
      ownerPhone: '+212661223302',
      annualAppelChargesDh: 4800,
    },
    {
      id: 'lot-a3',
      numero: 'A3',
      etage: '2e étage',
      floorIndex: 2,
      type: 'Appartement',
      surfaceM2: 96,
      tantiemes: { general: 84, ascenseur: 100, eau: 86 },
      ownerName: 'Driss Kettani',
      ownerType: 'occupant',
      ownerPhone: '+212661223303',
      annualAppelChargesDh: 4800,
    },
    {
      id: 'lot-a4',
      numero: 'A4',
      etage: '2e étage',
      floorIndex: 2,
      type: 'Appartement',
      surfaceM2: 98,
      tantiemes: { general: 84, ascenseur: 100, eau: 86 },
      ownerName: 'Omar Idrissi (Bailleur)',
      ownerType: 'bailleur_mre',
      ownerPhone: '+212661223304',
      tenantName: 'Youssef El Amrani',
      tenantPhone: '+212661223344',
      annualAppelChargesDh: 4800,
    },
    {
      id: 'lot-a5',
      numero: 'A5',
      etage: '3e étage',
      floorIndex: 3,
      type: 'Appartement',
      surfaceM2: 102,
      tantiemes: { general: 86, ascenseur: 105, eau: 86 },
      ownerName: 'Meriem Benjelloun',
      ownerType: 'occupant',
      ownerPhone: '+212661223305',
      annualAppelChargesDh: 5000,
    },
    {
      id: 'lot-a6',
      numero: 'A6',
      etage: '3e étage',
      floorIndex: 3,
      type: 'Appartement',
      surfaceM2: 100,
      tantiemes: { general: 84, ascenseur: 105, eau: 86 },
      ownerName: 'Tarik Berrada',
      ownerType: 'occupant',
      ownerPhone: '+212661223306',
      annualAppelChargesDh: 5000,
    },
    {
      id: 'lot-a7',
      numero: 'A7',
      etage: '4e étage',
      floorIndex: 4,
      type: 'Appartement',
      surfaceM2: 104,
      tantiemes: { general: 86, ascenseur: 100, eau: 86 },
      ownerName: 'Amine Lahlou',
      ownerType: 'occupant',
      ownerPhone: '+212661223307',
      annualAppelChargesDh: 5200,
    },
    {
      id: 'lot-a8',
      numero: 'A8',
      etage: '4e étage',
      floorIndex: 4,
      type: 'Appartement',
      surfaceM2: 100,
      tantiemes: { general: 84, ascenseur: 100, eau: 86 },
      ownerName: 'Kenza Sefrioui (MRE)',
      ownerType: 'bailleur_mre',
      ownerPhone: '+33698741230',
      tenantName: 'Samir Oukili',
      tenantPhone: '+212661223388',
      annualAppelChargesDh: 5200,
    },
    {
      id: 'lot-a9',
      numero: 'A9',
      etage: '5e étage',
      floorIndex: 4,
      type: 'Appartement',
      surfaceM2: 96,
      tantiemes: { general: 83, ascenseur: 100, eau: 86 },
      ownerName: 'Hajar Alaoui',
      ownerType: 'occupant',
      ownerPhone: '+212661223309',
      annualAppelChargesDh: 5000,
    },
    {
      id: 'lot-a10',
      numero: 'A10',
      etage: '5e étage',
      floorIndex: 4,
      type: 'Appartement',
      surfaceM2: 96,
      tantiemes: { general: 83, ascenseur: 100, eau: 86 },
      ownerName: 'Mehdi Mansouri',
      ownerType: 'occupant',
      ownerPhone: '+212661223310',
      annualAppelChargesDh: 5000,
    },
  ] as Array<Omit<Lot, 'buildingId'>>).map((l) => ({ ...l, buildingId: 'res-yasmin' }));

  const profiles: UserProfile[] = [
    {
      id: 'prof-syndic',
      name: 'Karim El Ouafi',
      role: 'syndic',
      phone: '+212661001001',
    },
    {
      id: 'prof-gardien',
      name: 'Si Ahmed (Gardien)',
      role: 'gardien',
      phone: '+212661002002',
    },
    {
      id: 'prof-copro',
      name: 'Salma Bennani (Lot A2)',
      role: 'coproprietaire',
      phone: '+212661223302',
      lotId: 'lot-a2',
    },
    {
      id: 'prof-mre',
      name: 'Hassan Tazi (MRE · Lot C1)',
      role: 'coproprietaire',
      phone: '+33612457890',
      lotId: 'lot-c1',
    },
    {
      id: 'prof-locataire',
      name: 'Youssef El Amrani (Locataire A4)',
      role: 'locataire',
      phone: '+212661223344',
      lotId: 'lot-a4',
    },
    {
      id: 'prof-cs',
      name: 'Driss Kettani (Conseil Syndical)',
      role: 'conseil_syndical',
      phone: '+212661223303',
      lotId: 'lot-a3',
    },
    {
      id: 'prov-plomb',
      name: 'SARL Aqua-Maroc (Plomberie)',
      role: 'prestataire',
      phone: '+212522123456',
      companyName: 'SARL Aqua-Maroc',
      trade: 'Plombier',
    },
  ];

  const providers = [
    { id: 'prov-plomb', name: 'SARL Aqua-Maroc', trade: 'Plombier', phone: '+212522123456' },
    { id: 'prov-asc', name: 'Maghreb Ascenseurs', trade: 'Ascensoriste', phone: '+212522458900' },
    { id: 'prov-elec', name: 'Casa Éclairage Services', trade: 'Électricien', phone: '+212522987410' },
    { id: 'prov-etanch', name: 'Atlas Étanchéité', trade: 'Étancheur', phone: '+212522334455' },
  ];

  const tickets: Ticket[] = [
    {
      id: 'tk-101',
      reference: 'TK-101',
      buildingId: 'res-yasmin',
      lotId: 'lot-a4',
      locationLabel: 'Colonne eau · 2e étage (près A4)',
      floorIndex: 2,
      reporterName: 'Youssef El Amrani',
      reporterRole: 'locataire',
      description: 'Suintement continu sur le raccord en cuivre sous la gaine palière du 2e étage.',
      photoUrl: '/src/assets/images/leak_pipe_photo_1795563918805.jpg',
      category: 'Plomberie',
      trade: 'Plombier',
      urgency: 'Urgente',
      diagnosisSource: 'ia_gemini',
      diagnosisConfidence: 0.94,
      aiProposedNote: 'Fuite active détectée sur raccord laiton/cuivre — intervention plombier recommandée sous 24h.',
      status: 'mandate',
      promisedDateLabel: 'Intervention prévue jeudi 26 nov.',
      promisedDateIso: '2026-11-26',
      humanValidatedDelay: true,
      assignedProviderId: 'prov-plomb',
      assignedProviderName: 'SARL Aqua-Maroc',
      providerToken: 'mnd-101-aqua',
      notifiedChannels: ['app', 'whatsapp_darija'],
      createdAt: '2026-11-23T09:15:00Z',
      updatedAt: '2026-11-23T10:02:00Z',
      dueOnTime: true,
    },
    {
      id: 'tk-102',
      reference: 'TK-102',
      buildingId: 'res-yasmin',
      locationLabel: 'Ascenseur · Hall RDC',
      floorIndex: 0,
      reporterName: 'Si Ahmed (Gardien)',
      reporterRole: 'gardien',
      description: 'Bouton d’appel palier RDC ne s’allume plus et fermeture porte lente.',
      photoUrl: '/src/assets/images/elevator_panel_photo_1795563918423.jpg',
      category: 'Ascenseur',
      trade: 'Ascensoriste',
      urgency: 'Normale',
      diagnosisSource: 'regle_auto',
      diagnosisConfidence: 0.89,
      status: 'planifie',
      promisedDateLabel: 'Intervention prévue vendredi 27 nov.',
      promisedDateIso: '2026-11-27',
      humanValidatedDelay: true,
      assignedProviderId: 'prov-asc',
      assignedProviderName: 'Maghreb Ascenseurs',
      providerToken: 'mnd-102-asc',
      notifiedChannels: ['app'],
      createdAt: '2026-11-22T14:20:00Z',
      updatedAt: '2026-11-22T16:10:00Z',
      dueOnTime: true,
    },
    {
      id: 'tk-103',
      reference: 'TK-103',
      buildingId: 'res-yasmin',
      lotId: 'lot-a2',
      locationLabel: 'Palier 1er étage',
      floorIndex: 1,
      reporterName: 'Salma Bennani',
      reporterRole: 'coproprietaire',
      description: 'Minuterie d’éclairage du palier reste bloquée en continu.',
      category: 'Électricité',
      trade: 'Électricien',
      urgency: 'Normale',
      diagnosisSource: 'regle_auto',
      diagnosisConfidence: 0.91,
      status: 'termine',
      promisedDateLabel: 'Terminé le 18 nov.',
      promisedDateIso: '2026-11-18',
      humanValidatedDelay: true,
      assignedProviderId: 'prov-elec',
      assignedProviderName: 'Casa Éclairage Services',
      providerReport: 'Remplacement du télérupteur dans le tableau du 1er étage. Test validé avec le gardien.',
      notifiedChannels: ['app', 'whatsapp_darija'],
      createdAt: '2026-11-16T08:40:00Z',
      updatedAt: '2026-11-18T11:30:00Z',
      completedAt: '2026-11-18T11:30:00Z',
      dueOnTime: true,
    },
    {
      id: 'tk-104',
      reference: 'TK-104',
      buildingId: 'res-yasmin',
      locationLabel: 'Terrasse commune · Évacuation Nord',
      floorIndex: 4,
      reporterName: 'Si Ahmed (Gardien)',
      reporterRole: 'gardien',
      description: 'Accumulation d’eau autour de la gargouille nord après les pluies.',
      category: 'Étanchéité',
      trade: 'Étancheur',
      urgency: 'Normale',
      diagnosisSource: 'regle_auto',
      diagnosisConfidence: 0.87,
      status: 'nouveau',
      promisedDateLabel: 'Proposition : intervention lundi 30 nov.',
      promisedDateIso: '2026-11-30',
      humanValidatedDelay: false,
      notifiedChannels: ['app'],
      createdAt: '2026-11-24T08:10:00Z',
      updatedAt: '2026-11-24T08:10:00Z',
      dueOnTime: true,
    },
  ];

  const expenses: ExpenseEntry[] = ([
    {
      id: 'exp-1',
      reference: 'DEP-2026-041',
      date: '2026-11-12',
      label: 'Réparation fuite colonne + mitigeur local gardien',
      vendor: 'SARL Plomberie Aqua-Maroc',
      category: 'Plomberie',
      repartitionKey: 'general',
      amountDh: 4026,
      budgetedDh: 3800,
      hasInvoice: true,
      invoiceUrl: '/src/assets/images/invoice_plumbing_scan_1795563918659.jpg',
      invoiceNumber: 'FRM-2026-1102',
      createdBy: 'Karim El Ouafi',
      createdAt: '2026-11-12T15:30:00Z',
    },
    {
      id: 'exp-2',
      reference: 'DEP-2026-042',
      date: '2026-11-05',
      label: 'Contrat trimestriel maintenance ascenseur',
      vendor: 'Maghreb Ascenseurs',
      category: 'Ascenseur',
      repartitionKey: 'ascenseur',
      amountDh: 4500,
      budgetedDh: 4500,
      hasInvoice: true,
      invoiceUrl: '/src/assets/images/invoice_plumbing_scan_1795563918659.jpg',
      invoiceNumber: 'MA-2026-884',
      createdBy: 'Karim El Ouafi',
      createdAt: '2026-11-05T11:00:00Z',
    },
    {
      id: 'exp-3',
      reference: 'DEP-2026-043',
      date: '2026-11-03',
      label: 'Facture eau parties communes & surpresseur',
      vendor: 'SRM Casablanca-Settat',
      category: 'Eau SRM',
      repartitionKey: 'eau',
      amountDh: 3070,
      budgetedDh: 1620,
      hasInvoice: true,
      invoiceUrl: '/src/assets/images/invoice_plumbing_scan_1795563918659.jpg',
      invoiceNumber: 'SRM-112026-99',
      createdBy: 'Karim El Ouafi',
      createdAt: '2026-11-03T16:45:00Z',
    },
    {
      id: 'exp-4',
      reference: 'DEP-2026-044',
      date: '2026-11-01',
      label: 'Salaire & charges sociales gardien (Novembre)',
      vendor: 'Paie Gardiennage',
      category: 'Gardiennage',
      repartitionKey: 'general',
      amountDh: 3850,
      budgetedDh: 3850,
      hasInvoice: true,
      invoiceUrl: '/src/assets/images/invoice_plumbing_scan_1795563918659.jpg',
      invoiceNumber: 'BP-112026',
      createdBy: 'Karim El Ouafi',
      createdAt: '2026-11-01T10:00:00Z',
    },
    {
      id: 'exp-5',
      reference: 'DEP-2026-045',
      date: '2026-11-18',
      label: 'Remplacement télérupteur palier 1er étage',
      vendor: 'Casa Éclairage Services',
      category: 'Électricité',
      repartitionKey: 'general',
      amountDh: 680,
      budgetedDh: 750,
      hasInvoice: true,
      invoiceUrl: '/src/assets/images/invoice_plumbing_scan_1795563918659.jpg',
      invoiceNumber: 'CES-449',
      createdBy: 'Karim El Ouafi',
      createdAt: '2026-11-18T12:15:00Z',
    },
    {
      id: 'exp-6',
      reference: 'DEP-2026-046',
      date: '2026-11-19',
      label: 'Produits nettoyage & ampoules LED (achat comptant sans facture)',
      vendor: 'Droguerie Maârif',
      category: 'Entretien',
      repartitionKey: 'general',
      amountDh: 320,
      budgetedDh: 350,
      hasInvoice: false,
      createdBy: 'Karim El Ouafi',
      createdAt: '2026-11-19T17:20:00Z',
    },
  ] as Array<Omit<ExpenseEntry, 'buildingId'>>).map((e) => ({ ...e, buildingId: 'res-yasmin' }));

  const payments: PaymentEntry[] = ([
    {
      id: 'pay-1',
      receiptNumber: 'REC-2026-011',
      lotId: 'lot-a2',
      date: '2026-10-08',
      recordedAt: '2026-10-08T14:20:00Z',
      amountDh: 3600,
      method: 'Chèque',
      referenceNote: 'Chèque BMCE n°448120 (T1-T3)',
      recordedBy: 'Karim El Ouafi',
      hoursToRecord: 3,
    },
    {
      id: 'pay-2',
      receiptNumber: 'REC-2026-012',
      lotId: 'lot-a1',
      date: '2026-10-12',
      recordedAt: '2026-10-12T10:15:00Z',
      amountDh: 4800,
      method: 'Virement',
      referenceNote: 'Virement annuel complet',
      recordedBy: 'Karim El Ouafi',
      hoursToRecord: 2,
    },
    {
      id: 'pay-3',
      receiptNumber: 'REC-2026-013',
      lotId: 'lot-c1',
      date: '2026-10-15',
      recordedAt: '2026-10-15T16:00:00Z',
      amountDh: 4200,
      method: 'Virement',
      referenceNote: 'Virement MRE annuel',
      recordedBy: 'Karim El Ouafi',
      hoursToRecord: 4,
    },
    {
      id: 'pay-4',
      receiptNumber: 'REC-2026-014',
      lotId: 'lot-a3',
      date: '2026-11-02',
      recordedAt: '2026-11-02T11:10:00Z',
      amountDh: 4800,
      method: 'Espèces',
      referenceNote: 'Remise en main propre au gardien/syndic',
      recordedBy: 'Karim El Ouafi',
      hoursToRecord: 1,
    },
    {
      id: 'pay-5',
      receiptNumber: 'REC-2026-015',
      lotId: 'lot-a5',
      date: '2026-11-04',
      recordedAt: '2026-11-04T09:40:00Z',
      amountDh: 5000,
      method: 'Chèque',
      referenceNote: 'Chèque Attijariwafa n°901233',
      recordedBy: 'Karim El Ouafi',
      hoursToRecord: 2,
    },
    {
      id: 'pay-6',
      receiptNumber: 'REC-2026-016',
      lotId: 'lot-a6',
      date: '2026-11-06',
      recordedAt: '2026-11-06T17:30:00Z',
      amountDh: 2500,
      method: 'Espèces',
      referenceNote: 'Acompte S1',
      recordedBy: 'Karim El Ouafi',
      hoursToRecord: 2,
    },
    {
      id: 'pay-7',
      receiptNumber: 'REC-2026-017',
      lotId: 'lot-a7',
      date: '2026-11-10',
      recordedAt: '2026-11-10T12:00:00Z',
      amountDh: 5200,
      method: 'CMI en ligne',
      referenceNote: 'Paiement carte CMI #883920',
      recordedBy: 'Système CMI',
      hoursToRecord: 0.2,
    },
    {
      id: 'pay-8',
      receiptNumber: 'REC-2026-018',
      lotId: 'lot-a9',
      date: '2026-11-14',
      recordedAt: '2026-11-14T15:00:00Z',
      amountDh: 5000,
      method: 'Chèque',
      referenceNote: 'Chèque CIH n°77102',
      recordedBy: 'Karim El Ouafi',
      hoursToRecord: 3,
    },
  ] as Array<Omit<PaymentEntry, 'buildingId' | 'status'>>).map((p) => ({
    ...p,
    buildingId: 'res-yasmin',
    status: 'valide' as const,
  }));

  // 12 mois normaux (~180 m3, ~1 620 DH) + Novembre 2026 à 340 m3 (3 070 DH => +1 450 DH de dérive !)
  const monthsData: Array<[string, string, number, number]> = [
    ['2025-11', 'Nov 25', 175, 1575],
    ['2025-12', 'Déc 25', 182, 1638],
    ['2026-01', 'Jan 26', 178, 1602],
    ['2026-02', 'Fév 26', 170, 1530],
    ['2026-03', 'Mar 26', 184, 1656],
    ['2026-04', 'Avr 26', 180, 1620],
    ['2026-05', 'Mai 26', 185, 1665],
    ['2026-06', 'Juin 26', 188, 1692],
    ['2026-07', 'Juil 26', 190, 1710],
    ['2026-08', 'Août 26', 172, 1548],
    ['2026-09', 'Sep 26', 179, 1611],
    ['2026-10', 'Oct 26', 177, 1593],
    ['2026-11', 'Nov 26', 340, 3070],
  ];

  let runningIndex = 12400;
  const waterReadings: WaterReading[] = monthsData.map(([month, monthLabel, consumptionM3, amountDh], i) => {
    runningIndex += consumptionM3;
    return {
      id: `srm-${i + 1}`,
      month,
      monthLabel,
      indexM3: runningIndex,
      consumptionM3,
      amountDh,
      source: 'SRM Casablanca-Settat (manuel)',
      recordedBy: i === monthsData.length - 1 ? 'Si Ahmed (Gardien)' : 'Karim El Ouafi',
      recordedAt: `${month}-24`,
    };
  });

  const equipment: EquipmentItem[] = [
    {
      id: 'eq-1',
      name: 'Ascenseur Principal (6 personnes)',
      category: 'Ascenseur',
      floorLabel: 'Sous-sol -> 5e étage',
      installedYear: 2019,
      healthStatus: 'À surveiller',
      lastMaintenanceDate: '2026-11-05',
      nextDueDate: '2027-02-05',
      cumulativeCostDh: 18400,
      vendorName: 'Maghreb Ascenseurs',
    },
    {
      id: 'eq-2',
      name: 'Surpresseur & Bâche à eau potable',
      category: 'Plomberie',
      floorLabel: 'Sous-sol technique',
      installedYear: 2020,
      healthStatus: 'Intervention requise',
      lastMaintenanceDate: '2026-08-14',
      nextDueDate: '2026-11-28',
      cumulativeCostDh: 9250,
      vendorName: 'SARL Aqua-Maroc',
    },
    {
      id: 'eq-3',
      name: 'Portail motorisé parking',
      category: 'Sécurité',
      floorLabel: 'RDC Accès parking',
      installedYear: 2021,
      healthStatus: 'Nominal',
      lastMaintenanceDate: '2026-10-18',
      nextDueDate: '2027-04-18',
      cumulativeCostDh: 4100,
      vendorName: 'Casa Éclairage Services',
    },
    {
      id: 'eq-4',
      name: 'Étanchéité terrasse commune',
      category: 'Étanchéité',
      floorLabel: 'Terrasse',
      installedYear: 2018,
      healthStatus: 'À surveiller',
      lastMaintenanceDate: '2025-11-20',
      nextDueDate: '2026-12-01',
      cumulativeCostDh: 14600,
      vendorName: 'Atlas Étanchéité',
    },
    {
      id: 'eq-5',
      name: 'Tableau TGBT & Minuteries LED',
      category: 'Électricité',
      floorLabel: 'RDC / Paliers',
      installedYear: 2022,
      healthStatus: 'Nominal',
      lastMaintenanceDate: '2026-11-18',
      nextDueDate: '2027-05-18',
      cumulativeCostDh: 2480,
      vendorName: 'Casa Éclairage Services',
    },
  ];

  const whatsappMessages: WhatsAppMessage[] = [
    {
      id: 'wa-1',
      direction: 'outbound',
      phone: '+212661223344',
      senderLabel: 'Darkoum · Syndic',
      lotId: 'lot-a4',
      language: 'darija',
      body: 'Salam Si Youssef, le plombier SARL Aqua-Maroc ghadi yji nhar l-khmis 26 nov bin 10h u 12h pour TK-101.',
      timestamp: '2026-11-23T10:05:00Z',
      linkedTicketId: 'tk-101',
      templateName: 'intervention_planifiee_darija',
      deliveryStatus: 'envoyé',
    },
    {
      id: 'wa-2',
      direction: 'inbound',
      phone: '+212661223305',
      senderLabel: 'Meriem Benjelloun (A5)',
      lotId: 'lot-a5',
      language: 'darija',
      body: 'Salam Karim, l-interphone dial l-bab l-kbir ma bqach kay-sonni f A5 men l-bareh.',
      timestamp: '2026-11-24T09:12:00Z',
      deliveryStatus: 'reçu',
    },
    {
      id: 'wa-3',
      direction: 'outbound',
      phone: '+212661223302',
      senderLabel: 'Darkoum · Syndic',
      lotId: 'lot-a2',
      language: 'fr',
      body: 'Bonjour Mme Bennani, votre ticket TK-103 (minuterie 1er étage) a été clôturé le 18 nov. Facture disponible dans "Où va mon argent".',
      timestamp: '2026-11-18T11:40:00Z',
      linkedTicketId: 'tk-103',
      templateName: 'cloture_ticket_fr',
      deliveryStatus: 'envoyé',
    },
  ];

  const agConfig: AgConfig = {
    lawFramework: 'Loi 18-00 modifiée par 106-12 & Loi 41.25 (BO n° 7526 du 16 juillet 2026)',
    quorumFirstCallPct: 50,
    quorumSecondCallPct: 25,
    syndicElectionMajority: 'absolue',
    worksFundRatePct: 5,
    mandateDurationMonths: 24,
    remoteParticipationEnabled: false,
    requireNotarialProxy: true,
    nextAgDate: '2026-12-19',
    juristNotice:
      'Paramètres modifiables par immeuble : en V1, l’application prépare l’AG (convocations, intentions par lot, procurations notariées/adoul Loi 41.25) sans se substituer au vote formel en assemblée.',
  };

  const agResolutions: AgResolution[] = [
    {
      id: 'res-1',
      order: 1,
      title: 'Approbation des comptes 2026 & quitus au syndic',
      description: 'Validation du journal des dépenses et des pièces justificatives (exercice clos au 30 nov. 2026).',
      requiredMajority: 'simple',
      repartitionKey: 'general',
      intents: [
        {
          lotId: 'lot-a1',
          lotNumero: 'A1',
          tantiemesGeneral: 82,
          choice: 'pour',
          proxyType: 'direct',
          updatedAt: '2026-11-20',
        },
        {
          lotId: 'lot-a3',
          lotNumero: 'A3',
          tantiemesGeneral: 84,
          choice: 'pour',
          proxyType: 'direct',
          updatedAt: '2026-11-21',
        },
        {
          lotId: 'lot-c1',
          lotNumero: 'C1',
          tantiemesGeneral: 80,
          choice: 'pour',
          proxyType: 'procuration_notariee',
          proxyReference: 'Notaire Me Berrada — Acte #2026-814',
          updatedAt: '2026-11-22',
        },
      ],
    },
    {
      id: 'res-2',
      order: 2,
      title: 'Réfection étanchéité terrasse Nord & remplacement clapet surpresseur',
      description: 'Devis Atlas Étanchéité + Aqua-Maroc suite à l’alerte de dérive SRM (1 450 DH/mois).',
      requiredMajority: 'absolue',
      estimatedBudgetDh: 28000,
      repartitionKey: 'general',
      intents: [
        {
          lotId: 'lot-a1',
          lotNumero: 'A1',
          tantiemesGeneral: 82,
          choice: 'pour',
          proxyType: 'direct',
          updatedAt: '2026-11-20',
        },
        {
          lotId: 'lot-a3',
          lotNumero: 'A3',
          tantiemesGeneral: 84,
          choice: 'pour',
          proxyType: 'direct',
          updatedAt: '2026-11-21',
        },
      ],
    },
    {
      id: 'res-3',
      order: 3,
      title: 'Création du fonds de réserve travaux (5 % du budget annuel)',
      description: 'Provision annuelle dédiée aux gros équipements (ascenseur, étanchéité), rattachée aux tantièmes généraux.',
      requiredMajority: 'trois_quarts',
      estimatedBudgetDh: 12000,
      repartitionKey: 'general',
      intents: [
        {
          lotId: 'lot-a3',
          lotNumero: 'A3',
          tantiemesGeneral: 84,
          choice: 'pour',
          proxyType: 'direct',
          updatedAt: '2026-11-21',
        },
      ],
    },
  ];

  const reservations: Reservation[] = [
    {
      id: 'rsv-1',
      spaceName: 'Terrasse commune (séchoir / événement)',
      lotId: 'lot-a4',
      residentName: 'Youssef El Amrani',
      date: '2026-11-28',
      slot: '14h00 - 18h00',
      status: 'Confirmée',
      createdAt: '2026-11-22T15:00:00Z',
    },
  ];

  const rawAudit: Array<Omit<AuditEntry, 'sequence' | 'immutableHash'>> = [
    {
      id: 'aud-1',
      timestamp: '2026-11-12T15:30:00Z',
      actorName: 'Karim El Ouafi',
      actorRole: 'syndic',
      actionType: 'DEPENSE_ENREGISTREE',
      entityType: 'Expense',
      entityId: 'DEP-2026-041',
      summary: 'Dépense 4 026 DH (SARL Aqua-Maroc) enregistrée avec facture scannée FRM-2026-1102.',
    },
    {
      id: 'aud-2',
      timestamp: '2026-11-18T11:30:00Z',
      actorName: 'Casa Éclairage Services',
      actorRole: 'prestataire',
      actionType: 'INTERVENTION_CLOTUREE',
      entityType: 'Ticket',
      entityId: 'TK-103',
      summary: 'Clôture ticket TK-103 dans les délais promis (18 nov.).',
    },
    {
      id: 'aud-3',
      timestamp: '2026-11-19T17:20:00Z',
      actorName: 'Karim El Ouafi',
      actorRole: 'syndic',
      actionType: 'DEPENSE_SANS_PIECE',
      entityType: 'Expense',
      entityId: 'DEP-2026-046',
      summary: 'Dépense 320 DH (Droguerie Maârif) enregistrée sans pièce justificative — impacte le bulletin de transparence.',
    },
    {
      id: 'aud-4',
      timestamp: '2026-11-23T10:02:00Z',
      actorName: 'Karim El Ouafi',
      actorRole: 'syndic',
      actionType: 'TICKET_MANDATE',
      entityType: 'Ticket',
      entityId: 'TK-101',
      summary: 'Mandat envoyé à SARL Aqua-Maroc · Date engagée : jeudi 26 nov. · Notification Darija envoyée.',
    },
    {
      id: 'aud-5',
      timestamp: '2026-11-24T08:15:00Z',
      actorName: 'Si Ahmed (Gardien)',
      actorRole: 'gardien',
      actionType: 'RELEVE_SRM_SAISI',
      entityType: 'WaterReading',
      entityId: '2026-11',
      summary: 'Relevé SRM Casablanca-Settat Nov 26 saisi : 340 m³ (3 070 DH). Alerte dérive +1 450 DH/mois déclenchée.',
    },
  ];

  let prevHash = '0000000000000000';
  const auditLog: AuditEntry[] = rawAudit.map((entry, idx) => {
    const immutableHash = computeEntryHash(prevHash, entry.summary, entry.timestamp);
    prevHash = immutableHash;
    return {
      ...entry,
      sequence: idx + 1,
      immutableHash,
    };
  });

  return {
    building,
    profiles,
    lots,
    tickets,
    expenses,
    payments,
    waterReadings,
    equipment,
    whatsappMessages,
    whatsappGatewayOnline: true,
    agConfig,
    agResolutions,
    reservations,
    auditLog,
    providers,
  };
}

export function loadDatabase(): DarkoumDatabase {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    const seeded = createSeedDatabase();
    saveDatabase(seeded);
    return seeded;
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf-8');
    return JSON.parse(raw) as DarkoumDatabase;
  } catch {
    const seeded = createSeedDatabase();
    saveDatabase(seeded);
    return seeded;
  }
}

export function saveDatabase(db: DarkoumDatabase): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpPath, DB_PATH);
}

export function appendAudit(
  db: DarkoumDatabase,
  actorName: string,
  actorRole: UserRole,
  actionType: string,
  entityType: string,
  entityId: string,
  summary: string
): AuditEntry {
  const timestamp = new Date().toISOString();
  const prev = db.auditLog[db.auditLog.length - 1];
  const prevHash = prev ? prev.immutableHash : '0000000000000000';
  const sequence = prev ? prev.sequence + 1 : 1;
  const immutableHash = computeEntryHash(prevHash, summary, timestamp);
  const entry: AuditEntry = {
    id: `aud-${sequence}-${Date.now()}`,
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
  db.auditLog.push(entry);
  return entry;
}
