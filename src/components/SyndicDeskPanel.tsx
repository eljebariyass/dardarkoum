import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileWarning,
  MessageSquare,
  PlusCircle,
  RotateCcw,
  Send,
  Shield,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { tr } from '../i18n/translations';
import type { BootstrapPayload, Language, RepartitionKey } from '../types/darkoum';

interface SyndicDeskPanelProps {
  data: BootstrapPayload;
  lang: Language;
  section: 'tickets' | 'whatsapp' | 'audit';
  onRefresh: () => Promise<void>;
  onOpenMandatePortal?: (token: string) => void;
}

export function SyndicDeskPanel({
  data,
  lang,
  section,
  onRefresh,
  onOpenMandatePortal,
}: SyndicDeskPanelProps) {
  const openTickets = data.tickets.filter((t) => t.status !== 'termine');
  const [ticketFilter, setTicketFilter] = useState<'all' | 'open' | 'done'>('all');
  const [selectedTicketId, setSelectedTicketId] = useState(
    openTickets[0]?.id || data.tickets[0]?.id || ''
  );
  const [providerId, setProviderId] = useState(data.providers[0]?.id || '');
  const [promisedDateIso, setPromisedDateIso] = useState('2026-11-27');
  const [notifyDarija, setNotifyDarija] = useState(true);
  const [dispatchBusy, setDispatchBusy] = useState(false);
  const [dispatchFeedback, setDispatchFeedback] = useState<string | null>(null);
  const [quoteBusyId, setQuoteBusyId] = useState<string | null>(null);

  // Expense form with real file upload
  const [expLabel, setExpLabel] = useState('');
  const [expVendor, setExpVendor] = useState('');
  const [expKey, setExpKey] = useState<RepartitionKey>('general');
  const [expAmount, setExpAmount] = useState('');
  const [expHasInvoice, setExpHasInvoice] = useState(true);
  const [expInvoiceNum, setExpInvoiceNum] = useState('');
  const [expInvoiceUrl, setExpInvoiceUrl] = useState<string | undefined>(undefined);
  const [expInvoiceFileName, setExpInvoiceFileName] = useState<string | undefined>(undefined);
  const [uploadingInvoice, setUploadingInvoice] = useState(false);
  const [expBusy, setExpBusy] = useState(false);

  // WhatsApp outbound / inbound
  const [waDirection, setWaDirection] = useState<'outbound' | 'inbound'>('outbound');
  const [waBody, setWaBody] = useState('');
  const [waBusy, setWaBusy] = useState(false);
  const [chainCheck, setChainCheck] = useState<{
    valid: boolean;
    checkedEntries: number;
    latestHash: string;
  } | null>(null);

  async function handleVerifyChain() {
    const res = await fetch(
      `/api/audit/verify?buildingId=${encodeURIComponent(data.building.id)}`
    );
    if (res.ok) {
      setChainCheck(await res.json());
    }
  }

  const filteredTickets = data.tickets.filter((t) => {
    if (ticketFilter === 'open') return t.status !== 'termine';
    if (ticketFilter === 'done') return t.status === 'termine';
    return true;
  });

  const activeTicket =
    data.tickets.find((t) => t.id === selectedTicketId) || openTickets[0] || data.tickets[0];

  async function handleDispatch(e: FormEvent) {
    e.preventDefault();
    if (!activeTicket) return;
    setDispatchBusy(true);
    setDispatchFeedback(null);
    try {
      const res = await fetch(`/api/tickets/${activeTicket.id}/dispatch`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerId,
          promisedDateIso,
          notifyWhatsAppDarija: notifyDarija,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setDispatchFeedback(
          tr(
            lang,
            `Mandat envoyé à ${json.assignedProviderName} · Lien prestataire ${json.providerToken} · ${json.promisedDateLabel}`,
            `تم تكليف ${json.assignedProviderName} · رمز البوابة ${json.providerToken} · ${json.promisedDateLabel}`
          )
        );
        await onRefresh();
      }
    } finally {
      setDispatchBusy(false);
    }
  }

  async function handleQuoteDecision(ticketId: string, quoteId: string, status: 'approuve' | 'refuse') {
    setQuoteBusyId(quoteId);
    try {
      const res = await fetch(`/api/tickets/${ticketId}/quotes/${quoteId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        await onRefresh();
      }
    } finally {
      setQuoteBusyId(null);
    }
  }

  async function handleInvoiceUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingInvoice(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(
        `/api/files?buildingId=${encodeURIComponent(data.building.id)}`,
        {
          method: 'POST',
          body: fd,
        }
      );
      const json = await res.json();
      if (res.ok) {
        setExpInvoiceUrl(json.url);
        setExpInvoiceFileName(json.fileName);
        setExpHasInvoice(true);
      }
    } finally {
      setUploadingInvoice(false);
    }
  }

  async function handleAddExpense(e: FormEvent) {
    e.preventDefault();
    const amt = Number(expAmount);
    if (!expLabel.trim() || !expVendor.trim() || Number.isNaN(amt) || amt <= 0) return;
    setExpBusy(true);
    try {
      const res = await fetch('/api/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buildingId: data.building.id,
          label: expLabel,
          vendor: expVendor,
          category:
            expKey === 'ascenseur' ? 'Ascenseur' : expKey === 'eau' ? 'Eau SRM' : 'Entretien',
          repartitionKey: expKey,
          amountDh: amt,
          budgetedDh: amt,
          hasInvoice: expHasInvoice,
          invoiceUrl: expHasInvoice ? expInvoiceUrl : undefined,
          invoiceNumber: expHasInvoice ? expInvoiceNum.trim() || undefined : undefined,
        }),
      });
      if (res.ok) {
        setExpLabel('');
        setExpVendor('');
        setExpAmount('');
        setExpInvoiceNum('');
        setExpInvoiceUrl(undefined);
        setExpInvoiceFileName(undefined);
        await onRefresh();
      }
    } finally {
      setExpBusy(false);
    }
  }

  async function handleReversal(
    expenseId: string,
    label: string,
    amountDh: number,
    key: RepartitionKey
  ) {
    await fetch('/api/expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        buildingId: data.building.id,
        label: `${tr(lang, 'Annulation / Extourne', 'إلغاء / قيد تصحيحي')} : ${label}`,
        vendor: tr(lang, 'Écriture rectificative', 'قيد تصحيحي'),
        category: tr(lang, 'Rectification', 'تصحيح'),
        repartitionKey: key,
        amountDh: -Math.abs(amountDh),
        budgetedDh: 0,
        hasInvoice: true,
        reversesExpenseId: expenseId,
      }),
    });
    await onRefresh();
  }

  async function handleConvertWhatsApp(msgId: string) {
    await fetch(`/api/whatsapp/${msgId}/convert`, { method: 'POST' });
    await onRefresh();
  }

  async function handleToggleWhatsApp() {
    await fetch('/api/whatsapp/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ buildingId: data.building.id }),
    });
    await onRefresh();
  }

  async function handleSendOrSimulateWhatsApp(e: FormEvent) {
    e.preventDefault();
    if (!waBody.trim()) return;
    setWaBusy(true);
    try {
      await fetch('/api/whatsapp/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buildingId: data.building.id,
          direction: waDirection,
          senderLabel:
            waDirection === 'outbound'
              ? `${data.currentUser.name} -> Résidents`
              : 'Salma Bennani (A2)',
          lotId: data.lots[0]?.id,
          language: 'darija',
          body: waBody.trim(),
        }),
      });
      setWaBody('');
      await onRefresh();
    } finally {
      setWaBusy(false);
    }
  }

  function renderDeliveryStatus(status: string) {
    if (status === 'lu') return tr(lang, 'Lu', 'مقروء');
    if (status === 'livré') return tr(lang, 'Livré', 'تم التسليم');
    if (status === 'envoyé') return tr(lang, 'Envoyé', 'مرسل');
    if (status === 'repli_app') return tr(lang, 'Repli App', 'إشعار داخلي');
    if (status === 'echec') return tr(lang, 'Échec', 'فشل');
    return tr(lang, 'Reçu', 'مستلم');
  }

  return (
    <motion.div
      key={section}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="space-y-4"
    >
      {/* 1. Poste de traitement Tickets */}
      {section === 'tickets' && (
        <section className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
          <div className="md:col-span-7 min-w-0 h-full bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  {tr(lang, 'Poste Tickets Syndic — Traitement en 3 clics', 'مكتب تدبير التبليغات — معالجة في 3 نقرات')}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {tr(
                    lang,
                    '1. Ouvrir le ticket · 2. Mandater un prestataire · 3. Valider les devis et notifier en Darija',
                    '1. فتح التبليغ · 2. تكليف مزود خدمة · 3. المصادقة على عروض الثمن وإشعار السكان'
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', 'open', 'done'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setTicketFilter(f)}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      ticketFilter === f
                        ? 'bg-[#0C151C] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {f === 'all'
                      ? `${tr(lang, 'Tous', 'الكل')} (${data.tickets.length})`
                      : f === 'open'
                        ? `${tr(lang, 'À traiter', 'قيد المعالجة')} (${openTickets.length})`
                        : tr(lang, 'Terminés', 'منتهية')}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-200 flex-1 overflow-y-auto md:max-h-[430px]">
              {filteredTickets.map((t) => {
                const selected = activeTicket?.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTicketId(t.id)}
                    className={`w-full text-start p-3 sm:px-4 transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-2 sm:gap-4 ${
                      selected ? 'bg-teal-50/75' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-bold text-slate-900">{t.reference}</span>
                        <span aria-hidden="true">·</span>
                        <span>{t.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className={t.urgency === 'Urgente' ? 'text-red-700 font-semibold' : ''}>
                          {t.urgency}
                        </span>
                        {t.providerQuotes && t.providerQuotes.length > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-teal-100 text-teal-900 font-semibold text-[10px]">
                            {t.providerQuotes.length} {tr(lang, 'devis', 'عرض')}
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-semibold text-slate-900 mt-0.5">
                        {t.locationLabel}
                      </div>
                      <div className="text-xs text-slate-600 line-clamp-1 mt-0.5">{t.description}</div>
                    </div>
                    <div className="text-start sm:text-end shrink-0">
                      <div className="text-xs font-semibold text-teal-800">{t.promisedDateLabel}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {t.assignedProviderName || tr(lang, 'Non mandaté', 'غير مكلف بعد')}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: 3-Click Dispatch Console + Mandate Portal + Quotes Review */}
          <form
            onSubmit={handleDispatch}
            className="md:col-span-5 min-w-0 h-full bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col"
          >
            <div className="bg-[#0C151C] text-white p-4 shrink-0">
              <div className="text-xs text-teal-300 font-mono">
                {activeTicket
                  ? `${activeTicket.reference} · ${activeTicket.trade}`
                  : tr(lang, 'Console mandat', 'مكتب التكليف')}
              </div>
              <h3 className="text-base font-bold mt-0.5">
                {activeTicket
                  ? activeTicket.locationLabel
                  : tr(lang, 'Sélectionnez un ticket', 'اختر تبليغاً')}
              </h3>
              {activeTicket && (
                <p className="text-xs text-slate-300 mt-1 line-clamp-2 leading-relaxed">
                  {activeTicket.description}
                </p>
              )}
            </div>

            {activeTicket && (
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-3">
                  <div className="text-xs text-slate-500 pb-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {tr(lang, 'Signalé par', 'المبلغ:')} {activeTicket.reporterName}
                    </span>
                    {activeTicket.providerToken && (
                      <button
                        type="button"
                        onClick={() => onOpenMandatePortal?.(activeTicket.providerToken!)}
                        className="font-mono text-teal-800 hover:underline inline-flex items-center gap-1 font-semibold"
                      >
                        <span>/mandat/{activeTicket.providerToken}</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  {/* Provider Quotes Validation */}
                  {activeTicket.providerQuotes && activeTicket.providerQuotes.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                      <div className="font-semibold text-slate-900">
                        {tr(lang, 'Devis reçus via portail prestataire', 'عروض الثمن الواردة من المزود')}
                      </div>
                      {activeTicket.providerQuotes.map((q) => (
                        <div
                          key={q.id}
                          className="p-2 rounded-lg bg-white border border-slate-200 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900">{q.providerName}</span>
                            <span className="font-mono font-bold text-teal-800">
                              {q.amountDh.toLocaleString('fr-FR')} DH · {q.estimatedDays}j
                            </span>
                          </div>
                          {q.notes && <p className="text-slate-600">{q.notes}</p>}
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <span className="text-[11px] font-semibold uppercase text-slate-500">
                              {q.status === 'approuve'
                                ? tr(lang, 'Approuvé', 'مصادق عليه')
                                : q.status === 'refuse'
                                  ? tr(lang, 'Refusé', 'مرفوض')
                                  : tr(lang, 'Soumis', 'قيد المراجعة')}
                            </span>
                            {q.status === 'soumis' && (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={quoteBusyId === q.id}
                                  onClick={() =>
                                    handleQuoteDecision(activeTicket.id, q.id, 'approuve')
                                  }
                                  className="px-2 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>{tr(lang, 'Approuver', 'موافقة')}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={quoteBusyId === q.id}
                                  onClick={() =>
                                    handleQuoteDecision(activeTicket.id, q.id, 'refuse')
                                  }
                                  className="px-2 py-1 rounded border border-red-300 text-red-700 text-[11px] font-semibold inline-flex items-center gap-1"
                                >
                                  <XCircle className="w-3 h-3" />
                                  <span>{tr(lang, 'Refuser', 'رفض')}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div>
                    <label htmlFor="disp-prov" className="block text-xs font-semibold text-slate-700 mb-1">
                      {tr(lang, 'Prestataire (lien mandat sans compte)', 'مزود الخدمة (رابط المهمة بدون حساب)')}
                    </label>
                    <select
                      id="disp-prov"
                      value={providerId}
                      onChange={(e) => setProviderId(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                    >
                      {data.providers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.trade})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="disp-date" className="block text-xs font-semibold text-slate-700 mb-1">
                      {tr(
                        lang,
                        'Date d’intervention engagée (visible par le résident)',
                        'تاريخ التدخل المتعهد به (ظاهر للسكان)'
                      )}
                    </label>
                    <input
                      id="disp-date"
                      type="date"
                      value={promisedDateIso}
                      onChange={(e) => setPromisedDateIso(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                    />
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={notifyDarija}
                      onChange={(e) => setNotifyDarija(e.target.checked)}
                      className="accent-teal-700"
                    />
                    <span>
                      {tr(
                        lang,
                        'Notifier le résident sur WhatsApp (Darija) et dans l’application',
                        'إشعار السكان عبر واتساب (بالدارجة) وفي التطبيق'
                      )}
                    </span>
                  </label>
                </div>

                <div className="space-y-2 shrink-0">
                  <button
                    type="submit"
                    disabled={dispatchBusy || activeTicket.status === 'termine'}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors disabled:opacity-50"
                  >
                    {dispatchBusy
                      ? tr(lang, 'Envoi du mandat...', 'جاري إرسال المهمة...')
                      : tr(lang, 'Mandater le prestataire & notifier', 'تكليف المزود وإشعار السكان')}
                  </button>

                  {dispatchFeedback && (
                    <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                      <span>{dispatchFeedback}</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </form>
        </section>
      )}

      {/* 2. Saisie Dépense (avec upload réel PDF/image) & Extourne sans suppression + Journal Inaltérable */}
      {section === 'audit' && (
        <>
          <section className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
            <form
              onSubmit={handleAddExpense}
              className="md:col-span-5 min-w-0 h-full bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-2.5"
            >
              <div className="space-y-2.5">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                  <PlusCircle className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>{tr(lang, 'Nouvelle écriture de dépense', 'تسجيل نفقة جديدة')}</span>
                </h3>
                <p className="text-xs text-slate-600 leading-snug">
                  {tr(
                    lang,
                    'Joignez la facture scannée (PDF ou image). Une dépense sans pièce reste autorisée mais réduit l’indice de transparence.',
                    'أرفق الفاتورة المصورة (PDF أو صورة). النفقة بدون فاتورة تقلص مؤشر الشفافية تلقائياً.'
                  )}
                </p>

                <input
                  type="text"
                  value={expLabel}
                  onChange={(e) => setExpLabel(e.target.value)}
                  placeholder={tr(lang, 'Libellé (ex: Curage regard sous-sol)', 'البيان (مثال: تنظيف مجرى القبو)')}
                  className="w-full min-h-[38px] px-3 py-1 rounded-lg border border-slate-300 text-sm"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={expVendor}
                    onChange={(e) => setExpVendor(e.target.value)}
                    placeholder={tr(lang, 'Fournisseur', 'المزود')}
                    className="w-full min-h-[38px] px-3 py-1 rounded-lg border border-slate-300 text-sm"
                  />
                  <input
                    type="number"
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder={tr(lang, 'Montant DH', 'المبلغ بالدرهم')}
                    className="w-full min-h-[38px] px-3 py-1 rounded-lg border border-slate-300 text-sm font-mono"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                  <select
                    aria-label={tr(lang, 'Clé de répartition', 'مفتاح التوزيع')}
                    value={expKey}
                    onChange={(e) => setExpKey(e.target.value as RepartitionKey)}
                    className="w-full min-h-[38px] px-2.5 py-1 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    <option value="general">{tr(lang, 'Clé générale', 'المفتاح العام')}</option>
                    <option value="ascenseur">{tr(lang, 'Clé ascenseur (RDC exempté)', 'مفتاح المصعد')}</option>
                    <option value="eau">{tr(lang, 'Clé eau SRM', 'مفتاح الماء')}</option>
                  </select>

                  <input
                    type="text"
                    value={expInvoiceNum}
                    onChange={(e) => setExpInvoiceNum(e.target.value)}
                    placeholder={tr(lang, 'N° facture (optionnel)', 'رقم الفاتورة (اختياري)')}
                    className="w-full min-h-[38px] px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-mono"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={expHasInvoice}
                      onChange={(e) => setExpHasInvoice(e.target.checked)}
                      className="accent-teal-700"
                    />
                    <span>{tr(lang, 'Facture jointe', 'فاتورة مرفقة')}</span>
                  </label>

                  <label className="min-h-[34px] px-3 py-1 rounded-lg border border-dashed border-slate-300 hover:border-teal-700 text-xs text-slate-700 inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-teal-700" />
                    <span className="truncate max-w-[170px]">
                      {uploadingInvoice
                        ? tr(lang, 'Téléversement...', 'جاري التحميل...')
                        : expInvoiceFileName || tr(lang, 'Téléverser PDF / Photo', 'تحميل PDF / صورة')}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,image/*"
                      onChange={handleInvoiceUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <button
                type="submit"
                disabled={expBusy || uploadingInvoice}
                className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-[#0C151C] hover:bg-slate-800 text-white text-xs font-semibold transition-colors shrink-0 disabled:opacity-50"
              >
                {expBusy
                  ? tr(lang, 'Enregistrement...', 'جاري التسجيل...')
                  : tr(lang, 'Enregistrer au journal', 'تسجيل في السجل')}
              </button>
            </form>

            {/* Expense reversal list (nothing ever deleted) */}
            <div className="md:col-span-7 min-w-0 h-full bg-white rounded-2xl border border-slate-200 p-4 flex flex-col space-y-2.5">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 shrink-0">
                {tr(
                  lang,
                  'Écritures récentes (aucune suppression — correction par extourne)',
                  'آخر النفقات (يمنع الحذف — التصحيح عبر قيد عكسي فقط)'
                )}
              </h3>
              <div className="divide-y divide-slate-200 text-xs flex-1 overflow-y-auto md:max-h-[260px]">
                {data.expenses.slice(0, 6).map((exp) => (
                  <div
                    key={exp.id}
                    className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-slate-900 truncate">
                        <span className="font-mono text-slate-500">{exp.reference}</span> · {exp.label}
                      </div>
                      <div className="text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span>{exp.vendor}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {exp.amountDh.toLocaleString('fr-FR')} DH
                        </span>
                        {!exp.hasInvoice && (
                          <span className="text-amber-700 font-medium inline-flex items-center gap-1">
                            <FileWarning className="w-3 h-3" /> {tr(lang, 'Sans pièce', 'بدون فاتورة')}
                          </span>
                        )}
                        {exp.invoiceUrl && (
                          <a
                            href={exp.invoiceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-teal-800 font-semibold hover:underline"
                          >
                            {tr(lang, 'Pièce', 'المرفق')}
                          </a>
                        )}
                      </div>
                    </div>
                    {!exp.isReversal && exp.amountDh > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          handleReversal(exp.id, exp.label, exp.amountDh, exp.repartitionKey)
                        }
                        className="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{tr(lang, 'Extourner', 'قيد تصحيحي')}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* 4. Journal Inaltérable */}
          <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="bg-[#0C151C] text-white p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold flex items-center gap-2">
                  <Shield className="w-4 h-4 text-teal-400 shrink-0" />
                  <span>
                    {tr(
                      lang,
                      'Journal inaltérable (opposable en cas de litige)',
                      'السجل غير القابل للتعديل (حجة قانونية عند النزاع)'
                    )}
                  </span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {tr(
                    lang,
                    'Écritures horodatées et chaînées cryptographiquement. Aucune modification ni suppression possible.',
                    'قيود مؤرخة ومرتبطة بتشفير متسلسل SHA-256 تمنع أي تعديل أو حذف.'
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleVerifyChain}
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>
                    {chainCheck
                      ? chainCheck.valid
                        ? tr(
                            lang,
                            `Chaîne intacte (${chainCheck.checkedEntries} SHA-256)`,
                            `السلسلة سليمة (${chainCheck.checkedEntries} SHA-256)`
                          )
                        : tr(lang, 'Alerte intégrité', 'تنبيه سلامة السلسلة')
                      : `${tr(lang, 'Vérifier SHA-256', 'فحص SHA-256')} (${data.auditLog.length})`}
                  </span>
                </button>
                <a
                  href={`/api/export/audit.csv?buildingId=${encodeURIComponent(data.building.id)}`}
                  download="darkoum-journal-audit.csv"
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{tr(lang, 'Exporter CSV', 'تصدير CSV')}</span>
                </a>
              </div>
            </div>
            <div className="divide-y divide-slate-200 max-h-48 lg:max-h-52 overflow-y-auto px-4 text-xs">
              {[...data.auditLog].reverse().map((aud) => (
                <div key={aud.id} className="py-2 space-y-0.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 text-slate-500 font-mono">
                    <span>
                      #{aud.sequence} · {aud.actionType}
                    </span>
                    <span className="truncate max-w-full">hash:{aud.immutableHash}</span>
                  </div>
                  <div className="text-slate-900 font-medium">{aud.summary}</div>
                  <div className="text-slate-500">
                    {aud.actorName} · {aud.timestamp.slice(0, 16).replace('T', ' ')}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {/* 3. Passerelle WhatsApp Business Cloud API & Repli Manuel */}
      {section === 'whatsapp' && (
        <section className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
          <div className="md:col-span-7 min-w-0 h-full bg-white rounded-2xl border border-slate-200 p-4 flex flex-col space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 shrink-0">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>{tr(lang, 'Passerelle WhatsApp (FR & Darija)', 'بوابة واتساب (الفرنسية والدارجة)')}</span>
                </h3>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {data.whatsappCloudConfigured
                    ? tr(lang, 'Mode actif : Meta WhatsApp Cloud API + Webhook', 'الوضع المفعل: Meta WhatsApp Cloud API')
                    : tr(lang, 'Mode actif : Passerelle interne Darkoum (prête pour Cloud API)', 'الوضع المفعل: بوابة داخلية داركم (جاهزة لربط Cloud API)')}
                </div>
              </div>
              <button
                type="button"
                onClick={handleToggleWhatsApp}
                className="min-h-[34px] text-xs px-3 py-1 rounded-lg border border-slate-300 hover:bg-slate-50 whitespace-nowrap"
              >
                {data.whatsappGatewayOnline
                  ? tr(lang, 'Simuler coupure WhatsApp', 'محاكاة انقطاع واتساب')
                  : tr(lang, 'Rétablir passerelle', 'إعادة تشغيل البوابة')}
              </button>
            </div>

            {!data.whatsappGatewayOnline && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 shrink-0">
                {tr(
                  lang,
                  'Passerelle WhatsApp temporairement indisponible : les tickets et notifications basculent automatiquement sur le canal interne Darkoum (zéro arrêt d’exploitation).',
                  'بوابة واتساب متوقفة مؤقتاً: تتحول الإشعارات والتبليغات تلقائياً إلى القناة الداخلية للتطبيق دون أي توقف.'
                )}
              </div>
            )}

            <form onSubmit={handleSendOrSimulateWhatsApp} className="space-y-2 shrink-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setWaDirection('outbound')}
                  className={`px-2.5 py-1 rounded-lg font-medium ${
                    waDirection === 'outbound'
                      ? 'bg-[#0C151C] text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {tr(lang, 'Envoi sortant (Cloud API / App)', 'إرسال للساكنة')}
                </button>
                <button
                  type="button"
                  onClick={() => setWaDirection('inbound')}
                  className={`px-2.5 py-1 rounded-lg font-medium ${
                    waDirection === 'inbound'
                      ? 'bg-[#0C151C] text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {tr(lang, 'Simuler message entrant', 'محاكاة رسالة واردة')}
                </button>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={waBody}
                  onChange={(e) => setWaBody(e.target.value)}
                  placeholder={
                    waDirection === 'outbound'
                      ? tr(lang, 'Rédiger un message Darija/FR aux résidents...', 'اكتب رسالة بالدارجة أو الفرنسية...')
                      : tr(lang, 'Simuler un message WhatsApp entrant en Darija...', 'محاكاة رسالة واتساب واردة بالدارجة...')
                  }
                  className="flex-1 min-w-0 min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
                <button
                  type="submit"
                  disabled={waBusy}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {waDirection === 'outbound'
                      ? tr(lang, 'Envoyer', 'إرسال')
                      : tr(lang, 'Recevoir', 'استقبال')}
                  </span>
                </button>
              </div>
            </form>

            <div className="divide-y divide-slate-200 flex-1 overflow-y-auto max-h-60">
              {data.whatsappMessages.map((m) => (
                <div key={m.id} className="py-2.5 text-xs space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-slate-500">
                    <span className="font-semibold text-slate-800">
                      {m.direction === 'inbound'
                        ? tr(lang, 'Entrant', 'وارد')
                        : tr(lang, 'Sortant', 'صادر')}{' '}
                      · {m.senderLabel}
                    </span>
                    <div className="flex items-center gap-1.5 font-mono text-[11px]">
                      <span>{m.language.toUpperCase()}</span>
                      <span>·</span>
                      <span
                        className={`font-sans font-semibold ${
                          m.deliveryStatus === 'lu' || m.deliveryStatus === 'livré'
                            ? 'text-emerald-700'
                            : m.deliveryStatus === 'echec' || m.deliveryStatus === 'repli_app'
                              ? 'text-amber-700'
                              : 'text-slate-600'
                        }`}
                      >
                        {renderDeliveryStatus(m.deliveryStatus)}
                      </span>
                    </div>
                  </div>
                  <p className="text-slate-700">{m.body}</p>
                  {m.direction === 'inbound' && !m.linkedTicketId && (
                    <button
                      type="button"
                      onClick={() => handleConvertWhatsApp(m.id)}
                      className="text-teal-800 font-semibold hover:underline"
                    >
                      {tr(lang, 'Classer en ticket automatiquement', 'تحويل تلقائي إلى تبليغ')}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="md:col-span-5 min-w-0 h-full bg-white rounded-2xl border border-slate-200 p-4 flex flex-col space-y-2.5">
            <h3 className="text-base font-bold text-slate-900">
              {tr(lang, 'Modèles Darija & repli manuel', 'نماذج الدارجة والوضع الاحتياطي')}
            </h3>
            <p className="text-xs text-slate-600">
              {tr(
                lang,
                'Les résidents lisent mieux les notifications en darija. Si la passerelle WhatsApp Business coupe, Darkoum continue l’exploitation sans blocage via les alertes internes et le webhook.',
                'يتفاعل السكان بسرعة أكبر مع رسائل الدارجة. وفي حال تعطل واتساب، يستمر النظام عبر الإشعارات الداخلية.'
              )}
            </p>
            <div className="divide-y divide-slate-200 text-xs border-t border-slate-200">
              <div className="py-2.5">
                <div className="font-semibold text-slate-900">
                  {tr(lang, 'Modèle intervention planifiée', 'نموذج موعد التدخل')}
                </div>
                <p className="text-slate-600 mt-1">
                  « Salam, l-mâallem ghadi yji nhar [date] bin 10h u 12h pour votre signalement [ref]. »
                </p>
              </div>
              <div className="py-2.5">
                <div className="font-semibold text-slate-900">
                  {tr(lang, 'Modèle relance charges', 'نموذج التذكير بالمساهمات')}
                </div>
                <p className="text-slate-600 mt-1">
                  « Salam, tadkir b-khoussous l-wajib dial l-copropriété ([montant] DH). Reçu PDF disponible dès saisie. »
                </p>
              </div>
            </div>
          </div>
        </section>
      )}
    </motion.div>
  );
}
