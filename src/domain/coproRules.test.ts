import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeWaterReadings,
  buildBootstrapForRole,
  calculateFundSimulation,
  calculateLotBalances,
  calculateLotShare,
  computeBudgetAppelsPerLot,
  computeOpenBookSummary,
  computeTransparencyBulletin,
  detectPotentialDuplicateTicket,
  inferTicketMetadataFallback,
} from './coproRules';
import type {
  AgConfig,
  AgResolution,
  AnnualBudget,
  BuildingInfo,
  ExpenseEntry,
  FeatureFlagsMap,
  Lot,
  PaymentEntry,
  TenantSubscription,
  Ticket,
  UserProfile,
  WaterReading,
} from '../types/darkoum';

const sampleLots: Lot[] = [
  {
    id: 'lot-c1',
    buildingId: 'b1',
    numero: 'C1',
    etage: 'RDC',
    floorIndex: 0,
    type: 'Commerce',
    surfaceM2: 65,
    tantiemes: { general: 100, ascenseur: 0, eau: 100 },
    ownerName: 'Hassan Tazi',
    ownerType: 'bailleur_mre',
    ownerPhone: '+212661000001',
    annualAppelChargesDh: 3600,
  },
  {
    id: 'lot-a1',
    buildingId: 'b1',
    numero: 'A1',
    etage: '1er étage',
    floorIndex: 1,
    type: 'Appartement',
    surfaceM2: 110,
    tantiemes: { general: 450, ascenseur: 500, eau: 450 },
    ownerName: 'Salma Bennani',
    ownerType: 'occupant',
    ownerPhone: '+212661000002',
    annualAppelChargesDh: 4800,
  },
  {
    id: 'lot-a2',
    buildingId: 'b1',
    numero: 'A2',
    etage: '2e étage',
    floorIndex: 2,
    type: 'Appartement',
    surfaceM2: 110,
    tantiemes: { general: 450, ascenseur: 500, eau: 450 },
    ownerName: 'Omar Idrissi',
    ownerType: 'occupant',
    ownerPhone: '+212661000003',
    tenantName: 'Youssef El Amrani',
    tenantPhone: '+212661000004',
    annualAppelChargesDh: 4800,
  },
];

test('multi-key repartition exempts ground-floor commerce from elevator costs', () => {
  const elevatorRepairDh = 2000;
  const c1Share = calculateLotShare(elevatorRepairDh, sampleLots[0], sampleLots, 'ascenseur');
  const a1Share = calculateLotShare(elevatorRepairDh, sampleLots[1], sampleLots, 'ascenseur');
  const a2Share = calculateLotShare(elevatorRepairDh, sampleLots[2], sampleLots, 'ascenseur');

  assert.equal(c1Share, 0);
  assert.equal(a1Share, 1000);
  assert.equal(a2Share, 1000);

  const generalBillDh = 10000;
  assert.equal(calculateLotShare(generalBillDh, sampleLots[0], sampleLots, 'general'), 1000);
  assert.equal(calculateLotShare(generalBillDh, sampleLots[1], sampleLots, 'general'), 4500);
});

test('works fund simulator divides annual target by tantiemes', () => {
  const sim = calculateFundSimulation(12000, sampleLots, 'general');
  assert.equal(sim[0].annualShareDh, 1200);
  assert.equal(sim[0].quarterlyShareDh, 300);
  assert.equal(sim[1].annualShareDh, 5400);
});

test('computeBudgetAppelsPerLot allocates multi-key lines and 5% works fund by tantiemes', () => {
  const budget: AnnualBudget = {
    id: 'bud-test',
    buildingId: 'b1',
    year: 2027,
    title: 'Budget 2027',
    status: 'vote_ag',
    worksFundPct: 10,
    lines: [
      { id: 'l1', label: 'Gardiennage', category: 'Gardiennage', repartitionKey: 'general', annualAmountDh: 10000 },
      { id: 'l2', label: 'Ascenseur', category: 'Ascenseur', repartitionKey: 'ascenseur', annualAmountDh: 4000 },
    ],
    totalAnnualDh: 15400,
    createdBy: 'Syndic',
    createdAt: '2026-12-01T00:00:00Z',
  };

  const perLot = computeBudgetAppelsPerLot(budget, sampleLots);
  // Lines total = 14000, 10% works fund = 1400 on general key.
  // C1 (100 general, 0 ascenseur): 1000 + 0 + 140 = 1140 annual -> 285 quarterly
  assert.equal(perLot[0].annualAmountDh, 1140);
  assert.equal(perLot[0].quarterlyAmountDh, 285);
  // A1 (450 general, 500 ascenseur): 4500 + 2000 + 630 = 7130 annual -> 1782.5 quarterly
  assert.equal(perLot[1].annualAmountDh, 7130);
  assert.equal(perLot[1].quarterlyAmountDh, 1782.5);
});

test('pending CMI and un-reconciled bank transfers do not credit lot balance until validated', () => {
  const mixedPayments: PaymentEntry[] = [
    {
      id: 'p-valid',
      buildingId: 'b1',
      receiptNumber: 'REC-1',
      lotId: 'lot-a1',
      date: '2026-11-01',
      recordedAt: '2026-11-01T10:00:00Z',
      amountDh: 1200,
      method: 'Espèces',
      status: 'valide',
      referenceNote: 'T1',
      recordedBy: 'Syndic',
      hoursToRecord: 1,
    },
    {
      id: 'p-pending-vir',
      buildingId: 'b1',
      receiptNumber: 'VIR-2',
      lotId: 'lot-a1',
      date: '2026-11-02',
      recordedAt: '2026-11-02T10:00:00Z',
      amountDh: 3600,
      method: 'Virement',
      status: 'en_attente_rapprochement',
      referenceNote: 'En attente banque',
      recordedBy: 'Salma',
      hoursToRecord: 0,
    },
    {
      id: 'p-pending-cmi',
      buildingId: 'b1',
      receiptNumber: 'REC-3',
      lotId: 'lot-a2',
      date: '2026-11-03',
      recordedAt: '2026-11-03T10:00:00Z',
      amountDh: 4800,
      method: 'CMI en ligne',
      status: 'en_attente_cmi',
      referenceNote: 'Session ouverte',
      recordedBy: 'Omar',
      hoursToRecord: 0,
    },
  ];

  const balances = calculateLotBalances(sampleLots, mixedPayments, true);
  const a1 = balances.find((b) => b.lotId === 'lot-a1')!;
  const a2 = balances.find((b) => b.lotId === 'lot-a2')!;

  assert.equal(a1.paidDh, 1200);
  assert.equal(a1.balanceDueDh, 3600);
  assert.equal(a1.status, 'Solde partiel');
  assert.equal(a2.paidDh, 0);
  assert.equal(a2.balanceDueDh, 4800);
  assert.equal(a2.status, 'Impayé');
});

test('SRM 12-month rolling average flags abnormal water leak and estimates DH drift', () => {
  const baseMonths = ['2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04'];
  const readings: WaterReading[] = baseMonths.map((m, i) => ({
    id: `w-${i}`,
    buildingId: 'b1',
    month: m,
    monthLabel: m,
    indexM3: 1000 + i * 180,
    consumptionM3: 180,
    amountDh: 1620,
    source: 'SRM Casablanca-Settat (manuel)',
    recordedBy: 'Gardien',
    recordedAt: `${m}-28`,
  }));

  readings.push({
    id: 'w-leak',
    buildingId: 'b1',
    month: '2026-05',
    monthLabel: 'Mai 2026',
    indexM3: 2240,
    consumptionM3: 340,
    amountDh: 3070,
    source: 'SRM Casablanca-Settat (manuel)',
    recordedBy: 'Gardien',
    recordedAt: '2026-05-28',
  });

  const analysis = analyzeWaterReadings(readings);
  assert.equal(analysis.rollingAvg12M3, 180);
  assert.equal(analysis.isLeakDetected, true);
  assert.equal(analysis.excessM3, 160);
  assert.equal(analysis.estimatedDriftDh, 1450);
});

test('transparency bulletin penalizes expenses missing invoice scans', () => {
  const tickets: Ticket[] = [
    {
      id: 't1',
      reference: 'TK-101',
      buildingId: 'b1',
      locationLabel: 'Hall RDC',
      floorIndex: 0,
      reporterName: 'Gardien',
      reporterRole: 'gardien',
      description: 'Lampe grillée',
      category: 'Électricité',
      trade: 'Électricien',
      urgency: 'Normale',
      diagnosisSource: 'regle_auto',
      diagnosisConfidence: 0.9,
      status: 'termine',
      promisedDateLabel: 'Intervention jeudi 12 nov.',
      promisedDateIso: '2026-11-12',
      humanValidatedDelay: true,
      notifiedChannels: ['app'],
      createdAt: '2026-11-10',
      updatedAt: '2026-11-12',
      dueOnTime: true,
    },
  ];
  const expenses: ExpenseEntry[] = [
    {
      id: 'e1',
      buildingId: 'b1',
      reference: 'DEP-1',
      date: '2026-11-12',
      label: 'Réparation plomberie',
      vendor: 'Aqua Maroc',
      category: 'Plomberie',
      repartitionKey: 'general',
      amountDh: 1000,
      budgetedDh: 1000,
      hasInvoice: true,
      createdBy: 'Syndic',
      createdAt: '2026-11-12',
    },
    {
      id: 'e2',
      buildingId: 'b1',
      reference: 'DEP-2',
      date: '2026-11-13',
      label: 'Petite fourniture sans reçu',
      vendor: 'Divers',
      category: 'Entretien',
      repartitionKey: 'general',
      amountDh: 500,
      budgetedDh: 500,
      hasInvoice: false,
      createdBy: 'Syndic',
      createdAt: '2026-11-13',
    },
  ];
  const payments: PaymentEntry[] = [
    {
      id: 'p1',
      buildingId: 'b1',
      receiptNumber: 'REC-1',
      lotId: 'lot-a1',
      date: '2026-11-01',
      recordedAt: '2026-11-01T14:00:00Z',
      amountDh: 4800,
      method: 'Espèces',
      status: 'valide',
      referenceNote: 'Appel annuel',
      recordedBy: 'Syndic',
      hoursToRecord: 2,
    },
  ];

  const bulletin = computeTransparencyBulletin(tickets, expenses, payments);
  assert.equal(bulletin.invoicesAttachedPct, 50);
  assert.equal(bulletin.onTimeDelaysPct, 100);
  assert.equal(bulletin.overallScorePct, 80);
});

test('RBAC isolation hides charges, unpaid balances, and AG votes from locataire and anonymizes unpaid for coproprietaire', () => {
  const building: BuildingInfo = {
    id: 'b1',
    name: 'Résidence Al Yasmin',
    address: 'Casablanca',
    city: 'Casablanca',
    waterUtility: 'SRM Casablanca-Settat',
    totalLots: 3,
    totalTantiemesGeneral: 1000,
    totalTantiemesAscenseur: 1000,
    totalTantiemesEau: 1000,
    imageUrl: '/img.jpg',
  };
  const profiles: UserProfile[] = [
    { id: 'u-syn', name: 'Karim', role: 'syndic', phone: '+212600000001' },
    { id: 'u-cop', name: 'Salma', role: 'coproprietaire', phone: '+212661000002', lotId: 'lot-a1' },
    { id: 'u-loc', name: 'Youssef', role: 'locataire', phone: '+212661000004', lotId: 'lot-a2' },
  ];
  const agConfig: AgConfig = {
    lawFramework: 'Loi 18-00 / 41.25',
    quorumFirstCallPct: 50,
    quorumSecondCallPct: 25,
    syndicElectionMajority: 'absolue',
    worksFundRatePct: 5,
    mandateDurationMonths: 24,
    remoteParticipationEnabled: false,
    requireNotarialProxy: true,
    nextAgDate: '2026-12-15',
    juristNotice: 'Test',
  };
  const agResolutions: AgResolution[] = [
    {
      id: 'res-1',
      order: 1,
      title: 'Budget 2027',
      description: 'Validation',
      requiredMajority: 'simple',
      repartitionKey: 'general',
      intents: [],
    },
  ];
  const payments: PaymentEntry[] = [
    {
      id: 'p1',
      buildingId: 'b1',
      receiptNumber: 'REC-1',
      lotId: 'lot-a1',
      date: '2026-11-01',
      recordedAt: '2026-11-01',
      amountDh: 4800,
      method: 'Chèque',
      status: 'valide',
      referenceNote: 'Solde',
      recordedBy: 'Karim',
      hoursToRecord: 4,
    },
  ];

  const locatairePayload = buildBootstrapForRole({
    role: 'locataire',
    building,
    profiles,
    lots: sampleLots,
    tickets: [],
    expenses: [
      {
        id: 'e1',
        buildingId: 'b1',
        reference: 'DEP-1',
        date: '2026-11-01',
        label: 'Nettoyage',
        vendor: 'Clean',
        category: 'Entretien',
        repartitionKey: 'general',
        amountDh: 1200,
        budgetedDh: 1200,
        hasInvoice: true,
        createdBy: 'Karim',
        createdAt: '2026-11-01',
      },
    ],
    payments,
    waterReadings: [],
    equipment: [],
    whatsappMessages: [],
    whatsappGatewayOnline: true,
    agConfig,
    agResolutions,
    reservations: [],
    auditLog: [],
    providers: [],
  });

  assert.equal(locatairePayload.expenses.length, 0);
  assert.equal(locatairePayload.payments.length, 0);
  assert.equal(locatairePayload.lotBalances.length, 0);
  assert.equal(locatairePayload.agResolutions, undefined);
  assert.equal(locatairePayload.anonymizedUnpaidTotalDh, 0);

  const coproPayload = buildBootstrapForRole({
    role: 'coproprietaire',
    lotId: 'lot-a1',
    building,
    profiles,
    lots: sampleLots,
    tickets: [],
    expenses: [],
    payments,
    waterReadings: [],
    equipment: [],
    whatsappMessages: [],
    whatsappGatewayOnline: true,
    agConfig,
    agResolutions,
    reservations: [],
    auditLog: [],
    providers: [],
  });

  // Copropriétaire ne voit que son propre lot dans lotBalances, et un total global anonymisé pour les autres
  assert.equal(coproPayload.lotBalances.length, 1);
  assert.equal(coproPayload.lotBalances[0].lotId, 'lot-a1');
  assert.equal(coproPayload.lotBalances[0].ownerName, undefined);
  assert.equal(coproPayload.anonymizedUnpaidTotalDh, 8400); // 3600 (C1) + 4800 (A2)

  const syndicPayload = buildBootstrapForRole({
    role: 'syndic',
    building,
    profiles,
    lots: sampleLots,
    tickets: [],
    expenses: [],
    payments,
    waterReadings: [],
    equipment: [],
    whatsappMessages: [],
    whatsappGatewayOnline: true,
    agConfig,
    agResolutions,
    reservations: [],
    auditLog: [],
    providers: [],
  });

  assert.equal(syndicPayload.lotBalances.length, 3);
  assert.equal(syndicPayload.lotBalances[0].ownerName, 'Hassan Tazi');
});

test('fallback ticket inference deduces trade and detects duplicates on same floor and category', () => {
  const inferred = inferTicketMetadataFallback('Fuite sous évier cuisine', 'Lot A2');
  assert.equal(inferred.category, 'Plomberie');
  assert.equal(inferred.trade, 'Plombier');
  assert.equal(inferred.urgency, 'Urgente');
  assert.ok(inferred.promisedDateLabel.includes('Intervention proposée'));

  const existing: Ticket[] = [
    {
      id: 't1',
      reference: 'TK-1',
      buildingId: 'b1',
      locationLabel: 'Palier 2e',
      floorIndex: 2,
      reporterName: 'Omar',
      reporterRole: 'coproprietaire',
      description: 'Goutte à goutte colonne',
      category: 'Plomberie',
      trade: 'Plombier',
      urgency: 'Normale',
      diagnosisSource: 'regle_auto',
      diagnosisConfidence: 0.85,
      status: 'planifie',
      promisedDateLabel: 'Intervention jeudi',
      promisedDateIso: '2026-11-26',
      humanValidatedDelay: true,
      notifiedChannels: ['app'],
      createdAt: '2026-11-23',
      updatedAt: '2026-11-23',
    },
  ];
  const dup = detectPotentialDuplicateTicket(existing, 2, 'Plomberie');
  assert.equal(dup?.reference, 'TK-1');
});

test('computeOpenBookSummary calculates net cash balance from validated payments minus expenses and ignores pending transactions', () => {
  const expenses: ExpenseEntry[] = [
    {
      id: 'exp-1',
      buildingId: 'b1',
      reference: 'DEP-1',
      date: '2026-11-05',
      label: 'Ascenseur maintenance',
      vendor: 'Atlas Lift',
      category: 'Ascenseur',
      repartitionKey: 'ascenseur',
      amountDh: 1800,
      budgetedDh: 1800,
      hasInvoice: true,
      invoiceUrl: '/uploads/b1/lift.png',
      createdBy: 'Syndic',
      createdAt: '2026-11-05',
    },
    {
      id: 'exp-2',
      buildingId: 'b1',
      reference: 'DEP-2',
      date: '2026-11-06',
      label: 'Ampoules LED',
      vendor: 'Droguerie',
      category: 'Électricité',
      repartitionKey: 'general',
      amountDh: 200,
      budgetedDh: 200,
      hasInvoice: false,
      createdBy: 'Syndic',
      createdAt: '2026-11-06',
    },
  ];
  const payments: PaymentEntry[] = [
    {
      id: 'pay-1',
      buildingId: 'b1',
      receiptNumber: 'REC-10',
      lotId: 'lot-a1',
      date: '2026-11-01',
      recordedAt: '2026-11-01T10:00:00Z',
      amountDh: 4800,
      method: 'CMI en ligne',
      status: 'valide',
      referenceNote: 'T1-T4',
      recordedBy: 'Salma',
      hoursToRecord: 0.1,
    },
    {
      id: 'pay-2',
      buildingId: 'b1',
      receiptNumber: 'REC-11',
      lotId: 'lot-a2',
      date: '2026-11-02',
      recordedAt: '2026-11-02T10:00:00Z',
      amountDh: 2400,
      method: 'CMI en ligne',
      status: 'en_attente_cmi',
      referenceNote: 'Non confirmé',
      recordedBy: 'Omar',
      hoursToRecord: 0,
    },
  ];

  const summary = computeOpenBookSummary(sampleLots, expenses, payments);
  assert.equal(summary.totalCalledDh, 13200);
  assert.equal(summary.totalCollectedDh, 4800);
  assert.equal(summary.totalSpentDh, 2000);
  assert.equal(summary.cashBalanceDh, 2800);
  assert.equal(summary.verifiedExpensesCount, 1);
  assert.equal(summary.totalExpensesCount, 2);
});

test('superAdminData is isolated strictly to super_admin role in bootstrap payloads', () => {
  const building: BuildingInfo = {
    id: 'b1',
    name: 'Résidence Al Yasmin',
    address: 'Casablanca',
    city: 'Casablanca',
    waterUtility: 'SRM Casablanca-Settat',
    totalLots: 3,
    totalTantiemesGeneral: 1000,
    totalTantiemesAscenseur: 1000,
    totalTantiemesEau: 1000,
    imageUrl: '/img.jpg',
  };
  const profiles: UserProfile[] = [
    { id: 'u-sa', name: 'Admin SaaS', role: 'super_admin', phone: '+212600000099' },
    { id: 'u-syn', name: 'Karim', role: 'syndic', phone: '+212600000001' },
    { id: 'u-cop', name: 'Salma', role: 'coproprietaire', phone: '+212661000002', lotId: 'lot-a1' },
  ];
  const flags: FeatureFlagsMap = {
    cmi_online_payments: true,
    whatsapp_darija_reminders: true,
    open_book_live_ledger: true,
    receipt_photo_upload: true,
    automated_appels_gen: true,
    offline_pwa_mode: true,
  };
  const sub: TenantSubscription = {
    buildingId: 'b1',
    buildingName: 'Résidence Al Yasmin',
    city: 'Casablanca',
    syndicName: 'Karim',
    syndicPhone: '+212600000001',
    plan: 'pro',
    monthlyPriceDh: 490,
    billingStatus: 'actif',
    lotsCount: 3,
    nextBillingDate: '2026-12-31',
    featureFlags: flags,
    createdAt: '2026-11-01T00:00:00Z',
  };
  const baseArgs = {
    building,
    profiles,
    lots: sampleLots,
    tickets: [],
    expenses: [],
    payments: [],
    waterReadings: [],
    equipment: [],
    whatsappMessages: [],
    whatsappGatewayOnline: true,
    featureFlags: flags,
    subscription: sub,
    superAdminData: { tenants: [sub], invoices: [], mrrDh: 490 },
    agConfig: {
      lawFramework: 'Loi 18-00 / 41.25',
      quorumFirstCallPct: 50,
      quorumSecondCallPct: 25,
      syndicElectionMajority: 'absolue' as const,
      worksFundRatePct: 5,
      mandateDurationMonths: 24,
      remoteParticipationEnabled: false,
      requireNotarialProxy: true,
      nextAgDate: '2026-12-15',
      juristNotice: 'Test',
    },
    agResolutions: [],
    reservations: [],
    auditLog: [],
    providers: [],
  };

  const syndicBootstrap = buildBootstrapForRole({ ...baseArgs, role: 'syndic' });
  assert.equal(syndicBootstrap.superAdminData, undefined);

  const residentBootstrap = buildBootstrapForRole({ ...baseArgs, role: 'coproprietaire', lotId: 'lot-a1' });
  assert.equal(residentBootstrap.superAdminData, undefined);

  const superAdminBootstrap = buildBootstrapForRole({ ...baseArgs, role: 'super_admin' });
  assert.equal(superAdminBootstrap.superAdminData?.mrrDh, 490);
  assert.equal(superAdminBootstrap.superAdminData?.tenants.length, 1);
});
