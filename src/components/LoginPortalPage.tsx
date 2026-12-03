import {
  Building2,
  CheckCircle2,
  Globe,
  KeyRound,
  Lock,
  ShieldCheck,
  Smartphone,
  UserPlus,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { tr } from '../i18n/translations';
import type { Language, UserRole } from '../types/darkoum';

export type LoginPortalKind = 'customer' | 'syndic' | 'super_admin';

export interface AuthSessionStatus {
  authenticated: boolean;
  user: {
    role: UserRole;
    lotId?: string;
    buildingId: string;
    name: string;
    authMethod: string;
  } | null;
  demoSandboxMode: boolean;
  superAdminPasscodeConfigured: boolean;
  superAdminClaimed: boolean;
  syndicPasscodeConfigured?: boolean;
  syndicClaimed?: boolean;
  customerAccountsCount?: number;
  buildings: Array<{
    id: string;
    name: string;
    city: string;
    lots: Array<{ id: string; numero: string; etage: string }>;
  }>;
}

interface LoginPortalPageProps {
  portal: LoginPortalKind;
  lang: Language;
  sessionMeta: AuthSessionStatus;
  onToggleLang: () => void;
  onAuthenticated: (result: {
    role: UserRole;
    lotId?: string;
    buildingId: string;
  }) => Promise<void>;
}

const PORTAL_META: Record<
  LoginPortalKind,
  {
    titleFr: string;
    titleAr: string;
    badgeFr: string;
    badgeAr: string;
    subtitleFr: string;
    subtitleAr: string;
    highlightsFr: string[];
    highlightsAr: string[];
    securityNoteFr: string;
    securityNoteAr: string;
  }
> = {
  customer: {
    titleFr: 'Connexion à votre espace Darkoum',
    titleAr: 'الدخول إلى حسابك في داركم',
    badgeFr: 'ESPACE RÉSIDENT & COPROPRIÉTÉ',
    badgeAr: 'تطبيق المالكين · الكتاب المفتوح',
    subtitleFr:
      'Connectez-vous avec votre nom d’utilisateur ou votre adresse email pour consulter la caisse en direct, régler vos charges et télécharger vos quittances.',
    subtitleAr:
      'سجّل الدخول باسم المستخدم أو البريد الإلكتروني للاطلاع على رصيد الخزينة، أداء مساهماتك وتحميل الإيصالات المختومة.',
    highlightsFr: [
      'Livre Ouvert : chaque facture fournisseur consultable en photo',
      'Paiement sécurisé par carte CMI ou déclaration de virement',
      'Quittances PDF officielles avec cachet certifié du syndicat',
    ],
    highlightsAr: [
      'الكتاب المفتوح: الاطلاع على صور فواتير المزودين مباشرة',
      'الأداء الإلكتروني CMI أو التصريح بالتحويل البنكي',
      'تحميل فوري لوصل الأداء الرسمي PDF بالختم المصادق',
    ],
    securityNoteFr: 'Pas encore d’identifiants ? Créez votre compte via l’onglet Inscription ou demandez vos accès à votre syndic.',
    securityNoteAr: 'لا تملك حساباً بعد؟ أنشئ حسابك عبر تبويب التسجيل أو اطلب بيانات الدخول من السانديك.',
  },
  syndic: {
    titleFr: 'Connexion Admin Syndicat',
    titleAr: 'دخول إدارة السانديك',
    badgeFr: 'ESPACE SYNDIC · CABINET DE GESTION',
    badgeAr: 'بوابة السانديك · تدبير الإقامة',
    subtitleFr:
      'Accédez à votre cabinet de gestion avec votre nom d’utilisateur ou email professionnel pour gérer lots, dépenses et appels de fonds.',
    subtitleAr:
      'أدخل اسم المستخدم أو البريد المهني لتدبير الشقق، النفقات مع صور الفواتير، وإشعارات الأداء.',
    highlightsFr: [
      'Calculateur multi-clés (Général / Ascenseur / Eau) normalisé à 1000‰',
      'Journal comptable inaltérable SHA-256 et pièces justificatives photo/PDF',
      'Générateur automatique des appels trimestriels et rapprochement bancaire',
    ],
    highlightsAr: [
      'حاسبة الأسهم متعددة المفاتيح مع التوحيد التلقائي إلى 1000‰',
      'سجل محاسبي غير قابل للتعديل مع حفظ صور الفواتير',
      'توليد تلقائي لإشعارات الأداء الفصلية ومطابقة التحويلات',
    ],
    securityNoteFr: 'Accès strictement réservé aux gestionnaires de syndic authentifiés par identifiant et mot de passe.',
    securityNoteAr: 'الدخول مخصص حصرياً لمديري السانديك المعتمدين بالبريد واسم المستخدم وكلمة المرور.',
  },
  super_admin: {
    titleFr: 'Connexion Super-Admin Fournisseur',
    titleAr: 'دخول المشرف العام · مزود المنصة',
    badgeFr: 'CONSOLE FOURNISSEUR · CABINETS DE SYNDIC',
    badgeAr: 'لوحة المزود العام لمنصة داركم',
    subtitleFr:
      'Console fournisseur pour intégrer les sociétés de syndic et résidences clientes, facturer les abonnements et gérer les modules actifs.',
    subtitleAr:
      'لوحتك الخاصة لإدماج مكاتب السانديك والإقامات الجديدة، تدبير فواتير الاشتراكات، والتحكم في المزايا.',
    highlightsFr: [
      'Onboarding complet d’une résidence et initialisation des lots 1000‰',
      'Suivi du MRR, gestion des forfaits Starter / Pro / Multi-Résidences',
      'Création des comptes Admin Syndicat et contrôle des modules actifs',
    ],
    highlightsAr: [
      'إدماج إقامة جديدة مع إعداد الشقق وتوزيع الأسهم تلقائياً',
      'تتبع الإيرادات الشهرية وفوترة باقات السانديك',
      'إنشاء حسابات مسؤولي السانديك والتحكم الفوري في المزايا',
    ],
    securityNoteFr: 'Espace administrateur plateforme protégé par chiffrement serveur scrypt et session signée.',
    securityNoteAr: 'لوحة المشرف العام محمية بتشفير الخادم scrypt وجلسة موقعة.',
  },
};

export function LoginPortalPage({
  portal,
  lang,
  sessionMeta,
  onToggleLang,
  onAuthenticated,
}: LoginPortalPageProps) {
  const [customerMode, setCustomerMode] = useState<'signin' | 'register'>('signin');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [selectedBuildingId, setSelectedBuildingId] = useState(
    sessionMeta.buildings[0]?.id || 'res-yasmin'
  );
  const currentBuilding =
    sessionMeta.buildings.find((b) => b.id === selectedBuildingId) || sessionMeta.buildings[0];
  const [selectedLotId, setSelectedLotId] = useState(currentBuilding?.lots[0]?.id || 'lot-c1');

  // Syndic first-run setup fields
  const [synName, setSynName] = useState('');
  const [synUsername, setSynUsername] = useState('');
  const [synEmail, setSynEmail] = useState('');
  const [synBuildingId, setSynBuildingId] = useState(sessionMeta.buildings[0]?.id || 'res-yasmin');

  // Super-Admin login / first-run claim fields
  const [saName, setSaName] = useState('');
  const [saUsername, setSaUsername] = useState('');
  const [saEmail, setSaEmail] = useState('');
  const [saIdentifier, setSaIdentifier] = useState('');
  const [saPassword, setSaPassword] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    setPassword('');
    setSaPassword('');
  }, [portal, customerMode]);

  useEffect(() => {
    if (currentBuilding && !currentBuilding.lots.some((l) => l.id === selectedLotId)) {
      setSelectedLotId(currentBuilding.lots[0]?.id || '');
    }
  }, [currentBuilding, selectedLotId]);

  const meta = PORTAL_META[portal];
  const syndicNeedsClaim =
    !sessionMeta.syndicPasscodeConfigured && !sessionMeta.syndicClaimed;
  const superAdminNeedsClaim =
    !sessionMeta.superAdminPasscodeConfigured && !sessionMeta.superAdminClaimed;

  async function handleCredentialLogin(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier,
          password,
          portal,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || tr(lang, 'Identifiant ou mot de passe invalide.', 'بيانات الدخول غير صحيحة.'));
        return;
      }
      await onAuthenticated({
        role: json.role,
        lotId: json.lotId,
        buildingId: json.buildingId,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleCustomerRegister(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: fullName,
          username,
          email,
          password,
          buildingId: selectedBuildingId,
          lotId: selectedLotId,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || tr(lang, 'Inscription impossible.', 'تعذر إنشاء الحساب.'));
        return;
      }
      await onAuthenticated({
        role: json.role,
        lotId: json.lotId,
        buildingId: json.buildingId,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSyndicAuth(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const endpoint = syndicNeedsClaim ? '/api/auth/claim-syndic' : '/api/auth/login';
      const body = syndicNeedsClaim
        ? {
            name: synName,
            username: synUsername,
            email: synEmail,
            password,
            buildingId: synBuildingId,
          }
        : {
            identifier,
            password,
            portal: 'syndic',
          };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || tr(lang, 'Identifiant ou mot de passe invalide.', 'بيانات الدخول غير صحيحة.'));
        return;
      }
      await onAuthenticated({
        role: json.role || 'syndic',
        buildingId: json.buildingId || synBuildingId,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSuperAdminAuth(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const endpoint = superAdminNeedsClaim ? '/api/auth/claim-super-admin' : '/api/auth/login-super-admin';
      const body = superAdminNeedsClaim
        ? { name: saName, username: saUsername, email: saEmail, password: saPassword }
        : { identifier: saIdentifier, password: saPassword };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || tr(lang, 'Accès refusé.', 'تم رفض الدخول.'));
        return;
      }
      await onAuthenticated({
        role: 'super_admin',
        buildingId: json.buildingId || 'res-yasmin',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className="min-h-screen bg-[#F4F5F3] text-slate-900 flex flex-col">
      {/* Minimal Brand & Language Header (No exposed admin/portal switcher) */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <span className="text-lg font-extrabold tracking-tight text-slate-900">
            {tr(lang, 'Darkoum', 'داركم · Darkoum')}
          </span>

          <button
            type="button"
            onClick={onToggleLang}
            className="min-h-[36px] px-3 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 shrink-0"
          >
            <Globe className="w-3.5 h-3.5 text-teal-700" />
            <span>{lang === 'fr' ? 'العربية' : 'Français'}</span>
          </button>
        </div>
      </header>

      {/* Centered Dual-Pane Login Card */}
      <main className="flex-1 flex items-center justify-center px-3 sm:px-6 py-6 sm:py-10">
        <div
          key={portal}
          className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-2xl border border-slate-200 bg-white overflow-hidden"
        >
          {/* Left Pane: Portal Context & Highlights */}
          <section className="lg:col-span-5 bg-[#0C151C] text-white p-5 sm:p-7 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <div className="text-[11px] font-mono text-teal-300 tracking-wide">
                {lang === 'ar' ? meta.badgeAr : meta.badgeFr}
              </div>
              <h1 className="text-xl sm:text-2xl font-bold leading-snug">
                {lang === 'ar' ? meta.titleAr : meta.titleFr}
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {lang === 'ar' ? meta.subtitleAr : meta.subtitleFr}
              </p>

              <ul className="pt-2 space-y-2 text-xs text-slate-200">
                {(lang === 'ar' ? meta.highlightsAr : meta.highlightsFr).map((line) => (
                  <li key={line} className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-4 border-t border-white/15 space-y-1.5">
              <div className="text-[11px] font-mono text-teal-300 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                <span>{tr(lang, 'ACCÈS SÉCURISÉ PAR IDENTIFIANTS', 'دخول محمي بالبريد واسم المستخدم')}</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {lang === 'ar' ? meta.securityNoteAr : meta.securityNoteFr}
              </p>
            </div>
          </section>

          {/* Right Pane: Separate Email / Username + Password Sign-In & First-Run Setup */}
          <section className="lg:col-span-7 p-5 sm:p-8 flex flex-col justify-center">
            {portal === 'customer' && (
              <div className="space-y-5 max-w-md w-full mx-auto">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
                  <div className="flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-teal-700" />
                    <h2 className="text-base font-bold text-slate-900">
                      {customerMode === 'signin'
                        ? tr(lang, 'Se connecter', 'تسجيل الدخول')
                        : tr(lang, 'Créer un compte résident', 'إنشاء حساب المالك')}
                    </h2>
                  </div>
                  <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg text-xs">
                    <button
                      type="button"
                      onClick={() => setCustomerMode('signin')}
                      className={`px-2.5 py-1 rounded-md font-semibold ${
                        customerMode === 'signin' ? 'bg-white text-slate-900' : 'text-slate-600'
                      }`}
                    >
                      {tr(lang, 'Connexion', 'دخول')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCustomerMode('register')}
                      className={`px-2.5 py-1 rounded-md font-semibold ${
                        customerMode === 'register' ? 'bg-white text-slate-900' : 'text-slate-600'
                      }`}
                    >
                      {tr(lang, 'Inscription', 'تسجيل')}
                    </button>
                  </div>
                </div>

                {customerMode === 'signin' ? (
                  <form onSubmit={handleCredentialLogin} className="space-y-3.5 text-xs">
                    <div>
                      <label htmlFor="cust-ident" className="block font-semibold text-slate-700 mb-1">
                        {tr(lang, 'Nom d’utilisateur ou email', 'اسم المستخدم أو البريد الإلكتروني')}
                      </label>
                      <input
                        id="cust-ident"
                        type="text"
                        required
                        autoComplete="username"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder={tr(lang, 'ex: nadia.c2 ou nom@exemple.ma', 'مثال: nadia.c2 أو nom@exemple.ma')}
                        className="w-full min-h-[44px] px-3.5 rounded-lg border border-slate-300 text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="cust-pass" className="block font-semibold text-slate-700 mb-1">
                        {tr(lang, 'Mot de passe', 'كلمة المرور')}
                      </label>
                      <input
                        id="cust-pass"
                        type="password"
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full min-h-[44px] px-3.5 rounded-lg border border-slate-300 text-sm"
                      />
                    </div>
                    {error && <p className="text-xs font-medium text-red-700">{error}</p>}
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full min-h-[46px] px-4 py-2.5 rounded-lg bg-[#0C151C] hover:bg-slate-800 text-white text-sm font-semibold transition-colors disabled:opacity-50"
                    >
                      {busy
                        ? tr(lang, 'Connexion...', 'جاري الدخول...')
                        : tr(lang, 'Se connecter', 'تسجيل الدخول')}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleCustomerRegister} className="space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label htmlFor="reg-name" className="block font-semibold text-slate-700 mb-1">
                          {tr(lang, 'Nom complet', 'الاسم الكامل')}
                        </label>
                        <input
                          id="reg-name"
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Nadia Chraïbi"
                          className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm"
                        />
                      </div>
                      <div>
                        <label htmlFor="reg-username" className="block font-semibold text-slate-700 mb-1">
                          {tr(lang, 'Nom d’utilisateur', 'اسم المستخدم')}
                        </label>
                        <input
                          id="reg-username"
                          type="text"
                          required
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder="nadia.c2"
                          className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label htmlFor="reg-bld" className="block font-semibold text-slate-700 mb-1">
                          {tr(lang, 'Résidence', 'الإقامة')}
                        </label>
                        <select
                          id="reg-bld"
                          value={selectedBuildingId}
                          onChange={(e) => setSelectedBuildingId(e.target.value)}
                          className="w-full min-h-[42px] px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                        >
                          {sessionMeta.buildings.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name} ({b.city})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="reg-lot" className="block font-semibold text-slate-700 mb-1">
                          {tr(lang, 'Lot / Appartement', 'الشقة')}
                        </label>
                        <select
                          id="reg-lot"
                          value={selectedLotId}
                          onChange={(e) => setSelectedLotId(e.target.value)}
                          className="w-full min-h-[42px] px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                        >
                          {(currentBuilding?.lots || []).map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.numero} · {l.etage}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label htmlFor="reg-email" className="block font-semibold text-slate-700 mb-1">
                        {tr(lang, 'Adresse email', 'البريد الإلكتروني')}
                      </label>
                      <input
                        id="reg-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="resident@exemple.ma"
                        className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="reg-pass" className="block font-semibold text-slate-700 mb-1">
                        {tr(lang, 'Mot de passe (8 caractères min.)', 'كلمة المرور (8 أحرف على الأقل)')}
                      </label>
                      <input
                        id="reg-pass"
                        type="password"
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm"
                      />
                    </div>
                    {error && <p className="text-xs font-medium text-red-700">{error}</p>}
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full min-h-[46px] px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>
                        {busy
                          ? tr(lang, 'Création...', 'جاري التسجيل...')
                          : tr(lang, 'Créer mon compte résident', 'إنشاء حساب المالك')}
                      </span>
                    </button>
                  </form>
                )}
              </div>
            )}

            {portal === 'syndic' && (
              <div className="space-y-5 max-w-md w-full mx-auto">
                <div className="border-b border-slate-200 pb-3 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-teal-700" />
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      {syndicNeedsClaim
                        ? tr(lang, 'Créer le compte Admin Syndicat initial', 'تفعيل حساب مدير السانديك لأول مرة')
                        : tr(lang, 'Portail Gestionnaire Syndic', 'بوابة مدير السانديك')}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {syndicNeedsClaim
                        ? tr(
                            lang,
                            'Définissez l’adresse email, le nom d’utilisateur et le mot de passe du gestionnaire syndic.',
                            'قم بتعيين البريد الإلكتروني واسم المستخدم وكلمة المرور الخاصة بمدير السانديك.'
                          )
                        : tr(
                            lang,
                            'Connectez-vous avec votre nom d’utilisateur ou email professionnel.',
                            'سجّل الدخول باسم المستخدم أو البريد المهني.'
                          )}
                    </p>
                  </div>
                </div>

                <form onSubmit={handleSyndicAuth} className="space-y-3 text-xs">
                  {syndicNeedsClaim ? (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label htmlFor="syn-claim-name" className="block font-semibold text-slate-700 mb-1">
                            {tr(lang, 'Nom complet', 'الاسم الكامل')}
                          </label>
                          <input
                            id="syn-claim-name"
                            type="text"
                            required
                            value={synName}
                            onChange={(e) => setSynName(e.target.value)}
                            placeholder="Karim El Ouafi"
                            className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm"
                          />
                        </div>
                        <div>
                          <label htmlFor="syn-claim-user" className="block font-semibold text-slate-700 mb-1">
                            {tr(lang, 'Nom d’utilisateur', 'اسم المستخدم')}
                          </label>
                          <input
                            id="syn-claim-user"
                            type="text"
                            required
                            value={synUsername}
                            onChange={(e) => setSynUsername(e.target.value)}
                            placeholder="karim.syndic"
                            className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
                          />
                        </div>
                      </div>
                      <div>
                        <label htmlFor="syn-claim-email" className="block font-semibold text-slate-700 mb-1">
                          {tr(lang, 'Email professionnel', 'البريد المهني')}
                        </label>
                        <input
                          id="syn-claim-email"
                          type="email"
                          required
                          value={synEmail}
                          onChange={(e) => setSynEmail(e.target.value)}
                          placeholder="syndic@cabinet.ma"
                          className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
                        />
                      </div>
                      <div>
                        <label htmlFor="syn-claim-bld" className="block font-semibold text-slate-700 mb-1">
                          {tr(lang, 'Résidence principale gérée', 'الإقامة الرئيسية')}
                        </label>
                        <select
                          id="syn-claim-bld"
                          value={synBuildingId}
                          onChange={(e) => setSynBuildingId(e.target.value)}
                          className="w-full min-h-[42px] px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                        >
                          {sessionMeta.buildings.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name} ({b.city})
                            </option>
                          ))}
                        </select>
                      </div>
                    </>
                  ) : (
                    <div>
                      <label htmlFor="syn-ident" className="block font-semibold text-slate-700 mb-1">
                        {tr(lang, 'Nom d’utilisateur ou email professionnel', 'اسم المستخدم أو البريد المهني')}
                      </label>
                      <input
                        id="syn-ident"
                        type="text"
                        required
                        autoComplete="username"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="karim.syndic ou syndic@cabinet.ma"
                        className="w-full min-h-[44px] px-3.5 rounded-lg border border-slate-300 text-sm"
                      />
                    </div>
                  )}

                  <div>
                    <label htmlFor="syn-pass" className="block font-semibold text-slate-700 mb-1">
                      {syndicNeedsClaim
                        ? tr(lang, 'Mot de passe Admin Syndicat (8+ car.)', 'كلمة مرور مدير السانديك (8+ أحرف)')
                        : tr(lang, 'Mot de passe', 'كلمة المرور')}
                    </label>
                    <input
                      id="syn-pass"
                      type="password"
                      required
                      minLength={syndicNeedsClaim ? 8 : 1}
                      autoComplete={syndicNeedsClaim ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full min-h-[44px] px-3.5 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  {error && <p className="text-xs font-medium text-red-700">{error}</p>}
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[46px] px-4 py-2.5 rounded-lg bg-[#0C151C] hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <Lock className="w-4 h-4" />
                    <span>
                      {busy
                        ? tr(lang, 'Validation...', 'جاري التحقق...')
                        : syndicNeedsClaim
                          ? tr(lang, 'Activer & accéder au Dashboard Syndic', 'تفعيل الدخول للوحة السانديك')
                          : tr(lang, 'Accéder au Dashboard Syndic', 'دخول لوحة السانديك')}
                    </span>
                  </button>
                </form>
              </div>
            )}

            {portal === 'super_admin' && (
              <div className="space-y-5 max-w-md w-full mx-auto">
                <div className="border-b border-slate-200 pb-3 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-teal-700" />
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      {superAdminNeedsClaim
                        ? tr(lang, 'Activer votre accès Fournisseur Super-Admin', 'تفعيل حساب المشرف العام لأول مرة')
                        : tr(lang, 'Authentification Super-Admin SaaS', 'دخول المشرف العام SaaS')}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {superAdminNeedsClaim
                        ? tr(
                            lang,
                            'Définissez votre nom d’utilisateur, adresse email et mot de passe fournisseur (chiffrés scrypt sur le serveur).',
                            'قم بتعيين اسم المستخدم والبريد الإلكتروني وكلمة المرور الخاصة بك كمزود للمنصة.'
                          )
                        : tr(
                            lang,
                            'Connectez-vous avec votre nom d’utilisateur ou email fournisseur.',
                            'سجّل الدخول باسم المستخدم أو البريد الإلكتروني للمشرف العام.'
                          )}
                    </p>
                  </div>
                </div>

                <form onSubmit={handleSuperAdminAuth} className="space-y-3.5 text-xs">
                  {superAdminNeedsClaim ? (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label htmlFor="sa-name" className="block font-semibold text-slate-700 mb-1">
                            {tr(lang, 'Nom complet', 'الاسم الكامل')}
                          </label>
                          <input
                            id="sa-name"
                            type="text"
                            required
                            value={saName}
                            onChange={(e) => setSaName(e.target.value)}
                            placeholder="Yassine El Jebari"
                            className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm"
                          />
                        </div>
                        <div>
                          <label htmlFor="sa-user" className="block font-semibold text-slate-700 mb-1">
                            {tr(lang, 'Nom d’utilisateur', 'اسم المستخدم')}
                          </label>
                          <input
                            id="sa-user"
                            type="text"
                            required
                            value={saUsername}
                            onChange={(e) => setSaUsername(e.target.value)}
                            placeholder="yassine.admin"
                            className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
                          />
                        </div>
                      </div>
                      <div>
                        <label htmlFor="sa-email" className="block font-semibold text-slate-700 mb-1">
                          {tr(lang, 'Email propriétaire plateforme', 'البريد الإلكتروني للمشرف العام')}
                        </label>
                        <input
                          id="sa-email"
                          type="email"
                          required
                          value={saEmail}
                          onChange={(e) => setSaEmail(e.target.value)}
                          placeholder="admin@darkoum.ma"
                          className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
                        />
                      </div>
                    </>
                  ) : (
                    <div>
                      <label htmlFor="sa-ident" className="block font-semibold text-slate-700 mb-1">
                        {tr(lang, 'Nom d’utilisateur ou email', 'اسم المستخدم أو البريد الإلكتروني')}
                      </label>
                      <input
                        id="sa-ident"
                        type="text"
                        required
                        autoComplete="username"
                        value={saIdentifier}
                        onChange={(e) => setSaIdentifier(e.target.value)}
                        placeholder="yassine.admin ou admin@darkoum.ma"
                        className="w-full min-h-[44px] px-3.5 rounded-lg border border-slate-300 text-sm"
                      />
                    </div>
                  )}

                  <div>
                    <label htmlFor="sa-pass" className="block font-semibold text-slate-700 mb-1">
                      {superAdminNeedsClaim
                        ? tr(lang, 'Choisir mot de passe Super-Admin (8+ car.)', 'اختيار كلمة مرور المشرف العام (8+ أحرف)')
                        : tr(lang, 'Mot de passe Super-Admin', 'كلمة مرور المشرف العام')}
                    </label>
                    <input
                      id="sa-pass"
                      type="password"
                      required
                      minLength={superAdminNeedsClaim ? 8 : 1}
                      autoComplete={superAdminNeedsClaim ? 'new-password' : 'current-password'}
                      value={saPassword}
                      onChange={(e) => setSaPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full min-h-[44px] px-3.5 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>

                  {error && <p className="text-xs font-medium text-red-700">{error}</p>}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[46px] px-4 py-2.5 rounded-lg bg-[#0C151C] hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <KeyRound className="w-4 h-4 text-teal-400" />
                    <span>
                      {busy
                        ? tr(lang, 'Validation...', 'جاري التحقق...')
                        : superAdminNeedsClaim
                          ? tr(lang, 'Sécuriser & entrer en Super-Admin', 'تفعيل الدخول وحفظ كلمة المرور')
                          : tr(lang, 'Ouvrir Console Super-Admin', 'فتح لوحة المشرف العام')}
                    </span>
                  </button>
                </form>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
