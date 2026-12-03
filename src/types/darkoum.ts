export type UserRole =
  | 'super_admin'
  | 'syndic'
  | 'gardien'
  | 'coproprietaire'
  | 'locataire'
  | 'conseil_syndical'
  | 'prestataire';

export type TenantPlan = 'starter' | 'pro' | 'multi_residence';

export type BillingStatus = 'actif' | 'essai' | 'impaye' | 'suspendu';

export type FeatureFlagKey =
  | 'cmi_online_payments'
  | 'whatsapp_darija_reminders'
  | 'open_book_live_ledger'
  | 'receipt_photo_upload'
  | 'automated_appels_gen'
  | 'offline_pwa_mode';

export type FeatureFlagsMap = Record<FeatureFlagKey, boolean>;

export interface TenantSubscription {
  buildingId: string;
  buildingName: string;
  city: string;
  syndicName: string;
  syndicPhone: string;
  plan: TenantPlan;
  monthlyPriceDh: number;
  billingStatus: BillingStatus;
  nextBillingDate: string;
  lotsCount: number;
  featureFlags: FeatureFlagsMap;
  createdAt: string;
}

export interface BillingInvoice {
  id: string;
  buildingId: string;
  buildingName?: string;
  invoiceNumber: string;
  periodLabel: string;
  amountDh: number;
  status: 'paye' | 'en_attente' | 'retard';
  paidAt?: string;
  createdAt: string;
}

export interface OpenBookSummary {
  totalCollectedDh: number;
  totalSpentDh: number;
  cashBalanceDh: number;
  totalCalledDh: number;
  collectionRatePct: number;
  verifiedExpensesCount: number;
  totalExpensesCount: number;
}

export type RepartitionKey = 'general' | 'ascenseur' | 'eau';

export type TicketStatus =
  | 'nouveau'
  | 'diagnostic_propose'
  | 'mandate'
  | 'planifie'
  | 'termine';

export type TicketUrgency = 'Urgente' | 'Normale' | 'Planifiée';

export type PaymentMethod = 'Espèces' | 'Chèque' | 'Virement' | 'CMI en ligne';

export type PaymentStatus =
  | 'valide'
  | 'en_attente_cmi'
  | 'en_attente_rapprochement'
  | 'rejete';

export type Language = 'fr' | 'ar';

export type GedCategory =
  | 'reglement'
  | 'contrat'
  | 'assurance'
  | 'ag_convocation'
  | 'ag_presence'
  | 'ag_pv'
  | 'facture'
  | 'autre';

export interface Tantiemes {
  general: number;
  ascenseur: number;
  eau: number;
}

export interface Lot {
  id: string;
  buildingId: string;
  numero: string;
  etage: string;
  floorIndex: number; // 0 = RDC/Commerces, 1..4 = Étages
  type: 'Appartement' | 'Commerce';
  surfaceM2: number;
  tantiemes: Tantiemes;
  ownerName: string;
  ownerType: 'occupant' | 'bailleur_mre';
  ownerPhone: string;
  tenantName?: string;
  tenantPhone?: string;
  annualAppelChargesDh: number;
}

export interface LotMutation {
  id: string;
  buildingId: string;
  lotId: string;
  lotNumero: string;
  previousOwnerName: string;
  previousOwnerPhone: string;
  newOwnerName: string;
  newOwnerPhone: string;
  newOwnerType: 'occupant' | 'bailleur_mre';
  mutationDate: string;
  notaryReference?: string;
  recordedBy: string;
  createdAt: string;
}

export interface UserProfile {
  id: string;
  buildingId?: string;
  name: string;
  role: UserRole;
  phone: string;
  lotId?: string;
  companyName?: string;
  trade?: string;
}

export interface ProviderQuote {
  id: string;
  ticketId: string;
  providerId: string;
  providerName: string;
  amountDh: number;
  estimatedDays: number;
  notes: string;
  attachmentUrl?: string;
  status: 'soumis' | 'approuve' | 'refuse';
  submittedAt: string;
}

export interface Ticket {
  id: string;
  reference: string;
  buildingId: string;
  lotId?: string;
  locationLabel: string;
  floorIndex: number;
  reporterName: string;
  reporterRole: UserRole;
  description: string;
  photoUrl?: string;
  beforePhotoUrl?: string;
  afterPhotoUrl?: string;
  category: string;
  trade: string;
  urgency: TicketUrgency;
  diagnosisSource: 'ia_gemini' | 'regle_auto' | 'manuel';
  diagnosisConfidence: number;
  aiProposedNote?: string;
  duplicateWarningOf?: string;
  status: TicketStatus;
  promisedDateLabel: string;
  promisedDateIso: string;
  humanValidatedDelay: boolean;
  assignedProviderId?: string;
  assignedProviderName?: string;
  providerToken?: string;
  providerAcceptedAt?: string;
  providerReport?: string;
  completionPhotoUrl?: string;
  invoiceFileUrl?: string;
  invoiceAmountDh?: number;
  providerQuotes?: ProviderQuote[];
  notifiedChannels: ('app' | 'whatsapp_darija')[];
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  dueOnTime?: boolean;
}

export interface ExpenseEntry {
  id: string;
  buildingId: string;
  reference: string;
  date: string;
  label: string;
  vendor: string;
  category: string;
  repartitionKey: RepartitionKey;
  amountDh: number;
  budgetedDh: number;
  hasInvoice: boolean;
  invoiceUrl?: string;
  invoiceNumber?: string;
  isReversal?: boolean;
  reversesExpenseId?: string;
  createdBy: string;
  createdAt: string;
}

export interface PaymentEntry {
  id: string;
  buildingId: string;
  receiptNumber: string;
  lotId: string;
  date: string;
  recordedAt: string;
  amountDh: number;
  method: PaymentMethod;
  status: PaymentStatus;
  referenceNote: string;
  recordedBy: string;
  hoursToRecord: number;
  cmiTransactionId?: string;
  reconciledBy?: string;
  reconciledAt?: string;
  proofFileUrl?: string;
}

export interface BudgetLine {
  id: string;
  label: string;
  category: string;
  repartitionKey: RepartitionKey;
  annualAmountDh: number;
}

export interface AnnualBudget {
  id: string;
  buildingId: string;
  year: number;
  title: string;
  status: 'brouillon' | 'vote_ag' | 'cloture';
  worksFundPct: number;
  lines: BudgetLine[];
  totalAnnualDh: number;
  createdBy: string;
  createdAt: string;
}

export interface AppelDeFonds {
  id: string;
  buildingId: string;
  budgetId: string;
  year: number;
  quarter: 'T1' | 'T2' | 'T3' | 'T4';
  lotId: string;
  lotNumero: string;
  dueDate: string;
  amountDh: number;
  paidDh: number;
  status: 'a_payer' | 'partiel' | 'paye';
  noticeNumber: string;
  createdAt: string;
}

export interface GedDocument {
  id: string;
  buildingId: string;
  title: string;
  category: GedCategory;
  fileId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  fileUrl: string;
  uploadedBy: string;
  uploadedRole: UserRole;
  visibility: 'tous' | 'coproprietaires' | 'syndic_cs';
  createdAt: string;
}

export interface AppNotification {
  id: string;
  buildingId: string;
  targetRoles: UserRole[];
  targetLotId?: string;
  titleFr: string;
  titleAr: string;
  bodyFr: string;
  bodyAr: string;
  category: 'ticket' | 'payment' | 'water' | 'budget' | 'ag' | 'ged' | 'system';
  createdAt: string;
  isRead?: boolean;
}

export interface WaterReading {
  id: string;
  buildingId?: string;
  month: string; // YYYY-MM
  monthLabel: string;
  indexM3: number;
  consumptionM3: number;
  amountDh: number;
  source: 'SRM Casablanca-Settat (manuel)';
  recordedBy: string;
  recordedAt: string;
}

export interface WaterAnalysisResult {
  latestReading: WaterReading | null;
  rollingAvg12M3: number;
  rollingAvg12Dh: number;
  thresholdM3: number;
  isLeakDetected: boolean;
  excessM3: number;
  estimatedDriftDh: number;
  series: Array<WaterReading & { rollingAvgM3: number; isAnomaly: boolean }>;
}

export interface EquipmentItem {
  id: string;
  buildingId?: string;
  name: string;
  category: string;
  floorLabel: string;
  installedYear: number;
  healthStatus: 'Nominal' | 'À surveiller' | 'Intervention requise';
  lastMaintenanceDate: string;
  nextDueDate: string;
  cumulativeCostDh: number;
  vendorName: string;
}

export interface WhatsAppMessage {
  id: string;
  buildingId?: string;
  direction: 'inbound' | 'outbound';
  phone: string;
  senderLabel: string;
  lotId?: string;
  language: 'fr' | 'darija';
  body: string;
  timestamp: string;
  linkedTicketId?: string;
  templateName?: string;
  waMessageId?: string;
  providerMode?: 'meta_cloud_api' | 'interne_darkoum';
  deliveryStatus: 'reçu' | 'envoyé' | 'livré' | 'lu' | 'echec' | 'repli_app';
}

export interface AgConfig {
  lawFramework: string;
  quorumFirstCallPct: number;
  quorumSecondCallPct: number;
  syndicElectionMajority: 'simple' | 'absolue' | 'trois_quarts';
  worksFundRatePct: number;
  mandateDurationMonths: number;
  remoteParticipationEnabled: boolean;
  requireNotarialProxy: boolean;
  nextAgDate: string;
  juristNotice: string;
}

export interface AgVoteIntent {
  lotId: string;
  lotNumero: string;
  tantiemesGeneral: number;
  choice: 'pour' | 'contre' | 'abstention';
  proxyType: 'direct' | 'procuration_notariee' | 'procuration_adoul';
  proxyReference?: string;
  updatedAt: string;
}

export interface AgResolution {
  id: string;
  order: number;
  title: string;
  description: string;
  requiredMajority: 'simple' | 'absolue' | 'trois_quarts';
  estimatedBudgetDh?: number;
  repartitionKey: RepartitionKey;
  intents: AgVoteIntent[];
}

export interface Reservation {
  id: string;
  buildingId?: string;
  spaceName: string;
  lotId: string;
  residentName: string;
  date: string;
  slot: string;
  status: 'Confirmée' | 'En attente';
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  buildingId?: string;
  sequence: number;
  timestamp: string;
  actorName: string;
  actorRole: UserRole;
  actionType: string;
  entityType: string;
  entityId: string;
  summary: string;
  immutableHash: string;
}

export interface TransparencyBulletin {
  overallScorePct: number;
  onTimeDelaysPct: number;
  onTimeCount: number;
  totalTrackedTickets: number;
  invoicesAttachedPct: number;
  invoicesAttachedCount: number;
  totalExpenseCount: number;
  budgetVariancePct: number;
  totalBudgetedDh: number;
  totalActualDh: number;
  avgPaymentLagHours: number;
}

export interface LotBalanceSummary {
  lotId: string;
  lotNumero: string;
  etage: string;
  type: 'Appartement' | 'Commerce';
  ownerName?: string; // Strictement masqué hors Syndic/Conseil Syndical
  tantiemes: Tantiemes;
  annualAppelDh: number;
  paidDh: number;
  balanceDueDh: number;
  status: 'À jour' | 'Solde partiel' | 'Impayé';
}

export interface BuildingInfo {
  id: string;
  name: string;
  address: string;
  city: string;
  waterUtility: string;
  totalLots: number;
  totalTantiemesGeneral: number;
  totalTantiemesAscenseur: number;
  totalTantiemesEau: number;
  imageUrl: string;
}

export interface ProviderMandatePayload {
  token: string;
  building: Pick<BuildingInfo, 'id' | 'name' | 'address' | 'city'>;
  provider?: { id: string; name: string; trade: string; phone: string };
  ticket: Ticket;
}

export interface BootstrapPayload {
  currentUser: UserProfile;
  building: BuildingInfo;
  buildings: BuildingInfo[];
  availableProfiles: UserProfile[];
  lots: Array<Pick<Lot, 'id' | 'buildingId' | 'numero' | 'etage' | 'floorIndex' | 'type' | 'surfaceM2' | 'tantiemes'>>;
  fullLots?: Lot[]; // Réservé strictement au Syndic / Conseil Syndical (contacts MRE, locataires, etc.)
  lotMutations?: LotMutation[]; // Réservé strictement au Syndic / Conseil Syndical
  myLot?: Lot;
  tickets: Ticket[];
  expenses: ExpenseEntry[];
  payments: PaymentEntry[];
  lotBalances: LotBalanceSummary[];
  anonymizedUnpaidTotalDh: number;
  anonymizedUnpaidLotsCount: number;
  budgets: AnnualBudget[];
  appelsDeFonds: AppelDeFonds[];
  gedDocuments: GedDocument[];
  notifications: AppNotification[];
  waterAnalysis: WaterAnalysisResult;
  equipment: EquipmentItem[];
  whatsappMessages: WhatsAppMessage[];
  whatsappGatewayOnline: boolean;
  whatsappCloudConfigured: boolean;
  cmiConfigured: boolean;
  agConfig?: AgConfig;
  agResolutions?: AgResolution[];
  reservations: Reservation[];
  auditLog: AuditEntry[];
  transparencyBulletin: TransparencyBulletin;
  openBookSummary?: OpenBookSummary;
  featureFlags?: FeatureFlagsMap;
  subscription?: TenantSubscription;
  superAdminData?: {
    tenants: TenantSubscription[];
    invoices: BillingInvoice[];
    mrrDh: number;
  };
  providers: Array<{ id: string; name: string; trade: string; phone: string }>;
}
