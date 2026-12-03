import { AlertCircle, Camera, CheckCircle2, Clock, ExternalLink, Sparkles, Upload, WifiOff } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { inferTicketMetadataFallback } from '../domain/coproRules';
import { enqueueOfflineAction } from '../hooks/useOnlineStatus';
import { tr } from '../i18n/translations';
import type { BootstrapPayload, Language, TicketUrgency } from '../types/darkoum';

interface QuickReportPanelProps {
  data: BootstrapPayload;
  lang: Language;
  isOnline?: boolean;
  prefilledLocation?: { label: string; floorIndex: number; lotId?: string } | null;
  onRefresh: () => Promise<void>;
  onOpenMandatePortal?: (token: string) => void;
}

const SAMPLE_PHOTOS = [
  {
    labelFr: 'Fuite raccord tuyau',
    labelAr: 'تسرب أنبوب الماء',
    url: '/src/assets/images/leak_pipe_photo_1795563918805.jpg',
    defaultDescFr: 'Fuite d’eau continue sous le raccord du tuyau mural',
    defaultDescAr: 'تسرب مستمر للمياه أسفل أنبوب الجدار',
  },
  {
    labelFr: 'Panne bouton ascenseur',
    labelAr: 'عطل زر المصعد',
    url: '/src/assets/images/elevator_panel_photo_1795563918423.jpg',
    defaultDescFr: 'Bouton d’appel ascenseur bloqué et porte lente',
    defaultDescAr: 'زر استدعاء المصعد معطل والباب بطيء',
  },
];

export function QuickReportPanel({
  data,
  lang,
  isOnline = true,
  prefilledLocation,
  onRefresh,
  onOpenMandatePortal,
}: QuickReportPanelProps) {
  const defaultLoc =
    prefilledLocation?.label ||
    (data.myLot
      ? `${tr(lang, 'Lot', 'شقة')} ${data.myLot.numero} (${data.myLot.etage})`
      : tr(lang, 'Hall RDC · Parties communes', 'البهو الرئيسي · الأجزاء المشتركة'));
  const defaultFloor = prefilledLocation?.floorIndex ?? data.myLot?.floorIndex ?? 0;

  const [locationLabel, setLocationLabel] = useState(defaultLoc);
  const [floorIndex, setFloorIndex] = useState(defaultFloor);

  useEffect(() => {
    setLocationLabel(defaultLoc);
    setFloorIndex(defaultFloor);
  }, [defaultLoc, defaultFloor]);

  const [description, setDescription] = useState('');
  const [photoPreview, setPhotoPreview] = useState<string>(SAMPLE_PHOTOS[0].url);
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [photoMimeType, setPhotoMimeType] = useState<string>('image/jpeg');
  const [photoFileName, setPhotoFileName] = useState<string>('constat.jpg');

  const [showManualFallback, setShowManualFallback] = useState(false);
  const [manualCategory, setManualCategory] = useState('');
  const [manualUrgency, setManualUrgency] = useState<TicketUrgency | ''>('');

  const [visionLoading, setVisionLoading] = useState(false);
  const [visionError, setVisionError] = useState<string | null>(null);
  const [visionResult, setVisionResult] = useState<{
    category: string;
    trade: string;
    urgency: string;
    summary: string;
    duplicateWarningOf?: string;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [offlineSavedMsg, setOfflineSavedMsg] = useState<string | null>(null);
  const [createdTicketRef, setCreatedTicketRef] = useState<{
    reference: string;
    promisedDateLabel: string;
    trade: string;
    duplicateWarningOf?: string;
  } | null>(null);

  const [completingTicketId, setCompletingTicketId] = useState<string | null>(null);
  const [completionReport, setCompletionReport] = useState('');

  const inferredPreview = description.trim()
    ? inferTicketMetadataFallback(description, locationLabel)
    : null;

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoMimeType(file.type || 'image/jpeg');
    setPhotoFileName(file.name || 'constat.jpg');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoPreview(reader.result);
        setPhotoBase64(reader.result);
        setVisionResult(null);
        setVisionError(null);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleRunVision() {
    setVisionLoading(true);
    setVisionError(null);
    try {
      let payloadBase64 = photoBase64;
      if (!payloadBase64 && photoPreview.startsWith('/')) {
        const imgResp = await fetch(photoPreview);
        const blob = await imgResp.blob();
        payloadBase64 = await new Promise<string>((resolve) => {
          const r = new FileReader();
          r.onloadend = () => resolve(String(r.result || ''));
          r.readAsDataURL(blob);
        });
      }
      const res = await fetch('/api/tickets/diagnose-photo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buildingId: data.building.id,
          imageBase64: payloadBase64,
          mimeType: photoMimeType,
          locationLabel,
          floorIndex,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setVisionError(
          json.error ||
            tr(lang, 'Diagnostic indisponible — choix manuel activé.', 'التشخيص التلقائي غير متاح — تم تفعيل الاختيار اليدوي.')
        );
        setShowManualFallback(true);
      } else {
        setVisionResult(json);
        if (!description.trim() && json.summary) {
          setDescription(json.summary);
        }
      }
    } catch {
      setVisionError(
        tr(lang, 'Erreur réseau lors du diagnostic photo — choix manuel activé.', 'خطأ في الشبكة — تم تفعيل الاختيار اليدوي.')
      );
      setShowManualFallback(true);
    } finally {
      setVisionLoading(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    setOfflineSavedMsg(null);
    if (!description.trim()) {
      setSubmitError(tr(lang, 'Décrivez brièvement le problème constaté.', 'يرجى وصف المشكل باختصار.'));
      return;
    }

    const ticketPayload = {
      buildingId: data.building.id,
      lotId: prefilledLocation?.lotId || data.myLot?.id,
      locationLabel,
      floorIndex,
      description: description.trim(),
      photoUrl: photoPreview.startsWith('data:') ? undefined : photoPreview,
      manualCategory: manualCategory || visionResult?.category || undefined,
      manualTrade: visionResult?.trade || undefined,
      manualUrgency: (manualUrgency || visionResult?.urgency) as TicketUrgency | undefined,
      diagnosisSource: visionResult ? 'ia_gemini' : manualCategory ? 'manuel' : 'regle_auto',
      aiProposedNote: visionResult?.summary,
    };

    if (!isOnline) {
      enqueueOfflineAction({
        buildingId: data.building.id,
        kind: 'ticket_create',
        endpoint: '/api/tickets',
        method: 'POST',
        payload: ticketPayload,
        summaryFr: `Signalement hors ligne : ${locationLabel}`,
        summaryAr: `تبليغ بدون إنترنت: ${locationLabel}`,
      });
      setDescription('');
      setOfflineSavedMsg(
        tr(
          lang,
          'Signalement sauvegardé hors ligne (sous-sol). Il sera envoyé dès le retour du réseau.',
          'تم حفظ التبليغ محلياً بدون إنترنت وسيتم إرساله تلقائياً فور عودة الشبكة.'
        )
      );
      return;
    }

    setSubmitting(true);
    try {
      let uploadedPhotoUrl = ticketPayload.photoUrl;
      if (photoBase64) {
        const upRes = await fetch(`/api/files?buildingId=${encodeURIComponent(data.building.id)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            buildingId: data.building.id,
            dataBase64: photoBase64,
            mimeType: photoMimeType,
            fileName: photoFileName,
          }),
        });
        if (upRes.ok) {
          const upJson = await upRes.json();
          uploadedPhotoUrl = upJson.url as string;
        }
      }

      const res = await fetch('/api/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...ticketPayload, photoUrl: uploadedPhotoUrl }),
      });
      const json = await res.json();
      if (!res.ok) {
        setSubmitError(json.error || tr(lang, 'Impossible de créer le ticket.', 'تعذر إنشاء التبليغ.'));
      } else {
        setCreatedTicketRef({
          reference: json.reference,
          promisedDateLabel: json.promisedDateLabel,
          trade: json.trade,
          duplicateWarningOf: json.duplicateWarningOf,
        });
        setDescription('');
        setPhotoBase64(null);
        setVisionResult(null);
        setManualCategory('');
        await onRefresh();
      }
    } catch {
      setSubmitError(tr(lang, 'Erreur de connexion au serveur.', 'تعذر الاتصال بالخادم.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmCompletion(ticketId: string) {
    const res = await fetch(`/api/tickets/${ticketId}/complete`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        report:
          completionReport ||
          tr(lang, 'Intervention vérifiée sur place.', 'تمت معاينة وإنجاز التدخل بعين المكان.'),
      }),
    });
    if (res.ok) {
      setCompletingTicketId(null);
      setCompletionReport('');
      await onRefresh();
    }
  }

  const canConfirmCompletion =
    data.currentUser.role === 'gardien' ||
    data.currentUser.role === 'prestataire' ||
    data.currentUser.role === 'syndic';

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch"
    >
      {/* Left: < 30s Mobile-First Quick Report Form */}
      <form
        onSubmit={handleSubmit}
        className="md:col-span-5 min-w-0 h-full bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col justify-between gap-3"
      >
        <div className="space-y-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              {tr(lang, 'Signaler un problème (< 30 sec)', 'التبليغ عن مشكل في أقل من 30 ثانية')}
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {tr(
                lang,
                '1. Photo · 2. Confirmez le lieu · 3. Envoyez. La catégorie et le corps de métier sont déduits automatiquement.',
                '1. صوّر المشكل · 2. أكّد المكان · 3. أرسل. يتم تحديد التخصص والموعد تلقائياً.'
              )}
            </p>
          </div>

          {/* Step 1: Photo */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              {tr(lang, '1. Photo du constat', '1. صورة المعاينة')}
            </label>
            <div className="relative rounded-lg overflow-hidden border border-slate-200 bg-slate-100 h-32 sm:h-36">
              <img
                src={photoPreview}
                alt={tr(lang, 'Aperçu du signalement', 'معاينة التبليغ')}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="space-y-2">
              <label className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 flex items-center justify-center gap-1.5 cursor-pointer">
                <Camera className="w-4 h-4 text-teal-700 shrink-0" />
                <span>{tr(lang, 'Prendre / Importer photo', 'التقاط أو اختيار صورة')}</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                {SAMPLE_PHOTOS.map((sp) => (
                  <button
                    key={sp.labelFr}
                    type="button"
                    onClick={() => {
                      setPhotoPreview(sp.url);
                      setPhotoBase64(null);
                      if (!description.trim()) {
                        setDescription(lang === 'ar' ? sp.defaultDescAr : sp.defaultDescFr);
                      }
                    }}
                    className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] sm:text-xs text-slate-700 flex items-center justify-center gap-1.5 min-w-0"
                  >
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{lang === 'ar' ? sp.labelAr : sp.labelFr}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleRunVision}
                disabled={visionLoading || !isOnline}
                className="min-h-[36px] text-xs font-medium text-teal-800 hover:underline flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {visionLoading
                    ? tr(lang, 'Analyse photo en cours...', 'جاري تحليل الصورة...')
                    : tr(lang, 'Analyser la photo (Gemini Vision)', 'تحليل الصورة بالذكاء الاصطناعي')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShowManualFallback((v) => !v)}
                className="min-h-[36px] text-xs text-slate-500 hover:text-slate-800 underline whitespace-nowrap"
              >
                {showManualFallback
                  ? tr(lang, 'Masquer choix manuel', 'إخفاء الاختيار اليدوي')
                  : tr(lang, 'Ajuster manuellement', 'تعديل يدوي')}
              </button>
            </div>

            {visionError && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{visionError}</span>
              </div>
            )}

            {visionResult && (
              <div className="p-2.5 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900">
                {tr(lang, 'Diagnostic proposé', 'التشخيص المقترح')}: <strong>{visionResult.category}</strong> (
                {visionResult.trade}) · {tr(lang, 'Urgence', 'الاستعجال')} <strong>{visionResult.urgency}</strong>
                {visionResult.duplicateWarningOf && (
                  <div className="mt-1 text-amber-800 font-medium">
                    {tr(lang, 'Doublon potentiel détecté avec', 'تنبيه: يوجد تبليغ مماثل برقم')}{' '}
                    {visionResult.duplicateWarningOf}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Step 2: Confirm proposed location */}
          <div className="space-y-1.5">
            <label htmlFor="report-location" className="block text-xs font-semibold text-slate-700">
              {tr(lang, '2. Lieu proposé par défaut', '2. تأكيد المكان')}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                id="report-location"
                type="text"
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
                className="sm:col-span-2 min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700"
                placeholder={tr(lang, 'Ex: Lot A4 · Cuisine', 'مثال: شقة A4 · المطبخ')}
              />
              <select
                aria-label={tr(lang, "Niveau de l'immeuble", 'طابق العمارة')}
                value={floorIndex}
                onChange={(e) => setFloorIndex(Number(e.target.value))}
                className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-teal-700"
              >
                <option value={0}>{tr(lang, 'RDC / Hall', 'الطابق الأرضي / البهو')}</option>
                <option value={1}>{tr(lang, '1er étage', 'الطابق 1')}</option>
                <option value={2}>{tr(lang, '2e étage', 'الطابق 2')}</option>
                <option value={3}>{tr(lang, '3e étage', 'الطابق 3')}</option>
                <option value={4}>{tr(lang, '4e-5e / Terrasse', 'الطابق 4-5 / السطح')}</option>
              </select>
            </div>
          </div>

          {/* Step 3: Short description */}
          <div className="space-y-1">
            <label htmlFor="report-desc" className="block text-xs font-semibold text-slate-700">
              {tr(lang, '3. Que constatez-vous ?', '3. وصف المشكل')}
            </label>
            <textarea
              id="report-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={tr(
                lang,
                "Ex: Fuite d'eau sous le lavabo ou porte ascenseur bloquée...",
                'مثال: تسرب مياه أو عطل في باب المصعد...'
              )}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
            {inferredPreview && !showManualFallback && (
              <p className="text-xs text-slate-600">
                {tr(lang, 'Déduction automatique', 'التصنيف التلقائي')}:{' '}
                <strong>{inferredPreview.category}</strong> · {inferredPreview.trade} ·{' '}
                <span className="text-teal-800">{inferredPreview.promisedDateLabel}</span>
              </p>
            )}
          </div>

          {showManualFallback && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div>
                <label htmlFor="manual-cat" className="block text-[11px] font-medium text-slate-600 mb-1">
                  {tr(lang, 'Catégorie (repli manuel)', 'الفئة (اختيار يدوي)')}
                </label>
                <select
                  id="manual-cat"
                  value={manualCategory}
                  onChange={(e) => setManualCategory(e.target.value)}
                  className="w-full min-h-[40px] px-2 py-1.5 rounded border border-slate-300 text-xs bg-white"
                >
                  <option value="">{tr(lang, 'Déduction auto', 'تحديد تلقائي')}</option>
                  <option value="Plomberie">{tr(lang, 'Plomberie', 'السباكة')}</option>
                  <option value="Ascenseur">{tr(lang, 'Ascenseur', 'المصعد')}</option>
                  <option value="Électricité">{tr(lang, 'Électricité', 'الكهرباء')}</option>
                  <option value="Étanchéité">{tr(lang, 'Étanchéité', 'العزل المائي')}</option>
                  <option value="Parties communes">{tr(lang, 'Parties communes', 'الأجزاء المشتركة')}</option>
                </select>
              </div>
              <div>
                <label htmlFor="manual-urg" className="block text-[11px] font-medium text-slate-600 mb-1">
                  {tr(lang, 'Urgence', 'درجة الاستعجال')}
                </label>
                <select
                  id="manual-urg"
                  value={manualUrgency}
                  onChange={(e) => setManualUrgency(e.target.value as TicketUrgency | '')}
                  className="w-full min-h-[40px] px-2 py-1.5 rounded border border-slate-300 text-xs bg-white"
                >
                  <option value="">{tr(lang, 'Déduction auto', 'تحديد تلقائي')}</option>
                  <option value="Urgente">{tr(lang, 'Urgente', 'مستعجل')}</option>
                  <option value="Normale">{tr(lang, 'Normale', 'عادي')}</option>
                  <option value="Planifiée">{tr(lang, 'Planifiée', 'مبرمج')}</option>
                </select>
              </div>
            </div>
          )}

          {submitError && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
              {submitError}
            </p>
          )}

          {offlineSavedMsg && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-center gap-2">
              <WifiOff className="w-4 h-4 text-amber-700 shrink-0" />
              <span>{offlineSavedMsg}</span>
            </div>
          )}

          {createdTicketRef && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                <span>
                  {tr(lang, 'Signalement enregistré', 'تم تسجيل التبليغ')}: {createdTicketRef.reference}
                </span>
              </div>
              <p>
                {tr(lang, 'Corps de métier déduit', 'الحرفي المقترح')}: <strong>{createdTicketRef.trade}</strong> ·{' '}
                <strong>{createdTicketRef.promisedDateLabel}</strong>
              </p>
              {createdTicketRef.duplicateWarningOf && (
                <p className="text-amber-800">
                  {tr(lang, 'Note : ticket similaire déjà ouvert', 'ملاحظة: يوجد تبليغ مماثل مفتوح')} (
                  {createdTicketRef.duplicateWarningOf}).
                </p>
              )}
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-[46px] px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors disabled:opacity-50 shrink-0"
        >
          {submitting
            ? tr(lang, 'Envoi en cours...', 'جاري الإرسال...')
            : !isOnline
              ? tr(lang, 'Enregistrer hors ligne (file)', 'حفظ بدون إنترنت (للمزامنة)')
              : tr(lang, 'Envoyer le signalement', 'إرسال التبليغ الآن')}
        </button>
      </form>

      {/* Right: Dated Ticket Timeline */}
      <div className="md:col-span-7 min-w-0 h-full bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col space-y-3">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2.5 shrink-0">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {tr(lang, 'Suivi des tickets & dates annoncées', 'تتبع التدخلات والمواعيد المعلنة')}
            </h3>
            <p className="text-xs text-slate-500">
              {tr(
                lang,
                'Chaque état affiche une date d’intervention concrète ou proposée.',
                'كل تبليغ يعرض موعداً محدداً أو مقترحاً للتدخل.'
              )}
            </p>
          </div>
          <span className="font-mono text-xs text-slate-600 tabular-nums">
            {data.tickets.length} {tr(lang, `ticket${data.tickets.length > 1 ? 's' : ''}`, 'تبليغ')}
          </span>
        </div>

        {data.tickets.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            {tr(lang, 'Aucun signalement enregistré pour le moment.', 'لا توجد تبليغات مسجلة حالياً.')}
          </p>
        ) : (
          <div className="divide-y divide-slate-200 flex-1 overflow-y-auto md:max-h-[450px] pe-1">
            {data.tickets.map((ticket) => (
              <article key={ticket.id} className="py-3 first:pt-1 last:pb-1 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-semibold text-slate-900">{ticket.reference}</span>
                      <span aria-hidden="true">·</span>
                      <span>{ticket.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{ticket.trade}</span>
                      <span aria-hidden="true">·</span>
                      <span className={ticket.urgency === 'Urgente' ? 'text-red-700 font-semibold' : 'text-slate-600'}>
                        {ticket.urgency}
                      </span>
                    </div>
                    <h4 className="text-sm font-semibold text-slate-900 mt-1">{ticket.locationLabel}</h4>
                  </div>

                  <div className="text-start sm:text-end">
                    <div
                      className={`text-xs font-semibold flex items-center gap-1 justify-start sm:justify-end ${
                        ticket.status === 'termine'
                          ? 'text-emerald-700'
                          : ticket.humanValidatedDelay
                            ? 'text-teal-800'
                            : 'text-amber-700'
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>{ticket.promisedDateLabel}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {ticket.assignedProviderName
                        ? `${tr(lang, 'Prestataire', 'المزود')} : ${ticket.assignedProviderName}`
                        : `${tr(lang, 'Signalé par', 'المبلغ')} ${ticket.reporterName}`}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 items-start">
                  {ticket.photoUrl && (
                    <img
                      src={ticket.photoUrl}
                      alt={ticket.reference}
                      referrerPolicy="no-referrer"
                      className="w-full sm:w-24 h-20 sm:h-16 object-cover rounded-lg border border-slate-200 shrink-0"
                    />
                  )}
                  <div className="flex-1 min-w-0 w-full text-xs text-slate-700 space-y-1">
                    <p>{ticket.description}</p>
                    {ticket.aiProposedNote && <p className="text-slate-500 italic">{ticket.aiProposedNote}</p>}
                    {ticket.providerReport && (
                      <p className="text-emerald-800 bg-emerald-50 border border-emerald-200/70 rounded px-2.5 py-1.5">
                        {tr(lang, 'Compte rendu', 'تقرير التدخل')}: {ticket.providerReport}
                      </p>
                    )}
                    {ticket.providerToken && onOpenMandatePortal && (data.currentUser.role === 'syndic' || data.currentUser.role === 'gardien') && (
                      <button
                        type="button"
                        onClick={() => onOpenMandatePortal(ticket.providerToken!)}
                        className="text-xs font-semibold text-teal-800 hover:underline inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>{tr(lang, `Portail mandat (${ticket.providerToken})`, `بوابة المزود (${ticket.providerToken})`)}</span>
                      </button>
                    )}
                  </div>
                </div>

                {canConfirmCompletion && ticket.status !== 'termine' && (
                  <div className="pt-1">
                    {completingTicketId === ticket.id ? (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={completionReport}
                          onChange={(e) => setCompletionReport(e.target.value)}
                          placeholder={tr(
                            lang,
                            "Compte rendu d'intervention (ex: Joint remplacé)",
                            'تقرير الإنجاز (مثال: تم إصلاح العطل)'
                          )}
                          className="flex-1 min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => void handleConfirmCompletion(ticket.id)}
                          className="min-h-[40px] px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium whitespace-nowrap"
                        >
                          {tr(lang, 'Confirmer clôture', 'تأكيد الإغلاق')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setCompletingTicketId(ticket.id)}
                        className="text-xs font-medium text-teal-800 hover:underline"
                      >
                        {tr(
                          lang,
                          'Confirmer l’intervention / Déposer compte rendu',
                          'تأكيد التدخل / كتابة التقرير'
                        )}
                      </button>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </motion.div>
  );
}
