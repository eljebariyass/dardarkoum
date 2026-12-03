import { AlertTriangle, CheckCircle2, Droplets, ShieldCheck, Wrench } from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import { enqueueOfflineAction } from '../hooks/useOnlineStatus';
import { tr } from '../i18n/translations';
import type { BootstrapPayload, EquipmentItem, Language } from '../types/darkoum';

interface TransparencyAndWaterPanelProps {
  data: BootstrapPayload;
  lang: Language;
  isOnline?: boolean;
  onRefresh: () => Promise<void>;
  onCreateLeakTicket?: () => void;
}

export function TransparencyAndWaterPanel({
  data,
  lang,
  isOnline = true,
  onRefresh,
  onCreateLeakTicket,
}: TransparencyAndWaterPanelProps) {
  const b = data.transparencyBulletin;
  const w = data.waterAnalysis;

  const [month, setMonth] = useState('2026-12');
  const [consumptionM3, setConsumptionM3] = useState('185');
  const [amountDh, setAmountDh] = useState('1670');
  const [savingWater, setSavingWater] = useState(false);
  const [waterMsg, setWaterMsg] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const canRecordWater =
    data.currentUser.role === 'syndic' || data.currentUser.role === 'gardien';

  async function handleAddReading(e: FormEvent) {
    e.preventDefault();
    setSavingWater(true);
    setWaterMsg(null);
    const payload = {
      buildingId: data.building.id,
      month,
      consumptionM3: Number(consumptionM3),
      amountDh: Number(amountDh),
    };

    try {
      if (!isOnline) {
        enqueueOfflineAction({
          buildingId: data.building.id,
          kind: 'water_reading',
          endpoint: '/api/water-readings',
          method: 'POST',
          payload,
          summaryFr: `Relevé SRM ${month} (${consumptionM3} m³)`,
          summaryAr: `قراءة عداد الماء ${month} (${consumptionM3} م³)`,
        });
        setWaterMsg(
          tr(
            lang,
            'Hors ligne (sous-sol) : relevé enregistré dans la file locale et prêt à être synchronisé.',
            'بدون إنترنت (القبو): تم حفظ قراءة العداد محلياً وستُرسل فور عودة الشبكة.'
          )
        );
        return;
      }

      const res = await fetch('/api/water-readings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setWaterMsg(
          tr(
            lang,
            'Relevé SRM enregistré et moyenne glissante recalculée.',
            'تم تسجيل قراءة العداد وإعادة حساب المعدل المتحرك.'
          )
        );
        await onRefresh();
      } else {
        const j = await res.json();
        setWaterMsg(j.error || tr(lang, 'Erreur lors de la saisie.', 'خطأ أثناء التسجيل.'));
      }
    } finally {
      setSavingWater(false);
    }
  }

  function renderHealthStatus(status: EquipmentItem['healthStatus']): string {
    if (status === 'Intervention requise') {
      return tr(lang, 'Intervention requise', 'يتطلب تدخلاً');
    }
    if (status === 'À surveiller') {
      return tr(lang, 'À surveiller', 'تحت المراقبة');
    }
    return tr(lang, 'Nominal', 'سليم');
  }

  // SVG Chart Geometry
  const visibleSeries = w.series.slice(-13);
  const chartW = 760;
  const chartH = 220;
  const padL = 42;
  const padR = 16;
  const padT = 20;
  const padB = 34;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const maxM3 = Math.max(
    260,
    w.thresholdM3 * 1.15,
    ...visibleSeries.map((s) => s.consumptionM3 * 1.1)
  );
  const yScale = (val: number) => padT + plotH - (val / maxM3) * plotH;
  const thresholdY = yScale(w.thresholdM3);
  const avgY = yScale(w.rollingAvg12M3);

  const hoveredItem =
    visibleSeries.find((s) => s.id === hoveredId) ||
    visibleSeries[visibleSeries.length - 1] ||
    null;

  // Radial gauge math for Transparency score
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (b.overallScorePct / 100) * circumference;

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="space-y-4"
    >
      {/* 1. Bulletin de transparence — Obsidian Anchor + Tabular Metrics */}
      <section className="grid grid-cols-1 md:grid-cols-12 rounded-2xl overflow-hidden border border-slate-200 bg-white">
        <div className="md:col-span-5 lg:col-span-4 bg-[#0C151C] text-white p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <div className="text-xs font-medium text-teal-300 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              <span>
                {tr(lang, 'Journal inaltérable · Non éditable', 'سجل غير قابل للتعديل')}
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-bold mt-1">
              {tr(lang, 'Bulletin de transparence', 'نشرة الشفافية (غير قابلة للتعديل)')}
            </h2>
            <p className="text-xs text-slate-400 mt-1 leading-snug">
              {tr(
                lang,
                'Indicateurs calculés automatiquement sur les délais datés, factures scannées et écritures.',
                'مؤشرات محسوبة تلقائياً استناداً إلى المواعيد الملتزمة، الفواتير المرفقة والقيود.'
              )}
            </p>
          </div>

          <div className="flex items-center gap-3.5 pt-3">
            <svg viewBox="0 0 104 104" className="w-[84px] h-[84px] shrink-0">
              <circle
                cx="52"
                cy="52"
                r={radius}
                fill="none"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="8"
              />
              <circle
                cx="52"
                cy="52"
                r={radius}
                fill="none"
                stroke="#14B8A6"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                transform="rotate(-90 52 52)"
              />
              <text
                x="52"
                y="56"
                textAnchor="middle"
                className="fill-white font-mono text-xl font-bold"
              >
                {b.overallScorePct}%
              </text>
            </svg>
            <div className="text-xs text-slate-300 space-y-0.5">
              <div className="font-semibold text-white">
                {tr(lang, 'Score vérifié', 'المؤشر الموثق')}
              </div>
              <div>
                {b.totalTrackedTickets} {tr(lang, 'interventions suivies', 'تدخلات متتبعة')}
              </div>
              <div>
                {b.totalExpenseCount} {tr(lang, 'dépenses auditées', 'نفقات مدققة')}
              </div>
            </div>
          </div>
        </div>

        <div className="md:col-span-7 lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x rtl:sm:divide-x-reverse divide-slate-200">
          <div className="grid grid-rows-2 divide-y divide-slate-200 h-full">
            <div className="p-3.5 sm:p-4 flex flex-col justify-between">
              <div className="text-xs text-slate-500">
                {tr(lang, 'Délais d’intervention tenus', 'احترام آجال التدخل')}
              </div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {b.onTimeDelaysPct}%
              </div>
              <div className="text-xs text-slate-600 mt-0.5">
                {b.onTimeCount} / {b.totalTrackedTickets}{' '}
                {tr(lang, 'tickets datés honorés', 'مواعيد منجزة في وقتها')}
              </div>
            </div>
            <div className="p-3.5 sm:p-4 flex flex-col justify-between">
              <div className="text-xs text-slate-500">
                {tr(lang, 'Écart au budget voté', 'الفارق عن الميزانية المصوت عليها')}
              </div>
              <div
                className={`text-xl sm:text-2xl font-bold font-mono tabular-nums mt-0.5 ${
                  Math.abs(b.budgetVariancePct) > 10 ? 'text-amber-700' : 'text-slate-900'
                }`}
              >
                {b.budgetVariancePct > 0 ? `+${b.budgetVariancePct}%` : `${b.budgetVariancePct}%`}
              </div>
              <div className="text-xs text-slate-600 mt-0.5 font-mono tabular-nums">
                {b.totalActualDh.toLocaleString('fr-FR')} / {b.totalBudgetedDh.toLocaleString('fr-FR')} DH
              </div>
            </div>
          </div>

          <div className="grid grid-rows-2 divide-y divide-slate-200 h-full">
            <div className="p-3.5 sm:p-4 flex flex-col justify-between">
              <div className="text-xs text-slate-500">
                {tr(lang, 'Dépenses avec facture jointe', 'نسبة النفقات بفاتورة مرفقة')}
              </div>
              <div
                className={`text-xl sm:text-2xl font-bold font-mono tabular-nums mt-0.5 ${
                  b.invoicesAttachedPct < 100 ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                {b.invoicesAttachedPct}%
              </div>
              <div className="text-xs text-slate-600 mt-0.5">
                {b.invoicesAttachedCount} / {b.totalExpenseCount}{' '}
                {tr(lang, 'pièces scannées', 'فواتير مصورة ومؤرشفة')}
              </div>
            </div>
            <div className="p-3.5 sm:p-4 flex flex-col justify-between">
              <div className="text-xs text-slate-500">
                {tr(lang, 'Délai de saisie encaissements', 'سرعة تسجيل التحصيلات')}
              </div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {b.avgPaymentLagHours} h
              </div>
              <div className="text-xs text-slate-600 mt-0.5">
                {tr(lang, 'Solde copropriétaire à jour le jour même', 'رصيد المالك محدّث في نفس اليوم')}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Interactive SVG Water Leak Detector */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <Droplets className="w-4 h-4 text-teal-700" />
              <span>
                {tr(
                  lang,
                  `Suivi compteur eau ${data.building.waterUtility} & détection de fuite`,
                  `مراقبة عداد الماء (${data.building.waterUtility}) وكشف التسرب`
                )}
              </span>
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              {tr(lang, 'Moyenne glissante 12 mois :', 'المعدل المتحرك 12 شهراً:')}{' '}
              <strong className="font-mono">{w.rollingAvg12M3} m³</strong> (
              {w.rollingAvg12Dh.toLocaleString('fr-FR')} DH) ·{' '}
              {tr(lang, 'Seuil d’alerte (+25%) :', 'عتبة التنبيه (+25%):')}{' '}
              <strong className="font-mono">{w.thresholdM3} m³</strong>
            </p>
          </div>

          {w.isLeakDetected ? (
            <div className="px-3.5 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
              <span>
                {tr(lang, 'Dérive :', 'انحراف:')}{' '}
                <strong className="font-mono">+{w.excessM3} m³</strong> (+
                <strong className="font-mono">
                  {w.estimatedDriftDh.toLocaleString('fr-FR')} DH/{tr(lang, 'mois', 'شهر')}
                </strong>
                )
              </span>
            </div>
          ) : (
            <div className="px-3.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              <span>{tr(lang, 'Consommation normale', 'استهلاك عادي')}</span>
            </div>
          )}
        </div>

        {/* Active Hover / Selected Reading Readout */}
        {hoveredItem && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs">
            <div className="font-medium text-slate-900">
              {tr(lang, 'Relevé', 'قراءة')} <strong className="font-mono">{hoveredItem.monthLabel}</strong> ·{' '}
              <span className="font-mono">{hoveredItem.consumptionM3} m³</span> ·{' '}
              <span className="font-mono">{hoveredItem.amountDh.toLocaleString('fr-FR')} DH</span>
            </div>
            <div className="text-slate-600 font-mono">
              {tr(lang, 'Index compteur :', 'مؤشر العداد:')} {hoveredItem.indexM3.toLocaleString('fr-FR')} m³ ·{' '}
              {hoveredItem.isAnomaly
                ? tr(lang, 'Anomalie au-dessus du seuil', 'تجاوز عتبة التسرب')
                : tr(lang, 'Dans la moyenne', 'ضمن المعدل العادي')}
            </div>
          </div>
        )}

        {/* Responsive SVG Chart with Threshold Dashed Line */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-x-4 gap-y-1.5 text-[11px] text-slate-600">
            <span className="sm:hidden text-slate-400">
              {tr(lang, 'Glissez ↔ sur le graphe', 'مرر ↔ على الرسم البياني')}
            </span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 border-t-2 border-dashed border-teal-700" />
                <span>
                  {tr(lang, 'Moyenne glissante 12m', 'المعدل المتحرك')} ({w.rollingAvg12M3} m³)
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 border-t-2 border-dashed border-red-600" />
                <span className="text-red-700 font-medium">
                  {tr(lang, 'Seuil fuite (+25%)', 'عتبة التسرب (+25%)')} · {w.thresholdM3} m³
                </span>
              </span>
            </div>
          </div>
          <div className="w-full min-w-0 overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              role="img"
              aria-label={tr(
                lang,
                "Graphique de consommation d'eau SRM sur 13 mois avec seuil d'alerte de fuite",
                'مبيان استهلاك الماء خلال 13 شهراً مع عتبة التنبيه بالتسرب'
              )}
              className="w-full min-w-[520px] sm:min-w-0 h-36 sm:h-40 select-none"
            >
              {[0, 100, 200, 300].map((tick) => {
                if (tick > maxM3) return null;
                const y = yScale(tick);
                return (
                  <g key={tick}>
                    <line
                      x1={padL}
                      x2={chartW - padR}
                      y1={y}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeWidth="1"
                    />
                    <text
                      x={padL - 8}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-400 font-mono text-[10px]"
                    >
                      {tick}
                    </text>
                  </g>
                );
              })}

              <line
                x1={padL}
                x2={chartW - padR}
                y1={avgY}
                y2={avgY}
                stroke="#0F766E"
                strokeWidth="1.5"
                strokeDasharray="3 3"
              />

              <line
                x1={padL}
                x2={chartW - padR}
                y1={thresholdY}
                y2={thresholdY}
                stroke="#DC2626"
                strokeWidth="1.5"
                strokeDasharray="6 4"
              />
              <text
                x={padL + 6}
                y={thresholdY - 6}
                textAnchor="start"
                style={{
                  paintOrder: 'stroke',
                  stroke: '#FFFFFF',
                  strokeWidth: 4,
                  strokeLinejoin: 'round',
                }}
                className="fill-red-600 font-mono text-[10px] font-semibold"
              >
                {tr(lang, 'Seuil fuite', 'عتبة التسرب')} ({w.thresholdM3} m³)
              </text>

              {visibleSeries.map((item, idx) => {
                const slotW = plotW / Math.max(1, visibleSeries.length);
                const barW = Math.min(34, slotW * 0.62);
                const x = padL + idx * slotW + (slotW - barW) / 2;
                const y = yScale(item.consumptionM3);
                const barH = Math.max(4, padT + plotH - y);
                const isHovered = hoveredItem?.id === item.id;

                return (
                  <g
                    key={item.id}
                    onMouseEnter={() => setHoveredId(item.id)}
                    onFocus={() => setHoveredId(item.id)}
                    tabIndex={0}
                    className="cursor-pointer outline-none"
                  >
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={barH}
                      rx="4"
                      fill={item.isAnomaly ? '#DC2626' : isHovered ? '#0F766E' : '#14B8A6'}
                      opacity={isHovered ? 1 : 0.85}
                    />
                    <text
                      x={x + barW / 2}
                      y={y - 5}
                      textAnchor="middle"
                      style={{
                        paintOrder: 'stroke',
                        stroke: '#FFFFFF',
                        strokeWidth: 4,
                        strokeLinejoin: 'round',
                      }}
                      className={`font-mono text-[10px] ${
                        item.isAnomaly ? 'fill-red-700 font-bold' : 'fill-slate-700 font-medium'
                      }`}
                    >
                      {item.consumptionM3}
                    </text>
                    <text
                      x={x + barW / 2}
                      y={chartH - 12}
                      textAnchor="middle"
                      className="fill-slate-500 text-[10px]"
                    >
                      {item.monthLabel}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2 border-t border-slate-100">
          {w.isLeakDetected && onCreateLeakTicket && (
            <button
              type="button"
              onClick={onCreateLeakTicket}
              className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold transition-colors text-center"
            >
              {tr(
                lang,
                `Déclencher un ticket recherche de fuite (+${w.estimatedDriftDh.toLocaleString('fr-FR')} DH/mois)`,
                `فتح تبليغ للبحث عن تسرب الماء (+${w.estimatedDriftDh.toLocaleString('fr-FR')} درهم/شهر)`
              )}
            </button>
          )}

          {canRecordWater && (
            <form
              onSubmit={handleAddReading}
              className="grid grid-cols-2 sm:flex sm:flex-wrap items-end gap-2 w-full lg:w-auto lg:ms-auto"
            >
              <div className="min-w-0">
                <label htmlFor="srm-month" className="block text-[11px] text-slate-600 mb-1 truncate">
                  {tr(lang, 'Mois (YYYY-MM)', 'الشهر (YYYY-MM)')}
                </label>
                <input
                  id="srm-month"
                  type="text"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                  className="min-h-[40px] w-full sm:w-28 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
                />
              </div>
              <div className="min-w-0">
                <label htmlFor="srm-m3" className="block text-[11px] text-slate-600 mb-1 truncate">
                  {tr(lang, 'Volume (m³)', 'الحجم (م³)')}
                </label>
                <input
                  id="srm-m3"
                  type="number"
                  value={consumptionM3}
                  onChange={(e) => setConsumptionM3(e.target.value)}
                  className="min-h-[40px] w-full sm:w-24 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
                />
              </div>
              <div className="min-w-0">
                <label htmlFor="srm-dh" className="block text-[11px] text-slate-600 mb-1 truncate">
                  {tr(lang, 'Facture (DH)', 'الفاتورة (درهم)')}
                </label>
                <input
                  id="srm-dh"
                  type="number"
                  value={amountDh}
                  onChange={(e) => setAmountDh(e.target.value)}
                  className="min-h-[40px] w-full sm:w-24 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={savingWater}
                className="min-h-[40px] w-full sm:w-auto px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium whitespace-nowrap"
              >
                {savingWater
                  ? tr(lang, 'Enregistrement...', 'جاري الحفظ...')
                  : !isOnline
                    ? tr(lang, 'Enregistrer hors ligne', 'حفظ بدون إنترنت')
                    : tr(lang, 'Saisir relevé SRM', 'تسجيل قراءة SRM')}
              </button>
            </form>
          )}
        </div>
        {waterMsg && <p className="text-xs text-teal-800 font-medium">{waterMsg}</p>}
      </section>

      {/* 3. Santé des équipements */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
        <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
          <Wrench className="w-4 h-4 text-teal-700" />
          <span>
            {tr(lang, 'Santé des équipements & historique des coûts', 'حالة التجهيزات وسجل التكاليف')}
          </span>
        </h3>
        {/* Mobile list */}
        <div className="md:hidden divide-y divide-slate-200 border-t border-slate-200">
          {data.equipment.map((eq) => (
            <div key={eq.id} className="py-3 space-y-1.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900">{eq.name}</div>
                  <div className="text-slate-500">
                    {eq.vendorName} · {eq.floorLabel}
                  </div>
                </div>
                <div className="font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                  {eq.cumulativeCostDh.toLocaleString('fr-FR')} DH
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`font-semibold ${
                    eq.healthStatus === 'Intervention requise'
                      ? 'text-red-700'
                      : eq.healthStatus === 'À surveiller'
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                  }`}
                >
                  {renderHealthStatus(eq.healthStatus)}
                </span>
                <span className="font-mono tabular-nums text-slate-500">
                  {tr(lang, 'Échéance :', 'الموعد:')} {eq.nextDueDate}
                </span>
              </div>
            </div>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto md:max-h-[210px] overflow-y-auto">
          <table className="w-full text-start border-collapse text-sm">
            <thead className="sticky top-0 bg-white z-10">
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="py-2 pe-3 font-medium">{tr(lang, 'Équipement', 'التجهيز')}</th>
                <th className="py-2 px-3 font-medium">{tr(lang, 'Zone', 'المكان')}</th>
                <th className="py-2 px-3 font-medium">{tr(lang, 'État', 'الحالة')}</th>
                <th className="py-2 px-3 font-medium">{tr(lang, 'Prochaine échéance', 'الموعد القادم')}</th>
                <th className="py-2 ps-3 font-medium text-end">{tr(lang, 'Coût cumulé', 'التكلفة التراكمية')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.equipment.map((eq) => (
                <tr key={eq.id} className="hover:bg-slate-50/70">
                  <td className="py-2 pe-3">
                    <div className="font-medium text-slate-900">{eq.name}</div>
                    <div className="text-xs text-slate-500">
                      {eq.vendorName} · {tr(lang, 'Installé en', 'تم التركيب سنة')} {eq.installedYear}
                    </div>
                  </td>
                  <td className="py-2 px-3 text-xs text-slate-600">{eq.floorLabel}</td>
                  <td className="py-2 px-3 text-xs font-semibold">
                    <span
                      className={
                        eq.healthStatus === 'Intervention requise'
                          ? 'text-red-700'
                          : eq.healthStatus === 'À surveiller'
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                      }
                    >
                      {renderHealthStatus(eq.healthStatus)}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-xs font-mono tabular-nums text-slate-600">
                    {eq.nextDueDate}
                  </td>
                  <td className="py-2 ps-3 text-end font-mono tabular-nums font-semibold text-slate-900">
                    {eq.cumulativeCostDh.toLocaleString('fr-FR')} DH
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </motion.div>
  );
}
