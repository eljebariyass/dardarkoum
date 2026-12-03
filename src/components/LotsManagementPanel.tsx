import { ArrowRightLeft, Building, Calculator, CheckCircle2, Edit3, Plus, Scale, Trash2, Users } from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import { calculateFundSimulation } from '../domain/coproRules';
import { tr } from '../i18n/translations';
import type { BootstrapPayload, Language, Lot, RepartitionKey } from '../types/darkoum';
import { PortalAccountsPanel } from './PortalAccountsPanel';
import { SlideDrawer } from './SlideDrawer';

interface LotsManagementPanelProps {
  data: BootstrapPayload;
  lang: Language;
  onRefresh: () => Promise<void>;
}

export function LotsManagementPanel({ data, lang, onRefresh }: LotsManagementPanelProps) {
  const isSyndic = data.currentUser.role === 'syndic';
  const lotsList: Lot[] =
    data.fullLots ||
    data.lots.map((l) => ({
      ...l,
      ownerName: '—',
      ownerType: 'occupant',
      ownerPhone: '—',
      annualAppelChargesDh: 0,
    }));

  const [lotFormOpen, setLotFormOpen] = useState(false);
  const [editingLot, setEditingLot] = useState<Lot | null>(null);
  const [mutateLot, setMutateLot] = useState<Lot | null>(null);

  // Lot CRUD state
  const [numero, setNumero] = useState('');
  const [etage, setEtage] = useState('1er étage');
  const [floorIndex, setFloorIndex] = useState('1');
  const [lotType, setLotType] = useState<'Appartement' | 'Commerce'>('Appartement');
  const [surfaceM2, setSurfaceM2] = useState('95');
  const [tGeneral, setTGeneral] = useState('80');
  const [tAscenseur, setTAscenseur] = useState('80');
  const [tEau, setTEau] = useState('80');
  const [ownerName, setOwnerName] = useState('');
  const [ownerType, setOwnerType] = useState<'occupant' | 'bailleur_mre'>('occupant');
  const [ownerPhone, setOwnerPhone] = useState('+212661');
  const [tenantName, setTenantName] = useState('');
  const [tenantPhone, setTenantPhone] = useState('');
  const [annualCharges, setAnnualCharges] = useState('4800');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Mutation form state
  const [newOwnerName, setNewOwnerName] = useState('');
  const [newOwnerPhone, setNewOwnerPhone] = useState('+212661');
  const [newOwnerType, setNewOwnerType] = useState<'occupant' | 'bailleur_mre'>('occupant');
  const [mutationDate, setMutationDate] = useState(new Date().toISOString().slice(0, 10));
  const [notaryReference, setNotaryReference] = useState('');

  // Interactive Multi-Key Tantièmes Calculator state
  const [calcKey, setCalcKey] = useState<RepartitionKey>('general');
  const [calcAmountDh, setCalcAmountDh] = useState('10000');
  const [rebalancing, setRebalancing] = useState(false);

  const sumGeneral = lotsList.reduce((s, l) => s + l.tantiemes.general, 0);
  const sumAscenseur = lotsList.reduce((s, l) => s + l.tantiemes.ascenseur, 0);
  const sumEau = lotsList.reduce((s, l) => s + l.tantiemes.eau, 0);
  const activeKeySum = calcKey === 'ascenseur' ? sumAscenseur : calcKey === 'eau' ? sumEau : sumGeneral;
  const calcPreview = calculateFundSimulation(Number(calcAmountDh || 0), lotsList, calcKey);

  async function handleAutoRebalanceTo1000() {
    if (lotsList.length === 0) return;
    setRebalancing(true);
    setErrorMsg(null);
    try {
      const currentValues = lotsList.map((l) => l.tantiemes[calcKey] || 0);
      const currentTotal = currentValues.reduce((s, v) => s + v, 0);
      const baseList =
        currentTotal > 0
          ? currentValues.map((v) => Math.floor((v * 1000) / currentTotal))
          : lotsList.map(() => Math.floor(1000 / lotsList.length));
      const diff = 1000 - baseList.reduce((s, v) => s + v, 0);
      const targetIdx = baseList.findIndex((v) => v > 0);
      const adjustIdx = targetIdx >= 0 ? targetIdx : 0;
      baseList[adjustIdx] += diff;

      const res = await fetch('/api/lots/rebalance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buildingId: data.building.id,
          key: calcKey,
          updates: lotsList.map((l, i) => ({ lotId: l.id, value: baseList[i] })),
        }),
      });
      if (res.ok) {
        await onRefresh();
      } else {
        const j = await res.json();
        setErrorMsg(j.error || tr(lang, 'Recalibrage impossible.', 'تعذر التعديل.'));
      }
    } finally {
      setRebalancing(false);
    }
  }

  function openCreateLot() {
    setEditingLot(null);
    setNumero('');
    setEtage('1er étage');
    setFloorIndex('1');
    setLotType('Appartement');
    setSurfaceM2('95');
    setTGeneral('80');
    setTAscenseur('80');
    setTEau('80');
    setOwnerName('');
    setOwnerType('occupant');
    setOwnerPhone('+212661');
    setTenantName('');
    setTenantPhone('');
    setAnnualCharges('4800');
    setErrorMsg(null);
    setLotFormOpen(true);
  }

  function openEditLot(lot: Lot) {
    setEditingLot(lot);
    setNumero(lot.numero);
    setEtage(lot.etage);
    setFloorIndex(String(lot.floorIndex));
    setLotType(lot.type);
    setSurfaceM2(String(lot.surfaceM2));
    setTGeneral(String(lot.tantiemes.general));
    setTAscenseur(String(lot.tantiemes.ascenseur));
    setTEau(String(lot.tantiemes.eau));
    setOwnerName(lot.ownerName);
    setOwnerType(lot.ownerType);
    setOwnerPhone(lot.ownerPhone);
    setTenantName(lot.tenantName || '');
    setTenantPhone(lot.tenantPhone || '');
    setAnnualCharges(String(lot.annualAppelChargesDh));
    setErrorMsg(null);
    setLotFormOpen(true);
  }

  async function handleSaveLot(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const payload = {
        buildingId: data.building.id,
        numero,
        etage,
        floorIndex: Number(floorIndex),
        type: lotType,
        surfaceM2: Number(surfaceM2),
        tantiemes: {
          general: Number(tGeneral),
          ascenseur: Number(tAscenseur),
          eau: Number(tEau),
        },
        ownerName,
        ownerType,
        ownerPhone,
        tenantName,
        tenantPhone,
        annualAppelChargesDh: Number(annualCharges),
      };
      const res = await fetch(editingLot ? `/api/lots/${editingLot.id}` : '/api/lots', {
        method: editingLot ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || tr(lang, 'Erreur lors de la sauvegarde.', 'خطأ أثناء الحفظ.'));
      } else {
        setLotFormOpen(false);
        await onRefresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteLot(lot: Lot) {
    setErrorMsg(null);
    const res = await fetch(`/api/lots/${lot.id}`, { method: 'DELETE' });
    const json = await res.json();
    if (!res.ok) {
      setErrorMsg(json.error || tr(lang, 'Suppression impossible.', 'تعذر الحذف.'));
    } else {
      await onRefresh();
    }
  }

  async function handleSubmitMutation(e: FormEvent) {
    e.preventDefault();
    if (!mutateLot) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/lots/${mutateLot.id}/mutate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          newOwnerName,
          newOwnerPhone,
          newOwnerType,
          mutationDate,
          notaryReference,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || tr(lang, 'Erreur lors de la mutation.', 'خطأ أثناء نقل الملكية.'));
      } else {
        setMutateLot(null);
        setNewOwnerName('');
        setNotaryReference('');
        await onRefresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="space-y-4"
    >
      {/* Top Tantièmes Balance Strip */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-teal-700" />
            <span>
              {tr(
                lang,
                'Gestion des Lots, Propriétaires MRE & Tantièmes',
                'تدبير الشقق، الملاك المقيمين بالخارج والأجزاء المشتركة'
              )}
            </span>
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            {tr(
              lang,
              'Contrôle des 3 clés de répartition (1000‰), contacts bailleurs/locataires et transfert de propriété (mutation).',
              'مراقبة مفاتيح التوزيع الثلاثة (1000‰)، جهات الاتصال، وسجل نقل الملكية.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-3 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono tabular-nums">
            <span className={sumGeneral === 1000 ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
              Gén: {sumGeneral}‰
            </span>
            <span className={sumAscenseur === 1000 ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
              Asc: {sumAscenseur}‰
            </span>
            <span className={sumEau === 1000 ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
              Eau: {sumEau}‰
            </span>
          </div>

          {isSyndic && (
            <button
              type="button"
              onClick={openCreateLot}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{tr(lang, 'Ajouter un lot', 'إضافة شقة/محل')}</span>
            </button>
          )}
        </div>
      </section>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
          {errorMsg}
        </div>
      )}

      {/* Interactive Tantièmes Calculator & 1000‰ Auto-Rebalance */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <Calculator className="w-4 h-4 text-teal-700 shrink-0" />
              <span>
                {tr(lang, 'Calculateur de Tantièmes Multi-Clés (Général / Ascenseur / Eau)', 'حاسبة الأجزاء المشتركة متعددة المفاتيح')}
              </span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {tr(
                lang,
                'Simulez la répartition d’une dépense ou recalibrez automatiquement une clé à 1000‰.',
                'قم بمحاكاة توزيع أي مبلغ على الشقق أو ضبط المجموع على 1000‰ تلقائياً.'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label={tr(lang, 'Clé calculée', 'مفتاح الحساب')}
              value={calcKey}
              onChange={(e) => setCalcKey(e.target.value as RepartitionKey)}
              className="min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-300 bg-white font-semibold"
            >
              <option value="general">{tr(lang, 'Clé générale', 'المفتاح العام')}</option>
              <option value="ascenseur">{tr(lang, 'Clé ascenseur', 'مفتاح المصعد')}</option>
              <option value="eau">{tr(lang, 'Clé eau SRM', 'مفتاح الماء')}</option>
            </select>
            <input
              aria-label={tr(lang, 'Montant à répartir (DH)', 'المبلغ المراد توزيعه')}
              type="number"
              min={100}
              step={500}
              value={calcAmountDh}
              onChange={(e) => setCalcAmountDh(e.target.value)}
              className="w-32 min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-300 font-mono tabular-nums"
            />
            {isSyndic && activeKeySum !== 1000 && (
              <button
                type="button"
                disabled={rebalancing}
                onClick={() => void handleAutoRebalanceTo1000()}
                className="min-h-[36px] px-3 py-1 rounded-lg bg-[#0C151C] hover:bg-slate-800 text-white font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Scale className="w-3.5 h-3.5" />
                <span>
                  {rebalancing
                    ? tr(lang, 'Recalibrage...', 'جاري الضبط...')
                    : tr(lang, `Normaliser à 1000‰ (${activeKeySum}‰)`, `ضبط إلى 1000‰ (${activeKeySum}‰)`)}
                </span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
          {calcPreview.map((row) => (
            <div key={row.lotId} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="flex items-center justify-between font-mono">
                <strong className="text-slate-900">{row.numero}</strong>
                <span className="text-slate-500">{row.tantiemes}‰</span>
              </div>
              <div className="font-mono tabular-nums font-bold text-teal-800 text-sm mt-1">
                {row.annualShareDh.toLocaleString('fr-FR')} DH
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                {row.quarterlyShareDh.toLocaleString('fr-FR')} DH / trim.
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Lots List / Table */}
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        {/* Mobile cards */}
        <div className="md:hidden divide-y divide-slate-200">
          {lotsList.map((lot) => (
            <div key={lot.id} className="p-4 space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900">
                    <span className="font-mono">{lot.numero}</span> · {lot.etage} ({lot.surfaceM2} m²)
                  </div>
                  <div className="text-slate-700 mt-0.5">
                    {lot.ownerName}{' '}
                    <span className="text-slate-500 font-mono">({lot.ownerPhone})</span>
                  </div>
                  {lot.tenantName && (
                    <div className="text-slate-500">
                      {tr(lang, 'Locataire', 'المكتري')}: {lot.tenantName} ({lot.tenantPhone})
                    </div>
                  )}
                </div>
                <div className="text-end font-mono tabular-nums text-teal-800 font-semibold">
                  {lot.tantiemes.general}‰
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="font-mono text-slate-500">
                  Asc {lot.tantiemes.ascenseur}‰ · Eau {lot.tantiemes.eau}‰
                </span>
                {isSyndic && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditLot(lot)}
                      className="min-h-[32px] px-2.5 py-1 rounded border border-slate-300 text-slate-800 font-medium"
                    >
                      {tr(lang, 'Modifier', 'تعديل')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMutateLot(lot);
                        setNewOwnerName('');
                        setErrorMsg(null);
                      }}
                      className="min-h-[32px] px-2.5 py-1 rounded border border-teal-700 text-teal-800 font-medium"
                    >
                      {tr(lang, 'Mutation', 'نقل الملكية')}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Desktop table */}
        <div className="hidden md:block overflow-x-auto max-h-[380px] overflow-y-auto">
          <table className="w-full text-start border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-50 z-10 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4 font-semibold">{tr(lang, 'Lot', 'الشقة')}</th>
                <th className="py-2.5 px-3 font-semibold">{tr(lang, 'Copropriétaire & MRE', 'المالك')}</th>
                <th className="py-2.5 px-3 font-semibold">{tr(lang, 'Locataire', 'المكتري')}</th>
                <th className="py-2.5 px-3 font-semibold text-end">{tr(lang, 'Gén / Asc / Eau', 'الأجزاء')}</th>
                <th className="py-2.5 px-3 font-semibold text-end">{tr(lang, 'Appel annuel', 'الواجب السنوي')}</th>
                {isSyndic && (
                  <th className="py-2.5 px-4 font-semibold text-end">{tr(lang, 'Actions', 'إجراءات')}</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lotsList.map((lot) => (
                <tr key={lot.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <div className="font-mono font-bold text-slate-900">{lot.numero}</div>
                    <div className="text-[11px] text-slate-500">
                      {lot.etage} · {lot.surfaceM2} m²
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-slate-900">
                      {lot.ownerName}
                      {lot.ownerType === 'bailleur_mre' && (
                        <span className="text-[11px] font-mono text-teal-800"> · MRE / Bailleur</span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">{lot.ownerPhone}</div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">
                    {lot.tenantName ? (
                      <>
                        <div>{lot.tenantName}</div>
                        <div className="text-[11px] font-mono text-slate-400">{lot.tenantPhone}</div>
                      </>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-end font-mono tabular-nums text-slate-700 whitespace-nowrap">
                    {lot.tantiemes.general} / {lot.tantiemes.ascenseur} / {lot.tantiemes.eau}
                  </td>
                  <td className="py-2.5 px-3 text-end font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                    {lot.annualAppelChargesDh.toLocaleString('fr-FR')} DH
                  </td>
                  {isSyndic && (
                    <td className="py-2.5 px-4 text-end whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditLot(lot)}
                          title={tr(lang, 'Modifier', 'تعديل')}
                          className="min-h-[30px] px-2 py-1 rounded border border-slate-300 hover:bg-slate-100 text-slate-700 inline-flex items-center gap-1"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMutateLot(lot);
                            setNewOwnerName('');
                            setErrorMsg(null);
                          }}
                          className="min-h-[30px] px-2.5 py-1 rounded border border-teal-700 text-teal-800 hover:bg-teal-50 font-medium inline-flex items-center gap-1"
                        >
                          <ArrowRightLeft className="w-3 h-3" />
                          <span>{tr(lang, 'Mutation', 'نقل ملكية')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteLot(lot)}
                          title={tr(lang, 'Supprimer', 'حذف')}
                          className="min-h-[30px] px-2 py-1 rounded border border-slate-200 hover:border-red-300 hover:text-red-700 text-slate-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Ownership Mutations History */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Building className="w-4 h-4 text-teal-700" />
          <span>
            {tr(
              lang,
              `Historique des mutations de propriété (${(data.lotMutations || []).length})`,
              `سجل نقل الملكية (${(data.lotMutations || []).length})`
            )}
          </span>
        </h3>
        {(data.lotMutations || []).length === 0 ? (
          <p className="text-xs text-slate-500">
            {tr(lang, 'Aucune mutation enregistrée sur cet immeuble.', 'لم يتم تسجيل أي نقل ملكية بعد.')}
          </p>
        ) : (
          <div className="divide-y divide-slate-200 text-xs">
            {(data.lotMutations || []).map((m) => (
              <div key={m.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="font-mono font-bold text-slate-900">{m.lotNumero}</span> ·{' '}
                  <span className="text-slate-600 line-through">{m.previousOwnerName}</span> →{' '}
                  <strong className="text-teal-800">{m.newOwnerName}</strong>
                  {m.notaryReference && (
                    <span className="text-slate-500"> · {m.notaryReference}</span>
                  )}
                </div>
                <div className="font-mono text-slate-500 shrink-0">{m.mutationDate}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Add / Edit Lot SlideDrawer */}
      <SlideDrawer
        isOpen={lotFormOpen}
        onClose={() => setLotFormOpen(false)}
        title={
          editingLot
            ? tr(lang, `Modifier le lot ${editingLot.numero}`, `تعديل الشقة ${editingLot.numero}`)
            : tr(lang, 'Ajouter un nouveau lot', 'إضافة شقة أو محل جديد')
        }
        subtitle={data.building.name}
      >
        <form onSubmit={handleSaveLot} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Numéro du lot', 'رقم الشقة')}
              </label>
              <input
                type="text"
                required
                value={numero}
                onChange={(e) => setNumero(e.target.value)}
                placeholder="A11"
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Type', 'النوع')}
              </label>
              <select
                value={lotType}
                onChange={(e) => setLotType(e.target.value as 'Appartement' | 'Commerce')}
                className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white"
              >
                <option value="Appartement">{tr(lang, 'Appartement', 'شقة سكنية')}</option>
                <option value="Commerce">{tr(lang, 'Commerce', 'محل تجاري')}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Étage', 'الطابق')}
              </label>
              <input
                type="text"
                value={etage}
                onChange={(e) => setEtage(e.target.value)}
                className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Niveau (0..5)', 'رقم الطابق')}
              </label>
              <input
                type="number"
                min={0}
                max={10}
                value={floorIndex}
                onChange={(e) => setFloorIndex(e.target.value)}
                className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-300 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Surface (m²)', 'المساحة (م²)')}
              </label>
              <input
                type="number"
                min={10}
                value={surfaceM2}
                onChange={(e) => setSurfaceM2(e.target.value)}
                className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-300 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Général ‰</label>
              <input
                type="number"
                value={tGeneral}
                onChange={(e) => setTGeneral(e.target.value)}
                className="w-full min-h-[36px] px-2 rounded border border-slate-300 font-mono bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Ascenseur ‰</label>
              <input
                type="number"
                value={tAscenseur}
                onChange={(e) => setTAscenseur(e.target.value)}
                className="w-full min-h-[36px] px-2 rounded border border-slate-300 font-mono bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Eau SRM ‰</label>
              <input
                type="number"
                value={tEau}
                onChange={(e) => setTEau(e.target.value)}
                className="w-full min-h-[36px] px-2 rounded border border-slate-300 font-mono bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Nom propriétaire', 'اسم المالك')}
              </label>
              <input
                type="text"
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Statut propriétaire', 'صفة المالك')}
              </label>
              <select
                value={ownerType}
                onChange={(e) => setOwnerType(e.target.value as 'occupant' | 'bailleur_mre')}
                className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-300 bg-white"
              >
                <option value="occupant">{tr(lang, 'Occupant', 'قاطن')}</option>
                <option value="bailleur_mre">{tr(lang, 'Bailleur / MRE', 'مؤجر / مقيم بالخارج')}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Tél. propriétaire', 'هاتف المالك')}
              </label>
              <input
                type="tel"
                value={ownerPhone}
                onChange={(e) => setOwnerPhone(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-lg border border-slate-300 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Appel annuel (DH)', 'الواجب السنوي (درهم)')}
              </label>
              <input
                type="number"
                value={annualCharges}
                onChange={(e) => setAnnualCharges(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-lg border border-slate-300 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Locataire (optionnel)', 'المكتري (اختياري)')}
              </label>
              <input
                type="text"
                value={tenantName}
                onChange={(e) => setTenantName(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Tél. locataire', 'هاتف المكتري')}
              </label>
              <input
                type="tel"
                value={tenantPhone}
                onChange={(e) => setTenantPhone(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-lg border border-slate-300 font-mono"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[42px] px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold"
          >
            {busy ? tr(lang, 'Enregistrement...', 'جاري الحفظ...') : tr(lang, 'Enregistrer le lot', 'حفظ بيانات الشقة')}
          </button>
        </form>
      </SlideDrawer>

      {/* Ownership Mutation SlideDrawer */}
      <SlideDrawer
        isOpen={Boolean(mutateLot)}
        onClose={() => setMutateLot(null)}
        title={
          mutateLot
            ? tr(lang, `Mutation de propriété · Lot ${mutateLot.numero}`, `نقل ملكية الشقة ${mutateLot.numero}`)
            : ''
        }
        subtitle={
          mutateLot
            ? tr(
                lang,
                `Ancien propriétaire : ${mutateLot.ownerName}`,
                `المالك السابق: ${mutateLot.ownerName}`
              )
            : undefined
        }
      >
        {mutateLot && (
          <form onSubmit={handleSubmitMutation} className="space-y-3 text-xs">
            <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-teal-700" />
              <span>
                {tr(
                  lang,
                  'Conformément à la Loi 18-00, le solde et les appels de fonds restent attachés au lot.',
                  'طبقاً لقانون 18-00، يظل الرصيد والمساهمات مرتبطين بالشقة.'
                )}
              </span>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Nouveau copropriétaire', 'اسم المالك الجديد')}
              </label>
              <input
                type="text"
                required
                value={newOwnerName}
                onChange={(e) => setNewOwnerName(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {tr(lang, 'Téléphone', 'رقم الهاتف')}
                </label>
                <input
                  type="tel"
                  required
                  value={newOwnerPhone}
                  onChange={(e) => setNewOwnerPhone(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {tr(lang, 'Statut', 'الصفة')}
                </label>
                <select
                  value={newOwnerType}
                  onChange={(e) => setNewOwnerType(e.target.value as 'occupant' | 'bailleur_mre')}
                  className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white"
                >
                  <option value="occupant">{tr(lang, 'Occupant', 'قاطن')}</option>
                  <option value="bailleur_mre">{tr(lang, 'Bailleur / MRE', 'مؤجر / مقيم بالخارج')}</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {tr(lang, 'Date d’effet', 'تاريخ النقل')}
                </label>
                <input
                  type="date"
                  value={mutationDate}
                  onChange={(e) => setMutationDate(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {tr(lang, 'Réf. Notaire / Adoul', 'مرجع الموثق / العدول')}
                </label>
                <input
                  type="text"
                  value={notaryReference}
                  onChange={(e) => setNotaryReference(e.target.value)}
                  placeholder="Acte #2026-..."
                  className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[42px] px-4 py-2 rounded-lg bg-[#0C151C] hover:bg-slate-800 text-white font-semibold"
            >
              {busy
                ? tr(lang, 'Transfert en cours...', 'جاري التسجيل...')
                : tr(lang, 'Enregistrer la mutation', 'تأكيد نقل الملكية')}
            </button>
          </form>
        )}
      </SlideDrawer>

      {isSyndic && (
        <PortalAccountsPanel
          lang={lang}
          actorRole={data.currentUser.role}
          buildings={data.buildings}
          activeBuildingId={data.building.id}
          lots={lotsList}
        />
      )}
    </motion.div>
  );
}
