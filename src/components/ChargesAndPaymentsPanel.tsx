import {
  Building2,
  CheckCircle2,
  CreditCard,
  Download,
  ExternalLink,
  Lock,
  Receipt,
  Send,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { tr } from '../i18n/translations';
import type {
  BootstrapPayload,
  Language,
  PaymentEntry,
  PaymentMethod,
  PaymentStatus,
} from '../types/darkoum';
import { SlideDrawer } from './SlideDrawer';

interface ChargesAndPaymentsPanelProps {
  data: BootstrapPayload;
  lang: Language;
  onRefresh: () => Promise<void>;
}

interface CmiSessionState {
  payment: PaymentEntry;
  checkoutMode: 'cmi_live' | 'cmi_sandbox';
  gatewayUrl?: string;
  merchantId: string;
  cmiTransactionId: string;
  hmacToken: string;
}

export function ChargesAndPaymentsPanel({ data, lang, onRefresh }: ChargesAndPaymentsPanelProps) {
  const isSyndicOrCs =
    data.currentUser.role === 'syndic' || data.currentUser.role === 'conseil_syndical';
  const isSyndic = data.currentUser.role === 'syndic';

  const myBalance =
    data.lotBalances.find((b) => b.lotId === data.myLot?.id) || data.lotBalances[0];

  const [selectedLotId, setSelectedLotId] = useState(
    data.lotBalances.find((b) => b.balanceDueDh > 0)?.lotId || data.lots[0]?.id || ''
  );
  const [amountDh, setAmountDh] = useState('1200');
  const [method, setMethod] = useState<PaymentMethod>(isSyndic ? 'Espèces' : 'CMI en ligne');
  const [residentPayMode, setResidentPayMode] = useState<'cmi' | 'virement'>('cmi');
  const [referenceNote, setReferenceNote] = useState('');
  const [proofFileUrl, setProofFileUrl] = useState<string | undefined>(undefined);
  const [proofFileName, setProofFileName] = useState<string | undefined>(undefined);
  const [uploadingProof, setUploadingProof] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [paymentMessage, setPaymentMessage] = useState<string | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<PaymentEntry | null>(null);
  const [cmiSession, setCmiSession] = useState<CmiSessionState | null>(null);
  const [cmiBusy, setCmiBusy] = useState(false);
  const [reconcilingId, setReconcilingId] = useState<string | null>(null);
  const [remindedLot, setRemindedLot] = useState<string | null>(null);

  const pendingReconciliation = data.payments.filter(
    (p) => p.status === 'en_attente_rapprochement' || p.status === 'en_attente_cmi'
  );

  const cmiEnabled = data.featureFlags?.cmi_online_payments !== false;
  const whatsappRemindersEnabled = data.featureFlags?.whatsapp_darija_reminders !== false;

  function getStatusMeta(status: PaymentStatus): { label: string; cls: string } {
    if (status === 'valide') {
      return {
        label: tr(lang, 'Validé', 'مصادق عليه'),
        cls: 'text-emerald-700',
      };
    }
    if (status === 'en_attente_rapprochement') {
      return {
        label: tr(lang, 'En attente rapprochement', 'في انتظار المطابقة البنكية'),
        cls: 'text-amber-700',
      };
    }
    if (status === 'en_attente_cmi') {
      return {
        label: tr(lang, 'En attente CMI', 'في انتظار تأكيد CMI'),
        cls: 'text-sky-700',
      };
    }
    return {
      label: tr(lang, 'Rejeté', 'مرفوض'),
      cls: 'text-red-700',
    };
  }

  function getBalanceStatusLabel(status: string): string {
    if (status === 'À jour') return tr(lang, 'À jour', 'مسدد بالكامل');
    if (status === 'Solde partiel') return tr(lang, 'Solde partiel', 'أداء جزئي');
    return tr(lang, 'Impayé', 'متأخرات');
  }

  async function handleProofUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingProof(true);
    setPaymentMessage(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(
        `/api/files?buildingId=${encodeURIComponent(data.building.id)}`,
        {
          method: 'POST',
          body: fd,
        }
      );
      const json = await res.json();
      if (res.ok) {
        setProofFileUrl(json.url);
        setProofFileName(json.fileName);
      } else {
        setPaymentMessage(
          json.error || tr(lang, 'Erreur lors du téléversement du justificatif.', 'خطأ أثناء تحميل الوصل.')
        );
      }
    } finally {
      setUploadingProof(false);
    }
  }

  async function handleResidentSubmit(e: FormEvent) {
    e.preventDefault();
    const targetLotId = data.myLot?.id || selectedLotId;
    const numericAmount = Number(amountDh);
    if (!targetLotId || Number.isNaN(numericAmount) || numericAmount <= 0) return;

    setSubmitting(true);
    setPaymentMessage(null);
    try {
      if (residentPayMode === 'cmi') {
        const res = await fetch('/api/payments/cmi-initiate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            buildingId: data.building.id,
            lotId: targetLotId,
            amountDh: numericAmount,
          }),
        });
        const json = await res.json();
        if (res.ok) {
          setCmiSession(json as CmiSessionState);
          await onRefresh();
        } else {
          setPaymentMessage(
            json.error || tr(lang, 'Impossible d’initier la session CMI.', 'تعذر فتح جلسة الدفع CMI.')
          );
        }
      } else {
        const res = await fetch('/api/payments/bank-transfer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            buildingId: data.building.id,
            lotId: targetLotId,
            amountDh: numericAmount,
            referenceNote:
              referenceNote.trim() ||
              tr(lang, 'Virement bancaire déclaré', 'تحويل بنكي مصرح به'),
            proofFileUrl,
          }),
        });
        const json = await res.json();
        if (res.ok) {
          setPaymentMessage(
            tr(
              lang,
              `Virement déclaré (${json.receiptNumber}). Votre solde sera crédité après rapprochement bancaire du syndic.`,
              `تم التصريح بالتحويل (${json.receiptNumber}). سيتم تحديث رصيدك فور مصادقة السانديك.`
            )
          );
          setReferenceNote('');
          setProofFileUrl(undefined);
          setProofFileName(undefined);
          await onRefresh();
        } else {
          setPaymentMessage(
            json.error || tr(lang, 'Erreur lors de la déclaration du virement.', 'خطأ أثناء التصريح بالتحويل.')
          );
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCmiCallback(decision: 'ProcReturnCode=00' | 'FAILED') {
    if (!cmiSession) return;
    setCmiBusy(true);
    setPaymentMessage(null);
    try {
      const res = await fetch('/api/payments/cmi-callback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentId: cmiSession.payment.id,
          cmiTransactionId: cmiSession.cmiTransactionId,
          hmacToken: cmiSession.hmacToken,
          status: decision,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        if (json.ok && json.payment) {
          setSelectedReceipt(json.payment as PaymentEntry);
          setPaymentMessage(
            tr(
              lang,
              `Paiement CMI vérifié par HMAC (${json.payment.receiptNumber}). Solde du lot mis à jour.`,
              `تم التحقق من الدفع عبر HMAC (${json.payment.receiptNumber}) وتحديث الرصيد.`
            )
          );
        } else {
          setPaymentMessage(
            tr(
              lang,
              'Transaction CMI refusée. Le solde du lot n’a pas été modifié.',
              'تم رفض العملية البنكية CMI ولم يتغير رصيد الشقة.'
            )
          );
        }
        setCmiSession(null);
        await onRefresh();
      } else {
        setPaymentMessage(
          json.error || tr(lang, 'Erreur vérification callback CMI.', 'خطأ في التحقق من CMI.')
        );
      }
    } finally {
      setCmiBusy(false);
    }
  }

  async function handleSyndicRecordPayment(e: FormEvent) {
    e.preventDefault();
    const targetLotId = selectedLotId;
    const numericAmount = Number(amountDh);
    if (!targetLotId || Number.isNaN(numericAmount) || numericAmount <= 0) return;

    setSubmitting(true);
    setPaymentMessage(null);
    try {
      const res = await fetch('/api/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buildingId: data.building.id,
          lotId: targetLotId,
          amountDh: numericAmount,
          method,
          referenceNote:
            referenceNote.trim() ||
            tr(
              lang,
              `Encaissement ${method} saisi le jour même`,
              `تحصيل (${method}) مسجل في نفس اليوم`
            ),
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setPaymentMessage(
          tr(
            lang,
            `Encaissement enregistré (${json.receiptNumber}). Le solde du lot est à jour.`,
            `تم تسجيل الأداء (${json.receiptNumber}) وتحديث رصيد الشقة.`
          )
        );
        setReferenceNote('');
        setSelectedReceipt(json as PaymentEntry);
        await onRefresh();
      } else {
        setPaymentMessage(
          json.error || tr(lang, 'Erreur lors de l’encaissement.', 'خطأ أثناء تسجيل الأداء.')
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReconcile(paymentId: string, decision: 'valide' | 'rejete') {
    setReconcilingId(paymentId);
    try {
      const res = await fetch(`/api/payments/${paymentId}/reconcile`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      });
      if (res.ok) {
        await onRefresh();
      }
    } finally {
      setReconcilingId(null);
    }
  }

  async function handleSendDarijaReminder(lotId: string, lotNumero: string, balanceDue: number) {
    await fetch('/api/whatsapp/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        buildingId: data.building.id,
        direction: 'outbound',
        senderLabel: `Relance Syndic -> Lot ${lotNumero}`,
        lotId,
        language: 'darija',
        body: `Salam, tadkir b-khoussous l-wajib dial l-copropriété (${balanceDue.toLocaleString('fr-FR')} DH) pour le lot ${lotNumero}. Choukran.`,
      }),
    });
    setRemindedLot(lotNumero);
    await onRefresh();
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="space-y-4"
    >
      {/* Anonymized CNDP Unpaid Banner for Copropriétaire */}
      {!isSyndicOrCs && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <Lock className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900">
                {tr(
                  lang,
                  'Impayés globaux de la résidence (données anonymisées · Loi 09-08 CNDP)',
                  'إجمالي المتأخرات بالإقامة (معطيات مجهولة الهوية · قانون 09-08)'
                )}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                {tr(
                  lang,
                  'Aucun nom de copropriétaire n’est exposé entre voisins. Seul le syndic et le conseil syndical accèdent au détail par lot.',
                  'لا يتم عرض أي اسم بين الجيران. فقط السانديك ومجلس الاتحاد يمكنهما الاطلاع على التفاصيل حسب الشقة.'
                )}
              </p>
            </div>
          </div>
          <div className="text-start sm:text-end shrink-0">
            <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 whitespace-nowrap">
              {data.anonymizedUnpaidTotalDh.toLocaleString('fr-FR')} DH
            </div>
            <div className="text-xs text-slate-500">
              {tr(
                lang,
                `répartis sur ${data.anonymizedUnpaidLotsCount} lot${data.anonymizedUnpaidLotsCount > 1 ? 's' : ''}`,
                `موزعة على ${data.anonymizedUnpaidLotsCount} شقة`
              )}
            </div>
          </div>
        </div>
      )}

      {/* Copropriétaire Personal Lot Balance + Two-Step CMI & Bank Transfer */}
      {!isSyndicOrCs && myBalance && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
          <div className="md:col-span-7 min-w-0 h-full bg-white rounded-2xl border border-slate-200 p-4 flex flex-col space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 shrink-0">
              <div className="min-w-0">
                <div className="text-xs text-slate-500">
                  {tr(
                    lang,
                    'Solde rattaché au lot (permanent même en cas de mutation)',
                    'رصيد مرتبط بالشقة (ثابت حتى في حالة تغيير الملكية)'
                  )}
                </div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  {tr(lang, 'Lot', 'الشقة')} {myBalance.lotNumero} · {myBalance.etage}
                </h2>
              </div>
              <span
                className={`text-xs font-semibold whitespace-nowrap ${
                  myBalance.balanceDueDh === 0 ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {getBalanceStatusLabel(myBalance.status)}
              </span>
            </div>

            <div className="grid grid-cols-3 divide-x rtl:divide-x-reverse divide-slate-200 border-y border-slate-200 py-2.5 shrink-0">
              <div className="pe-2 sm:pe-4 min-w-0">
                <div className="text-[11px] sm:text-xs text-slate-500 truncate">
                  {tr(lang, 'Appelé 2026', 'الواجب السنوي')}
                </div>
                <div className="text-[13px] sm:text-lg font-bold font-mono tabular-nums text-slate-900 whitespace-nowrap mt-0.5">
                  {myBalance.annualAppelDh.toLocaleString('fr-FR')} DH
                </div>
              </div>
              <div className="px-2 sm:px-4 min-w-0">
                <div className="text-[11px] sm:text-xs text-slate-500 truncate">
                  {tr(lang, 'Encaissé validé', 'المؤدى المصادق عليه')}
                </div>
                <div className="text-[13px] sm:text-lg font-bold font-mono tabular-nums text-emerald-700 whitespace-nowrap mt-0.5">
                  {myBalance.paidDh.toLocaleString('fr-FR')} DH
                </div>
              </div>
              <div className="ps-2 sm:ps-4 min-w-0">
                <div className="text-[11px] sm:text-xs text-slate-500 truncate">
                  {tr(lang, 'Reste dû', 'المتبقي')}
                </div>
                <div className="text-[13px] sm:text-lg font-bold font-mono tabular-nums text-slate-900 whitespace-nowrap mt-0.5">
                  {myBalance.balanceDueDh.toLocaleString('fr-FR')} DH
                </div>
              </div>
            </div>

            <div className="flex-1 flex flex-col min-h-0">
              <h3 className="text-sm font-semibold text-slate-900 mb-1.5 shrink-0">
                {tr(lang, 'Mes paiements & quittances PDF', 'أداءاتي ووصولاتي PDF')}
              </h3>
              <div className="divide-y divide-slate-200 border-t border-slate-200 overflow-y-auto md:max-h-[220px]">
                {data.payments.map((p) => {
                  const st = getStatusMeta(p.status);
                  return (
                    <div key={p.id} className="py-2 flex items-center justify-between gap-2 text-sm">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-slate-900 font-mono tabular-nums">
                            {p.receiptNumber} · {p.amountDh.toLocaleString('fr-FR')} DH
                          </span>
                          <span className={`text-xs font-semibold ${st.cls}`}>
                            · {st.label}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {p.date} · {p.method} · {p.referenceNote}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedReceipt(p)}
                        className="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-300 hover:border-teal-700 text-xs font-medium inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                      >
                        <Receipt className="w-3.5 h-3.5" />
                        <span>{tr(lang, 'Reçu', 'الإيصال')}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <form
            onSubmit={handleResidentSubmit}
            className="md:col-span-5 min-w-0 h-full bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3"
          >
            <div className="space-y-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>{tr(lang, 'Régler mes charges', 'أداء مساهماتي')}</span>
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  {data.cmiConfigured
                    ? tr(
                        lang,
                        'Passerelle CMI configurée : le solde n’est crédité qu’après confirmation HMAC.',
                        'بوابة CMI مفعلة: لا يتم تحديث الرصيد إلا بعد التحقق عبر HMAC.'
                      )
                    : tr(
                        lang,
                        'Mode sandbox CMI (vérification HMAC 2 étapes) ou déclaration de virement avec justificatif.',
                        'بوابة CMI (تحقق ثنائي HMAC) أو التصريح بتحويل بنكي مع إرفاق الوصل.'
                      )}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl text-xs">
                <button
                  type="button"
                  onClick={() => setResidentPayMode('cmi')}
                  className={`min-h-[36px] rounded-lg font-semibold transition-colors ${
                    residentPayMode === 'cmi' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {tr(lang, 'Carte CMI en ligne', 'بطاقة CMI')}
                </button>
                <button
                  type="button"
                  onClick={() => setResidentPayMode('virement')}
                  className={`min-h-[36px] rounded-lg font-semibold transition-colors ${
                    residentPayMode === 'virement' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {tr(lang, 'Virement bancaire', 'تحويل بنكي')}
                </button>
              </div>

              <div>
                <label htmlFor="copro-pay-amt" className="block text-xs font-semibold text-slate-700 mb-1">
                  {tr(lang, 'Montant à régler (DH)', 'المبلغ المراد أداؤه (درهم)')}
                </label>
                <input
                  id="copro-pay-amt"
                  type="number"
                  min={1}
                  value={amountDh}
                  onChange={(e) => setAmountDh(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm"
                />
              </div>

              {residentPayMode === 'virement' && (
                <div className="space-y-2.5">
                  <div>
                    <label htmlFor="vir-ref" className="block text-xs font-semibold text-slate-700 mb-1">
                      {tr(lang, 'Référence du virement bancaire', 'مرجع التحويل البنكي')}
                    </label>
                    <input
                      id="vir-ref"
                      type="text"
                      value={referenceNote}
                      onChange={(e) => setReferenceNote(e.target.value)}
                      placeholder={tr(lang, 'Ex: Virement CIH #992104', 'مثال: تحويل بنكي CIH #992104')}
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                    />
                  </div>
                  <label className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-dashed border-slate-300 hover:border-teal-700 text-xs text-slate-700 flex items-center justify-center gap-2 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                    <span className="truncate">
                      {uploadingProof
                        ? tr(lang, 'Téléversement...', 'جاري التحميل...')
                        : proofFileName ||
                          tr(lang, 'Joindre avis de virement (PDF/Photo)', 'إرفاق إشعار التحويل (PDF/صورة)')}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,image/*"
                      onChange={handleProofUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              )}
            </div>

            <div className="space-y-2 shrink-0">
              <button
                type="submit"
                disabled={
                  submitting ||
                  uploadingProof ||
                  myBalance.balanceDueDh === 0 ||
                  (residentPayMode === 'cmi' && !cmiEnabled)
                }
                className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors disabled:opacity-50"
              >
                {myBalance.balanceDueDh === 0
                  ? tr(lang, 'Lot entièrement à jour', 'الشقة مسددة بالكامل')
                  : residentPayMode === 'cmi' && !cmiEnabled
                    ? tr(lang, 'CMI désactivé par Super-Admin', 'الأداء بـ CMI معطل حالياً')
                    : submitting
                      ? tr(lang, 'Initialisation...', 'جاري التحضير...')
                      : residentPayMode === 'cmi'
                        ? tr(lang, 'Initier le paiement CMI', 'بدء الأداء عبر CMI')
                        : tr(lang, 'Déclarer le virement', 'التصريح بالتحويل البنكي')}
              </button>
              {paymentMessage && (
                <p className="text-xs text-emerald-800 font-medium">{paymentMessage}</p>
              )}
            </div>
          </form>
        </div>
      )}

      {/* Syndic Bank Transfer Reconciliation Queue */}
      {isSyndic && pendingReconciliation.length > 0 && (
        <section className="bg-white rounded-2xl border border-amber-200 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-amber-700" />
              <span>
                {tr(
                  lang,
                  `File de rapprochement bancaire & CMI (${pendingReconciliation.length})`,
                  `طلبات المطابقة البنكية و CMI (${pendingReconciliation.length})`
                )}
              </span>
            </h3>
            <span className="text-xs text-amber-800">
              {tr(
                lang,
                'Tant qu’un virement n’est pas rapproché, le solde du lot reste inchangé.',
                'لا يتغير رصيد الشقة إلا بعد مصادقة السانديك.'
              )}
            </span>
          </div>

          <div className="divide-y divide-slate-200 border-t border-slate-200">
            {pendingReconciliation.map((p) => {
              const lot = data.lots.find((l) => l.id === p.lotId);
              const st = getStatusMeta(p.status);
              return (
                <div
                  key={p.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-slate-900">
                        {p.receiptNumber} · {lot?.numero || p.lotId}
                      </span>
                      <span className="font-mono font-bold text-teal-800">
                        {p.amountDh.toLocaleString('fr-FR')} DH
                      </span>
                      <span className={`text-xs font-semibold ${st.cls}`}>
                        · {st.label}
                      </span>
                    </div>
                    <div className="text-slate-600">
                      {p.date} · {p.method} · {p.referenceNote}
                    </div>
                    {p.proofFileUrl && (
                      <a
                        href={p.proofFileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-teal-800 font-semibold hover:underline"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>{tr(lang, 'Voir justificatif joint', 'عرض إشعار التحويل')}</span>
                      </a>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={reconcilingId === p.id}
                      onClick={() => handleReconcile(p.id, 'valide')}
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{tr(lang, 'Rapprocher', 'مصادقة')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={reconcilingId === p.id}
                      onClick={() => handleReconcile(p.id, 'rejete')}
                      className="min-h-[34px] px-3 py-1 rounded-lg border border-red-300 text-red-700 hover:bg-red-50 font-semibold inline-flex items-center gap-1"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>{tr(lang, 'Rejeter', 'رفض')}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Syndic & Conseil Syndical Full Nominal Ledger + Same-day Cash/Check Recording */}
      {isSyndicOrCs && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-8 min-w-0 h-full bg-white rounded-2xl border border-slate-200 p-4 flex flex-col space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  {tr(lang, 'État nominatif des charges & impayés par lot', 'الوضعية الاسمية للمساهمات والمتأخرات حسب الشقة')}
                </h2>
                <p className="text-xs text-slate-500">
                  {tr(lang, 'Vue réservée au syndic et au conseil syndical · Total impayés :', 'عرض خاص بالسانديك ومجلس الاتحاد · إجمالي المتأخرات:')}{' '}
                  <strong className="font-mono text-slate-900">
                    {data.anonymizedUnpaidTotalDh.toLocaleString('fr-FR')} DH
                  </strong>
                </p>
              </div>
            </div>

            {/* Mobile card list */}
            <div className="md:hidden divide-y divide-slate-200 border-t border-slate-200">
              {data.lotBalances.map((lb) => (
                <div key={lb.lotId} className="py-3 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">
                        <span className="font-mono">{lb.lotNumero}</span> · {lb.ownerName}
                      </div>
                      <div className="text-slate-500">{lb.etage}</div>
                    </div>
                    <div
                      className={`font-mono tabular-nums font-bold whitespace-nowrap ${
                        lb.balanceDueDh > 0 ? 'text-red-700' : 'text-emerald-700'
                      }`}
                    >
                      {lb.balanceDueDh > 0
                        ? `${lb.balanceDueDh.toLocaleString('fr-FR')} DH ${tr(lang, 'dû', 'متبقي')}`
                        : tr(lang, 'À jour', 'مسدد')}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 font-mono tabular-nums">
                    <span>
                      {tr(lang, 'Appelé', 'الواجب')} {lb.annualAppelDh.toLocaleString('fr-FR')} ·{' '}
                      {tr(lang, 'Payé', 'المؤدى')} {lb.paidDh.toLocaleString('fr-FR')}
                    </span>
                    {lb.balanceDueDh > 0 && isSyndic && (
                      <button
                        type="button"
                        onClick={() => handleSendDarijaReminder(lb.lotId, lb.lotNumero, lb.balanceDueDh)}
                        className="min-h-[32px] px-2.5 py-1 rounded border border-slate-300 text-slate-800 font-sans text-xs font-medium inline-flex items-center gap-1"
                      >
                        <Send className="w-3 h-3" />
                        <span>
                          {remindedLot === lb.lotNumero
                            ? tr(lang, 'Relancé', 'تم التذكير')
                            : tr(lang, 'Relance', 'تذكير')}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto md:max-h-[420px] overflow-y-auto flex-1">
              <table className="w-full text-start border-collapse text-sm">
                <thead className="sticky top-0 bg-white z-10">
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-2 pe-3 font-medium">{tr(lang, 'Lot', 'الشقة')}</th>
                    <th className="py-2 px-3 font-medium">{tr(lang, 'Copropriétaire', 'المالك')}</th>
                    <th className="py-2 px-3 font-medium text-end">{tr(lang, 'Appelé', 'الواجب')}</th>
                    <th className="py-2 px-3 font-medium text-end">{tr(lang, 'Encaissé', 'المؤدى')}</th>
                    <th className="py-2 px-3 font-medium text-end">{tr(lang, 'Solde dû', 'المتبقي')}</th>
                    <th className="py-2 ps-3 font-medium text-end">{tr(lang, 'Action', 'إجراء')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.lotBalances.map((lb) => (
                    <tr key={lb.lotId} className="hover:bg-slate-50/70">
                      <td className="py-2 pe-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {lb.lotNumero}
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-medium text-slate-900">{lb.ownerName}</div>
                        <div className="text-xs text-slate-500">{lb.etage}</div>
                      </td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums text-slate-700">
                        {lb.annualAppelDh.toLocaleString('fr-FR')} DH
                      </td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums text-emerald-700">
                        {lb.paidDh.toLocaleString('fr-FR')} DH
                      </td>
                      <td
                        className={`py-2 px-3 text-end font-mono tabular-nums font-semibold ${
                          lb.balanceDueDh > 0 ? 'text-red-700' : 'text-slate-500'
                        }`}
                      >
                        {lb.balanceDueDh.toLocaleString('fr-FR')} DH
                      </td>
                      <td className="py-2 ps-3 text-end whitespace-nowrap">
                        {lb.balanceDueDh > 0 ? (
                          isSyndic ? (
                            <button
                              type="button"
                              disabled={!whatsappRemindersEnabled}
                              onClick={() => handleSendDarijaReminder(lb.lotId, lb.lotNumero, lb.balanceDueDh)}
                              className="min-h-[32px] px-2.5 py-1 rounded border border-slate-300 hover:border-teal-700 text-xs font-medium inline-flex items-center gap-1 disabled:opacity-45"
                            >
                              <Send className="w-3 h-3" />
                              <span>
                                {!whatsappRemindersEnabled
                                  ? tr(lang, 'Relances coupées', 'التذكير معطل')
                                  : remindedLot === lb.lotNumero
                                    ? tr(lang, 'Relancé', 'تم التذكير')
                                    : tr(lang, 'Relance Darija', 'تذكير بالدارجة')}
                              </span>
                            </button>
                          ) : (
                            <span className="text-xs text-amber-700 font-medium">
                              {getBalanceStatusLabel(lb.status)}
                            </span>
                          )
                        ) : (
                          <span className="text-xs text-emerald-700 inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{tr(lang, 'À jour', 'مسدد')}</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Syndic Same-day Cash/Check Payment Entry */}
          <div className="lg:col-span-4 min-w-0 h-full flex flex-col gap-4">
            {isSyndic && (
              <form
                onSubmit={handleSyndicRecordPayment}
                className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5"
              >
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  {tr(lang, 'Saisir un encaissement (Espèces / Chèque)', 'تسجيل أداء (نقداً / شيك / تحويل)')}
                </h3>
                <p className="text-xs text-slate-600 leading-snug">
                  {tr(
                    lang,
                    'Saisissez le règlement, le résident voit son solde et son reçu PDF officiel le jour même.',
                    'بمجرد تسجيل الدفعة، يظهر التحديث والوصل PDF للمالك في نفس اليوم.'
                  )}
                </p>

                <div>
                  <label htmlFor="syn-pay-lot" className="block text-xs font-semibold text-slate-700 mb-1">
                    {tr(lang, 'Lot concerné', 'الشقة المعنية')}
                  </label>
                  <select
                    id="syn-pay-lot"
                    value={selectedLotId}
                    onChange={(e) => setSelectedLotId(e.target.value)}
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    {data.lotBalances.map((lb) => (
                      <option key={lb.lotId} value={lb.lotId}>
                        {lb.lotNumero} — {lb.ownerName} ({tr(lang, 'Dû', 'متبقي')} : {lb.balanceDueDh} DH)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="min-w-0">
                    <label htmlFor="syn-pay-amt" className="block text-xs font-semibold text-slate-700 mb-1">
                      {tr(lang, 'Montant (DH)', 'المبلغ (درهم)')}
                    </label>
                    <input
                      id="syn-pay-amt"
                      type="number"
                      min={1}
                      value={amountDh}
                      onChange={(e) => setAmountDh(e.target.value)}
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-mono"
                    />
                  </div>
                  <div className="min-w-0">
                    <label htmlFor="syn-pay-method" className="block text-xs font-semibold text-slate-700 mb-1">
                      {tr(lang, 'Mode', 'طريقة الأداء')}
                    </label>
                    <select
                      id="syn-pay-method"
                      value={method}
                      onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-300 text-sm bg-white"
                    >
                      <option value="Espèces">{tr(lang, 'Espèces', 'نقداً')}</option>
                      <option value="Chèque">{tr(lang, 'Chèque', 'شيك')}</option>
                      <option value="Virement">{tr(lang, 'Virement', 'تحويل بنكي')}</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="syn-pay-note" className="block text-xs font-semibold text-slate-700 mb-1">
                    {tr(lang, 'Référence (n° chèque, reçu gardien)', 'المرجع (رقم الشيك أو وصل الحارس)')}
                  </label>
                  <input
                    id="syn-pay-note"
                    type="text"
                    value={referenceNote}
                    onChange={(e) => setReferenceNote(e.target.value)}
                    placeholder={tr(lang, 'Ex: Chèque Attijariwafa n°55412', 'مثال: شيك التجاري وفا رقم 55412')}
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors"
                >
                  {submitting
                    ? tr(lang, 'Enregistrement...', 'جاري التسجيل...')
                    : tr(lang, 'Enregistrer l’encaissement', 'تسجيل التحصيل')}
                </button>
                {paymentMessage && (
                  <p className="text-xs text-emerald-800 font-medium">{paymentMessage}</p>
                )}
              </form>
            )}

            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2 flex-1 flex flex-col">
              <h4 className="text-sm font-bold text-slate-900 shrink-0">
                {tr(lang, 'Derniers reçus émis', 'آخر الإيصالات الصادرة')}
              </h4>
              <div className="divide-y divide-slate-200 flex-1 overflow-y-auto max-h-[175px]">
                {data.payments.slice(0, 6).map((p) => {
                  const st = getStatusMeta(p.status);
                  return (
                    <div key={p.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0 flex-1">
                        <div className="font-mono font-semibold text-slate-900 truncate">
                          {p.receiptNumber} · {p.amountDh.toLocaleString('fr-FR')} DH
                        </div>
                        <div className="text-slate-500 truncate">
                          {p.date} · {p.method} · {st.label}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedReceipt(p)}
                        className="text-teal-800 hover:underline font-medium shrink-0 whitespace-nowrap"
                      >
                        {tr(lang, 'Voir', 'عرض')}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CMI Two-Step HMAC Checkout Drawer */}
      <SlideDrawer
        isOpen={Boolean(cmiSession)}
        onClose={() => setCmiSession(null)}
        title={tr(lang, 'Passerelle CMI — Confirmation HMAC', 'بوابة الأداء CMI — التحقق HMAC')}
        subtitle={cmiSession ? `${cmiSession.cmiTransactionId} · ${cmiSession.merchantId}` : undefined}
      >
        {cmiSession && (
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">{tr(lang, 'Mode passerelle', 'وضع البوابة')}</span>
                <span className="font-mono font-semibold text-slate-900">
                  {cmiSession.checkoutMode === 'cmi_live' ? 'CMI LIVE' : 'CMI SANDBOX HMAC'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">{tr(lang, 'Commerçant', 'المتجر')}</span>
                <span className="font-mono text-slate-900">{cmiSession.merchantId}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">{tr(lang, 'Montant à débiter', 'المبلغ')}</span>
                <span className="font-mono font-bold text-teal-800 text-sm">
                  {cmiSession.payment.amountDh.toLocaleString('fr-FR')} DH
                </span>
              </div>
              <div className="pt-1 border-t border-slate-200">
                <span className="text-slate-500 block mb-0.5">{tr(lang, 'Jeton HMAC-SHA256', 'توقيع HMAC-SHA256')}</span>
                <span className="font-mono text-[11px] text-slate-700 break-all">
                  {cmiSession.hmacToken}
                </span>
              </div>
            </div>

            {cmiSession.gatewayUrl && (
              <p className="text-slate-600">
                {tr(lang, 'Point d’accès CMI :', 'رابط بوابة CMI:')} <span className="font-mono">{cmiSession.gatewayUrl}</span>
              </p>
            )}

            <div className="space-y-2">
              <button
                type="button"
                disabled={cmiBusy}
                onClick={() => handleCmiCallback('ProcReturnCode=00')}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {cmiBusy
                    ? tr(lang, 'Vérification HMAC...', 'جاري التحقق...')
                    : tr(lang, 'Confirmer paiement CMI (HMAC)', 'تأكيد الأداء البنكي CMI (HMAC)')}
                </span>
              </button>
              <button
                type="button"
                disabled={cmiBusy}
                onClick={() => handleCmiCallback('FAILED')}
                className="w-full min-h-[40px] px-4 py-2 rounded-lg border border-red-300 text-red-700 hover:bg-red-50 font-semibold"
              >
                {tr(lang, 'Simuler refus bancaire', 'محاكاة رفض البطاقة')}
              </button>
            </div>
          </div>
        )}
      </SlideDrawer>

      {/* Immediate Receipt Slide-Over Drawer with Real PDF Download */}
      <SlideDrawer
        isOpen={Boolean(selectedReceipt)}
        onClose={() => setSelectedReceipt(null)}
        title={data.building.name}
        subtitle={
          selectedReceipt
            ? `${tr(lang, 'REÇU D’ENCAISSEMENT', 'إيصال الأداء')} · ${selectedReceipt.receiptNumber}`
            : undefined
        }
      >
        {selectedReceipt && (
          <div className="space-y-5">
            <div className="divide-y divide-slate-200 border-y border-slate-200 text-sm">
              <div className="py-3 flex justify-between">
                <span className="text-slate-500">{tr(lang, 'Date', 'التاريخ')}</span>
                <span className="font-mono text-slate-900">{selectedReceipt.date}</span>
              </div>
              <div className="py-3 flex justify-between">
                <span className="text-slate-500">{tr(lang, 'Statut', 'الحالة')}</span>
                <span className="font-semibold text-slate-900">
                  {getStatusMeta(selectedReceipt.status).label}
                </span>
              </div>
              <div className="py-3 flex justify-between">
                <span className="text-slate-500">{tr(lang, 'Lot concerné', 'الشقة المعنية')}</span>
                <span className="font-mono font-semibold text-slate-900">
                  {data.lots.find((l) => l.id === selectedReceipt.lotId)?.numero || selectedReceipt.lotId}
                </span>
              </div>
              <div className="py-3 flex justify-between">
                <span className="text-slate-500">{tr(lang, 'Mode de règlement', 'طريقة الأداء')}</span>
                <span className="text-slate-900">{selectedReceipt.method}</span>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <span className="text-slate-500 shrink-0">{tr(lang, 'Référence', 'المرجع')}</span>
                <span className="text-end text-slate-900 min-w-0 break-words">{selectedReceipt.referenceNote}</span>
              </div>
              <div className="py-4 flex justify-between text-base font-bold">
                <span className="text-slate-900">{tr(lang, 'Montant', 'المبلغ')}</span>
                <span className="font-mono tabular-nums text-teal-800">
                  {selectedReceipt.amountDh.toLocaleString('fr-FR')} DH
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl border border-teal-700/30 bg-teal-50/60 flex items-center justify-between text-xs">
              <div>
                <div className="font-bold text-teal-900 uppercase tracking-wide">
                  {selectedReceipt.status === 'valide'
                    ? tr(lang, 'Cachet Syndicat · PAYÉ / ACQUITTÉ', 'ختم السانديك · مؤدى بالكامل')
                    : tr(lang, 'Document provisoire · EN ATTENTE', 'وثيقة مؤقتة · في الانتظار')}
                </div>
                <div className="font-mono text-teal-800 mt-0.5">
                  {selectedReceipt.receiptNumber} · {selectedReceipt.cmiTransactionId || selectedReceipt.id}
                </div>
              </div>
              <ShieldCheck className="w-6 h-6 text-teal-700 shrink-0" />
            </div>

            <a
              href={`/api/pdf/receipt/${encodeURIComponent(selectedReceipt.id)}`}
              download={`${selectedReceipt.receiptNumber}.pdf`}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-lg bg-[#0C151C] hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>{tr(lang, 'Télécharger la quittance cachetée PDF', 'تحميل الإيصال المختوم PDF')}</span>
            </a>
          </div>
        )}
      </SlideDrawer>
    </motion.div>
  );
}
