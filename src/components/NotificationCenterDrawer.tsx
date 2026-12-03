import { Bell, CheckCheck } from 'lucide-react';
import { useState } from 'react';
import { UI_COPY, tr } from '../i18n/translations';
import type { AppNotification, Language } from '../types/darkoum';
import { SlideDrawer } from './SlideDrawer';

interface NotificationCenterDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Language;
  notifications: AppNotification[];
  lastReadAt: string;
  onMarkAllRead: () => void;
}

export function NotificationCenterDrawer({
  isOpen,
  onClose,
  lang,
  notifications,
  lastReadAt,
  onMarkAllRead,
}: NotificationCenterDrawerProps) {
  const [cat, setCat] = useState<AppNotification['category'] | 'all'>('all');

  const filtered = notifications.filter((n) => (cat === 'all' ? true : n.category === cat));

  return (
    <SlideDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={UI_COPY[lang].notificationsTitle}
      subtitle={tr(
        lang,
        `${notifications.length} alerte(s) temps réel`,
        `${notifications.length} إشعار فوري`
      )}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1 text-xs">
            {(
              [
                ['all', tr(lang, 'Toutes', 'الكل')],
                ['ticket', tr(lang, 'Tickets', 'التبليغات')],
                ['payment', tr(lang, 'Paiements', 'الأداءات')],
                ['water', tr(lang, 'Eau SRM', 'الماء')],
                ['budget', tr(lang, 'Budgets', 'الميزانية')],
                ['ged', tr(lang, 'GED', 'الوثائق')],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setCat(val)}
                className={`px-2.5 py-1 rounded-lg font-medium ${
                  cat === val ? 'bg-[#0C151C] text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onMarkAllRead}
            className="text-xs font-semibold text-teal-800 hover:underline inline-flex items-center gap-1"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>{tr(lang, 'Tout marquer lu', 'تحديد الكل كمقروء')}</span>
          </button>
        </div>

        <div className="divide-y divide-slate-200 border-t border-slate-200">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
              <Bell className="w-5 h-5 text-slate-400" />
              <span>{tr(lang, 'Aucune notification dans cette catégorie.', 'لا توجد إشعارات حالياً.')}</span>
            </div>
          ) : (
            filtered.map((n) => {
              const unread = n.createdAt > lastReadAt;
              return (
                <div
                  key={n.id}
                  className={`py-3 px-2 rounded-lg text-xs space-y-1 ${
                    unread ? 'bg-teal-50/70' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">
                      {lang === 'ar' ? n.titleAr : n.titleFr}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400 shrink-0">
                      {n.createdAt.slice(0, 16).replace('T', ' ')}
                    </span>
                  </div>
                  <p className="text-slate-600">{lang === 'ar' ? n.bodyAr : n.bodyFr}</p>
                </div>
              );
            })
          )}
        </div>
      </div>
    </SlideDrawer>
  );
}
