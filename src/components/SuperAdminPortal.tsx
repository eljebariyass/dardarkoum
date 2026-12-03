import {
  Building2,
  CheckCircle2,
  CreditCard,
  Plus,
  Receipt,
  SlidersHorizontal,
  ToggleLeft,
  ToggleRight,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import { tr } from '../i18n/translations';
import type {
  BillingStatus,
  BootstrapPayload,
  FeatureFlagKey,
  FeatureFlagsMap,
  Language,
  TenantPlan,
  TenantSubscription,
} from '../types/darkoum';
import { PortalAccountsPanel } from './PortalAccountsPanel';
import { SlideDrawer } from './SlideDrawer';

interface SuperAdminPortalProps {
  data: BootstrapPayload;
  lang: Language;
  section: 'tenants' | 'billing' | 'flags';
  onRefresh: () => Promise<void>;
  onSwitchToTenant: (buildingId: string) => void;
}

const PLAN_LABELS: Record<TenantPlan, { fr: string; ar: string; priceDh: number }> = {
  starter: { fr: 'Starter · 290 DH/mois', ar: 'الأساسي · 290 درهم/شهر', priceDh: 290 },
  pro: { fr: 'Pro · 490 DH/mois', ar: 'الاحترافي · 490 درهم/شهر', priceDh: 490 },
  multi_residence: { fr: 'Multi-Résidences · 890 DH/mois', ar: 'متعدد الإقامات · 890 درهم/شهر', priceDh: 890 },
};

const BILLING_STATUS_LABELS: Record<BillingStatus, { fr: string; ar: string; cls: string }> = {
  actif: { fr: 'Actif', ar: 'نشط', cls: 'text-emerald-700' },
  essai: { fr: 'Essai gratuit', ar: 'تجريبي', cls: 'text-sky-700' },
  impaye: { fr: 'Impayé', ar: 'متأخر الأداء', cls: 'text-amber-700' },
  suspendu: { fr: 'Suspendu', ar: 'موقوف', cls: 'text-red-700' },
};

const FLAG_DEFS: Array<{
  key: FeatureFlagKey;
  labelFr: string;
  labelAr: string;
  descFr: string;
  descAr: string;
}> = [
  {
    key: 'cmi_online_payments',
    labelFr: 'Paiement en ligne CMI (Résident)',
    labelAr: 'الأداء الإلكتروني CMI',
    descFr: 'Autorise le checkout carte bancaire CMI en 2 étapes avec vérification HMAC.',
    descAr: 'تفعيل الأداء بالبطاقة البنكية عبر بوابة CMI مع التحقق HMAC.',
  },
  {
    key: 'open_book_live_ledger',
    labelFr: 'Livre Ouvert Résident (Solde caisse en direct)',
    labelAr: 'الكتاب المفتوح للخزينة',
    descFr: 'Affiche le solde net en direct et les justificatifs photo des dépenses aux copropriétaires.',
    descAr: 'عرض الرصيد الصافي المباشر وصور فواتير النفقات للملاك.',
  },
  {
    key: 'receipt_photo_upload',
    labelFr: 'Justificatifs photo & PDF obligatoires',
    labelAr: 'إرفاق صور الفواتير',
    descFr: 'Active l’envoi de scans photo/PDF sur chaque dépense saisie par le syndic.',
    descAr: 'تفعيل تحميل صور ووثائق الفواتير لكل مصروف.',
  },
  {
    key: 'automated_appels_gen',
    labelFr: 'Générateur automatique d’appels de fonds',
    labelAr: 'الإصدار التلقائي لإشعارات الأداء',
    descFr: 'Permet de ventiler le budget annuel en avis trimestriels T1–T4 PDF par lot.',
    descAr: 'توليد إشعارات الأداء الفصلية T1–T4 بصيغة PDF تلقائياً.',
  },
  {
    key: 'whatsapp_darija_reminders',
    labelFr: 'Relances impayés WhatsApp (Darija)',
    labelAr: 'تذكير المتأخرات عبر واتساب',
    descFr: 'Envoie les relances de charges en darija depuis le tableau des impayés.',
    descAr: 'إرسال تذكيرات المساهمات بالدارجة من جدول المتأخرات.',
  },
  {
    key: 'offline_pwa_mode',
    labelFr: 'Mode PWA hors-ligne & reçu PDF cacheté',
    labelAr: 'وضع PWA والعمل بدون إنترنت',
    descFr: 'Active l’installation mobile iOS/Android et le cache local des quittances.',
    descAr: 'تفعيل تثبيت التطبيق على الهاتف وحفظ الإيصالات محلياً.',
  },
];

export function SuperAdminPortal({
  data,
  lang,
  section,
  onRefresh,
  onSwitchToTenant,
}: SuperAdminPortalProps) {
  const sa = data.superAdminData;
  const tenants: TenantSubscription[] = sa?.tenants || [];
  const invoices = sa?.invoices || [];
  const mrrDh = sa?.mrrDh || 0;

  const [onboardOpen, setOnboardOpen] = useState(false);
  const [name, setName] = useState('');
  const [city, setCity] = useState('Casablanca');
  const [address, setAddress] = useState('');
  const [waterUtility, setWaterUtility] = useState('SRM Casablanca-Settat');
  const [syndicName, setSyndicName] = useState('');
  const [syndicPhone, setSyndicPhone] = useState('+212661');
  const [plan, setPlan] = useState<TenantPlan>('pro');
  const [starterLotsCount, setStarterLotsCount] = useState('8');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [selectedFlagTenantId, setSelectedFlagTenantId] = useState<string>(
    tenants[0]?.buildingId || data.building.id
  );

  const activeTenantsCount = tenants.filter((t) => t.billingStatus === 'actif').length;
  const totalLotsManaged = tenants.reduce((s, t) => s + t.lotsCount, 0);
  const pendingInvoicesCount = invoices.filter((i) => i.status !== 'paye').length;

  async function handleOnboardTenant(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !city.trim() || !syndicName.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/super-admin/tenants', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          city: city.trim(),
          address: address.trim(),
          waterUtility: waterUtility.trim(),
          syndicName: syndicName.trim(),
          syndicPhone: syndicPhone.trim(),
          plan,
          billingStatus: 'actif',
          starterLotsCount: Number(starterLotsCount || 6),
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setOnboardOpen(false);
        setName('');
        setAddress('');
        setSyndicName('');
        setSelectedFlagTenantId(json.buildingId);
        setFeedback(
          tr(
            lang,
            `Immeuble onboardé (${PLAN_LABELS[plan].priceDh} DH/mois). Lots et tantièmes 1000‰ initialisés.`,
            `تم إدماج الإقامة بنجاح (${PLAN_LABELS[plan].priceDh} درهم/شهر).`
          )
        );
        await onRefresh();
      } else {
        setFeedback(json.error || tr(lang, 'Erreur onboarding.', 'خطأ في الإدماج.'));
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleBillingUpdate(
    buildingId: string,
    patch: { plan?: TenantPlan; billingStatus?: BillingStatus; invoiceId?: string; generateInvoice?: boolean }
  ) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/super-admin/tenants/${encodeURIComponent(buildingId)}/billing`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        setFeedback(
          tr(lang, 'Facturation abonnement mise à jour.', 'تم تحديث بيانات الاشتراك والفوترة.')
        );
        await onRefresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleFlag(buildingId: string, currentFlags: FeatureFlagsMap, key: FeatureFlagKey) {
    setBusy(true);
    setFeedback(null);
    try {
      const nextVal = !currentFlags[key];
      const res = await fetch(`/api/super-admin/tenants/${encodeURIComponent(buildingId)}/flags`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ featureFlags: { [key]: nextVal } }),
      });
      if (res.ok) {
        setFeedback(
          tr(
            lang,
            `Flag « ${key} » ${nextVal ? 'activé' : 'désactivé'} en temps réel.`,
            `تم ${nextVal ? 'تفعيل' : 'تعطيل'} الميزة بنجاح.`
          )
        );
        await onRefresh();
      }
    } finally {
      setBusy(false);
    }
  }

  const activeFlagTenant =
    tenants.find((t) => t.buildingId === selectedFlagTenantId) || tenants[0];

  return (
    <motion.div
      key={section}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="space-y-4"
    >
      {/* Super-Admin SaaS KPI Strip */}
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="bg-[#0C151C] text-white px-4 py-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-mono text-teal-300">
              {tr(lang, 'CONSOLE PLATEFORME DARKOUM', 'لوحة إدارة منصة داركم')}
            </div>
            <h1 className="text-base sm:text-lg font-bold mt-0.5">
              {tr(
                lang,
                'Super-Admin SaaS · Onboarding, Facturation & Feature Flags',
                'المشرف العام · إدماج الإقامات، الاشتراكات والتحكم في المزايا'
              )}
            </h1>
          </div>
          <button
            type="button"
            onClick={() => setOnboardOpen(true)}
            className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{tr(lang, 'Onboarder un immeuble', 'إدماج إقامة جديدة')}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x rtl:divide-x-reverse divide-slate-200">
          <div className="p-4">
            <div className="text-xs text-slate-500">{tr(lang, 'MRR Abonnements', 'الإيراد الشهري MRR')}</div>
            <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {mrrDh.toLocaleString('fr-FR')} DH
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">{tr(lang, 'Immeubles actifs', 'الإقامات النشطة')}</div>
            <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-teal-800 mt-1">
              {activeTenantsCount} / {tenants.length}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">{tr(lang, 'Lots gérés', 'إجمالي الشقق')}</div>
            <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {totalLotsManaged}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">
              {tr(lang, 'Factures en attente', 'فواتير قيد الانتظار')}
            </div>
            <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
              {pendingInvoicesCount}
            </div>
          </div>
        </div>
      </section>

      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Section 1: Tenant Onboarding & Directory */}
      {section === 'tenants' && (
        <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-teal-700" />
                <span>{tr(lang, `Résidences & Syndics clients (${tenants.length})`, `الإقامات المسجلة (${tenants.length})`)}</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {tr(
                  lang,
                  'Chaque locataire dispose de sa base isolée, de ses tantièmes 1000‰ et de ses drapeaux fonctionnels.',
                  'لكل إقامة قاعدة معطيات مستقلة وأجزاء مشتركة 1000‰.'
                )}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">{tr(lang, 'Immeuble & Ville', 'الإقامة والمدينة')}</th>
                  <th className="py-2.5 px-3 font-semibold">{tr(lang, 'Syndic gestionnaire', 'السانديك')}</th>
                  <th className="py-2.5 px-3 font-semibold text-end">{tr(lang, 'Lots', 'الشقق')}</th>
                  <th className="py-2.5 px-3 font-semibold">{tr(lang, 'Forfait SaaS', 'الباقة')}</th>
                  <th className="py-2.5 px-3 font-semibold">{tr(lang, 'Statut', 'الحالة')}</th>
                  <th className="py-2.5 px-4 font-semibold text-end">{tr(lang, 'Actions', 'إجراء')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {tenants.map((t) => {
                  const st = BILLING_STATUS_LABELS[t.billingStatus];
                  const activeFlagsCount = Object.values(t.featureFlags).filter(Boolean).length;
                  return (
                    <tr key={t.buildingId} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{t.buildingName}</div>
                        <div className="text-[11px] text-slate-500">
                          {t.city} · {activeFlagsCount}/6 flags actifs
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-800">{t.syndicName}</div>
                        <div className="font-mono text-[11px] text-slate-500">{t.syndicPhone}</div>
                      </td>
                      <td className="py-3 px-3 text-end font-mono tabular-nums font-semibold text-slate-900">
                        {t.lotsCount}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-800 whitespace-nowrap">
                        {PLAN_LABELS[t.plan][lang]}
                      </td>
                      <td className={`py-3 px-3 font-semibold whitespace-nowrap ${st.cls}`}>
                        {st[lang]}
                      </td>
                      <td className="py-3 px-4 text-end whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSwitchToTenant(t.buildingId)}
                            className="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-300 hover:border-teal-700 text-slate-800 font-medium"
                          >
                            {tr(lang, 'Inspecter', 'معاينة')}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleBillingUpdate(t.buildingId, {
                                billingStatus: t.billingStatus === 'suspendu' ? 'actif' : 'suspendu',
                              })
                            }
                            className="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 font-medium"
                          >
                            {t.billingStatus === 'suspendu'
                              ? tr(lang, 'Réactiver', 'تفعيل')
                              : tr(lang, 'Suspendre', 'توقيف')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Section 2: Subscription Billing & SaaS Invoices */}
      {section === 'billing' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-teal-700" />
              <span>{tr(lang, 'Plans & renouvellements', 'الباقات والاشتراكات')}</span>
            </h2>
            <div className="divide-y divide-slate-200 border-t border-slate-200 text-xs">
              {tenants.map((t) => (
                <div key={t.buildingId} className="py-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-900">{t.buildingName}</div>
                      <div className="text-slate-500">
                        {t.syndicName} · {tr(lang, 'Échéance', 'الاستحقاق')}:{' '}
                        <span className="font-mono">{t.nextBillingDate}</span>
                      </div>
                    </div>
                    <div className="font-mono font-bold text-teal-800 whitespace-nowrap">
                      {t.monthlyPriceDh} DH/mois
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`${tr(lang, 'Forfait', 'الباقة')} ${t.buildingName}`}
                      value={t.plan}
                      disabled={busy}
                      onChange={(e) =>
                        void handleBillingUpdate(t.buildingId, { plan: e.target.value as TenantPlan })
                      }
                      className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs"
                    >
                      <option value="starter">{PLAN_LABELS.starter[lang]}</option>
                      <option value="pro">{PLAN_LABELS.pro[lang]}</option>
                      <option value="multi_residence">{PLAN_LABELS.multi_residence[lang]}</option>
                    </select>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleBillingUpdate(t.buildingId, { generateInvoice: true })}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-300 hover:border-teal-700 text-slate-800 font-medium whitespace-nowrap"
                    >
                      {tr(lang, '+ Facture mois', '+ إصدار فاتورة')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <Receipt className="w-4 h-4 text-teal-700" />
              <span>{tr(lang, `Factures SaaS émises (${invoices.length})`, `فواتير المنصة (${invoices.length})`)}</span>
            </h2>
            <div className="divide-y divide-slate-200 border-t border-slate-200 text-xs max-h-[380px] overflow-y-auto">
              {invoices.map((inv) => (
                <div key={inv.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-slate-900">
                      {inv.invoiceNumber} · {inv.buildingName || inv.buildingId}
                    </div>
                    <div className="text-slate-500">
                      {inv.periodLabel} ·{' '}
                      {inv.status === 'paye'
                        ? tr(lang, `Payée le ${(inv.paidAt || '').slice(0, 10)}`, `مؤداة بتاريخ ${(inv.paidAt || '').slice(0, 10)}`)
                        : tr(lang, 'En attente de règlement', 'في انتظار الأداء')}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono tabular-nums font-bold text-slate-900">
                      {inv.amountDh.toLocaleString('fr-FR')} DH
                    </span>
                    {inv.status === 'paye' ? (
                      <span className="text-emerald-700 font-semibold">
                        {tr(lang, 'Payée', 'مؤداة')}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleBillingUpdate(inv.buildingId, {
                            invoiceId: inv.id,
                            billingStatus: 'actif',
                          })
                        }
                        className="min-h-[32px] px-2.5 py-1 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold whitespace-nowrap"
                      >
                        {tr(lang, 'Marquer payée', 'تأكيد الأداء')}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Section 3: Feature Flags Matrix */}
      {section === 'flags' && activeFlagTenant && (
        <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-teal-700" />
                <span>{tr(lang, 'Feature Flags par résidence', 'التحكم في المزايا حسب الإقامة')}</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {tr(
                  lang,
                  'Chaque bascule prend effet immédiatement sur les API et écrans Syndic / Résident de l’immeuble choisi.',
                  'كل تغيير يُطبق فوراً على واجهات السانديك والمالك لهذه الإقامة.'
                )}
              </p>
            </div>
            <select
              aria-label={tr(lang, 'Résidence cible', 'الإقامة المستهدفة')}
              value={activeFlagTenant.buildingId}
              onChange={(e) => setSelectedFlagTenantId(e.target.value)}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900"
            >
              {tenants.map((t) => (
                <option key={t.buildingId} value={t.buildingId}>
                  {t.buildingName} ({t.city})
                </option>
              ))}
            </select>
          </div>

          <div className="divide-y divide-slate-200">
            {FLAG_DEFS.map((flag) => {
              const enabled = activeFlagTenant.featureFlags[flag.key];
              return (
                <div
                  key={flag.key}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900">
                      {lang === 'ar' ? flag.labelAr : flag.labelFr}{' '}
                      <span className="font-mono text-[11px] font-normal text-slate-400">
                        · {flag.key}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {lang === 'ar' ? flag.descAr : flag.descFr}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    disabled={busy}
                    onClick={() =>
                      void handleToggleFlag(
                        activeFlagTenant.buildingId,
                        activeFlagTenant.featureFlags,
                        flag.key
                      )
                    }
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-2 shrink-0 transition-colors ${
                      enabled
                        ? 'bg-teal-700 hover:bg-teal-800 text-white'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300'
                    }`}
                  >
                    {enabled ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
                    <span>{enabled ? tr(lang, 'Activé', 'مفعل') : tr(lang, 'Désactivé', 'معطل')}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {section === 'tenants' && (
        <PortalAccountsPanel
          lang={lang}
          actorRole={data.currentUser.role}
          buildings={data.buildings}
          activeBuildingId={data.building.id}
          lots={data.lots}
        />
      )}

      {/* Tenant Onboarding SlideDrawer */}
      <SlideDrawer
        isOpen={onboardOpen}
        onClose={() => setOnboardOpen(false)}
        title={tr(lang, 'Onboarder un nouvel immeuble', 'إدماج إقامة جديدة في المنصة')}
        subtitle={tr(lang, 'Provisionnement SQLite + tantièmes 1000‰ + forfait SaaS', 'إعداد تلقائي')}
      >
        <form onSubmit={handleOnboardTenant} className="space-y-3 text-xs">
          <div>
            <label htmlFor="sa-bld-name" className="block font-semibold text-slate-700 mb-1">
              {tr(lang, 'Nom de la résidence', 'اسم الإقامة')}
            </label>
            <input
              id="sa-bld-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Résidence Anfa Garden"
              className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="sa-bld-city" className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Ville', 'المدينة')}
              </label>
              <input
                id="sa-bld-city"
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label htmlFor="sa-bld-lots" className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Lots initiaux (2–20)', 'عدد الشقق (2–20)')}
              </label>
              <input
                id="sa-bld-lots"
                type="number"
                min={2}
                max={20}
                value={starterLotsCount}
                onChange={(e) => setStarterLotsCount(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 font-mono"
              />
            </div>
          </div>
          <div>
            <label htmlFor="sa-bld-addr" className="block font-semibold text-slate-700 mb-1">
              {tr(lang, 'Adresse complète', 'العنوان')}
            </label>
            <input
              id="sa-bld-addr"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Bd d'Anfa, Casablanca"
              className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="sa-syn-name" className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Nom du Syndic', 'اسم السانديك')}
              </label>
              <input
                id="sa-syn-name"
                type="text"
                required
                value={syndicName}
                onChange={(e) => setSyndicName(e.target.value)}
                placeholder="Rachid Tazi"
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label htmlFor="sa-syn-phone" className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Téléphone Syndic', 'هاتف السانديك')}
              </label>
              <input
                id="sa-syn-phone"
                type="tel"
                required
                value={syndicPhone}
                onChange={(e) => setSyndicPhone(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 font-mono"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="sa-plan" className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Forfait SaaS', 'الباقة')}
              </label>
              <select
                id="sa-plan"
                value={plan}
                onChange={(e) => setPlan(e.target.value as TenantPlan)}
                className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white"
              >
                <option value="starter">{PLAN_LABELS.starter[lang]}</option>
                <option value="pro">{PLAN_LABELS.pro[lang]}</option>
                <option value="multi_residence">{PLAN_LABELS.multi_residence[lang]}</option>
              </select>
            </div>
            <div>
              <label htmlFor="sa-srm" className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Régie Eau / Élec.', 'شركة الماء')}
              </label>
              <input
                id="sa-srm"
                type="text"
                value={waterUtility}
                onChange={(e) => setWaterUtility(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[42px] px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold"
          >
            {busy
              ? tr(lang, 'Création en cours...', 'جاري الإدماج...')
              : tr(lang, 'Créer l’immeuble & activer l’abonnement', 'إنشاء الإقامة وتفعيل الاشتراك')}
          </button>
        </form>
      </SlideDrawer>
    </motion.div>
  );
}
