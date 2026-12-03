import { AlertTriangle, Calculator, Download, FileText } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { calculateFundSimulation, roundMoney } from '../domain/coproRules';
import { tr } from '../i18n/translations';
import type { BootstrapPayload, ExpenseEntry, Language, RepartitionKey } from '../types/darkoum';
import { SlideDrawer } from './SlideDrawer';

interface WhereMoneyGoesPanelProps {
  data: BootstrapPayload;
  lang: Language;
}

const KEY_LABELS: Record<RepartitionKey, { fr: string; ar: string }> = {
  general: { fr: 'Clé générale', ar: 'المفتاح العام' },
  ascenseur: { fr: 'Clé ascenseur', ar: 'مفتاح المصعد' },
  eau: { fr: 'Clé eau SRM', ar: 'مفتاح الماء' },
};

export function WhereMoneyGoesPanel({ data, lang }: WhereMoneyGoesPanelProps) {
  const [selectedKey, setSelectedKey] = useState<RepartitionKey | 'all'>('all');
  const [selectedInvoiceExpense, setSelectedInvoiceExpense] = useState<ExpenseEntry | null>(null);
  const [worksFundAnnualDh, setWorksFundAnnualDh] = useState<number>(12000);

  const referenceLot = data.myLot || data.lots[2] || data.lots[0];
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

  const totalActual = roundMoney(filteredExpenses.reduce((s, e) => s + e.amountDh, 0));
  const totalMyShare = roundMoney(filteredExpenses.reduce((s, e) => s + computeMyShare(e), 0));

  const simulation = calculateFundSimulation(
    worksFundAnnualDh,
    data.lots.map((l) => ({
      ...l,
      ownerName: '',
      ownerType: 'occupant',
      ownerPhone: '',
      annualAppelChargesDh: 0,
    })),
    'general'
  );
  const mySimulation = simulation.find((s) => s.lotId === referenceLot?.id);

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="space-y-4"
    >
      {/* Multi-key explanation & lot share header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              {tr(
                lang,
                'Où va mon argent — Plan comptable & pièces justificatives',
                'أين تذهب أموالي — مفاتيح التوزيع والفواتير'
              )}
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {tr(
                lang,
                'Chaque dépense est rattachée à sa clé de répartition. Cliquez sur « Voir facture » pour ouvrir la pièce justificative.',
                'كل مصروف مرتبط بمفتاح التوزيع الخاص به. اضغط على «عرض الفاتورة» للاطلاع على الوثيقة.'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {referenceLot && (
              <div className="flex flex-wrap items-center gap-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
                <div>
                  <span className="text-slate-500">{tr(lang, 'Lot suivi :', 'الشقة:')} </span>
                  <strong className="font-mono text-slate-900">{referenceLot.numero}</strong>
                </div>
                <span aria-hidden="true" className="text-slate-300">|</span>
                <div className="font-mono tabular-nums">
                  {tr(lang, 'Gén.', 'عام')} {referenceLot.tantiemes.general}‰ · {tr(lang, 'Asc.', 'مصعد')}{' '}
                  {referenceLot.tantiemes.ascenseur}‰ · {tr(lang, 'Eau', 'ماء')} {referenceLot.tantiemes.eau}‰
                </div>
              </div>
            )}
            <a
              href={`/api/export/expenses.csv?buildingId=${encodeURIComponent(data.building.id)}`}
              download={`darkoum-depenses-${data.building.id}.csv`}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-medium text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-teal-700" />
              <span>{tr(lang, 'Exporter CSV', 'تصدير CSV')}</span>
            </a>
          </div>
        </div>

        {/* Segmented filter buttons */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 mt-3 pt-3 border-t border-slate-200">
          <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-full sm:w-auto">
            {(
              [
                ['all', tr(lang, 'Toutes les clés', 'كل المفاتيح')],
                ['general', KEY_LABELS.general[lang]],
                ['ascenseur', KEY_LABELS.ascenseur[lang]],
                ['eau', KEY_LABELS.eau[lang]],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setSelectedKey(val)}
                className={`min-h-[36px] px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center ${
                  selectedKey === val
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm">
            <div className="flex items-baseline gap-1.5">
              <span className="text-xs text-slate-500">{tr(lang, 'Total filtré :', 'المجموع:')}</span>
              <strong className="font-mono tabular-nums text-slate-900 whitespace-nowrap">
                {totalActual.toLocaleString('fr-FR')} DH
              </strong>
            </div>
            {referenceLot && (
              <div className="flex items-baseline gap-1.5">
                <span className="text-xs text-slate-500">
                  {tr(lang, `Quote-part ${referenceLot.numero} :`, `حصة ${referenceLot.numero} :`)}
                </span>
                <strong className="font-mono tabular-nums text-teal-800 whitespace-nowrap">
                  {totalMyShare.toLocaleString('fr-FR')} DH
                </strong>
              </div>
            )}
          </div>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden mt-4 divide-y divide-slate-200 border-t border-slate-200">
          {filteredExpenses.map((exp) => {
            const myPart = computeMyShare(exp);
            return (
              <div key={exp.id} className="py-3.5 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-mono text-slate-500">
                      {exp.date} · {exp.reference} · {KEY_LABELS[exp.repartitionKey][lang]}
                    </div>
                    <div className="text-sm font-semibold text-slate-900 mt-0.5">
                      {exp.isReversal ? `[${tr(lang, 'EXTOURNE', 'إلغاء قيد')}] ${exp.label}` : exp.label}
                    </div>
                    <div className="text-xs text-slate-500">{exp.vendor}</div>
                  </div>
                  <div className="text-end shrink-0">
                    <div className="text-sm font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                      {exp.amountDh.toLocaleString('fr-FR')} DH
                    </div>
                    <div className="text-xs font-mono tabular-nums font-semibold text-teal-800 whitespace-nowrap">
                      {tr(lang, 'Part', 'الحصة')}: {myPart.toLocaleString('fr-FR')} DH
                    </div>
                  </div>
                </div>
                <div className="flex justify-end">
                  {exp.hasInvoice ? (
                    <button
                      type="button"
                      onClick={() => setSelectedInvoiceExpense(exp)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 hover:border-teal-700 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{tr(lang, 'Voir facture', 'عرض الفاتورة')}</span>
                    </button>
                  ) : (
                    <span className="text-xs text-amber-700 font-medium inline-flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>{tr(lang, 'Sans pièce', 'بدون وثيقة')}</span>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Expenses Table */}
        <div className="hidden md:block mt-3 overflow-x-auto md:max-h-[215px] overflow-y-auto">
          <table className="w-full text-start border-collapse">
            <thead className="sticky top-0 bg-white z-10">
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="py-2 pe-3 font-medium">{tr(lang, 'Date · Réf', 'التاريخ والمرجع')}</th>
                <th className="py-2 px-3 font-medium">{tr(lang, 'Libellé & Prestataire', 'البيان والمزود')}</th>
                <th className="py-2 px-3 font-medium">{tr(lang, 'Clé', 'المفتاح')}</th>
                <th className="py-2 px-3 font-medium text-end">{tr(lang, 'Montant', 'المبلغ')}</th>
                <th className="py-2 px-3 font-medium text-end">
                  {tr(lang, `Part ${referenceLot?.numero || 'Lot'}`, `حصة ${referenceLot?.numero || 'الشقة'}`)}
                </th>
                <th className="py-2 ps-3 font-medium text-end">{tr(lang, 'Justificatif', 'الفاتورة')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredExpenses.map((exp) => {
                const myPart = computeMyShare(exp);
                return (
                  <tr key={exp.id} className="hover:bg-slate-50/80">
                    <td className="py-2 pe-3 text-xs font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      <div>{exp.date}</div>
                      <div className="text-[11px] text-slate-400">{exp.reference}</div>
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-medium text-slate-900">
                        {exp.isReversal ? `[${tr(lang, 'EXTOURNE', 'إلغاء قيد')}] ${exp.label}` : exp.label}
                      </div>
                      <div className="text-xs text-slate-500">
                        {exp.vendor} · {exp.category}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-xs text-slate-700 whitespace-nowrap">
                      {KEY_LABELS[exp.repartitionKey][lang]}
                    </td>
                    <td className="py-2 px-3 text-end font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                      {exp.amountDh.toLocaleString('fr-FR')} DH
                    </td>
                    <td className="py-2 px-3 text-end font-mono tabular-nums font-semibold text-teal-800 whitespace-nowrap">
                      {myPart.toLocaleString('fr-FR')} DH
                    </td>
                    <td className="py-2 ps-3 text-end whitespace-nowrap">
                      {exp.hasInvoice ? (
                        <button
                          type="button"
                          onClick={() => setSelectedInvoiceExpense(exp)}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-300 hover:border-teal-700 hover:text-teal-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>{tr(lang, 'Voir facture', 'عرض الفاتورة')}</span>
                        </button>
                      ) : (
                        <span className="text-xs text-amber-700 font-medium inline-flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>{tr(lang, 'Sans pièce', 'بدون وثيقة')}</span>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Works Fund Simulator */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <Calculator className="w-4 h-4 text-teal-700 shrink-0" />
              <span>
                {tr(
                  lang,
                  'Simulateur de fonds de travaux (par tantièmes généraux)',
                  'محاكي صندوق الأشغال (حسب الأجزاء المشتركة)'
                )}
              </span>
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              {tr(
                lang,
                'Ajustez le fonds de réserve annuel pour estimer l’appel trimestriel par lot avant le vote en AG.',
                'عدّل المبلغ السنوي لتقدير القسط الفصلي لكل شقة قبل التصويت في الجمع العام.'
              )}
            </p>
          </div>
          <div className="text-start sm:text-end shrink-0">
            <span className="text-xs text-slate-500">
              {tr(lang, 'Enveloppe annuelle simulée', 'الغلاف السنوي المحاكى')}
            </span>
            <div className="text-xl font-bold font-mono tabular-nums text-teal-800 whitespace-nowrap">
              {worksFundAnnualDh.toLocaleString('fr-FR')} DH / {tr(lang, 'an', 'سنة')}
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <input
            id="works-fund-slider"
            type="range"
            min={5000}
            max={60000}
            step={1000}
            value={worksFundAnnualDh}
            onChange={(e) => setWorksFundAnnualDh(Number(e.target.value))}
            className="w-full accent-teal-700 cursor-pointer"
          />
          <div className="flex justify-between text-[11px] font-mono text-slate-500">
            <span>5 000 DH</span>
            <span>30 000 DH</span>
            <span>60 000 DH</span>
          </div>
        </div>

        {mySimulation && (
          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x rtl:sm:divide-x-reverse divide-slate-200 rounded-xl bg-slate-50 border border-slate-200">
            <div className="p-3 flex flex-col justify-between">
              <div className="text-xs text-slate-500">
                {tr(lang, `Part annuelle · Lot ${mySimulation.numero}`, `الحصة السنوية · شقة ${mySimulation.numero}`)}
              </div>
              <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5 whitespace-nowrap">
                {mySimulation.annualShareDh.toLocaleString('fr-FR')} DH
              </div>
            </div>
            <div className="p-3 flex flex-col justify-between">
              <div className="text-xs text-slate-500">{tr(lang, 'Appel trimestriel', 'القسط الفصلي')}</div>
              <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-teal-800 mt-0.5 whitespace-nowrap">
                {mySimulation.quarterlyShareDh.toLocaleString('fr-FR')} DH
              </div>
            </div>
            <div className="p-3 flex flex-col justify-between">
              <div className="text-xs text-slate-500">{tr(lang, 'Équivalent mensuel', 'المقابل الشهري')}</div>
              <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-slate-700 mt-0.5 whitespace-nowrap">
                {mySimulation.monthlyShareDh.toLocaleString('fr-FR')} DH
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Invoice Slide-Over Drawer */}
      <SlideDrawer
        isOpen={Boolean(selectedInvoiceExpense)}
        onClose={() => setSelectedInvoiceExpense(null)}
        title={selectedInvoiceExpense?.label || ''}
        subtitle={
          selectedInvoiceExpense
            ? `${selectedInvoiceExpense.reference} · ${tr(lang, 'Pièce', 'وثيقة')} ${selectedInvoiceExpense.invoiceNumber || ''}`
            : undefined
        }
      >
        {selectedInvoiceExpense && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <div>
                <div className="text-slate-500">{tr(lang, 'Prestataire', 'المزود')}</div>
                <div className="font-semibold text-slate-900 mt-0.5">{selectedInvoiceExpense.vendor}</div>
              </div>
              <div>
                <div className="text-slate-500">{tr(lang, 'Montant TTC · Clé', 'المبلغ · المفتاح')}</div>
                <div className="font-mono font-bold text-teal-800 mt-0.5">
                  {selectedInvoiceExpense.amountDh.toLocaleString('fr-FR')} DH ·{' '}
                  {KEY_LABELS[selectedInvoiceExpense.repartitionKey][lang]}
                </div>
              </div>
            </div>

            {selectedInvoiceExpense.invoiceUrl ? (
              <div className="space-y-3">
                <a
                  href={selectedInvoiceExpense.invoiceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-[#0C151C] text-white text-xs font-semibold flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>{tr(lang, 'Ouvrir / Télécharger la pièce originale', 'فتح أو تحميل الوثيقة الأصلية')}</span>
                </a>
                {!selectedInvoiceExpense.invoiceUrl.toLowerCase().endsWith('.pdf') && (
                  <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
                    <img
                      src={selectedInvoiceExpense.invoiceUrl}
                      alt={selectedInvoiceExpense.reference}
                      referrerPolicy="no-referrer"
                      className="w-full max-h-[460px] object-contain mx-auto"
                    />
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                {tr(
                  lang,
                  'Facture déclarée sans fichier numérisé joint.',
                  'تم التصريح بالفاتورة بدون ملف مرفق.'
                )}
              </p>
            )}
          </div>
        )}
      </SlideDrawer>
    </motion.div>
  );
}
