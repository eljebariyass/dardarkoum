import { KeyRound, Plus, Trash2, Users } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ROLE_LABELS, tr } from '../i18n/translations';
import type { BuildingInfo, Language, Lot, UserRole } from '../types/darkoum';

interface PortalAccountRow {
  id: string;
  email: string;
  username: string;
  name: string;
  role: UserRole;
  buildingId: string;
  lotId?: string;
  createdAt: string;
}

interface PortalAccountsPanelProps {
  lang: Language;
  actorRole: UserRole;
  buildings: BuildingInfo[];
  activeBuildingId: string;
  lots: Array<Pick<Lot, 'id' | 'numero' | 'etage'>>;
}

export function PortalAccountsPanel({
  lang,
  actorRole,
  buildings,
  activeBuildingId,
  lots,
}: PortalAccountsPanelProps) {
  const isSuperAdmin = actorRole === 'super_admin';
  const [accounts, setAccounts] = useState<PortalAccountRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>(isSuperAdmin ? 'syndic' : 'coproprietaire');
  const [buildingId, setBuildingId] = useState(activeBuildingId);
  const [lotId, setLotId] = useState(lots[0]?.id || '');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/portal-accounts?buildingId=${encodeURIComponent(activeBuildingId)}`);
      if (!res.ok) return;
      const json = (await res.json()) as { accounts?: PortalAccountRow[] };
      setAccounts(json.accounts || []);
    } finally {
      setLoading(false);
    }
  }, [activeBuildingId]);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  useEffect(() => {
    setBuildingId(activeBuildingId);
  }, [activeBuildingId]);

  useEffect(() => {
    if (lots.length > 0 && !lots.some((l) => l.id === lotId)) {
      setLotId(lots[0].id);
    }
  }, [lots, lotId]);

  async function handleCreateAccount(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/portal-accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          username: username.trim().toLowerCase(),
          email: email.trim().toLowerCase(),
          password,
          role,
          buildingId,
          lotId: role === 'coproprietaire' || role === 'locataire' ? lotId : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'err',
          text: json.error || tr(lang, 'Impossible de créer ce compte.', 'تعذر إنشاء الحساب.'),
        });
        return;
      }
      setName('');
      setUsername('');
      setEmail('');
      setPassword('');
      setFeedback({
        type: 'ok',
        text: tr(
          lang,
          `Identifiants créés pour ${json.account.name} (@${json.account.username}).`,
          `تم إنشاء حساب ${json.account.name} (@${json.account.username}).`
        ),
      });
      await loadAccounts();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteAccount(id: string) {
    const res = await fetch(`/api/portal-accounts/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      await loadAccounts();
    }
  }

  const buildingNameById = new Map(buildings.map((b) => [b.id, b.name]));
  const lotNumById = new Map(lots.map((l) => [l.id, l.numero]));

  return (
    <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <KeyRound className="w-4 h-4 text-teal-700 shrink-0" />
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 truncate">
              {isSuperAdmin
                ? tr(lang, 'Comptes d’accès Admin Syndicat & Clients', 'حسابات دخول مديري السانديك والملاك')
                : tr(lang, 'Identifiants d’accès Résidents / Copropriétaires', 'بيانات دخول الملاك والمقيمين')}
            </h3>
            <p className="text-xs text-slate-500 truncate">
              {isSuperAdmin
                ? tr(
                    lang,
                    'Créez un email, nom d’utilisateur et mot de passe distinct pour chaque cabinet de syndic ou résident.',
                    'أنشئ بريداً إلكترونياً واسم مستخدم وكلمة مرور مستقلة لكل سانديك أو مالك.'
                  )
                : tr(
                    lang,
                    'Créez un email, nom d’utilisateur et mot de passe individuel pour chaque appartement.',
                    'أنشئ بريداً إلكترونياً واسم مستخدم وكلمة مرور خاصة بكل شقة.'
                  )}
            </p>
          </div>
        </div>
        <span className="text-xs font-mono font-semibold text-slate-600 shrink-0">
          {accounts.length} {tr(lang, 'comptes', 'حسابات')}
        </span>
      </div>

      <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form onSubmit={handleCreateAccount} className="lg:col-span-5 space-y-3 text-xs">
          <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5 text-teal-700" />
            <span>{tr(lang, 'Nouveau compte d’accès', 'إنشاء حساب جديد')}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="acct-name" className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Nom complet', 'الاسم الكامل')}
              </label>
              <input
                id="acct-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Karim El Ouafi"
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label htmlFor="acct-user" className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Nom d’utilisateur', 'اسم المستخدم')}
              </label>
              <input
                id="acct-user"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="karim.syndic"
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 font-mono"
              />
            </div>
          </div>

          <div>
            <label htmlFor="acct-email" className="block font-semibold text-slate-700 mb-1">
              {tr(lang, 'Adresse email', 'البريد الإلكتروني')}
            </label>
            <input
              id="acct-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="utilisateur@exemple.ma"
              className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 font-mono"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="acct-role" className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Rôle / Portail', 'الصلاحية')}
              </label>
              <select
                id="acct-role"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white"
              >
                {isSuperAdmin && <option value="syndic">{ROLE_LABELS.syndic[lang]}</option>}
                {isSuperAdmin && <option value="conseil_syndical">{ROLE_LABELS.conseil_syndical[lang]}</option>}
                <option value="coproprietaire">{ROLE_LABELS.coproprietaire[lang]}</option>
                <option value="locataire">{ROLE_LABELS.locataire[lang]}</option>
              </select>
            </div>

            {isSuperAdmin ? (
              <div>
                <label htmlFor="acct-bld" className="block font-semibold text-slate-700 mb-1">
                  {tr(lang, 'Résidence', 'الإقامة')}
                </label>
                <select
                  id="acct-bld"
                  value={buildingId}
                  onChange={(e) => setBuildingId(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white"
                >
                  {buildings.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label htmlFor="acct-lot" className="block font-semibold text-slate-700 mb-1">
                  {tr(lang, 'Lot / Appartement', 'الشقة')}
                </label>
                <select
                  id="acct-lot"
                  value={lotId}
                  onChange={(e) => setLotId(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white"
                >
                  {lots.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.numero} · {l.etage}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {isSuperAdmin && (role === 'coproprietaire' || role === 'locataire') && lots.length > 0 && (
            <div>
              <label htmlFor="acct-lot-sa" className="block font-semibold text-slate-700 mb-1">
                {tr(lang, 'Lot attribué', 'الشقة المخصصة')}
              </label>
              <select
                id="acct-lot-sa"
                value={lotId}
                onChange={(e) => setLotId(e.target.value)}
                className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white"
              >
                {lots.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.numero} · {l.etage}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="acct-pass" className="block font-semibold text-slate-700 mb-1">
              {tr(lang, 'Mot de passe (8 caractères min.)', 'كلمة المرور (8 أحرف على الأقل)')}
            </label>
            <input
              id="acct-pass"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300"
            />
          </div>

          {feedback && (
            <p className={`text-xs font-medium ${feedback.type === 'ok' ? 'text-emerald-700' : 'text-red-700'}`}>
              {feedback.text}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[42px] px-4 py-2 rounded-lg bg-[#0C151C] hover:bg-slate-800 text-white font-semibold transition-colors disabled:opacity-50"
          >
            {busy
              ? tr(lang, 'Enregistrement...', 'جاري الحفظ...')
              : tr(lang, 'Créer les identifiants', 'إنشاء بيانات الدخول')}
          </button>
        </form>

        <div className="lg:col-span-7 border border-slate-200 rounded-xl overflow-hidden">
          <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-teal-700" />
            <span>{tr(lang, 'Comptes enregistrés', 'الحسابات المسجلة')}</span>
          </div>
          {loading ? (
            <div className="p-4 text-xs text-slate-500">
              {tr(lang, 'Chargement...', 'جاري التحميل...')}
            </div>
          ) : accounts.length === 0 ? (
            <div className="p-4 text-xs text-slate-500">
              {tr(lang, 'Aucun compte créé pour le moment.', 'لا توجد حسابات مسجلة حالياً.')}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[340px] overflow-y-auto">
              {accounts.map((acct) => (
                <div key={acct.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-semibold text-slate-900 truncate">
                      {acct.name}{' '}
                      <span className="font-mono text-teal-800">@{acct.username || '—'}</span>
                    </div>
                    <div className="text-slate-500 font-mono truncate">{acct.email}</div>
                    <div className="text-[11px] text-slate-600">
                      {ROLE_LABELS[acct.role]?.[lang] || acct.role} ·{' '}
                      {buildingNameById.get(acct.buildingId) || acct.buildingId}
                      {acct.lotId ? ` · ${lotNumById.get(acct.lotId) || acct.lotId}` : ''}
                    </div>
                  </div>
                  {acct.role !== 'super_admin' && !(actorRole === 'syndic' && acct.role === 'syndic') && (
                    <button
                      type="button"
                      aria-label={tr(lang, `Supprimer ${acct.name}`, `حذف ${acct.name}`)}
                      onClick={() => void handleDeleteAccount(acct.id)}
                      className="min-h-[34px] min-w-[34px] rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-300 text-slate-500 hover:text-red-700 inline-flex items-center justify-center shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
