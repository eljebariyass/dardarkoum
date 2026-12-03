import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  CreditCard,
  Download,
  FileText,
  Lock,
  Receipt,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { roundMoney } from '../domain/coproRules';
import { tr } from '../i18n/translations';
import type { BootstrapPayload, ExpenseEntry, Language, RepartitionKey } from '../types/darkoum';
import { SlideDrawer } from './SlideDrawer';

interface ResidentOpenBookPanelProps {
  data: BootstrapPayload;
  lang: Language;
  onGoToPay: () => void;
}

const KEY_LABELS: Record<RepartitionKey, { fr: string; ar: string }> = {
  general: { fr: 'Clé générale', ar: 'المفتاح العام' },
  ascenseur: { fr: 'Clé ascenseur', ar: 'مفتاح المصعد' },
  eau: { fr: 'Clé eau SRM', ar: 'مفتاح الماء' },
};

export function ResidentOpenBookPanel({ data, lang, onGoToPay }: ResidentOpenBookPanelProps) {
  const [selectedKey, setSelectedKey] = useState<RepartitionKey | 'all'>('all');
  const [selectedExpense, setSelectedExpense] = useState<ExpenseEntry | null>(null);

  const openBookEnabled = data.featureFlags?.open_book_live_ledger !== false;
  const openBook = data.openBookSummary;
  const myBalance =
    data.lotBalances.find((b) => b.lotId === data.myLot?.id) || data.lotBalances[0];
  const referenceLot = data.myLot || data.lots[0];

  const filteredExpenses =
    selectedKey === 'all'
      ? data.expenses
      : data.expenses.filter((e) => e.repartitionKey === selectedKey);

  const totalTantiemesByKey: Record<RepartitionKey, number> = {
    general: data.building.totalTantiemesGeneral,
    ascenseur: data.building.totalTantiemesAscenseur,
    eau: data.building.totalTantiemesEau,
  };

  function computeMyShare(exp: ExpenseEntry): number {
    if (!referenceLot) return 0;
    const totalT = totalTantiemesByKey[exp.repartitionKey] || 1000;
    const lotT = referenceLot.tantiemes[exp.repartitionKey] || 0;
    return roundMoney((exp.amountDh * lotT) / totalT);
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="space-y-4"
    >
      {/* Top 2-column responsive Grid: Obsidian Open Book Balance + Personal Debt Status */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Live Building Balance ("Open Book") */}
        <section className="lg:col-span-7 bg-[#0C151C] text-white rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-xs font-mono text-teal-300">
                {tr(lang, 'LIVRE OUVERT · CAISSE EN DIRECT', 'الكتاب المفتوح · رصيد العمارة المباشر')}
              </div>
              <h1 className="text-lg sm:text-xl font-bold mt-0.5">{data.building.name}</h1>
              <p className="text-xs text-slate-300 mt-0.5">
                {tr(
                  lang,
                  'Chaque dirham encaissé et chaque facture payée vérifiables en temps réel.',
                  'كل درهم محصل وكل فاتورة مؤداة موثقة بالصورة ومفتوحة للاطلاع.'
                )}
              </p>
            </div>
            {openBook && (
              <div className="text-end shrink-0">
                <div className="text-[11px] text-slate-400">
                  {tr(lang, 'Solde disponible', 'الرصيد المتوفر حالياً')}
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-teal-300">
                  {openBook.cashBalanceDh.toLocaleString('fr-FR')} DH
                </div>
              </div>
            )}
          </div>

          {openBookEnabled && openBook ? (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-3 border-t border-white/10 pt-3">
                <div>
                  <div className="text-[11px] text-slate-400">
                    {tr(lang, 'Total encaissé', 'إجمالي المحصل')}
                  </div>
                  <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-white mt-0.5">
                    {openBook.totalCollectedDh.toLocaleString('fr-FR')} DH
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">
                    {tr(lang, 'Total dépensé', 'إجمالي النفقات')}
                  </div>
                  <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-200 mt-0.5">
                    {openBook.totalSpentDh.toLocaleString('fr-FR')} DH
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">
                    {tr(lang, 'Factures prouvées', 'فواتير مرفقة')}
                  </div>
                  <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-teal-300 mt-0.5">
                    {openBook.verifiedExpensesCount} / {openBook.totalExpensesCount}
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-300 font-mono tabular-nums">
                  <span>{tr(lang, 'Taux de recouvrement immeuble', 'نسبة التحصيل بالعمارة')}</span>
                  <span>{openBook.collectionRatePct}%</span>
                </div>
                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-teal-400 rounded-full transition-all"
                    style={{ width: `${openBook.collectionRatePct}%` }}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-white/10 text-xs text-slate-200">
              {tr(
                lang,
                'Le détail du Livre Ouvert est temporairement masqué par l’administrateur de la plateforme.',
                'تم إخفاء تفاصيل الكتاب المفتوح مؤقتاً.'
              )}
            </div>
          )}
        </section>

        {/* Personal Debt Status & Quick Pay CTA */}
        <section className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col justify-between gap-4">
          {myBalance ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs text-slate-500">
                    {tr(lang, 'Ma situation personnelle', 'وضعيتي المالية')}
                  </div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 mt-0.5">
                    {tr(lang, 'Lot', 'الشقة')} {myBalance.lotNumero} · {myBalance.etage}
                  </h2>
                </div>
                <span
                  className={`text-xs font-bold whitespace-nowrap ${
                    myBalance.balanceDueDh === 0 ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {myBalance.balanceDueDh === 0
                    ? tr(lang, 'À jour', 'مسدد بالكامل')
                    : myBalance.paidDh > 0
                      ? tr(lang, 'Solde partiel', 'أداء جزئي')
                      : tr(lang, 'Impayé', 'واجب الأداء')}
                </span>
              </div>

              <div className="grid grid-cols-3 divide-x rtl:divide-x-reverse divide-slate-200 border-y border-slate-200 py-3">
                <div className="pe-2">
                  <div className="text-[11px] text-slate-500">{tr(lang, 'Appelé', 'الواجب')}</div>
                  <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                    {myBalance.annualAppelDh.toLocaleString('fr-FR')} DH
                  </div>
                </div>
                <div className="px-2">
                  <div className="text-[11px] text-slate-500">{tr(lang, 'Payé', 'المؤدى')}</div>
                  <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
                    {myBalance.paidDh.toLocaleString('fr-FR')} DH
                  </div>
                </div>
                <div className="ps-2">
                  <div className="text-[11px] text-slate-500">{tr(lang, 'Reste dû', 'المتبقي')}</div>
                  <div
                    className={`text-sm sm:text-base font-bold font-mono tabular-nums mt-0.5 ${
                      myBalance.balanceDueDh > 0 ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {myBalance.balanceDueDh.toLocaleString('fr-FR')} DH
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={onGoToPay}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <CreditCard className="w-4 h-4 shrink-0" />
                  <span>
                    {myBalance.balanceDueDh > 0
                      ? tr(lang, 'Régler par carte CMI / Virement', 'الأداء عبر بطاقة CMI / تحويل')
                      : tr(lang, 'Voir mes quittances cachetées PDF', 'عرض إيصالاتي المختومة PDF')}
                  </span>
                  <ArrowUpRight className="w-4 h-4 shrink-0" />
                </button>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Lock className="w-3 h-3 text-teal-700" />
                    <span>
                      {tr(lang, 'Impayés globaux immeuble (CNDP)', 'متأخرات الإقامة (مجهولة الهوية)')}
                    </span>
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-slate-800">
                    {data.anonymizedUnpaidTotalDh.toLocaleString('fr-FR')} DH ({data.anonymizedUnpaidLotsCount} lots)
                  </span>
                </div>
              </div>
            </>
          ) : null}
        </section>
      </div>

      {/* Expense Proofs Feed ("Où va mon argent") */}
      {openBookEnabled && (
        <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-slate-200 pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Receipt className="w-4 h-4 text-teal-700" />
                <span>
                  {tr(lang, 'Où va mon argent — Factures vérifiables', 'أين تذهب أموالي — فواتير قابلة للمعاينة')}
                </span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {tr(
                  lang,
                  `Appuyez sur une dépense pour consulter la photo de la facture et votre quote-part (Lot ${referenceLot?.numero || ''}).`,
                  'اضغط على أي مصروف لمعاينة صورة الفاتورة وحصة شقتك.'
                )}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
              {(
                [
                  ['all', tr(lang, 'Toutes', 'الكل')],
                  ['general', tr(lang, 'Général', 'عام')],
                  ['ascenseur', tr(lang, 'Ascenseur', 'مصعد')],
                  ['eau', tr(lang, 'Eau SRM', 'ماء')],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setSelectedKey(val)}
                  className={`min-h-[34px] px-2.5 py-1 rounded-md font-medium whitespace-nowrap ${
                    selectedKey === val ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-200">
            {filteredExpenses.map((exp) => {
              const myShare = computeMyShare(exp);
              return (
                <div
                  key={exp.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-mono text-slate-500">
                      {exp.date} · {exp.reference} · {KEY_LABELS[exp.repartitionKey][lang]}
                    </div>
                    <div className="text-sm font-semibold text-slate-900 mt-0.5">
                      {exp.isReversal ? `[${tr(lang, 'EXTOURNE', 'إلغاء')}] ${exp.label}` : exp.label}
                    </div>
                    <div className="text-xs text-slate-500">{exp.vendor}</div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <div className="text-start sm:text-end font-mono tabular-nums">
                      <div className="text-sm font-bold text-slate-900">
                        {exp.amountDh.toLocaleString('fr-FR')} DH
                      </div>
                      {referenceLot && (
                        <div className="text-[11px] font-semibold text-teal-800">
                          {tr(lang, 'Ma part', 'حصتي')}: {myShare.toLocaleString('fr-FR')} DH
                        </div>
                      )}
                    </div>

                    {exp.hasInvoice ? (
                      <button
                        type="button"
                        onClick={() => setSelectedExpense(exp)}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 hover:border-teal-700 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <FileText className="w-3.5 h-3.5 text-teal-700" />
                        <span>{tr(lang, 'Voir facture', 'عرض الفاتورة')}</span>
                      </button>
                    ) : (
                      <span className="text-xs text-amber-700 font-medium inline-flex items-center gap-1 whitespace-nowrap">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>{tr(lang, 'Sans pièce', 'بدون وثيقة')}</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Invoice Photo/PDF Proof SlideDrawer */}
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
                <div className="text-slate-500">{tr(lang, 'Prestataire', 'المزود')}</div>
                <div className="font-semibold text-slate-900 mt-0.5">{selectedExpense.vendor}</div>
              </div>
              <div>
                <div className="text-slate-500">{tr(lang, 'Montant TTC · Ma part', 'المبلغ · حصتي')}</div>
                <div className="font-mono font-bold text-teal-800 mt-0.5">
                  {selectedExpense.amountDh.toLocaleString('fr-FR')} DH ·{' '}
                  {computeMyShare(selectedExpense).toLocaleString('fr-FR')} DH
                </div>
              </div>
            </div>

            {selectedExpense.invoiceUrl ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-emerald-700 font-semibold">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{tr(lang, 'Pièce justificative archivée', 'وثيقة مصادق عليها ومحفوظة')}</span>
                </div>
                <a
                  href={selectedExpense.invoiceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full min-h-[42px] px-4 py-2 rounded-lg bg-[#0C151C] text-white font-semibold flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>{tr(lang, 'Ouvrir / Télécharger la pièce', 'فتح أو تحميل الوثيقة')}</span>
                </a>
                {!selectedExpense.invoiceUrl.toLowerCase().endsWith('.pdf') && (
                  <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
                    <img
                      src={selectedExpense.invoiceUrl}
                      alt={selectedExpense.reference}
                      referrerPolicy="no-referrer"
                      className="w-full max-h-[420px] object-contain mx-auto"
                    />
                  </div>
                )}
              </div>
            ) : (
              <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                {tr(lang, 'Facture déclarée sans fichier numérisé joint.', 'تم التصريح بالفاتورة بدون ملف مرفق.')}
              </p>
            )}
          </div>
        )}
      </SlideDrawer>
    </motion.div>
  );
}
