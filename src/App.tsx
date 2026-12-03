import {
  Bell,
  Building,
  Building2,
  Calculator,
  CreditCard,
  Globe,
  LogOut,
  Receipt,
  ShieldCheck,
  SlidersHorizontal,
  ToggleRight,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BudgetAppelsPanel } from './components/BudgetAppelsPanel';
import { ChargesAndPaymentsPanel } from './components/ChargesAndPaymentsPanel';
import { ExpensesProofPanel } from './components/ExpensesProofPanel';
import {
  LoginPortalPage,
  type AuthSessionStatus,
  type LoginPortalKind,
} from './components/LoginPortalPage';
import { LotsManagementPanel } from './components/LotsManagementPanel';
import { NotificationCenterDrawer } from './components/NotificationCenterDrawer';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { ProviderMandatePortal } from './components/ProviderMandatePortal';
import { ResidenceManagerDrawer } from './components/ResidenceManagerDrawer';
import { ResidentOpenBookPanel } from './components/ResidentOpenBookPanel';
import { SlideDrawer } from './components/SlideDrawer';
import { SuperAdminPortal } from './components/SuperAdminPortal';
import { useNotificationsWs } from './hooks/useNotificationsWs';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { ROLE_LABELS, UI_COPY, tr } from './i18n/translations';
import type { BootstrapPayload, Language, UserRole } from './types/darkoum';

type WorkspaceTab =
  | 'sa_tenants'
  | 'sa_billing'
  | 'sa_flags'
  | 'lots'
  | 'expenses'
  | 'budgets'
  | 'charges'
  | 'open_book';

interface TabDef {
  id: WorkspaceTab;
  labelFr: string;
  labelAr: string;
  shortFr: string;
  icon: LucideIcon;
}

function extractMandateToken(pathname: string): string | null {
  const match = pathname.match(/^\/mandat\/([^/]+)\/?$/);
  return match ? decodeURIComponent(match[1]) : null;
}

function extractLoginPortal(pathname: string): LoginPortalKind | null {
  if (pathname === '/login/syndic') return 'syndic';
  if (pathname === '/login/super-admin' || pathname === '/login/admin') return 'super_admin';
  if (pathname === '/login/customer' || pathname === '/login/client' || pathname === '/login') {
    return 'customer';
  }
  return null;
}

function portalPathFor(portal: LoginPortalKind): string {
  if (portal === 'syndic') return '/login/syndic';
  if (portal === 'super_admin') return '/login/super-admin';
  return '/login/customer';
}

function getTabsForRole(role: UserRole): TabDef[] {
  if (role === 'super_admin') {
    return [
      { id: 'sa_tenants', labelFr: 'Immeubles & Onboarding', labelAr: 'الإقامات والإدماج', shortFr: 'Immeubles', icon: Building2 },
      { id: 'sa_billing', labelFr: 'Facturation SaaS', labelAr: 'الفوترة والاشتراكات', shortFr: 'Facturation', icon: CreditCard },
      { id: 'sa_flags', labelFr: 'Feature Flags', labelAr: 'تفعيل الميزات', shortFr: 'Flags', icon: ToggleRight },
    ];
  }
  if (role === 'syndic') {
    return [
      { id: 'lots', labelFr: 'Immeuble, Lots & Tantièmes', labelAr: 'العمارة، الشقق والأسهم', shortFr: 'Lots & Clés', icon: Building2 },
      { id: 'expenses', labelFr: 'Dépenses & Photos Factures', labelAr: 'المصاريف وصور الفواتير', shortFr: 'Dépenses', icon: Receipt },
      { id: 'budgets', labelFr: 'Appels de Fonds & Budget', labelAr: 'الميزانية وإشعارات الأداء', shortFr: 'Appels PDF', icon: Calculator },
      { id: 'charges', labelFr: 'Encaissements & Impayés', labelAr: 'التحصيلات والمتأخرات', shortFr: 'Encaissements', icon: CreditCard },
    ];
  }
  if (role === 'conseil_syndical') {
    return [
      { id: 'expenses', labelFr: 'Contrôle des factures', labelAr: 'مراقبة الفواتير', shortFr: 'Factures', icon: Receipt },
      { id: 'lots', labelFr: 'Lots & Tantièmes', labelAr: 'الشقق والأسهم', shortFr: 'Lots', icon: Building2 },
      { id: 'budgets', labelFr: 'Budgets & Appels', labelAr: 'الميزانية والأقساط', shortFr: 'Appels', icon: Calculator },
      { id: 'charges', labelFr: 'Suivi des impayés', labelAr: 'تتبع المتأخرات', shortFr: 'Impayés', icon: CreditCard },
    ];
  }
  return [
    { id: 'open_book', labelFr: 'Livre Ouvert', labelAr: 'الكتاب المفتوح', shortFr: 'Livre Ouvert', icon: ShieldCheck },
    { id: 'charges', labelFr: 'Ma Dette & CMI', labelAr: 'رصيدي والأداء CMI', shortFr: 'Payer CMI', icon: CreditCard },
    { id: 'budgets', labelFr: 'Avis & Appels PDF', labelAr: 'إشعارات الأداء PDF', shortFr: 'Appels PDF', icon: Calculator },
  ];
}

export default function App() {
  const [mandateToken, setMandateToken] = useState<string | null>(() =>
    extractMandateToken(window.location.pathname)
  );
  const [loginPortal, setLoginPortal] = useState<LoginPortalKind>(
    () => extractLoginPortal(window.location.pathname) || 'customer'
  );
  const [forceLoginScreen, setForceLoginScreen] = useState<boolean>(
    () => extractLoginPortal(window.location.pathname) !== null
  );
  const [sessionMeta, setSessionMeta] = useState<AuthSessionStatus | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  const [buildingId, setBuildingId] = useState<string>('res-yasmin');
  const [role, setRole] = useState<UserRole>('coproprietaire');
  const [lotId, setLotId] = useState<string | undefined>('lot-c1');
  const [lang, setLang] = useState<Language>('fr');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('open_book');
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [profileDrawerOpen, setProfileDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [residenceOpen, setResidenceOpen] = useState(false);

  const [lastNotifReadAt, setLastNotifReadAt] = useState<string>(() => {
    try {
      return localStorage.getItem('darkoum_notif_read_at') || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    const onPopState = () => {
      setMandateToken(extractMandateToken(window.location.pathname));
      const p = extractLoginPortal(window.location.pathname);
      if (p) {
        setLoginPortal(p);
        setForceLoginScreen(true);
      } else {
        setForceLoginScreen(false);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const closeMandatePortal = useCallback(() => {
    window.history.pushState({}, '', '/');
    setMandateToken(null);
  }, []);

  const fetchBootstrap = useCallback(
    async (targetRole: UserRole, targetLotId?: string, targetBuildingId?: string) => {
      setError(null);
      try {
        const qs = new URLSearchParams({
          role: targetRole,
          buildingId: targetBuildingId || buildingId,
        });
        if (targetLotId) qs.set('lotId', targetLotId);
        const res = await fetch(`/api/bootstrap?${qs.toString()}`);
        if (res.status === 401) {
          setIsAuthenticated(false);
          setData(null);
          return;
        }
        if (!res.ok) {
          throw new Error(
            tr(
              lang,
              'Impossible de charger les données de la résidence.',
              'تعذر تحميل بيانات الإقامة.'
            )
          );
        }
        const payload = (await res.json()) as BootstrapPayload;
        setData(payload);
      } catch (err) {
        setError(err instanceof Error ? err.message : tr(lang, 'Erreur réseau.', 'خطأ في الشبكة.'));
      } finally {
        setLoading(false);
      }
    },
    [buildingId, lang]
  );

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/session');
      if (!res.ok) throw new Error('session');
      const status = (await res.json()) as AuthSessionStatus;
      setSessionMeta(status);
      if (status.authenticated && status.user && !extractLoginPortal(window.location.pathname)) {
        setRole(status.user.role);
        setLotId(status.user.lotId);
        setBuildingId(status.user.buildingId);
        setActiveTab(getTabsForRole(status.user.role)[0].id);
        setIsAuthenticated(true);
        await fetchBootstrap(status.user.role, status.user.lotId, status.user.buildingId);
      } else {
        setIsAuthenticated(false);
        setLoading(false);
      }
    } catch {
      setLoading(false);
    }
  }, [fetchBootstrap]);

  useEffect(() => {
    if (mandateToken) return;
    void refreshSession();
  }, [mandateToken, refreshSession]);

  const { isOnline, pendingActions, syncing, flushQueue } = useOnlineStatus(async () => {
    if (isAuthenticated) {
      await fetchBootstrap(role, lotId, buildingId);
    }
  });

  useNotificationsWs({
    buildingId: data?.building.id,
    role,
    enabled: !mandateToken && isAuthenticated && !forceLoginScreen,
    onServerEvent: (eventType) => {
      if (eventType && eventType !== 'ws:connected') {
        void fetchBootstrap(role, lotId, buildingId);
      }
    },
  });

  const roleTabs = getTabsForRole(role);

  useEffect(() => {
    if (!roleTabs.some((t) => t.id === activeTab)) {
      setActiveTab(roleTabs[0].id);
    }
  }, [role, roleTabs, activeTab]);

  const unreadNotifCount = useMemo(() => {
    const items = data?.notifications || [];
    if (!lastNotifReadAt) return items.length;
    return items.filter((n) => n.createdAt > lastNotifReadAt).length;
  }, [data?.notifications, lastNotifReadAt]);

  function handleMarkAllNotifsRead() {
    const now = new Date().toISOString();
    setLastNotifReadAt(now);
    try {
      localStorage.setItem('darkoum_notif_read_at', now);
    } catch {
      // ignore storage errors
    }
  }

  async function handleLogoutToPortal(targetPortal?: LoginPortalKind) {
    await fetch('/api/auth/logout', { method: 'POST' });
    const nextPortal: LoginPortalKind =
      targetPortal ||
      (role === 'super_admin' ? 'super_admin' : role === 'syndic' || role === 'conseil_syndical' ? 'syndic' : 'customer');
    setIsAuthenticated(false);
    setData(null);
    setProfileDrawerOpen(false);
    setLoginPortal(nextPortal);
    setForceLoginScreen(true);
    window.history.pushState({}, '', portalPathFor(nextPortal));
    await refreshSession();
  }

  // Standalone Token-Gated Provider Portal (/mandat/:token)
  if (mandateToken) {
    return (
      <div dir={lang === 'ar' ? 'rtl' : 'ltr'}>
        <ProviderMandatePortal
          token={mandateToken}
          lang={lang}
          onToggleLang={() => setLang((prev) => (prev === 'fr' ? 'ar' : 'fr'))}
          onExit={closeMandatePortal}
        />
      </div>
    );
  }

  if (loading && !sessionMeta) {
    return (
      <div className="min-h-screen bg-[#F4F5F3] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 max-w-md w-full space-y-3">
          <div className="h-5 w-32 bg-slate-200 rounded" />
          <div className="h-4 w-64 bg-slate-100 rounded" />
          <div className="h-24 w-full bg-slate-100 rounded" />
        </div>
      </div>
    );
  }

  if (!isAuthenticated || forceLoginScreen || !data) {
    const fallbackSessionMeta: AuthSessionStatus = sessionMeta || {
      authenticated: false,
      user: null,
      demoSandboxMode: false,
      superAdminPasscodeConfigured: false,
      superAdminClaimed: false,
      syndicPasscodeConfigured: false,
      syndicClaimed: false,
      buildings: [],
    };
    return (
      <LoginPortalPage
        portal={loginPortal}
        lang={lang}
        sessionMeta={fallbackSessionMeta}
        onToggleLang={() => setLang((prev) => (prev === 'fr' ? 'ar' : 'fr'))}
        onAuthenticated={async (res) => {
          window.history.pushState({}, '', '/');
          setForceLoginScreen(false);
          setRole(res.role);
          setLotId(res.lotId);
          setBuildingId(res.buildingId);
          setActiveTab(getTabsForRole(res.role)[0].id);
          setIsAuthenticated(true);
          setLoading(true);
          await fetchBootstrap(res.role, res.lotId, res.buildingId);
        }}
      />
    );
  }

  const copy = UI_COPY[lang];
  const isWorkstation = role === 'syndic' || role === 'super_admin' || role === 'conseil_syndical';
  const activeTabMeta = roleTabs.find((t) => t.id === activeTab) || roleTabs[0];

  async function handleSwitchBuilding(targetBldId: string) {
    const res = await fetch('/api/session/switch-building', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ buildingId: targetBldId }),
    });
    if (!res.ok) return;
    setBuildingId(targetBldId);
    setResidenceOpen(false);
    await fetchBootstrap(role, lotId, targetBldId);
  }

  if (loading && !data) {
    return (
      <div className="min-h-screen bg-[#F4F5F3] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 max-w-md w-full space-y-3">
          <div className="h-5 w-32 bg-slate-200 rounded" />
          <div className="h-4 w-64 bg-slate-100 rounded" />
          <div className="h-24 w-full bg-slate-100 rounded" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-[#F4F5F3] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-red-200 p-6 max-w-md w-full space-y-3 text-sm">
          <p className="text-red-700 font-semibold">
            {error || tr(lang, 'Erreur de chargement.', 'خطأ في التحميل.')}
          </p>
          <button
            type="button"
            onClick={() => fetchBootstrap(role, lotId, buildingId)}
            className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold"
          >
            {tr(lang, 'Réessayer', 'إعادة المحاولة')}
          </button>
        </div>
      </div>
    );
  }

  const refreshActive = () => fetchBootstrap(role, lotId, data.building.id);

  const mainContent = (
    <>
      <OfflineIndicator
        lang={lang}
        isOnline={isOnline}
        pendingCount={pendingActions.length}
        syncing={syncing}
        onSyncNow={() => void flushQueue()}
      />

      {/* SUPER-ADMIN PORTAL */}
      {role === 'super_admin' && (
        <SuperAdminPortal
          data={data}
          lang={lang}
          section={
            activeTab === 'sa_billing'
              ? 'billing'
              : activeTab === 'sa_flags'
                ? 'flags'
                : 'tenants'
          }
          onRefresh={refreshActive}
          onSwitchToTenant={(nextBuildingId) => {
            void handleSwitchBuilding(nextBuildingId);
          }}
        />
      )}

      {/* SYNDIC & CONSEIL SYNDICAL WORKSPACE */}
      {(role === 'syndic' || role === 'conseil_syndical') && activeTab === 'lots' && (
        <LotsManagementPanel data={data} lang={lang} onRefresh={refreshActive} />
      )}

      {(role === 'syndic' || role === 'conseil_syndical') && activeTab === 'expenses' && (
        <ExpensesProofPanel data={data} lang={lang} onRefresh={refreshActive} />
      )}

      {/* RESIDENT MOBILE APP — OPEN BOOK TRANSPARENCY */}
      {activeTab === 'open_book' && !isWorkstation && (
        <ResidentOpenBookPanel
          data={data}
          lang={lang}
          onGoToPay={() => setActiveTab('charges')}
        />
      )}

      {/* SHARED FINANCIAL PANELS: APPELS GENERATOR & CHARGES/CMI */}
      {activeTab === 'budgets' && (
        <BudgetAppelsPanel data={data} lang={lang} onRefresh={refreshActive} />
      )}

      {activeTab === 'charges' && (
        <ChargesAndPaymentsPanel data={data} lang={lang} onRefresh={refreshActive} />
      )}
    </>
  );

  // Mobile Bottom Bar: 3 main workspace tabs + Profile/Switch button = crisp 4 destinations
  const mobileDirectTabs = roleTabs.slice(0, 3);

  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className="min-h-screen bg-[#F4F5F3] text-slate-900">
      {isWorkstation ? (
        /* ================= WORKSTATION SHELL (Super-Admin SaaS & Syndic Web Dashboard) ================= */
        <div className="min-h-screen flex flex-col lg:flex-row">
          {/* Desktop Left Obsidian Sidebar Rail (256px) */}
          <aside
            className={`hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 lg:start-0 bg-[#0C151C] text-slate-200 z-30 ${
              lang === 'ar' ? 'border-l border-slate-800' : 'border-r border-slate-800'
            }`}
          >
            <div className="px-5 h-14 flex items-center justify-between border-b border-white/10">
              <a
                href="#top"
                onClick={(e) => {
                  e.preventDefault();
                  setActiveTab(roleTabs[0].id);
                }}
                className="text-lg font-extrabold tracking-tight text-white whitespace-nowrap"
              >
                {copy.appName}
              </a>
              <button
                type="button"
                aria-label={tr(lang, 'Changer de langue', 'تغيير اللغة')}
                onClick={() => setLang(lang === 'fr' ? 'ar' : 'fr')}
                className="px-2 py-1 rounded text-[11px] font-medium bg-white/10 hover:bg-white/15 text-slate-200 whitespace-nowrap"
              >
                {lang === 'fr' ? 'العربية' : 'FR'}
              </button>
            </div>

            <div className="px-4 py-3.5 border-b border-white/10 text-xs space-y-2.5">
              <button
                type="button"
                onClick={() => setResidenceOpen(true)}
                className="w-full p-2.5 rounded-lg bg-white/6 hover:bg-white/12 text-start flex items-center justify-between gap-2 transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-400">
                    {tr(lang, 'Résidence active', 'الإقامة الحالية')} ({data.buildings.length})
                  </div>
                  <div className="font-semibold text-white mt-0.5 truncate">{data.building.name}</div>
                </div>
                <Building className="w-4 h-4 text-teal-400 shrink-0" />
              </button>
            </div>

            <nav
              aria-label={tr(lang, 'Navigation poste', 'التنقل الرئيسي')}
              className="flex-1 px-3 py-3 space-y-1 overflow-y-auto"
            >
              {roleTabs.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`w-full min-h-[42px] px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-2.5 transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-teal-600 text-white font-semibold'
                        : 'text-slate-300 hover:bg-white/8 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{lang === 'ar' ? tab.labelAr : tab.labelFr}</span>
                  </button>
                );
              })}
            </nav>

            <div className="p-3 border-t border-white/10 space-y-2">
              <PWAInstallButton lang={lang} variant="sidebar" />
              <button
                type="button"
                onClick={() => setProfileDrawerOpen(true)}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-white/8 hover:bg-white/12 text-xs text-start text-slate-100 flex items-center justify-between gap-2"
              >
                <span className="truncate">{data.currentUser.name}</span>
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>
            </div>
          </aside>

          {/* Main Workstation Column */}
          <div className={`flex-1 flex flex-col min-w-0 ${lang === 'ar' ? 'lg:pr-64' : 'lg:pl-64'}`}>
            <header className="sticky top-0 z-20 h-[50px] lg:h-[52px] bg-white/95 backdrop-blur-md border-b border-slate-200 px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-2 sm:gap-4">
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <span className="lg:hidden text-base font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
                  {copy.appName}
                </span>
                <button
                  type="button"
                  onClick={() => setResidenceOpen(true)}
                  className="hidden lg:inline-flex items-center gap-1.5 text-xs text-slate-600 hover:text-teal-800 whitespace-nowrap"
                >
                  <span>
                    {role === 'super_admin'
                      ? tr(lang, 'Plateforme SaaS Darkoum', 'منصة داركم SaaS')
                      : data.building.name}
                  </span>
                </button>
                <span aria-hidden="true" className="hidden lg:inline text-slate-300">
                  /
                </span>
                <span className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                  {lang === 'ar' ? activeTabMeta.labelAr : activeTabMeta.labelFr}
                </span>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  type="button"
                  aria-label={UI_COPY[lang].notificationsTitle}
                  onClick={() => setNotifOpen(true)}
                  className="relative min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 inline-flex items-center gap-1.5"
                >
                  <Bell className="w-4 h-4" />
                  {unreadNotifCount > 0 && (
                    <span className="text-[11px] font-mono font-bold text-red-600 tabular-nums">
                      {unreadNotifCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  aria-label={tr(lang, 'Profil et langue', 'الحساب واللغة')}
                  onClick={() => setProfileDrawerOpen(true)}
                  className="lg:hidden min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                  <span>{tr(lang, 'Espace', 'الحساب')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleLogoutToPortal()}
                  className="min-h-[36px] px-3 sm:px-3.5 py-1 rounded-lg bg-[#0C151C] hover:bg-slate-800 text-white text-[11px] sm:text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                  <span>{copy.switchPortalBtn}</span>
                </button>
              </div>
            </header>

            <main
              id="top"
              className="flex-1 max-w-6xl w-full min-w-0 mx-auto px-3 sm:px-5 lg:px-6 py-3 sm:py-4 pb-20 lg:pb-6 space-y-4"
            >
              {mainContent}
            </main>

            <footer className="hidden lg:flex max-w-6xl w-full mx-auto px-6 py-3 border-t border-slate-200 text-xs text-slate-500 items-center justify-between">
              <span>
                {tr(
                  lang,
                  'Darkoum · Transparence financière & recouvrement · Loi 18-00 / 41.25',
                  'داركم · الشفافية المالية والتحصيل · قانون 18-00 / 41.25'
                )}
              </span>
              <span>
                {data.building.name} · {data.building.city}
              </span>
            </footer>
          </div>
        </div>
      ) : (
        /* ================= RESIDENT MOBILE APP SHELL (iOS / Android PWA + Desktop Responsive) ================= */
        <>
          <header className="sticky top-0 z-30 h-[52px] md:h-14 bg-white/95 backdrop-blur-md border-b border-slate-200">
            <div className="max-w-7xl mx-auto h-full px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-2 sm:gap-5">
              {/* Zone 1: Single-line Wordmark */}
              <a
                href="#top"
                onClick={(e) => {
                  e.preventDefault();
                  setActiveTab(roleTabs[0].id);
                }}
                className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
              >
                {copy.appName}
              </a>

              {/* Zone 2: Desktop concise single-line nav links (3 core views) */}
              <nav
                aria-label={tr(lang, 'Navigation principale', 'التنقل الرئيسي')}
                className="hidden md:flex items-center gap-5 lg:gap-7 text-sm font-medium text-slate-600"
              >
                {roleTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                      activeTab === tab.id ? 'text-teal-800 font-semibold underline underline-offset-4' : ''
                    }`}
                  >
                    {lang === 'ar' ? tab.labelAr : tab.labelFr}
                  </button>
                ))}
              </nav>

              {/* Zone 3: Language + Notifications + SMS Login */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setLang(lang === 'fr' ? 'ar' : 'fr')}
                  className="min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-700 whitespace-nowrap"
                >
                  {lang === 'fr' ? 'العربية' : 'FR'}
                </button>

                <button
                  type="button"
                  aria-label={UI_COPY[lang].notificationsTitle}
                  onClick={() => setNotifOpen(true)}
                  className="relative min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 inline-flex items-center gap-1"
                >
                  <Bell className="w-4 h-4" />
                  {unreadNotifCount > 0 && (
                    <span className="text-[11px] font-mono font-bold text-red-600 tabular-nums">
                      {unreadNotifCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void handleLogoutToPortal()}
                  className="min-h-[36px] md:min-h-[38px] px-2.5 sm:px-3.5 md:px-4 py-1.5 text-[11px] sm:text-xs font-semibold text-white bg-[#0C151C] hover:bg-slate-800 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                  <span>{copy.switchPortalBtn}</span>
                </button>
              </div>
            </div>
          </header>

          {/* Slim Desktop Workspace Context Strip + Quick 3-Pillar Switcher */}
          <div className="hidden md:block bg-white border-b border-slate-200">
            <div className="max-w-7xl mx-auto px-5 lg:px-6 py-2 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 text-xs text-slate-600 min-w-0">
                <button
                  type="button"
                  onClick={() => setResidenceOpen(true)}
                  className="font-semibold text-slate-900 hover:text-teal-800 inline-flex items-center gap-1.5 truncate"
                >
                  <Building className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                  <span>
                    {data.building.name} · {data.building.city}
                  </span>
                </button>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="truncate">
                  {data.currentUser.name} ({ROLE_LABELS[role][lang]}
                  {data.myLot ? ` · ${data.myLot.numero}` : ''})
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setProfileDrawerOpen(true)}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>{tr(lang, 'Profil', 'الحساب')}</span>
                </button>
              </div>
            </div>
          </div>

          <main
            id="top"
            className="w-full min-w-0 max-w-7xl mx-auto px-3 sm:px-5 lg:px-6 py-3 sm:py-4 pb-20 md:pb-6 space-y-4"
          >
            {mainContent}
          </main>

          <footer className="hidden md:flex max-w-7xl mx-auto px-5 lg:px-6 py-3.5 border-t border-slate-200 text-xs text-slate-500 items-center justify-between">
            <span>
              {tr(
                lang,
                'Darkoum · Application Résident Livre Ouvert · Loi 18-00 / 41.25 · Loi 09-08 CNDP',
                'داركم · تطبيق المالك للشفافية المالية · قانون 18-00 / 41.25 · حماية المعطيات'
              )}
            </span>
            <span>
              {data.building.name} · {data.building.city}
            </span>
          </footer>
        </>
      )}

      {/* Fixed Mobile Bottom Thumb-Zone Navigation (4 clean 48px+ touch targets) */}
      <nav
        aria-label={tr(lang, 'Navigation mobile', 'القائمة السفلية')}
        className={`${isWorkstation ? 'lg:hidden' : 'md:hidden'} fixed bottom-0 inset-x-0 z-30 h-[62px] bg-white/95 backdrop-blur-md border-t border-slate-200`}
      >
        <div
          className={`h-full grid ${
            mobileDirectTabs.length === 2 ? 'grid-cols-3' : 'grid-cols-4'
          }`}
        >
          {mobileDirectTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                  isActive ? 'text-teal-800 font-semibold' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="truncate max-w-[84px]">
                  {lang === 'ar' ? tab.labelAr : tab.shortFr}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setProfileDrawerOpen(true)}
            className="min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-slate-500 hover:text-slate-800 transition-colors"
          >
            <SlidersHorizontal className="w-5 h-5" />
            <span className="truncate max-w-[84px]">{tr(lang, 'Espace', 'الحساب')}</span>
          </button>
        </div>
      </nav>

      {/* Profile Switcher, Residence Portfolio Trigger, Language RTL & Demo Reset Drawer */}
      <SlideDrawer
        isOpen={profileDrawerOpen}
        onClose={() => setProfileDrawerOpen(false)}
        title={tr(lang, 'Espace actif & langue', 'الفضاء النشط واللغة')}
        subtitle={data.building.name}
      >
        <div className="space-y-5">
          <button
            type="button"
            onClick={() => {
              setProfileDrawerOpen(false);
              setResidenceOpen(true);
            }}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-200 hover:border-teal-700 bg-slate-50 text-start flex items-center justify-between gap-2"
          >
            <div>
              <div className="text-[11px] text-slate-500">
                {tr(lang, 'Résidence active', 'الإقامة الحالية')}
              </div>
              <div className="text-xs font-bold text-slate-900">
                {data.building.name} · {data.building.city}
              </div>
            </div>
            <span className="text-xs font-semibold text-teal-800 shrink-0">
              {tr(lang, 'Changer', 'تغيير')}
            </span>
          </button>

          {/* Language Switch */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-teal-700" />
              <span>{tr(lang, 'Langue de l’interface', 'لغة الواجهة')}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setLang('fr')}
                className={`min-h-[44px] rounded-lg border text-xs font-semibold transition-colors ${
                  lang === 'fr'
                    ? 'border-teal-700 bg-teal-700 text-white'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                Français (LTR)
              </button>
              <button
                type="button"
                onClick={() => setLang('ar')}
                className={`min-h-[44px] rounded-lg border text-xs font-semibold transition-colors ${
                  lang === 'ar'
                    ? 'border-teal-700 bg-teal-700 text-white'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                العربية (RTL)
              </button>
            </div>
          </div>

          <PWAInstallButton lang={lang} variant="drawer" />

          <div className="rounded-xl border border-slate-200 p-3.5 bg-slate-50 space-y-1 text-xs">
            <div className="text-[11px] text-slate-500">
              {tr(lang, 'Compte connecté', 'الحساب النشط')}
            </div>
            <div className="font-bold text-slate-900">{data.currentUser.name}</div>
            <div className="text-slate-600">
              {ROLE_LABELS[role][lang]}
              {data.myLot ? ` · ${data.myLot.numero}` : ''}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleLogoutToPortal()}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#0C151C] hover:bg-slate-800 text-xs font-semibold text-white flex items-center justify-center gap-2"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{copy.switchPortalBtn}</span>
          </button>
        </div>
      </SlideDrawer>

      <NotificationCenterDrawer
        isOpen={notifOpen}
        onClose={() => setNotifOpen(false)}
        lang={lang}
        notifications={data.notifications}
        lastReadAt={lastNotifReadAt}
        onMarkAllRead={handleMarkAllNotifsRead}
      />

      <ResidenceManagerDrawer
        isOpen={residenceOpen}
        onClose={() => setResidenceOpen(false)}
        lang={lang}
        buildings={data.buildings}
        activeBuildingId={data.building.id}
        canCreateBuilding={role === 'syndic' || role === 'super_admin'}
        onSelectBuilding={(nextBuildingId) => {
          void handleSwitchBuilding(nextBuildingId);
        }}
        onCreatedBuilding={async (newBuildingId) => {
          await handleSwitchBuilding(newBuildingId);
        }}
      />
    </div>
  );
}
