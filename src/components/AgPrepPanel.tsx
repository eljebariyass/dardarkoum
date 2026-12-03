import { Check, Download, FileCheck2, Scale, Settings2 } from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import { tr } from '../i18n/translations';
import type { AgConfig, BootstrapPayload, Language } from '../types/darkoum';
import { SlideDrawer } from './SlideDrawer';

interface AgPrepPanelProps {
  data: BootstrapPayload;
  lang: Language;
  onRefresh: () => Promise<void>;
}

export function AgPrepPanel({ data, lang, onRefresh }: AgPrepPanelProps) {
  const config = data.agConfig;
  const resolutions = data.agResolutions || [];
  const isSyndic = data.currentUser.role === 'syndic';
  const myLot = data.myLot || data.lots[3] || data.lots[0];

  const [editConfig, setEditConfig] = useState<AgConfig | null>(config || null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configMsg, setConfigMsg] = useState<string | null>(null);
  const [pvDrawerOpen, setPvDrawerOpen] = useState(false);

  const [proxyType, setProxyType] = useState<'direct' | 'procuration_notariee' | 'procuration_adoul'>('direct');
  const [proxyRef, setProxyRef] = useState('');

  if (!config) {
    return null;
  }

  async function handleSaveConfig(e: FormEvent) {
    e.preventDefault();
    if (!editConfig) return;
    setSavingConfig(true);
    setConfigMsg(null);
    try {
      const res = await fetch(`/api/ag/config?buildingId=${encodeURIComponent(data.building.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editConfig),
      });
      if (res.ok) {
        setConfigMsg(
          tr(
            lang,
            'Paramètres AG enregistrés pour cet immeuble (sans modification de code).',
            'تم حفظ إعدادات الجمع العام لهذه العمارة بنجاح.'
          )
        );
        await onRefresh();
      }
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleRecordIntent(resId: string, choice: 'pour' | 'contre' | 'abstention') {
    if (!myLot) return;
    await fetch(`/api/ag/resolutions/${resId}/intent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lotId: myLot.id,
        choice,
        proxyType,
        proxyReference: proxyRef,
      }),
    });
    await onRefresh();
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="space-y-4"
    >
      {/* Legal Framework Obsidian Strip */}
      <section className="rounded-2xl overflow-hidden border border-slate-200 bg-[#0C151C] text-white p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-3xl min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-teal-300">
              <Scale className="w-4 h-4 shrink-0" />
              <span>{config.lawFramework}</span>
            </div>
            <h2 className="text-base sm:text-lg font-bold mt-1">
              {tr(
                lang,
                'Préparation de l’Assemblée Générale (sans remplacer le vote formel)',
                'تحضير الجمع العام (بدون استبدال التصويت الرسمي)'
              )}
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed mt-1">{config.juristNotice}</p>
          </div>

          <button
            type="button"
            onClick={() => setPvDrawerOpen(true)}
            className="w-full sm:w-auto min-h-[40px] px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <FileCheck2 className="w-4 h-4" />
            <span>{tr(lang, 'Dossier préparatoire AG (PDF)', 'ملف الجمع العام PDF')}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-white/10 text-xs auto-rows-fr">
          <div className="flex flex-col justify-between">
            <div className="text-slate-400">{tr(lang, 'Prochaine AG', 'الجمع العام المقبل')}</div>
            <div className="font-mono font-bold text-sm text-white mt-0.5 tabular-nums">
              {config.nextAgDate}
            </div>
          </div>
          <div className="flex flex-col justify-between">
            <div className="text-slate-400">{tr(lang, 'Quorum 1er appel', 'النصاب الأول')}</div>
            <div className="font-mono font-bold text-sm text-white mt-0.5 tabular-nums">
              {config.quorumFirstCallPct}%
            </div>
          </div>
          <div className="flex flex-col justify-between">
            <div className="text-slate-400">{tr(lang, 'Élection syndic', 'انتخاب السانديك')}</div>
            <div className="font-semibold text-sm text-teal-300 mt-0.5">
              {tr(lang, `Majorité ${config.syndicElectionMajority}`, `الأغلبية (${config.syndicElectionMajority})`)}
            </div>
          </div>
          <div className="flex flex-col justify-between">
            <div className="text-slate-400">{tr(lang, 'Procurations', 'الوكالات')}</div>
            <div className="font-semibold text-sm text-white mt-0.5">
              {config.requireNotarialProxy
                ? tr(lang, 'Notaire / Adoul (Loi 41.25)', 'توثيق رسمي / عدول (قانون 41.25)')
                : tr(lang, 'Standard', 'عادي')}
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
        {/* Resolutions & Lot-anchored Intentions */}
        <div className="md:col-span-7 lg:col-span-8 min-w-0 flex flex-col gap-3 md:max-h-[460px] md:overflow-y-auto pe-0.5">
          {myLot && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="flex-1">
                <label htmlFor="ag-proxy-type" className="block text-xs font-semibold text-slate-700 mb-1">
                  {tr(
                    lang,
                    `Mode de participation du Lot ${myLot.numero} (${myLot.tantiemes.general}/1000 tantièmes)`,
                    `طريقة مشاركة الشقة ${myLot.numero} (${myLot.tantiemes.general}/1000 جزء)`
                  )}
                </label>
                <select
                  id="ag-proxy-type"
                  value={proxyType}
                  onChange={(e) =>
                    setProxyType(e.target.value as 'direct' | 'procuration_notariee' | 'procuration_adoul')
                  }
                  className="w-full min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="direct">{tr(lang, 'Présence directe en AG', 'حضور شخصي في الجمع العام')}</option>
                  <option value="procuration_notariee">
                    {tr(lang, 'Procuration établie chez Notaire (Loi 41.25)', 'وكالة موثقة لدى موثق (قانون 41.25)')}
                  </option>
                  <option value="procuration_adoul">
                    {tr(lang, 'Procuration établie chez Adoul (Loi 41.25)', 'وكالة عدلية لدى العدول (قانون 41.25)')}
                  </option>
                </select>
              </div>
              {proxyType !== 'direct' && (
                <div className="flex-1">
                  <label htmlFor="ag-proxy-ref" className="block text-xs font-semibold text-slate-700 mb-1">
                    {tr(lang, 'Référence acte authentique', 'مرجع الوكالة الرسمية')}
                  </label>
                  <input
                    id="ag-proxy-ref"
                    type="text"
                    value={proxyRef}
                    onChange={(e) => setProxyRef(e.target.value)}
                    placeholder="Acte #2026-412"
                    className="w-full min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
              )}
            </div>
          )}

          {resolutions.map((res) => {
            const pourTantiemes = res.intents
              .filter((i) => i.choice === 'pour')
              .reduce((s, i) => s + i.tantiemesGeneral, 0);
            const contreTantiemes = res.intents
              .filter((i) => i.choice === 'contre')
              .reduce((s, i) => s + i.tantiemesGeneral, 0);
            const myIntent = myLot ? res.intents.find((i) => i.lotId === myLot.id) : undefined;

            return (
              <article key={res.id} className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-slate-500">
                      {tr(lang, 'Résolution', 'قرار رقم')} {res.order} · {tr(lang, 'Majorité', 'الأغلبية')}:{' '}
                      {res.requiredMajority} · {tr(lang, 'Clé', 'المفتاح')} {res.repartitionKey}
                    </div>
                    <h3 className="text-base font-bold text-slate-900 mt-0.5">{res.title}</h3>
                  </div>
                  {res.estimatedBudgetDh && (
                    <div className="font-mono tabular-nums text-sm font-bold text-teal-800 whitespace-nowrap shrink-0">
                      {res.estimatedBudgetDh.toLocaleString('fr-FR')} DH
                    </div>
                  )}
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">{res.description}</p>

                <div className="space-y-1.5">
                  <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-600 font-mono tabular-nums">
                    <span>{tr(lang, 'Intentions Pour', 'مع')}: {pourTantiemes} / 1000</span>
                    <span>{tr(lang, 'Contre', 'ضد')}: {contreTantiemes} / 1000</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden flex">
                    <div
                      style={{ width: `${Math.round((pourTantiemes / 1000) * 100)}%` }}
                      className="bg-teal-600 transition-all"
                    />
                    <div
                      style={{ width: `${Math.round((contreTantiemes / 1000) * 100)}%` }}
                      className="bg-red-600 transition-all"
                    />
                  </div>
                </div>

                {myLot && (
                  <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 pt-3 border-t border-slate-200">
                    <span className="text-xs text-slate-500">
                      {tr(lang, 'Intention rattachée au Lot', 'نية التصويت للشقة')}{' '}
                      <strong className="font-mono">{myLot.numero}</strong>
                    </span>
                    <div className="grid grid-cols-3 sm:flex items-center gap-2 w-full sm:w-auto">
                      {(
                        [
                          ['pour', tr(lang, 'Pour', 'مع')],
                          ['contre', tr(lang, 'Contre', 'ضد')],
                          ['abstention', tr(lang, 'Abstention', 'امتناع')],
                        ] as const
                      ).map(([choice, label]) => {
                        const active = myIntent?.choice === choice;
                        return (
                          <button
                            key={choice}
                            type="button"
                            onClick={() => void handleRecordIntent(res.id, choice)}
                            className={`min-h-[38px] px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-medium border transition-colors inline-flex items-center justify-center gap-1 whitespace-nowrap ${
                              active
                                ? 'bg-teal-700 text-white border-teal-700'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            {active && <Check className="w-3 h-3 shrink-0" />}
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>

        {/* Configurable Rules by Building */}
        <div className="md:col-span-5 lg:col-span-4 min-w-0 h-full bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
              <Settings2 className="w-4 h-4 text-teal-700" />
              <h3 className="text-sm font-bold text-slate-900">
                {tr(lang, 'Paramètres juridiques par immeuble', 'الضوابط القانونية للعمارة')}
              </h3>
            </div>

            {isSyndic && editConfig ? (
              <form onSubmit={handleSaveConfig} className="space-y-3 text-xs">
                <div>
                  <label htmlFor="cfg-maj" className="block font-semibold text-slate-700 mb-1">
                    {tr(lang, 'Majorité élection syndic', 'أغلبية انتخاب السانديك')}
                  </label>
                  <select
                    id="cfg-maj"
                    value={editConfig.syndicElectionMajority}
                    onChange={(e) =>
                      setEditConfig({
                        ...editConfig,
                        syndicElectionMajority: e.target.value as AgConfig['syndicElectionMajority'],
                      })
                    }
                    className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="simple">{tr(lang, 'Majorité simple', 'الأغلبية البسيطة')}</option>
                    <option value="absolue">{tr(lang, 'Majorité absolue (50%+1)', 'الأغلبية المطلقة (50%+1)')}</option>
                    <option value="trois_quarts">{tr(lang, 'Majorité des 3/4', 'أغلبية ثلاثة أرباع (3/4)')}</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="cfg-q1" className="block font-semibold text-slate-700 mb-1">
                      {tr(lang, 'Quorum 1er (%)', 'النصاب 1 (%)')}
                    </label>
                    <input
                      id="cfg-q1"
                      type="number"
                      value={editConfig.quorumFirstCallPct}
                      onChange={(e) =>
                        setEditConfig({ ...editConfig, quorumFirstCallPct: Number(e.target.value) })
                      }
                      className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="cfg-fdt" className="block font-semibold text-slate-700 mb-1">
                      {tr(lang, 'Fonds travaux (%)', 'صندوق الأشغال (%)')}
                    </label>
                    <input
                      id="cfg-fdt"
                      type="number"
                      value={editConfig.worksFundRatePct}
                      onChange={(e) =>
                        setEditConfig({ ...editConfig, worksFundRatePct: Number(e.target.value) })
                      }
                      className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 py-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editConfig.requireNotarialProxy}
                    onChange={(e) =>
                      setEditConfig({ ...editConfig, requireNotarialProxy: e.target.checked })
                    }
                    className="accent-teal-700"
                  />
                  <span>{tr(lang, 'Procuration notariée/adoul exigée (Loi 41.25)', 'اشتراط وكالة موثقة (قانون 41.25)')}</span>
                </label>

                <button
                  type="submit"
                  disabled={savingConfig}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#0C151C] hover:bg-slate-800 text-white font-medium"
                >
                  {savingConfig
                    ? tr(lang, 'Enregistrement...', 'جاري الحفظ...')
                    : tr(lang, 'Mettre à jour les règles AG', 'تحديث قواعد الجمع العام')}
                </button>
                {configMsg && <p className="text-teal-800 font-medium">{configMsg}</p>}
              </form>
            ) : (
              <div className="divide-y divide-slate-200 text-xs text-slate-700 flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex justify-between py-2.5 border-b border-slate-200">
                    <span className="text-slate-500">{tr(lang, 'Quorum 1er appel', 'النصاب الأول')}</span>
                    <span className="font-mono font-semibold tabular-nums">{config.quorumFirstCallPct}%</span>
                  </div>
                  <div className="flex justify-between py-2.5 border-b border-slate-200">
                    <span className="text-slate-500">{tr(lang, 'Quorum 2e appel', 'النصاب الثاني')}</span>
                    <span className="font-mono font-semibold tabular-nums">{config.quorumSecondCallPct}%</span>
                  </div>
                  <div className="flex justify-between py-2.5 border-b border-slate-200">
                    <span className="text-slate-500">{tr(lang, 'Durée mandat', 'مدة الانتداب')}</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {config.mandateDurationMonths} {tr(lang, 'mois', 'شهراً')}
                    </span>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <span className="text-slate-500">{tr(lang, 'Fonds travaux', 'صندوق الأشغال')}</span>
                    <span className="font-mono font-semibold tabular-nums">{config.worksFundRatePct}%</span>
                  </div>
                </div>
                <div className="pt-3 text-[11px] text-slate-600 flex items-start gap-2">
                  <FileCheck2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                  <span>
                    {tr(
                      lang,
                      'Règlement de copropriété authentique et procurations notariées/adoul gérés selon les paramètres de l’immeuble.',
                      'يتم تدبير نظام الملكية المشتركة والوكالات الموثقة حسب إعدادات العمارة.'
                    )}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Real Binary PDF Export Drawer */}
      <SlideDrawer
        isOpen={pvDrawerOpen}
        onClose={() => setPvDrawerOpen(false)}
        title={tr(lang, 'Dossier préparatoire AG (PDF)', 'ملف التحضير للجمع العام')}
        subtitle={`${data.building.name} · ${config.nextAgDate}`}
      >
        <div className="space-y-4 text-xs">
          <div className="pb-3 border-b border-slate-200 text-slate-600 leading-relaxed">
            {tr(
              lang,
              `Synthèse consultative des résolutions et intentions par tantièmes avant la séance formelle (${config.lawFramework}).`,
              `ملخص استشاري للقرارات ونوايا التصويت حسب الأجزاء قبل الجلسة الرسمية (${config.lawFramework}).`
            )}
          </div>

          <div className="divide-y divide-slate-200 border-b border-slate-200">
            {resolutions.map((res) => {
              const pourTantiemes = res.intents
                .filter((i) => i.choice === 'pour')
                .reduce((s, i) => s + i.tantiemesGeneral, 0);
              return (
                <div key={res.id} className="py-3 space-y-1">
                  <div className="font-semibold text-slate-900">
                    {res.order}. {res.title}
                  </div>
                  <div className="flex justify-between text-slate-600 font-mono tabular-nums">
                    <span>{tr(lang, 'Majorité', 'الأغلبية')}: {res.requiredMajority}</span>
                    <span className="text-teal-800 font-semibold">
                      {tr(lang, 'Pour', 'مع')}: {pourTantiemes}/1000
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="space-y-2">
            <a
              href={`/api/pdf/ag-dossier/${data.building.id}`}
              download={`darkoum-dossier-ag-${data.building.id}.pdf`}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#0C151C] hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>{tr(lang, 'Télécharger Dossier AG (PDF)', 'تحميل ملف الجمع العام PDF')}</span>
            </a>
            <a
              href={`/api/pdf/ag-attendance/${data.building.id}`}
              download={`darkoum-feuille-presence-ag-${data.building.id}.pdf`}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-900 text-xs font-semibold flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4 text-teal-700" />
              <span>{tr(lang, 'Télécharger Feuille de présence AG (PDF)', 'تحميل ورقة الحضور PDF')}</span>
            </a>
          </div>
        </div>
      </SlideDrawer>
    </motion.div>
  );
}
