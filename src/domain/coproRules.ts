import type {
  AgConfig,
  AgResolution,
  AnnualBudget,
  AppelDeFonds,
  AppNotification,
  AuditEntry,
  BillingInvoice,
  BootstrapPayload,
  BuildingInfo,
  EquipmentItem,
  ExpenseEntry,
  FeatureFlagsMap,
  GedDocument,
  Lot,
  LotBalanceSummary,
  LotMutation,
  OpenBookSummary,
  PaymentEntry,
  RepartitionKey,
  Reservation,
  TenantSubscription,
  Ticket,
  TicketUrgency,
  TransparencyBulletin,
  UserProfile,
  UserRole,
  WaterAnalysisResult,
  WaterReading,
  WhatsAppMessage,
} from '../types/darkoum';

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function getTotalTantiemesForKey(lots: Lot[], key: RepartitionKey): number {
  return lots.reduce((sum, lot) => sum + (lot.tantiemes[key] || 0), 0);
}

export function calculateLotShare(
  totalAmountDh: number,
  lot: Lot,
  allLots: Lot[],
  key: RepartitionKey
): number {
  const totalTantiemes = getTotalTantiemesForKey(allLots, key);
  if (totalTantiemes <= 0) return 0;
  const lotTantiemes = lot.tantiemes[key] || 0;
  if (lotTantiemes <= 0) return 0;
  return roundMoney((totalAmountDh * lotTantiemes) / totalTantiemes);
}

export function calculateFundSimulation(
  annualTargetDh: number,
  lots: Lot[],
  key: RepartitionKey = 'general'
): Array<{
  lotId: string;
  numero: string;
  etage: string;
  type: 'Appartement' | 'Commerce';
  tantiemes: number;
  annualShareDh: number;
  quarterlyShareDh: number;
  monthlyShareDh: number;
}> {
  const totalTantiemes = getTotalTantiemesForKey(lots, key);
  return lots.map((lot) => {
    const t = lot.tantiemes[key] || 0;
    const annual = totalTantiemes > 0 ? roundMoney((annualTargetDh * t) / totalTantiemes) : 0;
    return {
      lotId: lot.id,
      numero: lot.numero,
      etage: lot.etage,
      type: lot.type,
      tantiemes: t,
      annualShareDh: annual,
      quarterlyShareDh: roundMoney(annual / 4),
      monthlyShareDh: roundMoney(annual / 12),
    };
  });
}

export function computeBudgetAppelsPerLot(
  budget: AnnualBudget,
  lots: Lot[]
): Array<{ lotId: string; lotNumero: string; annualAmountDh: number; quarterlyAmountDh: number }> {
  const totalsByLot = new Map<string, number>();
  for (const lot of lots) totalsByLot.set(lot.id, 0);

  for (const line of budget.lines) {
    const keyTotal = getTotalTantiemesForKey(lots, line.repartitionKey);
    if (keyTotal <= 0) continue;
    for (const lot of lots) {
      const share = roundMoney((line.annualAmountDh * (lot.tantiemes[line.repartitionKey] || 0)) / keyTotal);
      totalsByLot.set(lot.id, roundMoney((totalsByLot.get(lot.id) || 0) + share));
    }
  }

  // Add Works Fund (Fonds travaux %) strictly on 'general' key
  const linesTotal = budget.lines.reduce((s, l) => s + l.annualAmountDh, 0);
  const worksFundDh = roundMoney((linesTotal * (budget.worksFundPct || 0)) / 100);
  if (worksFundDh > 0) {
    const generalTotal = getTotalTantiemesForKey(lots, 'general');
    if (generalTotal > 0) {
      for (const lot of lots) {
        const wfShare = roundMoney((worksFundDh * (lot.tantiemes.general || 0)) / generalTotal);
        totalsByLot.set(lot.id, roundMoney((totalsByLot.get(lot.id) || 0) + wfShare));
      }
    }
  }

  return lots.map((lot) => {
    const annualAmountDh = roundMoney(totalsByLot.get(lot.id) || 0);
    return {
      lotId: lot.id,
      lotNumero: lot.numero,
      annualAmountDh,
      quarterlyAmountDh: roundMoney(annualAmountDh / 4),
    };
  });
}

export function calculateLotBalances(
  lots: Lot[],
  payments: PaymentEntry[],
  includeOwnerNames: boolean
): LotBalanceSummary[] {
  const paidByLot = new Map<string, number>();
  for (const p of payments) {
    // Only validated payments reduce balance due (pending CMI/transfers are kept in reconciliation queue)
    if (p.status && p.status !== 'valide') continue;
    paidByLot.set(p.lotId, roundMoney((paidByLot.get(p.lotId) || 0) + p.amountDh));
  }

  return lots.map((lot) => {
    const paid = paidByLot.get(lot.id) || 0;
    const balanceDue = roundMoney(Math.max(0, lot.annualAppelChargesDh - paid));
    let status: LotBalanceSummary['status'] = 'À jour';
    if (balanceDue > 0 && paid > 0) status = 'Solde partiel';
    else if (balanceDue > 0 && paid === 0) status = 'Impayé';

    return {
      lotId: lot.id,
      lotNumero: lot.numero,
      etage: lot.etage,
      type: lot.type,
      ...(includeOwnerNames ? { ownerName: lot.ownerName } : {}),
      tantiemes: lot.tantiemes,
      annualAppelDh: lot.annualAppelChargesDh,
      paidDh: paid,
      balanceDueDh: balanceDue,
      status,
    };
  });
}

export function analyzeWaterReadings(
  readings: WaterReading[],
  thresholdMultiplier = 1.25
): WaterAnalysisResult {
  const sorted = [...readings].sort((a, b) => a.month.localeCompare(b.month));
  if (sorted.length === 0) {
    return {
      latestReading: null,
      rollingAvg12M3: 0,
      rollingAvg12Dh: 0,
      thresholdM3: 0,
      isLeakDetected: false,
      excessM3: 0,
      estimatedDriftDh: 0,
      series: [],
    };
  }

  const series = sorted.map((reading, idx) => {
    const start = Math.max(0, idx - 12);
    const windowReadings = sorted.slice(start, idx);
    const baseline =
      windowReadings.length > 0
        ? windowReadings.reduce((acc, r) => acc + r.consumptionM3, 0) / windowReadings.length
        : reading.consumptionM3;
    const rollingAvgM3 = Math.round(baseline * 10) / 10;
    const isAnomaly =
      windowReadings.length >= 3 && reading.consumptionM3 > rollingAvgM3 * thresholdMultiplier;
    return {
      ...reading,
      rollingAvgM3,
      isAnomaly,
    };
  });

  const latest = series[series.length - 1];
  const priorWindow = sorted.slice(Math.max(0, sorted.length - 13), sorted.length - 1);
  const avg12M3 =
    priorWindow.length > 0
      ? Math.round((priorWindow.reduce((s, r) => s + r.consumptionM3, 0) / priorWindow.length) * 10) / 10
      : latest.consumptionM3;
  const avg12Dh =
    priorWindow.length > 0
      ? roundMoney(priorWindow.reduce((s, r) => s + r.amountDh, 0) / priorWindow.length)
      : latest.amountDh;

  const thresholdM3 = Math.round(avg12M3 * thresholdMultiplier * 10) / 10;
  const isLeakDetected = priorWindow.length >= 3 && latest.consumptionM3 > thresholdM3;
  const excessM3 = isLeakDetected ? Math.round((latest.consumptionM3 - avg12M3) * 10) / 10 : 0;
  const estimatedDriftDh = isLeakDetected ? roundMoney(Math.max(0, latest.amountDh - avg12Dh)) : 0;

  return {
    latestReading: latest,
    rollingAvg12M3: avg12M3,
    rollingAvg12Dh: avg12Dh,
    thresholdM3,
    isLeakDetected,
    excessM3,
    estimatedDriftDh,
    series,
  };
}

export function computeTransparencyBulletin(
  tickets: Ticket[],
  expenses: ExpenseEntry[],
  payments: PaymentEntry[]
): TransparencyBulletin {
  const trackedTickets = tickets.filter((t) => t.status === 'termine' || t.humanValidatedDelay);
  const onTimeCount = trackedTickets.filter((t) => t.dueOnTime !== false).length;
  const onTimeDelaysPct =
    trackedTickets.length > 0 ? Math.round((onTimeCount / trackedTickets.length) * 100) : 100;

  const activeExpenses = expenses.filter((e) => !e.isReversal && e.amountDh > 0);
  const invoicesAttachedCount = activeExpenses.filter((e) => e.hasInvoice).length;
  const invoicesAttachedPct =
    activeExpenses.length > 0
      ? Math.round((invoicesAttachedCount / activeExpenses.length) * 100)
      : 100;

  const totalBudgetedDh = roundMoney(expenses.reduce((s, e) => s + e.budgetedDh, 0));
  const totalActualDh = roundMoney(expenses.reduce((s, e) => s + e.amountDh, 0));
  const budgetVariancePct =
    totalBudgetedDh > 0
      ? Math.round(((totalActualDh - totalBudgetedDh) / totalBudgetedDh) * 1000) / 10
      : 0;

  const validPayments = payments.filter((p) => !p.status || p.status === 'valide');
  const avgPaymentLagHours =
    validPayments.length > 0
      ? Math.round((validPayments.reduce((s, p) => s + p.hoursToRecord, 0) / validPayments.length) * 10) / 10
      : 0;

  const budgetDisciplineScore = Math.max(0, 100 - Math.min(40, Math.abs(budgetVariancePct) * 2));
  const overallScorePct = Math.round(
    onTimeDelaysPct * 0.4 + invoicesAttachedPct * 0.4 + budgetDisciplineScore * 0.2
  );

  return {
    overallScorePct,
    onTimeDelaysPct,
    onTimeCount,
    totalTrackedTickets: trackedTickets.length,
    invoicesAttachedPct,
    invoicesAttachedCount,
    totalExpenseCount: activeExpenses.length,
    budgetVariancePct,
    totalBudgetedDh,
    totalActualDh,
    avgPaymentLagHours,
  };
}

export function computeOpenBookSummary(
  lots: Lot[],
  expenses: ExpenseEntry[],
  payments: PaymentEntry[]
): OpenBookSummary {
  const validPayments = payments.filter((p) => !p.status || p.status === 'valide');
  const totalCollectedDh = roundMoney(validPayments.reduce((s, p) => s + p.amountDh, 0));
  const totalSpentDh = roundMoney(expenses.reduce((s, e) => s + e.amountDh, 0));
  const cashBalanceDh = roundMoney(totalCollectedDh - totalSpentDh);
  const totalCalledDh = roundMoney(lots.reduce((s, l) => s + (l.annualAppelChargesDh || 0), 0));
  const collectionRatePct =
    totalCalledDh > 0 ? Math.min(100, Math.round((totalCollectedDh / totalCalledDh) * 100)) : 100;

  const activeExpenses = expenses.filter((e) => !e.isReversal && e.amountDh > 0);
  const verifiedExpensesCount = activeExpenses.filter((e) => e.hasInvoice).length;

  return {
    totalCollectedDh,
    totalSpentDh,
    cashBalanceDh,
    totalCalledDh,
    collectionRatePct,
    verifiedExpensesCount,
    totalExpensesCount: activeExpenses.length,
  };
}

export function inferTicketMetadataFallback(
  description: string,
  locationLabel: string
): {
  category: string;
  trade: string;
  urgency: TicketUrgency;
  suggestedDays: number;
  promisedDateLabel: string;
  promisedDateIso: string;
} {
  const text = `${description} ${locationLabel}`.toLowerCase();

  let category = 'Parties communes';
  let trade = 'Agent multi-services';
  let urgency: TicketUrgency = 'Normale';
  let suggestedDays = 2;

  if (/fuite|eau|tuyau|plomb|robinet|infiltration|égout|egout|humide/.test(text)) {
    category = /infiltration|terrasse|toit/.test(text) ? 'Étanchéité' : 'Plomberie';
    trade = category === 'Étanchéité' ? 'Étancheur' : 'Plombier';
    urgency = /fuite|inondation|urgent|coule/.test(text) ? 'Urgente' : 'Normale';
    suggestedDays = urgency === 'Urgente' ? 1 : 2;
  } else if (/ascenseur|cabine|bloqué|bloque|porte palière|étage/.test(text)) {
    category = 'Ascenseur';
    trade = 'Ascensoriste';
    urgency = /bloqué|panne|arrêt/.test(text) ? 'Urgente' : 'Normale';
    suggestedDays = 1;
  } else if (/lampe|lumière|lumiere|disjoncteur|électricité|electricite|interphone|portail/.test(text)) {
    category = 'Électricité';
    trade = 'Électricien';
    urgency = /court-circuit|noir|portail/.test(text) ? 'Urgente' : 'Normale';
    suggestedDays = urgency === 'Urgente' ? 1 : 3;
  } else if (/propreté|poubelle|nettoyage|jardin|peinture/.test(text)) {
    category = 'Entretien & Nettoyage';
    trade = 'Gardien / Entretien';
    urgency = 'Planifiée';
    suggestedDays = 3;
  }

  const targetDate = new Date();
  targetDate.setDate(targetDate.getDate() + suggestedDays);
  const promisedDateIso = targetDate.toISOString().slice(0, 10);
  const formatted = targetDate.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  });
  const promisedDateLabel = `Intervention proposée ${formatted}`;

  return {
    category,
    trade,
    urgency,
    suggestedDays,
    promisedDateLabel,
    promisedDateIso,
  };
}

export function detectPotentialDuplicateTicket(
  tickets: Ticket[],
  floorIndex: number,
  category: string
): Ticket | undefined {
  return tickets.find(
    (t) => t.status !== 'termine' && t.floorIndex === floorIndex && t.category === category
  );
}

export function getVisibleCapabilitiesForRole(role: UserRole) {
  return {
    canViewFinances: role !== 'locataire' && role !== 'gardien' && role !== 'prestataire',
    canViewNominalUnpaid: role === 'syndic' || role === 'conseil_syndical' || role === 'super_admin',
    canViewVotesAg: role === 'syndic' || role === 'coproprietaire' || role === 'conseil_syndical' || role === 'super_admin',
    canDispatchTickets: role === 'syndic',
    canRecordFinancials: role === 'syndic',
    canRecordWaterReading: role === 'syndic' || role === 'gardien',
    canSubmitProviderReport: role === 'prestataire' || role === 'gardien',
    canReserveSpaces: role === 'locataire' || role === 'coproprietaire',
    canManageLotsAndBudgets: role === 'syndic' || role === 'conseil_syndical' || role === 'super_admin',
  };
}

export function buildBootstrapForRole(params: {
  role: UserRole;
  lotId?: string;
  building: BuildingInfo;
  buildings?: BuildingInfo[];
  profiles: UserProfile[];
  lots: Lot[];
  lotMutations?: LotMutation[];
  tickets: Ticket[];
  expenses: ExpenseEntry[];
  payments: PaymentEntry[];
  budgets?: AnnualBudget[];
  appelsDeFonds?: AppelDeFonds[];
  gedDocuments?: GedDocument[];
  notifications?: AppNotification[];
  waterReadings: WaterReading[];
  equipment: EquipmentItem[];
  whatsappMessages: WhatsAppMessage[];
  whatsappGatewayOnline: boolean;
  whatsappCloudConfigured?: boolean;
  cmiConfigured?: boolean;
  featureFlags?: FeatureFlagsMap;
  subscription?: TenantSubscription;
  superAdminData?: {
    tenants: TenantSubscription[];
    invoices: BillingInvoice[];
    mrrDh: number;
  };
  agConfig: AgConfig;
  agResolutions: AgResolution[];
  reservations: Reservation[];
  auditLog: AuditEntry[];
  providers: Array<{ id: string; name: string; trade: string; phone: string }>;
}): BootstrapPayload {
  const { role, lotId, building, profiles, lots, tickets, expenses, payments } = params;
  const caps = getVisibleCapabilitiesForRole(role);

  let currentUser = profiles.find((p) => p.role === role && (!lotId || p.lotId === lotId));
  if (!currentUser) {
    currentUser = profiles.find((p) => p.role === role) || profiles[0];
  }

  const effectiveLotId = lotId || currentUser.lotId;
  const myLot = effectiveLotId ? lots.find((l) => l.id === effectiveLotId) : undefined;

  // Calcul des soldes : noms strictement réservés au Syndic et Conseil Syndical (Loi 09-08 CNDP)
  const allBalances = calculateLotBalances(lots, payments, caps.canViewNominalUnpaid);
  const anonymizedUnpaidTotalDh = caps.canViewFinances
    ? roundMoney(allBalances.reduce((s, b) => s + b.balanceDueDh, 0))
    : 0;
  const anonymizedUnpaidLotsCount = caps.canViewFinances
    ? allBalances.filter((b) => b.balanceDueDh > 0).length
    : 0;

  let visibleBalances: LotBalanceSummary[] = [];
  if (caps.canViewNominalUnpaid) {
    visibleBalances = allBalances;
  } else if (role === 'coproprietaire' && myLot) {
    visibleBalances = allBalances.filter((b) => b.lotId === myLot.id);
  }

  const visibleExpenses = caps.canViewFinances ? expenses : [];
  const visiblePayments =
    role === 'syndic' || role === 'conseil_syndical'
      ? payments
      : role === 'coproprietaire' && myLot
        ? payments.filter((p) => p.lotId === myLot.id)
        : [];

  const visibleTickets =
    role === 'prestataire'
      ? tickets.filter((t) => t.assignedProviderId === currentUser.id || t.status === 'mandate' || t.status === 'planifie')
      : tickets;

  const visibleAppels =
    role === 'syndic' || role === 'conseil_syndical'
      ? (params.appelsDeFonds || [])
      : role === 'coproprietaire' && myLot
        ? (params.appelsDeFonds || []).filter((a) => a.lotId === myLot.id)
        : [];

  const visibleDocs = (params.gedDocuments || []).filter((doc) => {
    if (role === 'syndic' || role === 'conseil_syndical') return true;
    if (role === 'coproprietaire') return doc.visibility !== 'syndic_cs';
    return doc.visibility === 'tous';
  });

  const visibleNotifications = (params.notifications || []).filter((n) => {
    if (!n.targetRoles.includes(role)) return false;
    if (n.targetLotId && role === 'coproprietaire' && myLot && n.targetLotId !== myLot.id) return false;
    return true;
  });

  const waterAnalysis = analyzeWaterReadings(params.waterReadings);
  const transparencyBulletin = computeTransparencyBulletin(tickets, expenses, payments);
  const openBookSummary = caps.canViewFinances ? computeOpenBookSummary(lots, expenses, payments) : undefined;

  const sanitizedLots = lots.map((l) => ({
    id: l.id,
    buildingId: l.buildingId,
    numero: l.numero,
    etage: l.etage,
    floorIndex: l.floorIndex,
    type: l.type,
    surfaceM2: l.surfaceM2,
    tantiemes: l.tantiemes,
  }));

  return {
    currentUser,
    building,
    buildings: params.buildings || [building],
    availableProfiles: profiles,
    lots: sanitizedLots,
    ...(caps.canManageLotsAndBudgets ? { fullLots: lots, lotMutations: params.lotMutations || [] } : {}),
    myLot: role === 'locataire' && myLot ? { ...myLot, annualAppelChargesDh: 0 } : myLot,
    tickets: visibleTickets,
    expenses: visibleExpenses,
    payments: visiblePayments,
    lotBalances: visibleBalances,
    anonymizedUnpaidTotalDh,
    anonymizedUnpaidLotsCount,
    budgets: caps.canViewFinances ? (params.budgets || []) : [],
    appelsDeFonds: visibleAppels,
    gedDocuments: visibleDocs,
    notifications: visibleNotifications,
    waterAnalysis,
    equipment: params.equipment,
    whatsappMessages:
      role === 'syndic' || role === 'super_admin'
        ? params.whatsappMessages
        : params.whatsappMessages.filter((m) => m.lotId === effectiveLotId),
    whatsappGatewayOnline: params.whatsappGatewayOnline,
    whatsappCloudConfigured: Boolean(params.whatsappCloudConfigured),
    cmiConfigured: Boolean(params.cmiConfigured),
    agConfig: caps.canViewVotesAg ? params.agConfig : undefined,
    agResolutions: caps.canViewVotesAg ? params.agResolutions : undefined,
    reservations: params.reservations,
    auditLog: role === 'locataire' ? [] : params.auditLog,
    transparencyBulletin,
    openBookSummary,
    featureFlags: params.featureFlags,
    subscription: params.subscription,
    ...(role === 'super_admin' && params.superAdminData ? { superAdminData: params.superAdminData } : {}),
    providers: params.providers,
  };
}
