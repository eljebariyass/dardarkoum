import { Building2, Check, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { tr } from '../i18n/translations';
import type { BuildingInfo, Language } from '../types/darkoum';
import { SlideDrawer } from './SlideDrawer';

interface ResidenceManagerDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Language;
  buildings: BuildingInfo[];
  activeBuildingId: string;
  canCreateBuilding: boolean;
  onSelectBuilding: (buildingId: string) => void;
  onCreatedBuilding: (newBuildingId: string) => Promise<void>;
}

export function ResidenceManagerDrawer({
  isOpen,
  onClose,
  lang,
  buildings,
  activeBuildingId,
  canCreateBuilding,
  onSelectBuilding,
  onCreatedBuilding,
}: ResidenceManagerDrawerProps) {
  const [wizardStep, setWizardStep] = useState<'list' | 'step1' | 'step2'>('list');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('Rabat');
  const [waterUtility, setWaterUtility] = useState('SRM Rabat-Salé-Kénitra');
  const [starterLotsCount, setStarterLotsCount] = useState('4');
  const [baseChargeDh, setBaseChargeDh] = useState('4800');
  const [owner1, setOwner1] = useState('Nabil Benjelloun');
  const [owner1Phone, setOwner1Phone] = useState('+212661445566');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleCreateResidence(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const count = Math.max(2, Math.min(12, Number(starterLotsCount) || 4));
      const baseT = Math.floor(1000 / count);
      const rem = 1000 - baseT * count;

      const lotsInput = Array.from({ length: count }).map((_, idx) => {
        const g = baseT + (idx === 0 ? rem : 0);
        return {
          numero: `A${idx + 1}`,
          etage: `${idx + 1}${idx === 0 ? 'er' : 'e'} étage`,
          floorIndex: Math.min(4, idx + 1),
          type: 'Appartement' as const,
          surfaceM2: 95,
          general: g,
          ascenseur: g,
          eau: g,
          ownerName: idx === 0 ? owner1.trim() || 'Copropriétaire 1' : `Copropriétaire A${idx + 1}`,
          ownerType: 'occupant' as const,
          ownerPhone: idx === 0 ? owner1Phone.trim() : `+21266155000${idx + 1}`,
          annualAppelChargesDh: Number(baseChargeDh) || 4800,
        };
      });

      const res = await fetch('/api/buildings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          address: address.trim(),
          city: city.trim(),
          waterUtility: waterUtility.trim(),
          lotsInput,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || tr(lang, 'Impossible de créer la résidence.', 'تعذر إنشاء الإقامة.'));
      } else {
        setWizardStep('list');
        setName('');
        setAddress('');
        await onCreatedBuilding(json.id as string);
        onClose();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <SlideDrawer
      isOpen={isOpen}
      onClose={() => {
        setWizardStep('list');
        onClose();
      }}
      title={tr(lang, 'Portefeuille & Résidences', 'الإقامات والمحفظة العقارية')}
      subtitle={tr(
        lang,
        `${buildings.length} résidence(s) configurée(s)`,
        `${buildings.length} إقامة مسجلة`
      )}
    >
      {wizardStep === 'list' && (
        <div className="space-y-4">
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
            {buildings.map((b) => {
              const active = b.id === activeBuildingId;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    onSelectBuilding(b.id);
                    onClose();
                  }}
                  className={`w-full p-3.5 text-start flex items-center justify-between gap-3 transition-colors ${
                    active ? 'bg-teal-50' : 'bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Building2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate">{b.name}</div>
                      <div className="text-xs text-slate-500 truncate">
                        {b.address} · {b.city}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                        {b.totalLots} {tr(lang, 'lots', 'شقق')} · {b.totalTantiemesGeneral}‰ · {b.waterUtility}
                      </div>
                    </div>
                  </div>
                  {active && <Check className="w-4 h-4 text-teal-700 shrink-0" />}
                </button>
              );
            })}
          </div>

          {canCreateBuilding && (
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setWizardStep('step1');
              }}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#0C151C] hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>{tr(lang, 'Configurer une nouvelle résidence', 'إضافة وإعداد إقامة جديدة')}</span>
            </button>
          )}
        </div>
      )}

      {wizardStep === 'step1' && (
        <div className="space-y-3 text-xs">
          <div className="font-bold text-sm text-slate-900">
            {tr(lang, 'Étape 1/2 — Identité de la résidence', 'الخطوة 1/2 — معلومات الإقامة')}
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {tr(lang, 'Nom de la résidence', 'اسم الإقامة')}
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Résidence Nakhil"
              className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {tr(lang, 'Adresse complète', 'العنوان الكامل')}
            </label>
            <input
              type="text"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="28 Avenue Annakhil, Hay Riad"
              className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Ville', 'المدينة')}
              </label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Régie eau (SRM/Amendis...)', 'شركة توزيع الماء')}
              </label>
              <input
                type="text"
                value={waterUtility}
                onChange={(e) => setWaterUtility(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300"
              />
            </div>
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={() => setWizardStep('list')}
              className="min-h-[40px] px-4 rounded-lg border border-slate-300 font-medium"
            >
              {tr(lang, 'Retour', 'رجوع')}
            </button>
            <button
              type="button"
              disabled={!name.trim() || !address.trim()}
              onClick={() => setWizardStep('step2')}
              className="flex-1 min-h-[40px] px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold disabled:opacity-50"
            >
              {tr(lang, 'Continuer (Lots & Tantièmes)', 'متابعة (الشقق والأجزاء)')}
            </button>
          </div>
        </div>
      )}

      {wizardStep === 'step2' && (
        <form onSubmit={handleCreateResidence} className="space-y-3 text-xs">
          <div className="font-bold text-sm text-slate-900">
            {tr(lang, 'Étape 2/2 — Lots initiaux (total 1000‰)', 'الخطوة 2/2 — الشقق الأولية (1000‰)')}
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Nombre de lots (2–12)', 'عدد الشقق (2–12)')}
              </label>
              <input
                type="number"
                min={2}
                max={12}
                value={starterLotsCount}
                onChange={(e) => setStarterLotsCount(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Appel annuel / lot (DH)', 'الواجب السنوي للشقة')}
              </label>
              <input
                type="number"
                min={1000}
                value={baseChargeDh}
                onChange={(e) => setBaseChargeDh(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 font-mono"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Copropriétaire Lot A1', 'مالك الشقة A1')}
              </label>
              <input
                type="text"
                value={owner1}
                onChange={(e) => setOwner1(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Téléphone A1', 'هاتف A1')}
              </label>
              <input
                type="tel"
                value={owner1Phone}
                onChange={(e) => setOwner1Phone(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 font-mono"
              />
            </div>
          </div>

          {errorMsg && <p className="text-red-700 font-medium">{errorMsg}</p>}

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={() => setWizardStep('step1')}
              className="min-h-[40px] px-4 rounded-lg border border-slate-300 font-medium"
            >
              {tr(lang, 'Retour', 'رجوع')}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="flex-1 min-h-[40px] px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold"
            >
              {busy
                ? tr(lang, 'Création...', 'جاري الإنشاء...')
                : tr(lang, 'Créer et ouvrir la résidence', 'إنشاء وفتح الإقامة')}
            </button>
          </div>
        </form>
      )}
    </SlideDrawer>
  );
}
