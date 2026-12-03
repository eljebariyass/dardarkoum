import { Calculator, CheckCircle2, Download, FilePlus2, Plus, Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import { tr } from '../i18n/translations';
import type { BootstrapPayload, BudgetLine, Language, RepartitionKey } from '../types/darkoum';

interface BudgetAppelsPanelProps {
  data: BootstrapPayload;
  lang: Language;
  onRefresh: () => Promise<void>;
}

export function BudgetAppelsPanel({ data, lang, onRefresh }: BudgetAppelsPanelProps) {
  const isSyndic = data.currentUser.role === 'syndic';
  const [quarterFilter, setQuarterFilter] = useState<'all' | 'T1' | 'T2' | 'T3' | 'T4'>('all');
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // New Budget Builder state
  const [showBuilder, setShowBuilder] = useState(false);
  const [year, setYear] = useState(String(new Date().getFullYear() + 1));
  const [title, setTitle] = useState(`Budget prévisionnel ${new Date().getFullYear() + 1}`);
  const [worksFundPct, setWorksFundPct] = useState('5');
  const [lines, setLines] = useState<BudgetLine[]>([
    {
      id: 'nl-1',
      label: 'Gardiennage & CNSS',
      category: 'Gardiennage',
      repartitionKey: 'general',
      annualAmountDh: 48000,
    },
    {
      id: 'nl-2',
      label: 'Contrat Ascenseur',
      category: 'Ascenseur',
      repartitionKey: 'ascenseur',
      annualAmountDh: 18000,
    },
    {
      id: 'nl-3',
      label: 'Eau SRM parties communes',
      category: 'Eau SRM',
      repartitionKey: 'eau',
      annualAmountDh: 20000,
    },
  ]);
  const [creatingBudget, setCreatingBudget] = useState(false);

  const baseSum = lines.reduce((s, l) => s + Number(l.annualAmountDh || 0), 0);
  const totalWithReserve = Math.round(baseSum * (1 + Number(worksFundPct || 0) / 100));

  const visibleAppels = data.appelsDeFonds.filter((a) => {
    if (quarterFilter !== 'all' && a.quarter !== quarterFilter) return false;
    if (data.currentUser.role === 'coproprietaire' && data.myLot) {
      return a.lotId === data.myLot.id;
    }
    return true;
  });

  function updateLine(idx: number, patch: Partial<BudgetLine>) {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  }

  async function handleCreateBudget(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || lines.length === 0) return;
    setCreatingBudget(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/budgets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buildingId: data.building.id,
          year: Number(year),
          title: title.trim(),
          worksFundPct: Number(worksFundPct),
          lines,
          status: 'brouillon',
        }),
      });
      if (res.ok) {
        setShowBuilder(false);
        setFeedback(
          tr(lang, 'Budget annuel enregistré. Cliquez sur « Générer T1–T4 » pour émettre les avis.', 'تم حفظ الميزانية السنوية بنجاح.')
        );
        await onRefresh();
      }
    } finally {
      setCreatingBudget(false);
    }
  }

  async function handleGenerateAppels(budgetId: string) {
    setGeneratingId(budgetId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/budgets/${budgetId}/generate-appels`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quarters: ['T1', 'T2', 'T3', 'T4'] }),
      });
      const json = await res.json();
      if (res.ok) {
        setFeedback(
          tr(
            lang,
            `${json.createdCount} appels de fonds trimestriels (T1–T4) générés et prêts en PDF.`,
            `تم إصدار ${json.createdCount} إشعار أداء فصلي (T1–T4) بصيغة PDF.`
          )
        );
        await onRefresh();
      }
    } finally {
      setGeneratingId(null);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="space-y-4"
    >
      {/* Header & Toggle Budget Builder */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
            <Calculator className="w-4 h-4 text-teal-700" />
            <span>
              {tr(
                lang,
                'Budget Annuel Voté & Générateur d’Appels de Fonds',
                'الميزانية السنوية المصادق عليها وإشعارات الأداء الفصلية'
              )}
            </span>
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            {tr(
              lang,
              'Ventilation automatique par clé (Générale, Ascenseur, Eau) + Fonds travaux et avis PDF par lot.',
              'توزيع تلقائي حسب المفاتيح الثلاثة + صندوق الأشغال مع تحميل إشعار الأداء PDF لكل شقة.'
            )}
          </p>
        </div>

        {isSyndic && (
          <button
            type="button"
            onClick={() => setShowBuilder((v) => !v)}
            className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#0C151C] hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>
              {showBuilder
                ? tr(lang, 'Fermer le simulateur', 'إغلاق النموذج')
                : tr(lang, 'Nouveau budget annuel', 'إعداد ميزانية جديدة')}
            </span>
          </button>
        )}
      </section>

      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* New Budget Builder Form */}
      {isSyndic && showBuilder && (
        <form
          onSubmit={handleCreateBudget}
          className="bg-white rounded-2xl border border-teal-700/40 p-4 space-y-3 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Intitulé du budget', 'عنوان الميزانية')}
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Exercice', 'السنة')}
              </label>
              <input
                type="number"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-lg border border-slate-300 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Fonds travaux (%)', 'صندوق الأشغال (%)')}
              </label>
              <input
                type="number"
                min={0}
                max={30}
                value={worksFundPct}
                onChange={(e) => setWorksFundPct(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-lg border border-slate-300 font-mono"
              />
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-200 pt-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800">
                {tr(lang, 'Postes de dépenses annuels', 'بنود المصاريف السنوية')}
              </span>
              <button
                type="button"
                onClick={() =>
                  setLines((prev) => [
                    ...prev,
                    {
                      id: `nl-${Date.now()}`,
                      label: '',
                      category: 'Entretien',
                      repartitionKey: 'general',
                      annualAmountDh: 5000,
                    },
                  ])
                }
                className="text-teal-800 font-semibold hover:underline inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{tr(lang, 'Ajouter une ligne', 'إضافة بند')}</span>
              </button>
            </div>

            {lines.map((line, idx) => (
              <div key={line.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  required
                  value={line.label}
                  onChange={(e) => updateLine(idx, { label: e.target.value })}
                  placeholder={tr(lang, 'Poste budgétaire...', 'اسم البند...')}
                  className="sm:col-span-5 min-h-[36px] px-2.5 rounded-lg border border-slate-300"
                />
                <select
                  value={line.repartitionKey}
                  onChange={(e) =>
                    updateLine(idx, { repartitionKey: e.target.value as RepartitionKey })
                  }
                  className="sm:col-span-3 min-h-[36px] px-2 rounded-lg border border-slate-300 bg-white"
                >
                  <option value="general">{tr(lang, 'Clé générale', 'المفتاح العام')}</option>
                  <option value="ascenseur">{tr(lang, 'Clé ascenseur', 'مفتاح المصعد')}</option>
                  <option value="eau">{tr(lang, 'Clé eau SRM', 'مفتاح الماء')}</option>
                </select>
                <input
                  type="number"
                  min={0}
                  value={line.annualAmountDh}
                  onChange={(e) => updateLine(idx, { annualAmountDh: Number(e.target.value) })}
                  className="sm:col-span-3 min-h-[36px] px-2.5 rounded-lg border border-slate-300 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                  className="sm:col-span-1 min-h-[36px] flex items-center justify-center text-slate-400 hover:text-red-700"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
            <div className="font-mono font-bold text-slate-900">
              {tr(lang, 'Total annuel avec fonds travaux', 'المجموع السنوي مع صندوق الأشغال')}:{' '}
              <span className="text-teal-800">{totalWithReserve.toLocaleString('fr-FR')} DH</span>
            </div>
            <button
              type="submit"
              disabled={creatingBudget}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold"
            >
              {creatingBudget
                ? tr(lang, 'Création...', 'جاري الحفظ...')
                : tr(lang, 'Créer le budget', 'حفظ الميزانية')}
            </button>
          </div>
        </form>
      )}

      {/* Annual Budgets List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-5 space-y-3">
          {data.budgets.map((b) => (
            <div key={b.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-mono text-teal-800">
                    {b.year} ·{' '}
                    {b.status === 'vote_ag'
                      ? tr(lang, 'Voté en AG', 'مصادق عليه')
                      : tr(lang, 'Brouillon', 'مسودة')}
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 mt-0.5">{b.title}</h3>
                </div>
                <div className="text-end font-mono font-bold text-slate-900 whitespace-nowrap">
                  {b.totalAnnualDh.toLocaleString('fr-FR')} DH
                </div>
              </div>

              <div className="divide-y divide-slate-100 text-xs border-t border-slate-100">
                {b.lines.map((line) => (
                  <div key={line.id} className="py-1.5 flex items-center justify-between gap-2">
                    <span className="text-slate-700 truncate">
                      {line.label} <span className="text-slate-400">({line.repartitionKey})</span>
                    </span>
                    <span className="font-mono text-slate-900 shrink-0">
                      {line.annualAmountDh.toLocaleString('fr-FR')} DH
                    </span>
                  </div>
                ))}
                <div className="py-1.5 flex items-center justify-between text-teal-800 font-medium">
                  <span>{tr(lang, 'Fonds de travaux légal', 'صندوق الأشغال القانوني')}</span>
                  <span className="font-mono">+{b.worksFundPct}%</span>
                </div>
              </div>

              {isSyndic && (
                <button
                  type="button"
                  disabled={
                    generatingId === b.id ||
                    data.featureFlags?.automated_appels_gen === false
                  }
                  onClick={() => void handleGenerateAppels(b.id)}
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {data.featureFlags?.automated_appels_gen === false
                    ? tr(lang, 'Module désactivé par Super-Admin', 'الوحدة معطلة من طرف المشرف العام')
                    : generatingId === b.id
                      ? tr(lang, 'Génération en cours...', 'جاري الإصدار...')
                      : tr(lang, 'Générer appels trimestriels (T1–T4)', 'إصدار إشعارات الأداء (T1–T4)')}
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Appels de Fonds Notices List */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-4 flex flex-col space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
            <h3 className="text-sm font-bold text-slate-900">
              {tr(
                lang,
                `Avis d'appels de fonds par lot (${visibleAppels.length})`,
                `إشعارات الأداء حسب الشقة (${visibleAppels.length})`
              )}
            </h3>
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg text-xs">
              {(['all', 'T1', 'T2', 'T3', 'T4'] as const).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setQuarterFilter(q)}
                  className={`px-2.5 py-1 rounded font-medium ${
                    quarterFilter === q ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {q === 'all' ? tr(lang, 'Tous', 'الكل') : q}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-200 overflow-y-auto max-h-[380px] text-xs">
            {visibleAppels.length === 0 ? (
              <p className="py-8 text-center text-slate-500">
                {tr(lang, 'Aucun appel généré sur ce trimestre.', 'لا يوجد إشعار أداء لهذا الفصل.')}
              </p>
            ) : (
              visibleAppels.map((appel) => (
                <div key={appel.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-slate-900">
                      {appel.noticeNumber} · {tr(lang, 'Lot', 'شقة')} {appel.lotNumero}
                    </div>
                    <div className="text-slate-500">
                      {appel.quarter} {appel.year} · {tr(lang, 'Échéance', 'تاريخ الاستحقاق')}:{' '}
                      <span className="font-mono">{appel.dueDate}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-end">
                      <div className="font-mono font-bold text-slate-900">
                        {appel.amountDh.toLocaleString('fr-FR')} DH
                      </div>
                      <div
                        className={`text-[11px] font-semibold ${
                          appel.status === 'paye'
                            ? 'text-emerald-700'
                            : appel.status === 'partiel'
                              ? 'text-teal-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {appel.status === 'paye'
                          ? tr(lang, 'Réglé', 'مؤدى')
                          : appel.status === 'partiel'
                            ? tr(lang, 'Partiel', 'جزئي')
                            : tr(lang, 'À payer', 'واجب الأداء')}
                      </div>
                    </div>

                    <a
                      href={`/api/pdf/appel/${appel.id}`}
                      download={`${appel.noticeNumber}.pdf`}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-300 hover:border-teal-700 text-slate-800 font-medium inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 text-teal-700" />
                      <span>PDF</span>
                    </a>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
