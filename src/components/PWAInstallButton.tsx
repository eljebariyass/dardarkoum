import { Download, RefreshCw, WifiOff } from 'lucide-react';
import { UI_COPY, tr } from '../i18n/translations';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { Language } from '../types/darkoum';

interface PWAInstallButtonProps {
  lang: Language;
  variant?: 'sidebar' | 'drawer';
}

export function PWAInstallButton({ lang, variant = 'drawer' }: PWAInstallButtonProps) {
  const { canInstall, isInstalled, promptInstall } = usePWAInstall();

  if (isInstalled || !canInstall) return null;

  return (
    <button
      type="button"
      onClick={() => void promptInstall()}
      className={
        variant === 'sidebar'
          ? 'w-full min-h-[38px] px-3 py-2 rounded-lg bg-teal-600/20 hover:bg-teal-600/30 border border-teal-500/30 text-xs font-semibold text-teal-200 flex items-center justify-center gap-2 transition-colors'
          : 'w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors'
      }
    >
      <Download className="w-3.5 h-3.5 shrink-0" />
      <span>{UI_COPY[lang].installPwaBtn}</span>
    </button>
  );
}

interface OfflineIndicatorProps {
  lang: Language;
  isOnline: boolean;
  pendingCount: number;
  syncing: boolean;
  onSyncNow: () => void;
}

export function OfflineIndicator({
  lang,
  isOnline,
  pendingCount,
  syncing,
  onSyncNow,
}: OfflineIndicatorProps) {
  if (isOnline && pendingCount === 0) return null;

  return (
    <div
      role="status"
      className={`rounded-xl border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
        !isOnline
          ? 'bg-amber-50 border-amber-300 text-amber-950'
          : 'bg-teal-50 border-teal-300 text-teal-950'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {!isOnline ? (
          <WifiOff className="w-4 h-4 text-amber-700 shrink-0" />
        ) : (
          <RefreshCw className={`w-4 h-4 text-teal-700 shrink-0 ${syncing ? 'animate-spin' : ''}`} />
        )}
        <span className="font-medium">
          {!isOnline
            ? UI_COPY[lang].offlineBanner
            : tr(
                lang,
                `${pendingCount} action(s) hors ligne prête(s) à synchroniser.`,
                `${pendingCount} عملية مسجلة بدون إنترنت جاهزة للمزامنة.`
              )}
        </span>
      </div>

      {isOnline && pendingCount > 0 && (
        <button
          type="button"
          onClick={onSyncNow}
          disabled={syncing}
          className="min-h-[32px] px-3 py-1 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold whitespace-nowrap disabled:opacity-50"
        >
          {syncing
            ? tr(lang, 'Synchronisation...', 'جاري المزامنة...')
            : UI_COPY[lang].syncPendingLabel}
        </button>
      )}
    </div>
  );
}
