'use client';
import * as React from 'react';
import { AnimatePresence } from 'motion/react';
import { ClipboardList, UserRound, type LucideIcon } from 'lucide-react';
import { DEFAULT_NOTIFICATION_PREFS, supportSays, toneFor } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import {
  afterPopup,
  dueForPopup,
  keepPopupMemory,
  mayNotCover,
  panelNewsHint,
  panelNewsLine,
  popupMemory,
  usePanelNews,
  type PanelNewsItem,
  type PanelNewsKind,
} from '@/lib/panel-news';
import { useConnect } from '@/lib/connect';
import { playTone } from '@/lib/notification-sounds';
import { takeSoftSound } from '@/lib/soft-sounds';
import { relativeShort } from '../workspace/helpers';
import {
  NotificationPopup,
  lookScale,
  popupContainerClass,
  type PopupData,
} from '../notifications/popup';
import { useTeenPrefs } from './teen-prefs';

const LOOK: Record<PanelNewsKind, { icon: LucideIcon; from: string; to: string; label: string }> = {
  survey: { icon: ClipboardList, from: '#1D4ED8', to: '#0E7490', label: 'Your panel' },
  profile: { icon: UserRound, from: '#6D28D9', to: '#A21CAF', label: 'Your panel' },
};

/** The rows on top of the bell and of the Alert list. Nothing while the dashboard has no news. */
export function PanelNewsRows({
  userId,
  onlyNew = false,
  onOpened,
  className,
}: {
  userId: string;
  onlyNew?: boolean;
  onOpened?: () => void;
  className?: string;
}) {
  const news = usePanelNews(userId);
  return news.items
    .filter((i) => !onlyNew || i.isNew)
    .map((i) => {
      const { icon: Icon, from, to } = LOOK[i.kind];
      return (
        <li key={i.kind} data-testid="panel-news" data-kind={i.kind} data-new={i.isNew}>
          <button
            type="button"
            onClick={() => {
              onOpened?.();
              news.open(i.kind);
            }}
            className={cn(
              'flex w-full items-start gap-3 rounded-lg px-2.5 py-2.5 text-start transition-colors hover:bg-surface-raised',
              i.isNew && 'bg-accent-soft',
              className,
            )}
          >
            <span
              className="grid size-9 shrink-0 place-items-center rounded-full text-white"
              style={{ background: `linear-gradient(135deg, ${from}, ${to})` }}
            >
              <Icon className="size-[18px]" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-meta font-semibold text-text">{panelNewsLine(i)}</span>
              <span className="block text-meta text-text-muted">
                {panelNewsHint(i, news.panel)}
              </span>
              <span className="mt-0.5 block text-[11px] text-text-subtle">
                {relativeShort(i.at)}
              </span>
            </span>
            {i.isNew ? (
              <span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent" aria-label="Unread" />
            ) : null}
          </button>
        </li>
      );
    });
}

/** One pop-up for everything that is new, in the shape NotificationPopup draws. */
export function panelPopupOf(due: PanelNewsItem[], panel: string | null) {
  const [first, second] = due as [PanelNewsItem, PanelNewsItem?];
  return {
    id: 'panel-news',
    category: 'announcements' as const,
    title: panelNewsLine(first),
    body: second ? `Also: ${panelNewsLine(second).toLowerCase()}.` : panelNewsHint(first, panel),
    avatar: null,
    tint: LOOK[first.kind],
    kind: first.kind,
  };
}

/**
 * Says when a pop-up is due: at most one in half an hour and three a day, never over a live match or an open window,
 * and not while the person is quiet or at night. What has to wait is tried again; the bell has it at once.
 */
export function usePanelPopup(
  userId: string,
  quiet: boolean,
  /** Shows it, with its soft sound. */
  show: (popup: ReturnType<typeof panelPopupOf>) => void,
) {
  const news = usePanelNews(userId);
  const rule = useConnect()?.surveyNews;
  const now = React.useRef({ news, quiet, show, rule });
  now.current = { news, quiet, show, rule };
  const newest = news.items.map((i) => `${i.kind}${i.at}${i.isNew}`).join('|');
  React.useEffect(() => {
    if (!newest) return;
    const look = () => {
      const { news: n, quiet: q, show: s, rule: r } = now.current;
      const busy = q || r?.on === false || mayNotCover() || document.visibilityState !== 'visible';
      // Read again just before: another tab may have shown it.
      const mem = popupMemory(userId);
      const due = dueForPopup(n.items, { ...mem, muted: n.muted }, Date.now(), busy, r?.perDay);
      if (!due.length) return;
      keepPopupMemory(userId, afterPopup(mem, due, Date.now()));
      // Off in MADP, at night, or too many already: it only stands in the bell.
      if (r && (!r.sound || !takeSoftSound(userId, r.allPerDay))) return;
      s(panelPopupOf(due, n.panel));
    };
    const first = setTimeout(look, 3000);
    const again = setInterval(look, 15_000);
    return () => {
      clearTimeout(first);
      clearInterval(again);
    };
  }, [newest, userId]);
}

/** What a pop-up of the news of the panel sounds like. */
export const PANEL_NEWS_TONE = 'tone-note';
type TeenPopup = Omit<PopupData, 'id'> & { id: string; open: () => void };

/** Teens have no notification centre: only the news of their panel and the answers of the Support Team. */
export function TeenPanelPopup({
  support,
  onSupport,
}: {
  /** New answers of the team; null while its chat is open. */
  support: number | null;
  onSupport: () => void;
}) {
  const me = useAuth().session!.user.userId;
  const news = usePanelNews(me);
  const { prefs } = useTeenPrefs();
  const [popup, setPopup] = React.useState<TeenPopup | null>(null);
  const [paused, setPaused] = React.useState(false);
  const ring = (id: string, tone: string) =>
    void (prefs.sounds && playTone(id, tone, prefs.volume));
  usePanelPopup(me, false, (p) => {
    setPopup({ ...p, open: () => news.open(p.kind) });
    ring(`${p.kind}${Date.now()}`, PANEL_NEWS_TONE);
  });
  const had = React.useRef(support);
  React.useEffect(() => {
    const more = support !== null && support > (had.current ?? 0);
    had.current = support;
    if (!more || !prefs.categories.support.inApp) return;
    const id = `support${Date.now()}`;
    setPopup({
      id,
      category: 'support',
      title: 'Support Team',
      body: supportSays(false),
      avatar: null,
      open: onSupport,
    });
    ring(id, toneFor(prefs, 'support') ?? 'none');
  }, [support]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    if (!popup || paused) return;
    const t = setTimeout(() => setPopup(null), 8000);
    return () => clearTimeout(t);
  }, [popup, paused]);
  const { look } = DEFAULT_NOTIFICATION_PREFS;
  return (
    <div
      aria-live="polite"
      className={cn('pointer-events-none fixed z-[80]', popupContainerClass(look))}
      style={{ width: `min(${Math.round(3.8 * lookScale(look))}px, calc(100vw - 2rem))` }}
    >
      <AnimatePresence>
        {popup ? (
          <NotificationPopup
            key={popup.id + popup.title}
            data={popup}
            look={look}
            durationMs={8000}
            paused={paused}
            onPause={setPaused}
            onClose={() => setPopup(null)}
            onOpen={() => {
              setPopup(null);
              popup.open();
            }}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}
