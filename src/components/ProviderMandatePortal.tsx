import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileText,
  Globe,
  Receipt,
  Upload,
  Wrench,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { tr } from '../i18n/translations';
import type { Language, ProviderMandatePayload } from '../types/darkoum';

interface ProviderMandatePortalProps {
  token: string;
  lang: Language;
  onToggleLang: () => void;
  onExit: () => void;
}

export function ProviderMandatePortal({
  token,
  lang,
  onToggleLang,
  onExit,
}: ProviderMandatePortalProps) {
  const [payload, setPayload] = useState<ProviderMandatePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Quote form
  const [quoteAmount, setQuoteAmount] = useState('1450');
  const [quoteDays, setQuoteDays] = useState('2');
  const [quoteNotes, setQuoteNotes] = useState('');
  const [quoteAttachmentUrl, setQuoteAttachmentUrl] = useState<string | undefined>(undefined);

  // Completion & invoice form
  const [reportText, setReportText] = useState('');
  const [invoiceAmountDh, setInvoiceAmountDh] = useState('');
  const [invoiceFileUrl, setInvoiceFileUrl] = useState<string | undefined>(undefined);
  const [invoiceFileName, setInvoiceFileName] = useState<string | undefined>(undefined);

  const loadMandate = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(`/api/mandat/${encodeURIComponent(token)}`);
      const json = await res.json();
      if (!res.ok) {
        setError(
          json.error ||
            tr(lang, 'Lien de mandat introuvable ou expiré.', 'رابط المهمة غير موجود أو منتهي الصلاحية.')
        );
      } else {
        setPayload(json as ProviderMandatePayload);
      }
    } catch {
      setError(tr(lang, 'Erreur réseau lors du chargement du mandat.', 'خطأ في الشبكة أثناء تحميل المهمة.'));
    } finally {
      setLoading(false);
    }
  }, [token, lang]);

  useEffect(() => {
    void loadMandate();
  }, [loadMandate]);

  async function uploadTokenFile(file: File): Promise<{ url: string; fileName: string } | null> {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch(`/api/mandat/${encodeURIComponent(token)}/upload`, {
      method: 'POST',
      body: fd,
    });
    const json = await res.json();
    if (!res.ok) {
      setFeedback(json.error || tr(lang, 'Échec du téléversement.', 'فشل تحميل الملف.'));
      return null;
    }
    return { url: json.url as string, fileName: json.fileName as string };
  }

  async function handleAcceptMandate() {
    setBusyAction('accept');
    setFeedback(null);
    try {
      const res = await fetch(`/api/mandat/${encodeURIComponent(token)}/accept`, {
        method: 'POST',
      });
      if (res.ok) {
        setFeedback(
          tr(lang, 'Mandat accepté. Le syndic et les résidents ont été notifiés.', 'تم قبول المهمة وإشعار السانديك والسكان.')
        );
        await loadMandate();
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handlePhotoUpload(kind: 'before' | 'after', e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusyAction(kind);
    setFeedback(null);
    try {
      const uploaded = await uploadTokenFile(file);
      if (!uploaded) return;
      const res = await fetch(`/api/mandat/${encodeURIComponent(token)}/photos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          kind === 'before'
            ? { beforePhotoUrl: uploaded.url }
            : { afterPhotoUrl: uploaded.url }
        ),
      });
      if (res.ok) {
        setFeedback(
          kind === 'before'
            ? tr(lang, 'Photo avant intervention enregistrée.', 'تم حفظ الصورة قبل التدخل.')
            : tr(lang, 'Photo après intervention enregistrée.', 'تم حفظ الصورة بعد التدخل.')
        );
        await loadMandate();
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleQuoteUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusyAction('quote_file');
    try {
      const uploaded = await uploadTokenFile(file);
      if (uploaded) {
        setQuoteAttachmentUrl(uploaded.url);
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSubmitQuote(e: FormEvent) {
    e.preventDefault();
    const amountDh = Number(quoteAmount);
    if (!amountDh || amountDh <= 0 || !quoteNotes.trim()) return;
    setBusyAction('quote');
    setFeedback(null);
    try {
      const res = await fetch(`/api/mandat/${encodeURIComponent(token)}/quote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountDh,
          estimatedDays: Number(quoteDays || 2),
          notes: quoteNotes.trim(),
          attachmentUrl: quoteAttachmentUrl,
        }),
      });
      if (res.ok) {
        setQuoteNotes('');
        setQuoteAttachmentUrl(undefined);
        setFeedback(
          tr(lang, 'Devis transmis au syndic pour approbation.', 'تم إرسال عرض الثمن إلى السانديك للموافقة.')
        );
        await loadMandate();
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleInvoiceUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusyAction('invoice_file');
    try {
      const uploaded = await uploadTokenFile(file);
      if (uploaded) {
        setInvoiceFileUrl(uploaded.url);
        setInvoiceFileName(uploaded.fileName);
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCompleteIntervention(e: FormEvent) {
    e.preventDefault();
    setBusyAction('complete');
    setFeedback(null);
    try {
      const res = await fetch(`/api/mandat/${encodeURIComponent(token)}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          report: reportText.trim(),
          invoiceFileUrl,
          invoiceAmountDh: invoiceAmountDh ? Number(invoiceAmountDh) : undefined,
        }),
      });
      if (res.ok) {
        setFeedback(
          tr(lang, 'Intervention clôturée et facture archivée.', 'تم إغلاق المهمة وأرشفة الفاتورة بنجاح.')
        );
        await loadMandate();
      }
    } finally {
      setBusyAction(null);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F4F5F3] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 max-w-md w-full space-y-3">
          <div className="h-5 w-40 bg-slate-200 rounded" />
          <div className="h-4 w-64 bg-slate-100 rounded" />
        </div>
      </div>
    );
  }

  if (error || !payload) {
    return (
      <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className="min-h-screen bg-[#F4F5F3] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-red-200 p-6 max-w-md w-full space-y-4 text-sm">
          <h1 className="text-base font-bold text-slate-900">
            {tr(lang, 'Portail Prestataire Darkoum', 'بوابة مزود الخدمة · داركم')}
          </h1>
          <p className="text-red-700">{error}</p>
          <button
            type="button"
            onClick={onExit}
            className="min-h-[42px] px-4 py-2 rounded-lg bg-[#0C151C] text-white text-xs font-semibold inline-flex items-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{tr(lang, 'Retour à Darkoum', 'العودة إلى داركم')}</span>
          </button>
        </div>
      </div>
    );
  }

  const { building, provider, ticket } = payload;

  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className="min-h-screen bg-[#F4F5F3] text-slate-900">
      {/* Slim Header */}
      <header className="sticky top-0 z-20 h-14 bg-[#0C151C] text-white border-b border-white/10">
        <div className="max-w-5xl mx-auto h-full px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onExit}
              className="min-h-[36px] px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{tr(lang, 'Accueil Darkoum', 'الرئيسية')}</span>
            </button>
            <span className="text-sm font-bold truncate">
              {tr(lang, 'Portail Mandat Sans Compte', 'بوابة المهمة بدون حساب')} ·{' '}
              <span className="font-mono text-teal-300">{ticket.reference}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleLang}
            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{lang === 'fr' ? 'العربية' : 'FR'}</span>
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-5 space-y-4">
        {/* Top Mandate Summary Card */}
        <section className="rounded-2xl overflow-hidden border border-slate-200 bg-white">
          <div className="bg-[#0C151C] text-white p-4 sm:p-5 flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs font-mono text-teal-300">
                {building.name} · {building.address}, {building.city}
              </div>
              <h1 className="text-lg sm:text-xl font-bold">{ticket.locationLabel}</h1>
              <p className="text-xs text-slate-300 max-w-2xl">{ticket.description}</p>
            </div>
            <div className="text-start sm:text-end space-y-1">
              <div className="text-xs font-semibold text-teal-300 flex items-center gap-1.5 sm:justify-end">
                <Clock className="w-3.5 h-3.5" />
                <span>{ticket.promisedDateLabel}</span>
              </div>
              <div className="text-xs text-slate-300">
                {provider ? `${provider.name} (${provider.trade})` : ticket.assignedProviderName}
              </div>
              <div className="text-[11px] font-mono text-slate-400">Token: {token}</div>
            </div>
          </div>

          <div className="p-4 flex flex-wrap items-center justify-between gap-3 bg-slate-50 border-t border-slate-200">
            <div className="text-xs text-slate-700">
              {ticket.providerAcceptedAt ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-800 font-semibold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  <span>
                    {tr(lang, 'Mandat accepté le', 'تم قبول المهمة بتاريخ')}{' '}
                    <span className="font-mono">{ticket.providerAcceptedAt.slice(0, 10)}</span>
                  </span>
                </span>
              ) : (
                <span>
                  {tr(
                    lang,
                    'Confirmez la prise en charge du mandat pour notifier la résidence.',
                    'أكّد استلام المهمة لإشعار الإقامة بموعد التدخل.'
                  )}
                </span>
              )}
            </div>

            {ticket.status !== 'termine' && !ticket.providerAcceptedAt && (
              <button
                type="button"
                disabled={busyAction === 'accept'}
                onClick={handleAcceptMandate}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>
                  {busyAction === 'accept'
                    ? tr(lang, 'Confirmation...', 'جاري التأكيد...')
                    : tr(lang, 'Accepter le mandat', 'قبول المهمة')}
                </span>
              </button>
            )}
          </div>
        </section>

        {feedback && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}

        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16 }}
          className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch"
        >
          {/* Left: Photos Before/After + Devis */}
          <div className="md:col-span-6 space-y-4 flex flex-col">
            {/* Before / After Photos */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Camera className="w-4 h-4 text-teal-700" />
                <span>{tr(lang, 'Photos avant / après intervention', 'صور قبل وبعد التدخل')}</span>
              </h2>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold text-slate-600">
                    {tr(lang, 'Avant intervention', 'قبل التدخل')}
                  </div>
                  <div className="h-28 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center">
                    {ticket.beforePhotoUrl || ticket.photoUrl ? (
                      <img
                        src={ticket.beforePhotoUrl || ticket.photoUrl}
                        alt="Avant"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-[11px] text-slate-400">—</span>
                    )}
                  </div>
                  <label className="w-full min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-teal-700" />
                    <span>{tr(lang, 'Photo avant', 'صورة قبل')}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handlePhotoUpload('before', e)}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-semibold text-slate-600">
                    {tr(lang, 'Après intervention', 'بعد التدخل')}
                  </div>
                  <div className="h-28 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center">
                    {ticket.afterPhotoUrl || ticket.completionPhotoUrl ? (
                      <img
                        src={ticket.afterPhotoUrl || ticket.completionPhotoUrl}
                        alt="Après"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-[11px] text-slate-400">
                        {tr(lang, 'Aucune photo', 'لا توجد صورة')}
                      </span>
                    )}
                  </div>
                  <label className="w-full min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-teal-700" />
                    <span>{tr(lang, 'Photo après', 'صورة بعد')}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handlePhotoUpload('after', e)}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* Submit Quote (Devis) */}
            <form
              onSubmit={handleSubmitQuote}
              className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 flex-1"
            >
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <FileText className="w-4 h-4 text-teal-700" />
                <span>{tr(lang, 'Soumettre un devis (DH)', 'تقديم عرض ثمن (درهم)')}</span>
              </h2>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    {tr(lang, 'Montant TTC (DH)', 'المبلغ الإجمالي (درهم)')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={quoteAmount}
                    onChange={(e) => setQuoteAmount(e.target.value)}
                    className="w-full min-h-[38px] px-3 py-1 rounded-lg border border-slate-300 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    {tr(lang, 'Délai estimé (jours)', 'المدة المقدرة (أيام)')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={quoteDays}
                    onChange={(e) => setQuoteDays(e.target.value)}
                    className="w-full min-h-[38px] px-3 py-1 rounded-lg border border-slate-300 text-sm font-mono"
                  />
                </div>
              </div>

              <textarea
                rows={2}
                value={quoteNotes}
                onChange={(e) => setQuoteNotes(e.target.value)}
                placeholder={tr(
                  lang,
                  'Détail des pièces et main d’œuvre...',
                  'تفاصيل القطع واليد العاملة...'
                )}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="min-h-[36px] px-3 py-1 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-teal-700" />
                  <span>
                    {quoteAttachmentUrl
                      ? tr(lang, 'Devis PDF joint ✓', 'تم إرفاق عرض الثمن ✓')
                      : tr(lang, 'Joindre devis PDF/Photo', 'إرفاق PDF/صورة')}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,image/*"
                    onChange={(e) => void handleQuoteUpload(e)}
                    className="sr-only"
                  />
                </label>

                <button
                  type="submit"
                  disabled={busyAction === 'quote'}
                  className="min-h-[38px] px-4 py-1.5 rounded-lg bg-[#0C151C] hover:bg-slate-800 text-white text-xs font-semibold"
                >
                  {tr(lang, 'Envoyer le devis', 'إرسال عرض الثمن')}
                </button>
              </div>

              {(ticket.providerQuotes || []).length > 0 && (
                <div className="divide-y divide-slate-200 border-t border-slate-200 pt-2 text-xs">
                  {(ticket.providerQuotes || []).map((q) => (
                    <div key={q.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-slate-900">
                          {q.amountDh.toLocaleString('fr-FR')} DH · {q.estimatedDays}j
                        </div>
                        <div className="text-slate-600 truncate">{q.notes}</div>
                      </div>
                      <span
                        className={`text-[11px] font-semibold shrink-0 ${
                          q.status === 'approuve'
                            ? 'text-emerald-700'
                            : q.status === 'refuse'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {q.status === 'approuve'
                          ? tr(lang, 'Approuvé', 'مقبول')
                          : q.status === 'refuse'
                            ? tr(lang, 'Refusé', 'مرفوض')
                            : tr(lang, 'En attente', 'قيد المراجعة')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </form>
          </div>

          {/* Right: Complete Intervention & Attach Invoice */}
          <form
            onSubmit={handleCompleteIntervention}
            className="md:col-span-6 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Receipt className="w-4 h-4 text-teal-700" />
                <span>
                  {tr(lang, 'Clôturer l’intervention & joindre la facture', 'إغلاق التدخل وإرفاق الفاتورة')}
                </span>
              </h2>
              <p className="text-xs text-slate-600">
                {tr(
                  lang,
                  'Le rapport final et la facture PDF/photo sont immédiatement archivés et visibles dans le journal de transparence.',
                  'يتم أرشفة التقرير النهائي والفاتورة فورياً في سجل الشفافية.'
                )}
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {tr(lang, 'Compte rendu technique', 'التقرير التقني للتدخل')}
                </label>
                <textarea
                  rows={4}
                  value={reportText}
                  onChange={(e) => setReportText(e.target.value)}
                  placeholder={tr(
                    lang,
                    'Ex: Raccord laiton remplacé, mise en pression vérifiée sans fuite.',
                    'مثال: تم استبدال الأنبوب النحاسي والتحقق من عدم وجود أي تسرب.'
                  )}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {tr(lang, 'Montant facture finale (DH)', 'مبلغ الفاتورة النهائية (درهم)')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={invoiceAmountDh}
                    onChange={(e) => setInvoiceAmountDh(e.target.value)}
                    placeholder="1250"
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {tr(lang, 'Facture PDF / Scan', 'فاتورة PDF أو صورة')}
                  </label>
                  <label className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer">
                    <FileCheck2 className="w-4 h-4 text-teal-700 shrink-0" />
                    <span className="truncate">
                      {invoiceFileName || tr(lang, 'Téléverser facture', 'تحميل الفاتورة')}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,image/*"
                      onChange={(e) => void handleInvoiceUpload(e)}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              {ticket.invoiceFileUrl && (
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
                  <span className="text-slate-700">
                    {tr(lang, 'Facture archivée', 'الفاتورة المؤرشفة')}
                    {ticket.invoiceAmountDh ? ` · ${ticket.invoiceAmountDh} DH` : ''}
                  </span>
                  <a
                    href={ticket.invoiceFileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-teal-800 font-semibold hover:underline"
                  >
                    {tr(lang, 'Ouvrir', 'فتح')}
                  </a>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={busyAction === 'complete' || ticket.status === 'termine'}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold disabled:opacity-50"
            >
              {ticket.status === 'termine'
                ? tr(lang, 'Intervention déjà clôturée', 'تم إغلاق هذا التدخل مسبقاً')
                : busyAction === 'complete'
                  ? tr(lang, 'Clôture en cours...', 'جاري الإغلاق...')
                  : tr(lang, 'Valider la clôture & facturer', 'تأكيد الإغلاق وإرسال الفاتورة')}
            </button>
          </form>
        </motion.div>
      </main>
    </div>
  );
}
