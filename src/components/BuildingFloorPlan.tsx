import { AlertTriangle, ArrowRight, Building2, CheckCircle2, Wrench } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { tr } from '../i18n/translations';
import type { BootstrapPayload, Language } from '../types/darkoum';

interface BuildingFloorPlanProps {
  data: BootstrapPayload;
  lang: Language;
  onQuickReportAtLocation: (locationLabel: string, floorIndex: number, lotId?: string) => void;
}

interface FloorDef {
  floorIndex: number;
  code: string;
  labelFr: string;
  labelAr: string;
  commonZoneFr: string;
  commonZoneAr: string;
}

const DEFAULT_FLOORS: FloorDef[] = [
  {
    floorIndex: 4,
    code: 'R+4/5',
    labelFr: '4e & 5e étages · Terrasse',
    labelAr: 'الطابق الرابع والخامس · السطح',
    commonZoneFr: 'Terrasse commune & Étanchéité',
    commonZoneAr: 'السطح المشترك والعزل المائي',
  },
  {
    floorIndex: 3,
    code: 'R+3',
    labelFr: '3e étage',
    labelAr: 'الطابق الثالث',
    commonZoneFr: 'Palier 3e étage & Colonne montante',
    commonZoneAr: 'بهو الطابق الثالث والقناة الصاعدة',
  },
  {
    floorIndex: 2,
    code: 'R+2',
    labelFr: '2e étage',
    labelAr: 'الطابق الثاني',
    commonZoneFr: 'Palier 2e étage & Gaine eau',
    commonZoneAr: 'بهو الطابق الثاني وقناة الماء',
  },
  {
    floorIndex: 1,
    code: 'R+1',
    labelFr: '1er étage',
    labelAr: 'الطابق الأول',
    commonZoneFr: 'Palier 1er étage & Minuterie',
    commonZoneAr: 'بهو الطابق الأول والإنارة',
  },
  {
    floorIndex: 0,
    code: 'RDC',
    labelFr: 'RDC · Hall & Commerces',
    labelAr: 'الطابق الأرضي · البهو والمحلات',
    commonZoneFr: 'Hall RDC, Ascenseur & Sous-sol SRM',
    commonZoneAr: 'مدخل العمارة، المصعد والقبو',
  },
];

export function BuildingFloorPlan({
  data,
  lang,
  onQuickReportAtLocation,
}: BuildingFloorPlanProps) {
  const floors = useMemo(() => {
    const map = new Map<number, FloorDef>();
    const hasLotFloor = new Set(data.lots.map((l) => l.floorIndex));
    for (const def of DEFAULT_FLOORS) {
      if (data.building.id === 'res-yasmin' || hasLotFloor.has(def.floorIndex)) {
        map.set(def.floorIndex, def);
      }
    }
    for (const lot of data.lots) {
      if (!map.has(lot.floorIndex)) {
        map.set(lot.floorIndex, {
          floorIndex: lot.floorIndex,
          code: lot.floorIndex === 0 ? 'RDC' : `R+${lot.floorIndex}`,
          labelFr: lot.etage || `Niveau R+${lot.floorIndex}`,
          labelAr: lot.etage || `الطابق ${lot.floorIndex}`,
          commonZoneFr: `Palier ${lot.etage}`,
          commonZoneAr: `بهو ${lot.etage}`,
        });
      }
    }
    return [...map.values()].sort((a, b) => b.floorIndex - a.floorIndex);
  }, [data.lots, data.building.id]);

  const [selectedFloor, setSelectedFloor] = useState<number>(
    data.myLot?.floorIndex ?? floors[0]?.floorIndex ?? 0
  );
  const [selectedLotId, setSelectedLotId] = useState<string | null>(data.myLot?.id || null);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
    if (data.myLot) {
      setSelectedFloor(data.myLot.floorIndex);
      setSelectedLotId(data.myLot.id);
    } else if (data.lots[0]) {
      setSelectedFloor(data.lots[0].floorIndex);
      setSelectedLotId(data.lots[0].id);
    }
  }, [data.myLot, data.building.id, data.lots]);

  const floorLots = data.lots.filter((l) => l.floorIndex === selectedFloor);
  const floorTickets = data.tickets.filter((t) => t.floorIndex === selectedFloor);
  const activeTicketsCount = data.tickets.filter((t) => t.status !== 'termine').length;
  const selectedLot = data.lots.find((l) => l.id === selectedLotId);
  const floorMeta = floors.find((f) => f.floorIndex === selectedFloor) || floors[0] || DEFAULT_FLOORS[0];

  const floorLabel = lang === 'ar' ? floorMeta.labelAr : floorMeta.labelFr;
  const commonZone = lang === 'ar' ? floorMeta.commonZoneAr : floorMeta.commonZoneFr;

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="space-y-4"
    >
      {/* Architectural Obsidian + Photo Hero Strip */}
      <div className="grid grid-cols-1 md:grid-cols-12 rounded-2xl overflow-hidden border border-slate-200 bg-[#0C151C] text-white items-stretch">
        <div className="md:col-span-7 relative min-h-[168px] max-h-[195px] md:max-h-none md:h-full bg-slate-900">
          {!imgError ? (
            <img
              src={data.building.imageUrl}
              alt={data.building.name}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover min-h-[168px] max-h-[195px] md:max-h-none md:absolute md:inset-0 opacity-90"
            />
          ) : (
            <div className="w-full h-full min-h-[168px] flex flex-col items-center justify-center bg-slate-900 text-slate-300 p-4">
              <Building2 className="w-9 h-9 mb-1.5 text-teal-400" />
              <span className="font-semibold">{data.building.name}</span>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0C151C] via-[#0C151C]/45 to-transparent" />
          <div className="absolute bottom-0 inset-x-0 p-4">
            <div className="text-xs font-medium text-teal-300">
              {data.building.address} · {data.building.city}
            </div>
            <h2 className="text-lg sm:text-xl font-bold mt-0.5 text-balance">
              {data.building.name}
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              {data.building.totalLots} {tr(lang, 'lots', 'شقق/محلات')} ·{' '}
              {data.building.totalTantiemesGeneral} {tr(lang, 'tantièmes', 'سهم مشترك')} ·{' '}
              {data.building.waterUtility}
            </p>
          </div>
        </div>

        <div className="md:col-span-5 p-4 flex flex-col justify-between bg-[#0C151C] border-t md:border-t-0 md:border-s border-white/10">
          <div>
            <div className="text-xs text-slate-400">
              {tr(lang, 'Navigation commune par coupe', 'الملاحة المشتركة حسب الطوابق')}
            </div>
            <p className="text-xs text-slate-200 mt-1 leading-relaxed">
              {tr(
                lang,
                'Touchez un niveau ou un lot sur la coupe architecturale pour inspecter ses clés de répartition et ses tickets actifs.',
                'اضغط على أي طابق أو شقة للاطلاع على مفاتيح التوزيع والتبليغات الجارية.'
              )}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 py-2.5 my-2 border-y border-white/10">
            <div>
              <div className="text-[11px] text-slate-400">
                {tr(lang, 'Tickets ouverts', 'التبليغات المفتوحة')}
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-white">
                {activeTicketsCount}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">
                {tr(lang, 'Indice transparence', 'مؤشر الشفافية')}
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-teal-400">
                {data.transparencyBulletin.overallScorePct}%
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              onQuickReportAtLocation(
                selectedLot ? `Lot ${selectedLot.numero} (${selectedLot.etage})` : commonZone,
                selectedFloor,
                selectedLot?.id
              )
            }
            className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <span>
              {selectedLot
                ? tr(lang, `Signaler au Lot ${selectedLot.numero}`, `التبليغ في الشقة ${selectedLot.numero}`)
                : `${tr(lang, 'Signaler', 'تبليغ')} · ${floorMeta.code}`}
            </span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </div>

      {/* Architectural Cross-Section Blueprint + Clean Inspector */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
        <div className="md:col-span-7 min-w-0 bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
            <h3 className="text-base font-bold text-slate-900">
              {tr(lang, 'Coupe de l’immeuble par niveau', 'مقطع العمارة حسب الطابق')}
            </h3>
            <span className="text-xs text-slate-500 whitespace-nowrap">
              {tr(lang, 'Sélectionnez un lot', 'اختر شقة')}
            </span>
          </div>

          <div className="divide-y divide-slate-200 flex-1 flex flex-col justify-between">
            {floors.map((floor) => {
              const lotsOnFloor = data.lots.filter((l) => l.floorIndex === floor.floorIndex);
              const openOnFloor = data.tickets.filter(
                (t) => t.floorIndex === floor.floorIndex && t.status !== 'termine'
              );
              const isSelected = selectedFloor === floor.floorIndex;

              return (
                <div
                  key={floor.floorIndex}
                  className={`p-2.5 sm:p-3 transition-colors ${
                    isSelected ? 'bg-teal-50/45' : 'bg-white hover:bg-slate-50/60'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFloor(floor.floorIndex);
                        setSelectedLotId(null);
                      }}
                      className="text-start flex items-center gap-2.5 group min-w-0"
                    >
                      <span className="font-mono text-xs font-semibold text-slate-500 w-11 shrink-0">
                        {floor.code}
                      </span>
                      <span className="text-sm font-semibold text-slate-900 group-hover:text-teal-800">
                        {lang === 'ar' ? floor.labelAr : floor.labelFr}
                      </span>
                    </button>

                    <div className="text-xs">
                      {openOnFloor.length > 0 ? (
                        <span className="text-amber-700 font-medium inline-flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>
                            {openOnFloor.length}{' '}
                            {tr(lang, `ticket${openOnFloor.length > 1 ? 's' : ''}`, 'تبليغ')}
                          </span>
                        </span>
                      ) : (
                        <span className="text-emerald-700 inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{tr(lang, 'RAS', 'سليم')}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 ps-0 sm:ps-13 auto-rows-fr">
                    {lotsOnFloor.map((lot) => {
                      const lotTickets = data.tickets.filter(
                        (t) => t.lotId === lot.id && t.status !== 'termine'
                      );
                      const isLotSelected = selectedLotId === lot.id;
                      const isMine = data.myLot?.id === lot.id;
                      return (
                        <button
                          key={lot.id}
                          type="button"
                          onClick={() => {
                            setSelectedFloor(floor.floorIndex);
                            setSelectedLotId(lot.id);
                          }}
                          className={`h-full min-h-[44px] min-w-0 px-2.5 py-1.5 rounded-lg text-start flex flex-col justify-between transition-all ${
                            isLotSelected
                              ? 'bg-[#0C151C] text-white'
                              : isMine
                                ? 'bg-teal-50 border border-teal-600/40 text-slate-900 hover:bg-teal-100/70'
                                : 'bg-slate-100/80 hover:bg-slate-200/70 text-slate-800'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono font-bold text-xs">{lot.numero}</span>
                            <span
                              className={`text-[11px] font-mono tabular-nums ${
                                isLotSelected ? 'text-teal-300' : 'text-slate-500'
                              }`}
                            >
                              {lot.tantiemes.general}‰
                            </span>
                          </div>
                          <div
                            className={`text-[11px] truncate mt-0.5 ${
                              isLotSelected ? 'text-slate-300' : 'text-slate-500'
                            }`}
                          >
                            {lot.type === 'Commerce'
                              ? tr(lang, 'Commerce · Asc 0', 'محل تجاري · 0 مصعد')
                              : `${lot.surfaceM2} m²`}
                            {isMine ? tr(lang, ' · Mon lot', ' · شقتي') : ''}
                            {lotTickets.length > 0 ? ` · ${lotTickets.length} act.` : ''}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Floor & Lot Inspector */}
        <div className="md:col-span-5 min-w-0 h-full bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="border-b border-slate-200 pb-3">
              <div className="text-xs text-slate-500">
                {selectedLot
                  ? `${tr(lang, 'Lot sélectionné', 'الشقة المختارة')} · ${selectedLot.etage}`
                  : `${tr(lang, 'Niveau', 'الطابق')} ${floorMeta.code}`}
              </div>
              <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                {selectedLot
                  ? `${tr(lang, 'Lot', 'الشقة')} ${selectedLot.numero} — ${
                      selectedLot.type === 'Commerce'
                        ? tr(lang, 'Commerce', 'محل تجاري')
                        : tr(lang, 'Appartement', 'شقة سكنية')
                    }`
                  : floorLabel}
              </h3>
            </div>

            {selectedLot ? (
              <div className="space-y-3 text-sm">
                <div className="grid grid-cols-3 divide-x rtl:divide-x-reverse divide-slate-200 py-2 border-y border-slate-200">
                  <div className="pe-2 sm:pe-3 min-w-0">
                    <div className="text-[11px] text-slate-500 truncate">
                      {tr(lang, 'Clé générale', 'المفتاح العام')}
                    </div>
                    <div className="text-xs sm:text-sm font-mono font-bold tabular-nums text-slate-900 mt-0.5 whitespace-nowrap">
                      {selectedLot.tantiemes.general}/1000
                    </div>
                  </div>
                  <div className="px-2 sm:px-3 min-w-0">
                    <div className="text-[11px] text-slate-500 truncate">
                      {tr(lang, 'Clé ascenseur', 'مفتاح المصعد')}
                    </div>
                    <div className="text-xs sm:text-sm font-mono font-bold tabular-nums text-slate-900 mt-0.5 whitespace-nowrap">
                      {selectedLot.tantiemes.ascenseur}/1000
                    </div>
                  </div>
                  <div className="ps-2 sm:ps-3 min-w-0">
                    <div className="text-[11px] text-slate-500 truncate">
                      {tr(lang, 'Clé eau SRM', 'مفتاح الماء')}
                    </div>
                    <div className="text-xs sm:text-sm font-mono font-bold tabular-nums text-slate-900 mt-0.5 whitespace-nowrap">
                      {selectedLot.tantiemes.eau}/1000
                    </div>
                  </div>
                </div>
                {selectedLot.tantiemes.ascenseur === 0 && (
                  <p className="text-xs text-teal-900 bg-teal-50/70 rounded-lg p-3">
                    {tr(
                      lang,
                      'Lot en rez-de-chaussée : exempté des charges d’ascenseur (0/1000).',
                      'محل بالطابق الأرضي: معفى من مصاريف المصعد (0/1000).'
                    )}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-600">
                {floorLots.length} {tr(lang, 'lots à ce niveau', 'وحدات بهذا الطابق')} ·{' '}
                {tr(lang, 'Zone commune :', 'الفضاء المشترك:')} {commonZone}.
              </p>
            )}

            <div>
              <h4 className="text-xs font-semibold text-slate-700 mb-2 flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5 text-slate-500" />
                <span>
                  {tr(lang, 'Tickets sur ce niveau', 'التبليغات بهذا الطابق')} ({floorTickets.length})
                </span>
              </h4>
              {floorTickets.length === 0 ? (
                <p className="text-xs text-slate-500 py-3 border-t border-slate-100">
                  {tr(
                    lang,
                    'Aucun incident actif ou archivé sur ce niveau.',
                    'لا يوجد أي عطب نشط أو مؤرشف في هذا الطابق.'
                  )}
                </p>
              ) : (
                <div className="divide-y divide-slate-100 border-t border-slate-100 max-h-[240px] overflow-y-auto">
                  {floorTickets.map((t) => (
                    <div key={t.id} className="py-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-1.5 font-medium text-slate-900">
                        <span>
                          <span className="font-mono">{t.reference}</span> · {t.category}
                        </span>
                        <span className="text-teal-800 font-medium">{t.promisedDateLabel}</span>
                      </div>
                      <p className="text-slate-600 mt-0.5 line-clamp-2">{t.description}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              onQuickReportAtLocation(
                selectedLot ? `Lot ${selectedLot.numero} (${selectedLot.etage})` : commonZone,
                selectedFloor,
                selectedLot?.id
              )
            }
            className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium transition-colors shrink-0"
          >
            {tr(lang, 'Signaler un problème ici', 'التبليغ عن مشكل هنا')}
          </button>
        </div>
      </div>
    </motion.div>
  );
}
