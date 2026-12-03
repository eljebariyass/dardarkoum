import { Download, FileText, FolderArchive, Shield, Trash2, Upload } from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { tr } from '../i18n/translations';
import type { BootstrapPayload, GedCategory, Language } from '../types/darkoum';

interface DocumentVaultPanelProps {
  data: BootstrapPayload;
  lang: Language;
  onRefresh: () => Promise<void>;
}

const GED_CATEGORIES: Array<{ id: GedCategory; fr: string; ar: string }> = [
  { id: 'reglement', fr: 'Règlement copropriété', ar: 'نظام الملكية المشتركة' },
  { id: 'contrat', fr: 'Contrats prestataires', ar: 'عقود المزودين' },
  { id: 'assurance', fr: 'Assurances', ar: 'التأمين' },
  { id: 'ag_convocation', fr: 'Convocations AG', ar: 'استدعاءات الجمع العام' },
  { id: 'ag_presence', fr: 'Feuilles présence AG', ar: 'ورقة الحضور للجمع العام' },
  { id: 'ag_pv', fr: 'PV d’Assemblée', ar: 'محضر الجمع العام' },
  { id: 'facture', fr: 'Factures archivées', ar: 'الفواتير المؤرشفة' },
  { id: 'autre', fr: 'Autres pièces', ar: 'وثائق أخرى' },
];

export function DocumentVaultPanel({ data, lang, onRefresh }: DocumentVaultPanelProps) {
  const canUpload =
    data.currentUser.role === 'syndic' || data.currentUser.role === 'conseil_syndical';
  const isSyndic = data.currentUser.role === 'syndic';

  const [catFilter, setCatFilter] = useState<GedCategory | 'all'>('all');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<GedCategory>('reglement');
  const [visibility, setVisibility] = useState<'tous' | 'coproprietaires' | 'syndic_cs'>(
    'coproprietaires'
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const visibleDocs = data.gedDocuments.filter((d) =>
    catFilter === 'all' ? true : d.category === catFilter
  );

  function handlePickFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0] || null;
    setSelectedFile(f);
    if (f && !title.trim()) {
      setTitle(f.name.replace(/\.[^.]+$/, ''));
    }
  }

  async function handleArchiveDocument(e: FormEvent) {
    e.preventDefault();
    if (!selectedFile || !title.trim()) {
      setErrorMsg(
        tr(lang, 'Sélectionnez un fichier PDF ou image et saisissez un titre.', 'اختر ملف PDF أو صورة وأدخل العنوان.')
      );
      return;
    }
    setUploading(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      const upRes = await fetch(`/api/files?buildingId=${encodeURIComponent(data.building.id)}`, {
        method: 'POST',
        body: fd,
      });
      const upJson = await upRes.json();
      if (!upRes.ok) {
        setErrorMsg(upJson.error || tr(lang, 'Erreur téléversement.', 'فشل تحميل الملف.'));
        return;
      }

      const docRes = await fetch('/api/documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buildingId: data.building.id,
          title: title.trim(),
          category,
          visibility,
          fileId: upJson.id,
          fileName: upJson.fileName,
          mimeType: upJson.mimeType,
          sizeBytes: upJson.sizeBytes,
          fileUrl: upJson.url,
        }),
      });
      if (!docRes.ok) {
        const dErr = await docRes.json();
        setErrorMsg(dErr.error || tr(lang, 'Erreur archivage GED.', 'خطأ في الأرشفة.'));
        return;
      }
      setTitle('');
      setSelectedFile(null);
      await onRefresh();
    } finally {
      setUploading(false);
    }
  }

  async function handleDeleteDoc(docId: string) {
    await fetch(`/api/documents/${docId}`, { method: 'DELETE' });
    await onRefresh();
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="space-y-4"
    >
      {/* Top Official PDFs & Vault Header */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
            <FolderArchive className="w-4 h-4 text-teal-700" />
            <span>
              {tr(
                lang,
                'Coffre-fort de Documents (GED) & Exports PDF Officiels',
                'خزانة الوثائق (GED) وتصدير ملفات PDF الرسمية'
              )}
            </span>
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            {tr(
              lang,
              'Règlement de copropriété, contrats, assurances, convocations et feuilles de présence AG générées en PDF.',
              'نظام الملكية المشتركة، العقود، التأمين، وملفات الجمع العام الجاهزة بصيغة PDF.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/api/pdf/ag-dossier/${data.building.id}`}
            download={`darkoum-dossier-ag-${data.building.id}.pdf`}
            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#0C151C] hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-teal-300" />
            <span>{tr(lang, 'Dossier AG (PDF)', 'ملف الجمع العام PDF')}</span>
          </a>
          <a
            href={`/api/pdf/ag-attendance/${data.building.id}`}
            download={`darkoum-feuille-presence-ag-${data.building.id}.pdf`}
            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-teal-700" />
            <span>{tr(lang, 'Feuille de présence AG (PDF)', 'ورقة الحضور PDF')}</span>
          </a>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Upload Form (Syndic / CS) */}
        {canUpload && (
          <form
            onSubmit={handleArchiveDocument}
            className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3 text-xs"
          >
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Upload className="w-4 h-4 text-teal-700" />
                <span>{tr(lang, 'Archiver un nouveau document', 'أرشفة وثيقة جديدة')}</span>
              </h3>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {tr(lang, 'Titre du document', 'عنوان الوثيقة')}
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={tr(lang, 'Ex: Contrat nettoyage 2027', 'مثال: عقد النظافة 2027')}
                  className="w-full min-h-[38px] px-3 rounded-lg border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {tr(lang, 'Catégorie', 'التصنيف')}
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as GedCategory)}
                    className="w-full min-h-[38px] px-2 rounded-lg border border-slate-300 bg-white"
                  >
                    {GED_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {lang === 'ar' ? c.ar : c.fr}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {tr(lang, 'Visibilité RBAC', 'صلاحية الاطلاع')}
                  </label>
                  <select
                    value={visibility}
                    onChange={(e) =>
                      setVisibility(e.target.value as 'tous' | 'coproprietaires' | 'syndic_cs')
                    }
                    className="w-full min-h-[38px] px-2 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="tous">{tr(lang, 'Tous les résidents', 'جميع السكان')}</option>
                    <option value="coproprietaires">{tr(lang, 'Copropriétaires', 'الملاك فقط')}</option>
                    <option value="syndic_cs">{tr(lang, 'Syndic & Conseil', 'السانديك والمجلس')}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {tr(lang, 'Fichier (PDF, JPEG, PNG, WEBP · max 8 Mo)', 'الملف (PDF أو صورة)')}
                </label>
                <label className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-dashed border-slate-300 hover:border-teal-700 bg-slate-50 text-slate-700 flex items-center justify-center gap-2 cursor-pointer">
                  <FileText className="w-4 h-4 text-teal-700 shrink-0" />
                  <span className="truncate">
                    {selectedFile
                      ? `${selectedFile.name} (${Math.round(selectedFile.size / 1024)} Ko)`
                      : tr(lang, 'Choisir un fichier...', 'اختيار ملف...')}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,image/jpeg,image/png,image/webp"
                    onChange={handlePickFile}
                    className="sr-only"
                  />
                </label>
              </div>

              {errorMsg && <p className="text-red-700 font-medium">{errorMsg}</p>}
            </div>

            <button
              type="submit"
              disabled={uploading}
              className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold disabled:opacity-50"
            >
              {uploading
                ? tr(lang, 'Téléversement...', 'جاري التحميل...')
                : tr(lang, 'Déposer dans le coffre-fort', 'حفظ في خزانة الوثائق')}
            </button>
          </form>
        )}

        {/* Documents Repository List */}
        <div
          className={`${
            canUpload ? 'lg:col-span-8' : 'lg:col-span-12'
          } bg-white rounded-2xl border border-slate-200 p-4 flex flex-col space-y-3`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setCatFilter('all')}
                className={`px-2.5 py-1 rounded-lg font-medium ${
                  catFilter === 'all' ? 'bg-[#0C151C] text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {tr(lang, `Tout (${data.gedDocuments.length})`, `الكل (${data.gedDocuments.length})`)}
              </button>
              {GED_CATEGORIES.slice(0, 5).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCatFilter(c.id)}
                  className={`px-2.5 py-1 rounded-lg font-medium ${
                    catFilter === c.id ? 'bg-[#0C151C] text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {lang === 'ar' ? c.ar : c.fr}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-200 overflow-y-auto max-h-[380px]">
            {visibleDocs.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                {tr(lang, 'Aucun document dans cette catégorie.', 'لا توجد وثائق في هذا التصنيف.')}
              </p>
            ) : (
              visibleDocs.map((doc) => {
                const catMeta = GED_CATEGORIES.find((c) => c.id === doc.category);
                return (
                  <div key={doc.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-slate-500">
                        <span className="font-semibold text-teal-800">
                          {catMeta ? (lang === 'ar' ? catMeta.ar : catMeta.fr) : doc.category}
                        </span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <Shield className="w-3 h-3" />
                          {doc.visibility}
                        </span>
                        <span>·</span>
                        <span className="font-mono">{doc.createdAt.slice(0, 10)}</span>
                      </div>
                      <div className="text-sm font-semibold text-slate-900 mt-0.5 truncate">
                        {doc.title}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono truncate">
                        {doc.fileName} · {Math.max(1, Math.round(doc.sizeBytes / 1024))} Ko · {doc.uploadedBy}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={doc.fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="min-h-[34px] px-3 py-1 rounded-lg border border-slate-300 hover:border-teal-700 text-slate-800 font-medium inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5 text-teal-700" />
                        <span>{tr(lang, 'Ouvrir / PDF', 'فتح / تحميل')}</span>
                      </a>
                      {isSyndic && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteDoc(doc.id)}
                          title={tr(lang, 'Retirer de l’archive', 'حذف')}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 hover:border-red-300 hover:text-red-700 text-slate-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
