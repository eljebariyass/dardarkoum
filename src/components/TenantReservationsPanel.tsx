import { CalendarDays, CheckCircle2 } from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import { tr } from '../i18n/translations';
import type { BootstrapPayload, Language } from '../types/darkoum';

interface TenantReservationsPanelProps {
  data: BootstrapPayload;
  lang: Language;
  onRefresh: () => Promise<void>;
}

export function TenantReservationsPanel({
  data,
  lang,
  onRefresh,
}: TenantReservationsPanelProps) {
  const [spaceName, setSpaceName] = useState('Terrasse commune (séchoir / événement)');
  const [date, setDate] = useState('2026-12-05');
  const [slot, setSlot] = useState('14h00 - 18h00');
  const [busy, setBusy] = useState(false);
  const [confirmedMsg, setConfirmedMsg] = useState<string | null>(null);

  async function handleReserve(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setConfirmedMsg(null);
    try {
      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buildingId: data.building.id,
          spaceName,
          lotId: data.myLot?.id || data.lots[0]?.id || 'lot-a4',
          date,
          slot,
        }),
      });
      if (res.ok) {
        setConfirmedMsg(
          tr(
            lang,
            `Réservation confirmée pour le ${date} (${slot}).`,
            `تم تأكيد الحجز ليوم ${date} (${slot}).`
          )
        );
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
      className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-5 lg:gap-6 items-stretch"
    >
      <form
        onSubmit={handleReserve}
        className="md:col-span-5 min-w-0 h-full bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 lg:p-6 flex flex-col justify-between gap-4"
      >
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-teal-700 shrink-0" />
              <span>{tr(lang, 'Réserver un espace ou créneau commun', 'حجز المرافق المشتركة')}</span>
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              {tr(
                lang,
                'Accès résident : réservez la terrasse, le monte-charge déménagement ou le local vélos sans solliciter le syndic par téléphone.',
                'خدمة للسكان: احجز السطح المشترك، مصعد الأثاث أو مرآب الدراجات مباشرة دون الاتصال بالسانديك.'
              )}
            </p>
          </div>

          <div>
            <label htmlFor="rsv-space" className="block text-xs font-semibold text-slate-700 mb-1">
              {tr(lang, 'Espace / équipement', 'المرفق المشترك')}
            </label>
            <select
              id="rsv-space"
              value={spaceName}
              onChange={(e) => setSpaceName(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="Terrasse commune (séchoir / événement)">
                {tr(lang, 'Terrasse commune (séchoir / événement)', 'السطح المشترك (نشر الغسيل / مناسبة)')}
              </option>
              <option value="Créneau déménagement & protection ascenseur">
                {tr(lang, 'Créneau déménagement & protection ascenseur', 'موعد نقل الأثاث وحماية المصعد')}
              </option>
              <option value="Local vélos / poussettes RDC">
                {tr(lang, 'Local vélos / poussettes RDC', 'مستودع الدراجات بالطابق الأرضي')}
              </option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="rsv-date" className="block text-xs font-semibold text-slate-700 mb-1">
                {tr(lang, 'Date souhaitée', 'التاريخ المطلوب')}
              </label>
              <input
                id="rsv-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm"
              />
            </div>
            <div>
              <label htmlFor="rsv-slot" className="block text-xs font-semibold text-slate-700 mb-1">
                {tr(lang, 'Créneau', 'الفترة الزمنية')}
              </label>
              <select
                id="rsv-slot"
                value={slot}
                onChange={(e) => setSlot(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="09h00 - 13h00">09h00 - 13h00</option>
                <option value="14h00 - 18h00">14h00 - 18h00</option>
                <option value="18h30 - 21h30">18h30 - 21h30</option>
              </select>
            </div>
          </div>
        </div>

        <div className="space-y-2 shrink-0">
          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors"
          >
            {busy ? tr(lang, 'Enregistrement...', 'جاري الحفظ...') : tr(lang, 'Confirmer la réservation', 'تأكيد الحجز')}
          </button>

          {confirmedMsg && (
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{confirmedMsg}</span>
            </div>
          )}
        </div>
      </form>

      <div className="md:col-span-7 min-w-0 h-full bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 lg:p-6 flex flex-col space-y-3">
        <h3 className="text-base font-bold text-slate-900 border-b border-slate-200 pb-3 shrink-0">
          {tr(lang, `Réservations enregistrées (${data.reservations.length})`, `الحجوزات المسجلة (${data.reservations.length})`)}
        </h3>
        <div className="divide-y divide-slate-200 flex-1 overflow-y-auto md:max-h-[380px]">
          {data.reservations.map((r) => (
            <div key={r.id} className="py-3 flex items-center justify-between gap-2 text-sm">
              <div className="min-w-0">
                <div className="font-semibold text-slate-900">{r.spaceName}</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {r.residentName} · <span className="font-mono tabular-nums">{r.date}</span> · {r.slot}
                </div>
              </div>
              <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                {r.status === 'Confirmée' ? tr(lang, 'Confirmée', 'مؤكد') : tr(lang, 'En attente', 'قيد الانتظار')}
              </span>
            </div>
          ))}
        </div>
      </div>
    </motion.div>
  );
}
