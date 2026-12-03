import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Download,
  FileText,
  PlusCircle,
  RotateCcw,
  Shield,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { tr } from '../i18n/translations';
import type { BootstrapPayload, ExpenseEntry, Language, RepartitionKey } from '../types/darkoum';
import { SlideDrawer } from './SlideDrawer';

interface ExpensesProofPanelProps {
  data: BootstrapPayload;
  lang: Language;
  onRefresh: () => Promise<void>;
}

const KEY_LABELS: Record<RepartitionKey, { fr: string; ar: string }> = {
  general: { fr: 'Clé générale', ar: 'المفتاح العام' },
  ascenseur: { fr: 'Clé ascenseur', ar: 'مفتاح المصعد' },
  eau: { fr: 'Clé eau SRM', ar: 'مفتاح الماء' },
};

export function ExpensesProofPanel({ data, lang, onRefresh }: ExpensesProofPanelProps) {
  const isSyndic = data.currentUser.role === 'syndic';
  const uploadEnabled = data.featureFlags?.receipt_photo_upload !== false;

  const [label, setLabel] = useState('');
  const [vendor, setVendor] = useState('');
  const [repartitionKey, setRepartitionKey] = useState<RepartitionKey>('general');
  const [amountDh, setAmountDh] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [hasInvoice, setHasInvoice] = useState(true);
  const [invoiceUrl, setInvoiceUrl] = useState<string | undefined>(undefined);
  const [invoiceFileName, setInvoiceFileName] = useState<string | undefined>(undefined);
  const [invoiceMimeType, setInvoiceMimeType] = useState<string | undefined>(undefined);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [selectedExpense, setSelectedExpense] = useState<ExpenseEntry | null>(null);
  const [chainCheck, setChainCheck] = useState<{
    valid: boolean;
    checkedEntries: number;
    latestHash: string;
  } | null>(null);

  const openBook = data.openBookSummary;

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`/api/files?buildingId=${encodeURIComponent(data.building.id)}`, {
        method: 'POST',
        body: fd,
      });
      const json = await res.json();
      if (res.ok) {
        setInvoiceUrl(json.url);
        setInvoiceFileName(json.fileName);
        setInvoiceMimeType(json.mimeType);
        setHasInvoice(true);
      } else {
        setFeedback(json.error || tr(lang, 'Erreur lors du téléversement.', 'خطأ أثناء تحميل الصورة.'));
      }
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmitExpense(e: FormEvent) {
    e.preventDefault();
    const numericAmt = Number(amountDh);
    if (!label.trim() || !vendor.trim() || Number.isNaN(numericAmt) || numericAmt <= 0) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buildingId: data.building.id,
          label: label.trim(),
          vendor: vendor.trim(),
          category:
            repartitionKey === 'ascenseur'
              ? 'Ascenseur'
              : repartitionKey === 'eau'
                ? 'Eau SRM'
                : 'Entretien',
          repartitionKey,
          amountDh: numericAmt,
          budgetedDh: numericAmt,
          hasInvoice,
          invoiceUrl: hasInvoice ? invoiceUrl : undefined,
          invoiceNumber: hasInvoice ? invoiceNumber.trim() || undefined : undefined,
        }),
      });
      if (res.ok) {
        setLabel('');
        setVendor('');
        setAmountDh('');
        setInvoiceNumber('');
        setInvoiceUrl(undefined);
        setInvoiceFileName(undefined);
        setInvoiceMimeType(undefined);
        setFeedback(
          tr(
            lang,
            'Dépense enregistrée et visible immédiatement dans le Livre Ouvert des copropriétaires.',
            'تم تسجيل المصروف وظهوره فوراً في الكتاب المفتوح للملاك.'
          )
        );
        await onRefresh();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReversal(exp: ExpenseEntry) {
    await fetch('/api/expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        buildingId: data.building.id,
        label: `${tr(lang, 'Extourne / Annulation', 'إلغاء قيد')} : ${exp.label}`,
        vendor: tr(lang, 'Écriture rectificative', 'قيد تصحيحي'),
        category: tr(lang, 'Rectification', 'تصحيح'),
        repartitionKey: exp.repartitionKey,
        amountDh: -Math.abs(exp.amountDh),
        budgetedDh: 0,
        hasInvoice: true,
        reversesExpenseId: exp.id,
      }),
    });
    await onRefresh();
  }

  async function handleVerifyChain() {
    const res = await fetch(`/api/audit/verify?buildingId=${encodeURIComponent(data.building.id)}`);
    if (res.ok) {
      setChainCheck(await res.json());
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="space-y-4"
    >
      {/* Cashbook Summary Strip */}
      {openBook && (
        <section className="bg-white rounded-2xl border border-slate-200 grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x rtl:divide-x-reverse divide-slate-200">
          <div className="p-4">
            <div className="text-xs text-slate-500">{tr(lang, 'Total encaissé', 'إجمالي المحصل')}</div>
            <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
              {openBook.totalCollectedDh.toLocaleString('fr-FR')} DH
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">{tr(lang, 'Total dépensé', 'إجمالي النفقات')}</div>
            <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {openBook.totalSpentDh.toLocaleString('fr-FR')} DH
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">
              {tr(lang, 'Solde caisse disponible', 'الرصيد المتاح بالخزينة')}
            </div>
            <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-teal-800 mt-1">
              {openBook.cashBalanceDh.toLocaleString('fr-FR')} DH
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">
              {tr(lang, 'Dépenses avec facture', 'فواتير مرفقة')}
            </div>
            <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {openBook.verifiedExpensesCount} / {openBook.totalExpensesCount}
            </div>
          </div>
        </section>
      )}

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left: Log Expense with Receipt Photo Upload */}
        {isSyndic && (
          <form
            onSubmit={handleSubmitExpense}
            className="lg:col-span-5 min-w-0 bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3"
          >
            <div className="space-y-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <PlusCircle className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>
                    {tr(lang, 'Saisir une dépense & photo facture', 'تسجيل نفقة مع صورة الفاتورة')}
                  </span>
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {tr(
                    lang,
                    'Prouvez où va chaque dirham : prenez en photo ou joignez le PDF de la facture fournisseur.',
                    'أثبت وجهة كل درهم عبر إرفاق صورة الفاتورة أو ملف PDF.'
                  )}
                </p>
              </div>

              <div>
                <label htmlFor="exp-label" className="block text-xs font-semibold text-slate-700 mb-1">
                  {tr(lang, 'Nature de la dépense', 'بيان النفقة')}
                </label>
                <input
                  id="exp-label"
                  type="text"
                  required
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder={tr(lang, 'Ex: Remplacement pompe surpresseur', 'مثال: تغيير مضخة الماء')}
                  className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="exp-vendor" className="block text-xs font-semibold text-slate-700 mb-1">
                    {tr(lang, 'Fournisseur', 'المزود')}
                  </label>
                  <input
                    id="exp-vendor"
                    type="text"
                    required
                    value={vendor}
                    onChange={(e) => setVendor(e.target.value)}
                    placeholder="SARL Aqua-Maroc"
                    className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="exp-amt" className="block text-xs font-semibold text-slate-700 mb-1">
                    {tr(lang, 'Montant TTC (DH)', 'المبلغ (درهم)')}
                  </label>
                  <input
                    id="exp-amt"
                    type="number"
                    required
                    min={1}
                    value={amountDh}
                    onChange={(e) => setAmountDh(e.target.value)}
                    placeholder="1450"
                    className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="exp-key" className="block text-xs font-semibold text-slate-700 mb-1">
                    {tr(lang, 'Clé de répartition', 'مفتاح التوزيع')}
                  </label>
                  <select
                    id="exp-key"
                    value={repartitionKey}
                    onChange={(e) => setRepartitionKey(e.target.value as RepartitionKey)}
                    className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    <option value="general">{tr(lang, 'Clé générale', 'المفتاح العام')}</option>
                    <option value="ascenseur">{tr(lang, 'Clé ascenseur (RDC exempté)', 'مفتاح المصعد')}</option>
                    <option value="eau">{tr(lang, 'Clé eau SRM', 'مفتاح الماء')}</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="exp-inv-num" className="block text-xs font-semibold text-slate-700 mb-1">
                    {tr(lang, 'N° de facture', 'رقم الفاتورة')}
                  </label>
                  <input
                    id="exp-inv-num"
                    type="text"
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    placeholder="FAC-2026-..."
                    className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 text-xs font-mono"
                  />
                </div>
              </div>

              {uploadEnabled ? (
                <div className="space-y-2">
                  <label className="w-full min-h-[48px] px-3 py-2.5 rounded-xl border border-dashed border-slate-300 hover:border-teal-700 bg-slate-50 text-xs text-slate-700 flex items-center justify-center gap-2 cursor-pointer">
                    {uploading ? (
                      <span>{tr(lang, 'Téléversement en cours...', 'جاري التحميل...')}</span>
                    ) : (
                      <>
                        <Camera className="w-4 h-4 text-teal-700 shrink-0" />
                        <Upload className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span className="truncate font-medium">
                          {invoiceFileName ||
                            tr(lang, 'Joindre photo reçu / facture (JPG, PNG, PDF)', 'إرفاق صورة الفاتورة أو PDF')}
                        </span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                  {invoiceUrl && invoiceMimeType?.startsWith('image/') && (
                    <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50 p-1.5">
                      <img
                        src={invoiceUrl}
                        alt={invoiceFileName || 'Justificatif'}
                        className="w-full max-h-36 object-contain rounded-lg"
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                  {tr(
                    lang,
                    'Upload justificatifs désactivé par le Super-Admin.',
                    'تم تعطيل تحميل صور الفواتير من طرف المشرف العام.'
                  )}
                </div>
              )}

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasInvoice}
                  onChange={(e) => setHasInvoice(e.target.checked)}
                  className="accent-teal-700"
                />
                <span>{tr(lang, 'Pièce justificative disponible', 'الفاتورة متوفرة')}</span>
              </label>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="submit"
                disabled={submitting || uploading}
                className="w-full min-h-[42px] px-4 py-2 rounded-lg bg-[#0C151C] hover:bg-slate-800 text-white text-xs font-semibold transition-colors disabled:opacity-50"
              >
                {submitting
                  ? tr(lang, 'Enregistrement...', 'جاري التسجيل...')
                  : tr(lang, 'Publier la dépense & la preuve', 'نشر النفقة والفاتورة')}
              </button>
              {feedback && (
                <p className="text-xs text-emerald-800 font-medium">{feedback}</p>
              )}
            </div>
          </form>
        )}

        {/* Right: Expenses Proof Ledger */}
        <div
          className={`${
            isSyndic ? 'lg:col-span-7' : 'lg:col-span-12'
          } min-w-0 bg-white rounded-2xl border border-slate-200 p-4 flex flex-col space-y-3`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                {tr(
                  lang,
                  `Registre des dépenses & preuves (${data.expenses.length})`,
                  `سجل النفقات والفواتير (${data.expenses.length})`
                )}
              </h3>
              <p className="text-xs text-slate-500">
                {tr(
                  lang,
                  'Aucune écriture supprimée : les corrections se font uniquement par extourne.',
                  'يمنع الحذف: التصحيح يتم حصرياً بقيد عكسي.'
                )}
              </p>
            </div>
            <a
              href={`/api/export/expenses.csv?buildingId=${encodeURIComponent(data.building.id)}`}
              download={`darkoum-depenses-${data.building.id}.csv`}
              className="min-h-[34px] px-3 py-1 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-teal-700" />
              <span>CSV</span>
            </a>
          </div>

          <div className="divide-y divide-slate-200 overflow-y-auto max-h-[420px] text-xs">
            {data.expenses.map((exp) => (
              <div
                key={exp.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-[11px] text-slate-500">
                    {exp.date} · {exp.reference} · {KEY_LABELS[exp.repartitionKey][lang]}
                  </div>
                  <div className="text-sm font-semibold text-slate-900 mt-0.5">
                    {exp.isReversal ? `[${tr(lang, 'EXTOURNE', 'إلغاء')}] ${exp.label}` : exp.label}
                  </div>
                  <div className="text-slate-600">{exp.vendor}</div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <div className="font-mono tabular-nums font-bold text-sm text-slate-900 whitespace-nowrap">
                    {exp.amountDh.toLocaleString('fr-FR')} DH
                  </div>

                  {exp.hasInvoice ? (
                    <button
                      type="button"
                      onClick={() => setSelectedExpense(exp)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-300 hover:border-teal-700 text-slate-800 font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5 text-teal-700" />
                      <span>{tr(lang, 'Voir preuve', 'عرض الفاتورة')}</span>
                    </button>
                  ) : (
                    <span className="text-amber-700 font-medium inline-flex items-center gap-1 whitespace-nowrap">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>{tr(lang, 'Sans pièce', 'بدون وثيقة')}</span>
                    </span>
                  )}

                  {isSyndic && !exp.isReversal && exp.amountDh > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleReversal(exp)}
                      title={tr(lang, 'Extourner', 'قيد تصحيحي')}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{tr(lang, 'Extourner', 'عكس')}</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Immutable Audit Chain Strip */}
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="bg-[#0C151C] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-bold">
            <Shield className="w-4 h-4 text-teal-400 shrink-0" />
            <span>
              {tr(
                lang,
                'Journal comptable inaltérable (chaînage SHA-256)',
                'السجل المحاسبي غير القابل للتعديل (SHA-256)'
              )}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleVerifyChain()}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>
                {chainCheck
                  ? chainCheck.valid
                    ? tr(
                        lang,
                        `Intègre (${chainCheck.checkedEntries} écritures)`,
                        `سليم (${chainCheck.checkedEntries} قيود)`
                      )
                    : tr(lang, 'Anomalie chaîne', 'خلل في السلسلة')
                  : tr(lang, `Vérifier SHA-256 (${data.auditLog.length})`, `فحص SHA-256 (${data.auditLog.length})`)}
              </span>
            </button>
            <a
              href={`/api/export/audit.csv?buildingId=${encodeURIComponent(data.building.id)}`}
              download="darkoum-journal-audit.csv"
              className="min-h-[34px] px-3 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Audit CSV</span>
            </a>
          </div>
        </div>
        <div className="divide-y divide-slate-200 max-h-44 overflow-y-auto px-4 text-xs">
          {[...data.auditLog].reverse().slice(0, 8).map((aud) => (
            <div key={aud.id} className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <div className="min-w-0">
                <span className="font-mono text-slate-500">
                  #{aud.sequence} · {aud.actionType} ·{' '}
                </span>
                <span className="font-medium text-slate-900">{aud.summary}</span>
              </div>
              <span className="font-mono text-[11px] text-slate-400 shrink-0">
                {aud.immutableHash}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Receipt Proof SlideDrawer */}
      <SlideDrawer
        isOpen={Boolean(selectedExpense)}
        onClose={() => setSelectedExpense(null)}
        title={selectedExpense?.label || ''}
        subtitle={
          selectedExpense
            ? `${selectedExpense.reference} · ${selectedExpense.invoiceNumber || ''}`
            : undefined
        }
      >
        {selectedExpense && (
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-2 gap-3">
              <div>
                <div className="text-slate-500">{tr(lang, 'Fournisseur', 'المزود')}</div>
                <div className="font-semibold text-slate-900 mt-0.5">{selectedExpense.vendor}</div>
              </div>
              <div>
                <div className="text-slate-500">{tr(lang, 'Montant · Clé', 'المبلغ · المفتاح')}</div>
                <div className="font-mono font-bold text-teal-800 mt-0.5">
                  {selectedExpense.amountDh.toLocaleString('fr-FR')} DH ·{' '}
                  {KEY_LABELS[selectedExpense.repartitionKey][lang]}
                </div>
              </div>
            </div>

            {selectedExpense.invoiceUrl ? (
              <div className="space-y-3">
                <a
                  href={selectedExpense.invoiceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full min-h-[42px] px-4 py-2 rounded-lg bg-[#0C151C] text-white font-semibold flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>{tr(lang, 'Télécharger / Ouvrir la pièce', 'تحميل الفاتورة الأصلية')}</span>
                </a>
                {!selectedExpense.invoiceUrl.toLowerCase().endsWith('.pdf') && (
                  <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
                    <img
                      src={selectedExpense.invoiceUrl}
                      alt={selectedExpense.reference}
                      referrerPolicy="no-referrer"
                      className="w-full max-h-[460px] object-contain mx-auto"
                    />
                  </div>
                )}
              </div>
            ) : (
              <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                {tr(lang, 'Justificatif déclaré sans scan attaché.', 'تم التصريح بالفاتورة بدون ملف مصور.')}
              </p>
            )}
          </div>
        )}
      </SlideDrawer>
    </motion.div>
  );
}
