import type { Language, UserRole } from '../types/darkoum';

export const ROLE_LABELS: Record<
  UserRole,
  { fr: string; ar: string; descFr: string; descAr: string }
> = {
  super_admin: {
    fr: 'Super-Admin SaaS',
    ar: 'المشرف العام للنظام',
    descFr: 'Onboarding immeubles, facturation abonnements & feature flags',
    descAr: 'إدماج الإقامات الجديدة، فواتير الاشتراكات والتحكم في المزايا',
  },
  syndic: {
    fr: 'Syndic (Dashboard Web)',
    ar: 'السانديك (لوحة التدبير)',
    descFr: 'Lots & tantièmes, dépenses avec photo facture, appels de fonds & rapprochement',
    descAr: 'الشقق والأجزاء المشتركة، المصاريف مع صور الفواتير، إشعارات الأداء والتحصيل',
  },
  coproprietaire: {
    fr: 'Résident (App Mobile)',
    ar: 'المالك (تطبيق الجوال)',
    descFr: 'Livre ouvert caisse immeuble, dette personnelle, paiement CMI & reçus cachetés',
    descAr: 'الكتاب المفتوح لخزينة العمارة، الوضعية المالية، الأداء بـ CMI وإيصالات مختومة',
  },
  conseil_syndical: {
    fr: 'Conseil syndical',
    ar: 'مجلس الاتحاد',
    descFr: 'Contrôle des comptes, audit factures & suivi impayés',
    descAr: 'مراقبة الحسابات، تدقيق الفواتير وتتبع المتأخرات',
  },
  gardien: {
    fr: 'Gardien',
    ar: 'حارس العمارة',
    descFr: 'Mode terrain & relève hors-ligne',
    descAr: 'وضع الحراسة والعمل بدون إنترنت',
  },
  locataire: {
    fr: 'Locataire',
    ar: 'مكتري',
    descFr: 'Accès résident sans données financières',
    descAr: 'ولوج الساكنة بدون معطيات مالية',
  },
  prestataire: {
    fr: 'Prestataire',
    ar: 'مزود خدمة',
    descFr: 'Portail mandat sur lien dédié',
    descAr: 'بوابة المهام عبر الرابط الخاص',
  },
};

export function tr(lang: Language, fr: string, ar: string): string {
  return lang === 'ar' ? ar : fr;
}

export const UI_COPY: Record<
  Language,
  {
    appName: string;
    residenceSubtitle: string;
    quickReportTitle: string;
    quickReportCta: string;
    floorPlanTitle: string;
    whereMoneyGoes: string;
    transparencyTitle: string;
    myChargesTitle: string;
    agPrepTitle: string;
    syndicDeskTitle: string;
    waterLeakTitle: string;
    whatsappTitle: string;
    auditTitle: string;
    switchPortalBtn: string;
    resetDemo: string;
    navPlan: string;
    navReport: string;
    navTransparency: string;
    navFinances: string;
    navAg: string;
    noChargesForTenant: string;
    anonymizedUnpaidLabel: string;
    offlineBanner: string;
    syncPendingLabel: string;
    installPwaBtn: string;
    notificationsTitle: string;
    portfolioTitle: string;
  }
> = {
  fr: {
    appName: 'Darkoum',
    residenceSubtitle: 'Résidence Al Yasmin · Maârif, Casablanca',
    quickReportTitle: 'Signaler un problème en moins de 30 secondes',
    quickReportCta: 'Envoyer le signalement',
    floorPlanTitle: 'Plan interactif de l’immeuble',
    whereMoneyGoes: 'Où va mon argent',
    transparencyTitle: 'Bulletin de transparence',
    myChargesTitle: 'Mes charges & encaissements',
    agPrepTitle: 'Préparation AG & Cadre Loi 18-00 / 41.25',
    syndicDeskTitle: 'Poste de traitement Syndic',
    waterLeakTitle: 'Suivi SRM Casablanca-Settat & détection de fuite',
    whatsappTitle: 'Passerelle WhatsApp & Darija',
    auditTitle: 'Journal inaltérable',
    switchPortalBtn: 'Déconnexion',
    resetDemo: 'Réinitialiser démo',
    navPlan: 'Plan immeuble',
    navReport: 'Signalement',
    navTransparency: 'Transparence',
    navFinances: 'Finances',
    navAg: 'Préparation AG',
    noChargesForTenant: 'Compte locataire : accès limité au signalement, au plan, aux documents publics et aux réservations.',
    anonymizedUnpaidLabel: 'Impayés globaux résidence (montant anonymisé)',
    offlineBanner: 'Mode hors ligne (sous-sol) — Données en cache et file de synchronisation active.',
    syncPendingLabel: 'Synchroniser les actions hors ligne',
    installPwaBtn: 'Installer l’app',
    notificationsTitle: 'Centre de notifications',
    portfolioTitle: 'Résidences & Portefeuille',
  },
  ar: {
    appName: 'داركم · Darkoum',
    residenceSubtitle: 'إقامة الياسمين · المعاريف، الدار البيضاء',
    quickReportTitle: 'التبليغ عن مشكل في أقل من 30 ثانية',
    quickReportCta: 'إرسال التبليغ الآن',
    floorPlanTitle: 'المخطط التفاعلي للعمارة',
    whereMoneyGoes: 'أين تذهب أموالي',
    transparencyTitle: 'نشرة الشفافية',
    myChargesTitle: 'مساهماتي والتحصيلات',
    agPrepTitle: 'تحضير الجمع العام · قانون 18-00 / 41.25',
    syndicDeskTitle: 'مكتب تدبير السانديك',
    waterLeakTitle: 'مراقبة استهلاك الماء (SRM) وكشف التسرب',
    whatsappTitle: 'بوابة واتساب والدارجة',
    auditTitle: 'السجل غير القابل للتعديل',
    switchPortalBtn: 'تسجيل الخروج',
    resetDemo: 'إعادة ضبط العرض',
    navPlan: 'مخطط العمارة',
    navReport: 'التبليغ',
    navTransparency: 'الشفافية',
    navFinances: 'المالية',
    navAg: 'الجمع العام',
    noChargesForTenant: 'حساب المكتري: يقتصر على التبليغ، المخطط، الوثائق العامة وحجز المرافق المشتركة.',
    anonymizedUnpaidLabel: 'إجمالي المتأخرات بالعمارة (مبلغ مجهول الهوية)',
    offlineBanner: 'وضع بدون إنترنت (القبو) — يتم حفظ المعطيات ومزامنتها تلقائياً عند عودة الشبكة.',
    syncPendingLabel: 'مزامنة العمليات المسجلة بدون إنترنت',
    installPwaBtn: 'تثبيت التطبيق',
    notificationsTitle: 'مركز الإشعارات',
    portfolioTitle: 'الإقامات والمحفظة العقارية',
  },
};
