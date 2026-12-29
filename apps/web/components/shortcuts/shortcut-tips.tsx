'use client';
import * as React from 'react';
import { useCallScreenOpen } from '@/lib/call-screen';
import { pinnedSection } from '@/lib/section-url';
import { clientFrame } from '@/lib/workplace';
import { embedded } from '@/lib/embed';
import { motion, useReducedMotion } from 'motion/react';
import { Check, Keyboard, Lightbulb, X } from 'lucide-react';
import { shortcutAction, type ShortcutActionId } from '@sampledge/contracts';
import { Button, Dialog, DialogContent, cn } from '@sampledge/ui';
import { useT } from '@sampledge/i18n/react';
import {
  openShortcutHelp,
  shortcutKeyNow,
  shortcutWorksNow,
  useShortcutAsk,
  useShortcutPrefs,
  useShortcutRan,
} from '@/lib/shortcuts';
import { useCloseOnCallScreen } from '@/lib/call-screen';
import { Keys } from './keys';

/**
 * What you see around keyboard shortcuts (docs/shortcuts.md → Confirmation and tips):
 * - ShortcutToast: a small pill saying what a key just did ("✓ Open calls  Alt L").
 * - ShortcutConfirm: "End this call?" before a key ends, declines or removes something.
 * - ShortcutTips: a one-time tip per section with keys that work there.
 * - ShortcutTour: a short walk-through, from the tip, the key list or Settings.
 * Mount them once per signed-in screen. They leave without exit animations: an exit started
 * behind a dialog (inert) can stall and leave a stale copy on screen.
 */

// ── "It ran" pop-up

export function ShortcutToast() {
  const t = useT();
  const ran = useShortcutRan();
  const [shown, setShown] = React.useState<typeof ran>(null);
  const [leaving, setLeaving] = React.useState(false);
  // One pill at a time, replaced by the next key (no exit animations to pile up).
  React.useEffect(() => {
    if (!ran) return;
    setShown(ran);
    setLeaving(false);
    const fade = setTimeout(() => setLeaving(true), 1400);
    const gone = setTimeout(() => setShown(null), 1650);
    return () => {
      clearTimeout(fade);
      clearTimeout(gone);
    };
  }, [ran]);
  const action = shown ? shortcutAction(shown.id) : null;
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-6 z-[130] flex justify-center px-4"
    >
      {shown && action ? (
        <div
          key={shown.at}
          data-testid="shortcut-toast"
          className={cn(
            'flex items-center gap-2.5 rounded-full border border-border bg-surface-raised/95 py-1.5 pe-2 ps-2 text-label text-text shadow-lg backdrop-blur transition-[opacity,transform] duration-200',
            'animate-[sc-toast-in_180ms_var(--sc-ease-emphasized)] motion-reduce:animate-[sc-fade-in_120ms_linear]',
            leaving && 'translate-y-2 opacity-0',
          )}
        >
          <span className="flex size-6 items-center justify-center rounded-full bg-success/15 text-success">
            <Check className="size-3.5" aria-hidden />
          </span>
          <span className="max-w-[60vw] truncate">{t(action.label)}</span>
          <Keys combo={shown.combo} size="sm" />
        </div>
      ) : null}
    </div>
  );
}

// ── "Are you sure?" for keys that end or remove something

const ASK_TEXT: Partial<Record<ShortcutActionId, { title: string; body: string; yes: string }>> = {
  'call.leave': {
    title: 'Leave this call?',
    body: 'You pressed the key for Leave call.',
    yes: 'Leave call',
  },
  'call.decline': {
    title: 'Decline this call?',
    body: 'You pressed the key for Decline a call.',
    yes: 'Decline',
  },
};

export function ShortcutConfirm() {
  const t = useT();
  const [ask, answer] = useShortcutAsk();
  const reduce = useReducedMotion();
  const yesRef = React.useRef<HTMLButtonElement>(null);
  const action = ask ? shortcutAction(ask.id) : null;
  const text = ask
    ? (ASK_TEXT[ask.id] ?? {
        title: `${action?.label ?? 'Do this'}?`,
        body: 'You pressed a key for something that can’t be undone.',
        yes: action?.label ?? 'Yes',
      })
    : null;
  React.useEffect(() => {
    if (!ask) return;
    const back = document.activeElement as HTMLElement | null;
    yesRef.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        answer(false);
      }
    };
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      if (back?.isConnected) back.focus();
    };
  }, [ask, answer]);
  return (
    <>
      {ask && text ? (
        <motion.div
          key={ask.at}
          className="fixed inset-0 z-[140] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onPointerDown={(e) => e.target === e.currentTarget && answer(false)}
        >
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="shortcut-confirm-title"
            aria-describedby="shortcut-confirm-body"
            data-testid="shortcut-confirm"
            initial={reduce ? false : { opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
            className="w-[min(380px,100%)] rounded-2xl border border-border bg-surface p-5 text-text shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-danger/12 text-danger">
                <Keyboard className="size-4" aria-hidden />
              </span>
              <div className="min-w-0">
                <h2 id="shortcut-confirm-title" className="text-h3 font-semibold">
                  {t(text.title)}
                </h2>
                <p
                  id="shortcut-confirm-body"
                  className="mt-1 flex flex-wrap items-center gap-1.5 text-label font-normal text-text-muted"
                >
                  {t(text.body)} <Keys combo={ask.combo} size="sm" />
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              {/* The keys shown are part of each button: click or press, same thing. */}
              <Button variant="secondary" size="sm" onClick={() => answer(false)}>
                {t('Cancel')} <Keys combo="Escape" size="sm" />
              </Button>
              <Button
                ref={yesRef}
                variant="danger"
                size="sm"
                onClick={() => answer(true)}
                data-testid="shortcut-confirm-yes"
              >
                {t(text.yes)} <Keys combo="Enter" size="sm" className="[&_kbd]:text-text" />
              </Button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </>
  );
}

// ── First-time tips, one per section

/** Keys worth knowing on each section; a tip shows those that work for you there. */
const TIPS: Record<string, ShortcutActionId[]> = {
  start: ['app.palette', 'app.shortcuts', 'app.nextSection', 'app.newMessage'],
  messages: ['chat.write', 'chat.search', 'chat.next', 'chat.attach', 'chat.voice'],
  calls: ['app.findHere', 'app.calls', 'app.chat'],
  contacts: ['app.findHere', 'app.newMessage'],
  meetings: ['app.newHere', 'app.calendar'],
  tasks: ['app.newHere', 'app.findHere'],
  projects: ['app.newHere'],
  files: ['app.findHere'],
  feed: ['app.newHere', 'app.feed'],
  people: ['app.findHere', 'app.people'],
  games: ['app.findHere', 'app.games'],
  notifications: ['app.markAllRead', 'app.notifications'],
  settings: ['app.settings', 'app.save'],
};
const SEEN_KEY = 'sampconnect.shortcutTips';
function seenTips(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}
function markSeen(id: string) {
  try {
    const s = seenTips();
    s.add(id);
    localStorage.setItem(SEEN_KEY, JSON.stringify([...s]));
  } catch {
    /* private mode */
  }
}
/** Shows every tip again (Settings → "Show tips again"). */
export function resetShortcutTips() {
  try {
    localStorage.removeItem(SEEN_KEY);
  } catch {
    /* private mode */
  }
}
/** Keyboard tips only make sense with a keyboard and mouse (not on a phone or tablet). */
const hasKeyboard = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(hover: hover) and (pointer: fine)').matches;

export function ShortcutTips({
  section,
  onChangeTips,
}: {
  /** The open section ('messages', 'tasks'…). */
  section: string;
  /** Turns tips off for good (saved with your shortcut settings). */
  onChangeTips: (on: boolean) => void;
}) {
  const t = useT();
  const { prefs } = useShortcutPrefs();
  const reduce = useReducedMotion();
  const inCall = useCallScreenOpen();
  const [tip, setTip] = React.useState<{ id: string; keys: ShortcutActionId[] } | null>(null);
  React.useEffect(() => {
    setTip(null);
    // Not over one section shown inside SampForce's page (docs/sampforce-partner.md → One section inside SampForce),
    // and not in SampForce's chat panel at all: the panel is narrow and the card would sit on the message box.
    if (
      !prefs.tips ||
      !prefs.enabled ||
      !hasKeyboard() ||
      pinnedSection() ||
      clientFrame() ||
      embedded()
    )
      return;
    const seen = seenTips();
    // The very first visit gets the general tip; each section its own after that.
    const id = !seen.has('start') ? 'start' : TIPS[section] ? section : null;
    if (!id || seen.has(id)) return;
    // Give the screen a moment so its buttons (and their keys) are there.
    const timer = setTimeout(() => {
      const keys = (TIPS[id] ?? [])
        .filter((k) => shortcutWorksNow(k) && shortcutKeyNow(k))
        .slice(0, 3);
      if (keys.length) setTip({ id, keys });
    }, 1500);
    return () => clearTimeout(timer);
  }, [section, prefs.tips, prefs.enabled]);
  // Never over a call's controls; it comes back later.
  useCloseOnCallScreen(() => setTip(null));
  const close = () => {
    if (tip) markSeen(tip.id);
    setTip(null);
  };
  return (
    <>
      {tip && !inCall ? (
        <motion.aside
          key={tip.id}
          role="status"
          aria-label={t('Keyboard tip')}
          data-testid="shortcut-tip"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
          // Above the message box and its Send button (Kunal, 2026-12-28: nothing may cover the place you type),
          // and out of the way while a dialog is open.
          className="[body:has([role=dialog][data-state=open])_&]:hidden [body:has(.xp,[data-testid=live-stage],[data-testid=filter-panel])_&]:hidden fixed bottom-36 end-6 z-[75] w-[min(340px,calc(100vw-2rem))] rounded-2xl border border-border bg-surface p-4 text-text shadow-xl"
        >
          <div className="flex items-start gap-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#F5B83D]/15 text-[#C98A0B]">
              <Lightbulb className="size-4" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-label font-semibold">
                {tip.id === 'start' ? t('Faster with your keyboard') : t('Keys for this screen')}
              </p>
              <ul className="mt-2 space-y-1.5">
                {tip.keys.map((k) => (
                  <li key={k} className="flex items-center justify-between gap-3 text-label">
                    <span className="min-w-0 truncate text-text-muted">
                      {t(shortcutAction(k)?.label ?? k)}
                    </span>
                    <Keys combo={shortcutKeyNow(k)} size="sm" />
                  </li>
                ))}
              </ul>
            </div>
            <button
              type="button"
              onClick={close}
              aria-label={t('Close tip')}
              className="-me-1 -mt-1 flex size-7 items-center justify-center rounded-md text-text-subtle hover:bg-surface-raised hover:text-text"
            >
              <X className="size-4" />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-end gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                close();
                onChangeTips(false);
              }}
            >
              {t('No more tips')}
            </Button>
            {tip.id === 'start' ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  close();
                  openShortcutTour();
                }}
              >
                {t('Take the tour')}
              </Button>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  close();
                  openShortcutHelp('app');
                }}
              >
                {t('All keys')}
              </Button>
            )}
            <Button size="sm" onClick={close}>
              {t('Got it')}
            </Button>
          </div>
        </motion.aside>
      ) : null}
    </>
  );
}

// ── The tour

type Listener = () => void;
const tourStore = { open: false, listeners: new Set<Listener>() };
export function openShortcutTour() {
  tourStore.open = true;
  tourStore.listeners.forEach((l) => l());
}
function closeTour() {
  tourStore.open = false;
  tourStore.listeners.forEach((l) => l());
}

const TOUR: { title: string; body: string; keys: ShortcutActionId[] }[] = [
  {
    title: 'Open anything in two keys',
    body: 'The quick switcher finds chats, people and commands. Search everything looks through messages, files and more.',
    keys: ['app.palette', 'app.search'],
  },
  {
    title: 'Jump between sections',
    body: 'Alt with a letter opens a section. Alt with the arrow keys steps through the menu.',
    keys: ['app.chat', 'app.calls', 'app.calendar', 'app.tasks', 'app.nextSection'],
  },
  {
    title: 'Act on the screen you are on',
    body: 'The same keys create, search or mark read on whichever screen is open. Hover a button to see its key.',
    keys: ['app.newHere', 'app.findHere', 'app.markAllRead', 'app.save'],
  },
  {
    title: 'Chats and calls',
    body: 'Move between chats, start calls and control the call without the mouse. Leaving a call always asks first.',
    keys: ['chat.next', 'chat.search', 'chat.voice', 'call.mute', 'call.leave'],
  },
  {
    title: 'Make them yours',
    body: 'Change any key, turn single keys off and choose whether pop-ups and tips show, in Settings → Keyboard shortcuts.',
    keys: ['app.shortcuts', 'app.settings'],
  },
];

export function ShortcutTour({ onOpenSettings }: { onOpenSettings: () => void }) {
  const t = useT();
  const open = React.useSyncExternalStore(
    (l) => {
      tourStore.listeners.add(l);
      return () => tourStore.listeners.delete(l);
    },
    () => tourStore.open,
    () => false,
  );
  const { prefs } = useShortcutPrefs();
  const [step, setStep] = React.useState(0);
  React.useEffect(() => {
    if (open) setStep(0);
  }, [open]);
  const s = TOUR[step]!;
  const last = step === TOUR.length - 1;
  return (
    <Dialog open={open} onOpenChange={(o) => !o && closeTour()}>
      <DialogContent
        title={t(s.title)}
        description={t(s.body)}
        className="w-[min(480px,calc(100vw-2rem))]"
      >
        <div data-testid="shortcut-tour">
          <ul className="space-y-1.5">
            {s.keys.map((k) => {
              const combo = prefs.off.includes(k) ? null : shortcutKeyNow(k);
              return (
                <li
                  key={k}
                  className="flex items-center justify-between gap-3 rounded-lg bg-surface-sunken/70 px-3 py-2 text-label"
                >
                  <span className="min-w-0 truncate">{t(shortcutAction(k)?.label ?? k)}</span>
                  {combo ? (
                    <Keys combo={combo} size="sm" />
                  ) : (
                    <span className="text-meta text-text-subtle">{t('Off')}</span>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="mt-5 flex items-center justify-between gap-3">
            <div
              className="flex gap-1.5"
              aria-label={t('Step {n} of {total}', { n: step + 1, total: TOUR.length })}
            >
              {TOUR.map((_, i) => (
                <span
                  key={i}
                  className={cn(
                    'h-1.5 rounded-full transition-all duration-200',
                    i === step ? 'w-5 bg-accent' : 'w-1.5 bg-border-strong',
                  )}
                />
              ))}
            </div>
            <div className="flex gap-2">
              {step > 0 ? (
                <Button size="sm" variant="ghost" onClick={() => setStep(step - 1)}>
                  {t('Back')}
                </Button>
              ) : null}
              {last ? (
                <Button
                  size="sm"
                  onClick={() => {
                    closeTour();
                    onOpenSettings();
                  }}
                >
                  {t('Open settings')}
                </Button>
              ) : (
                <Button size="sm" onClick={() => setStep(step + 1)}>
                  {t('Next')}
                </Button>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
