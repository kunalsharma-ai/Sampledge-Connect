'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { MessageSquare, Sparkles, X } from 'lucide-react';
import type { OnlineAlertEvent } from '@sampledge/contracts';
import { Avatar, Button } from '@sampledge/ui';
import { useEngineChange } from '@/lib/engine';
import { useNotificationPrefs } from '@/lib/notification-prefs';
import { playTone } from '@/lib/notification-sounds';
import { embedAllows } from '@/lib/embed';
import { avatarUrl } from '../workspace/helpers';

const SHOW_MS = 9000;
const MAX = 3;

/**
 * "X is online now" pop-ups (docs/team-status.md). The server decides who gets one (category
 * on, favourites or everyone, privacy, blocks, cooldown, cap); this shows it with the chosen
 * tone and a Message button. Stays while hovered; hidden tabs keep it until you come back.
 */
export function OnlineAlerts({ onMessage }: { onMessage(userId: string): void }) {
  const { prefs } = useNotificationPrefs();
  const [items, setItems] = React.useState<OnlineAlertEvent[]>([]);
  const live = React.useRef(prefs);
  live.current = prefs;

  useEngineChange(['onlineAlert'], (e) => {
    if (e.type !== 'onlineAlert') return;
    const a = e.alert;
    const p = live.current;
    if (!p.popups || !p.categories.online.inApp || !embedAllows(a.userId)) return;
    setItems((xs) => [a, ...xs.filter((x) => x.userId !== a.userId)].slice(0, MAX));
    if (p.sounds && a.sound) void playTone(`online:${a.alertId}`, a.sound, p.volume);
  });

  const close = (id: string) => setItems((xs) => xs.filter((x) => x.alertId !== id));

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 top-[72px] z-[70] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-3"
      data-testid="online-alerts"
      data-account-overlay=""
    >
      <AnimatePresence initial={false}>
        {items.map((a) => (
          <AlertCard
            key={a.alertId}
            a={a}
            onClose={() => close(a.alertId)}
            onMessage={() => {
              close(a.alertId);
              onMessage(a.userId);
            }}
          />
        ))}
      </AnimatePresence>
    </div>
  );
}

function AlertCard({
  a,
  onClose,
  onMessage,
}: {
  a: OnlineAlertEvent;
  onClose(): void;
  onMessage(): void;
}) {
  const [paused, setPaused] = React.useState(false);
  const [left, setLeft] = React.useState(SHOW_MS);
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;
  React.useEffect(() => {
    if (paused) return;
    const t = setInterval(() => {
      if (document.visibilityState !== 'hidden') setLeft((x) => Math.max(0, x - 100));
    }, 100);
    return () => clearInterval(t);
  }, [paused]);
  React.useEffect(() => {
    if (left === 0) closeRef.current();
  }, [left]);
  const first = a.displayName.split(' ')[0];
  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 40, scale: 0.94 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 40, scale: 0.94 }}
      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      role="status"
      data-testid="online-alert"
      className="pointer-events-auto relative overflow-hidden rounded-2xl p-[1.5px] shadow-2xl"
      style={{ background: 'linear-gradient(135deg, #34D399, #22C55E 40%, #06B6D4 75%, #A855F7)' }}
    >
      <div className="relative overflow-hidden rounded-[15px] bg-surface/95 backdrop-blur-xl">
        <span
          aria-hidden
          className="pointer-events-none absolute -left-10 -top-12 size-40 rounded-full bg-emerald-400/25 blur-2xl"
        />
        <div className="relative flex items-center gap-3 p-3.5 pr-10">
          <span className="relative shrink-0">
            <span
              aria-hidden
              className="absolute -inset-1.5 animate-ping rounded-full bg-emerald-400/30 motion-reduce:hidden"
            />
            <span className="relative block rounded-full bg-gradient-to-br from-emerald-300 to-green-600 p-[2.5px]">
              <span className="block rounded-full bg-surface p-[2px]">
                <Avatar
                  name={a.displayName}
                  who={a.userId}
                  src={avatarUrl(a.avatarUrl)}
                  presence="available"
                  presenceLabel="Available"
                  size="md"
                />
              </span>
            </span>
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              <Sparkles className="size-3" aria-hidden /> Online now
            </p>
            <p className="truncate text-label font-semibold text-text">
              {a.displayName} is online now
            </p>
            <p className="truncate text-meta text-text-subtle">
              {a.reason === 'login' ? 'Just signed in' : 'Back and available'}
              {a.title ? ` · ${a.title}` : ''}
            </p>
          </div>
        </div>
        <div className="relative flex gap-2 px-3.5 pb-3.5">
          <Button size="sm" className="flex-1" onClick={onMessage}>
            <MessageSquare /> Message {first}
          </Button>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Later
          </Button>
        </div>
        <button
          onClick={onClose}
          aria-label="Dismiss"
          className="absolute right-2 top-2 grid size-7 place-items-center rounded-full text-text-subtle hover:bg-surface-raised hover:text-text"
        >
          <X className="size-4" />
        </button>
        <span
          aria-hidden
          className="absolute bottom-0 left-0 h-[3px] bg-gradient-to-r from-emerald-400 to-cyan-400 transition-[width] duration-100 ease-linear"
          style={{ width: `${(left / SHOW_MS) * 100}%` }}
        />
      </div>
    </motion.div>
  );
}
