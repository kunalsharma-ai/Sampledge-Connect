'use client';
import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { LockKeyhole, Sparkles } from 'lucide-react';
import {
  chatSideSound,
  type ChatSide,
  type Conversation,
  type PartnerProduct,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { cn, useToast } from '@sampledge/ui';
import { useAccountEntry } from '@/lib/accounts';
import { rememberSide, sideName, sideVars, type AppDock } from '@/lib/app-chats';
import { useAccountView } from '@/lib/auth';
import { usePartnerApps } from '@/lib/partner-apps';
import { preloadUiSound } from '@/lib/notification-sounds';
import { rememberMode, type ChatSides } from '@/lib/social-side';
import { LogoMark } from '../brand';
import { SampAppLogo } from '../samp-app-logo';

/** The mark of a side: the official SampConnect or app logo, or the Social sparkle. */
export function SideMark({ side, size = 24 }: { side: ChatSide; size?: number }) {
  if (side === 'social')
    return (
      <Sparkles
        aria-hidden
        className="text-[#7c3aed]"
        style={{ width: size * 0.78, height: size * 0.78 }}
      />
    );
  if (side === 'sc')
    return (
      <span className="block shrink-0" style={{ width: size, height: size }}>
        <LogoMark className="size-full" />
      </span>
    );
  return (
    <SampAppLogo
      app={side}
      size={size}
      still
      entrance={false}
      hover={false}
      on="light"
      decorative
      initial
    />
  );
}

/** A mark on its white tile, readable on every colour and theme. */
export function SideTile({
  side,
  size = 30,
  className,
}: {
  side: ChatSide;
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      data-side={side}
      className={cn('grid shrink-0 place-items-center bg-white shadow-sm', className)}
      style={{ width: size, height: size, borderRadius: size * 0.3 }}
    >
      <SideMark side={side} size={Math.round(size * 0.86)} />
    </span>
  );
}

/** Messages of the side you leave are gone after this long; only then does the other side open. */
const LEAVE_MS = 170;
/** The logo's moment (sc-side-logo in globals.css). The new messages come in after it, never under it. */
const WAVE_MS = 760;
const ARRIVE_MS = 520;
/** Last switch in this tab: the Social side opens in the other account, which plays the arrival. */
let lastSwitch: { side: ChatSide; at: number } | null = null;

export interface DockSwitch {
  /** The tab shown as chosen (moves at once, before the chat opens). */
  shown: ChatSide;
  busy: boolean;
  /** `out`: no messages on screen, the logo plays. `in`: the new side's messages come in. */
  phase: 'out' | 'in' | undefined;
  /** Set while the logo plays; `n` restarts it and `late` is how much of it has already played (ms). */
  wave: { side: ChatSide; n: number; late: number } | null;
  go: (to: ChatSide) => void;
}

/** Moves between the sides of a direct chat, starting a side's chat the first time it is opened. */
export function useDockSwitch(
  dock: AppDock | null,
  sides: ChatSides | null,
  /** Your work account's API; the chat it returns is stored there. */
  startApp: (peer: string, app: PartnerProduct | null) => Promise<Conversation>,
  onOpen: (target: Record<string, unknown>) => void,
  /** Plays the side's sound (the person's sound settings decide). */
  playSound: (side: ChatSide) => void,
): DockSwitch {
  const t = useT();
  const { toast } = useToast();
  const { visible } = useAccountView();
  const reduced = useReducedMotion();
  const network = useAccountEntry('network');
  const current = dock?.current ?? 'sc';
  const [picked, setPicked] = React.useState<ChatSide | null>(null);
  const [leaving, setLeaving] = React.useState(false);
  const [wave, setWave] = React.useState<DockSwitch['wave']>(null);
  const n = React.useRef(0);

  // Arrived (or moved to another person): the chat on screen is the truth again.
  React.useEffect(() => {
    setPicked(null);
    setLeaving(false);
  }, [dock?.personKey, current, visible]);

  const spread = React.useCallback(
    (side: ChatSide, late = 0) => {
      if (!reduced && late < WAVE_MS) setWave({ side, n: ++n.current, late });
    },
    [reduced],
  );
  React.useEffect(() => {
    if (!wave) return;
    const id = setTimeout(() => setWave(null), WAVE_MS - wave.late);
    return () => clearTimeout(id);
  }, [wave]);
  React.useLayoutEffect(() => {
    if (!visible || !dock || !lastSwitch || Date.now() - lastSwitch.at > 1200) return;
    // The other account goes on where the first one was, so the logo plays once.
    if (lastSwitch.side === dock.current) spread(dock.current, Date.now() - lastSwitch.at);
    lastSwitch = null;
  }, [visible, dock, spread]);

  const out = leaving || !!wave;
  const was = React.useRef(out);
  const [arriving, setArriving] = React.useState(false);
  React.useLayoutEffect(() => {
    if (was.current === out) return;
    was.current = out;
    setArriving(!out);
    if (out) return;
    const id = setTimeout(() => setArriving(false), ARRIVE_MS);
    return () => clearTimeout(id);
  }, [out]);

  const go = async (to: ChatSide) => {
    if (!dock || picked || to === dock.current) return;
    setPicked(to);
    setLeaving(true);
    const at = Date.now();
    spread(to);
    // Only this tap sounds: a side that opens by itself, or on another device, never does.
    playSound(to);
    const left = new Promise((r) => setTimeout(r, reduced ? 0 : LEAVE_MS));
    const tab = dock.tabs.find((x) => x.id === to);
    const crossing = (to === 'social') !== (dock.current === 'social');
    try {
      let chat = tab?.conversation ?? null;
      if (!chat && to === 'social') {
        const from = sides?.work ?? null;
        if (!from || !network) throw new Error(t('Social isn’t ready yet. Try again in a moment.'));
        chat = await network.call<Conversation>('POST', '/v1/network/social-side', {
          workConversationId: from.conversationId,
        });
        await network.db.conversations.put(chat);
        void network.engine.syncNow();
      } else if (!chat)
        chat = await startApp(dock.peer, to === 'sc' ? null : (to as PartnerProduct));
      await left;
      // The list opens this person where you left them (docs/app-chats.md).
      for (const x of dock.tabs)
        if (x.id !== 'social' && x.conversation)
          rememberMode(x.conversation.conversationId, to === 'social' ? 'social' : 'work');
      if (to !== 'social') rememberSide(dock.peer, to);
      if (crossing) lastSwitch = { side: to, at };
      onOpen({
        space: to === 'social' ? 'network' : 'work',
        type: 'message',
        conversationId: chat.conversationId,
      });
    } catch (e) {
      setPicked(null);
      setLeaving(false);
      toast({
        title: t('Couldn’t open the {app} chat', { app: sideName(to) }),
        description: (e as Error).message,
        tone: 'danger',
      });
    }
  };

  return {
    shown: picked ?? current,
    busy: !!picked,
    phase: out ? 'out' : arriving ? 'in' : undefined,
    wave,
    go: (to) => void go(to),
  };
}

/**
 * The app switch under a direct chat's header (docs/app-chats.md): SampConnect, the Samp apps you both have an account in, then the
 * Social side. The chosen tab opens to its logo and name on the app's colour.
 */
export function ChatDock({ dock, sw, name }: { dock: AppDock; sw: DockSwitch; name: string }) {
  const t = useT();
  const reduced = useReducedMotion();
  const ref = React.useRef<HTMLDivElement>(null);
  // With many apps the row scrolls: the chosen one stays in sight, also when it is opened from elsewhere.
  React.useEffect(() => {
    const row = ref.current?.parentElement;
    const tab = ref.current?.querySelector<HTMLElement>(`[data-dock-tab="${sw.shown}"]`);
    if (!row || !tab || row.scrollWidth <= row.clientWidth) return;
    const by = tab.getBoundingClientRect();
    const box = row.getBoundingClientRect();
    row.scrollBy({
      left: by.left - box.left - (box.width - by.width) / 2,
      behavior: reduced ? 'auto' : 'smooth',
    });
  }, [sw.shown, dock.personKey, dock.tabs.length, reduced]);
  const spring = reduced
    ? { duration: 0 }
    : ({ type: 'spring', stiffness: 420, damping: 30 } as const);
  return (
    <div className="sc-dock-row relative z-10 flex shrink-0 overflow-x-auto border-b border-border px-3 pb-2.5 pt-2">
      <span
        aria-hidden
        className="ml-auto mr-2.5 shrink-0 self-center text-label text-text-muted max-sm:hidden"
      >
        {t('Send to')}
      </span>
      <div
        ref={ref}
        role="radiogroup"
        aria-label={t('Send to {name} in', { name })}
        aria-busy={sw.busy}
        data-testid="chat-dock"
        data-side={dock.current}
        className="relative mr-auto flex h-12 shrink-0 max-sm:ml-auto items-center rounded-[18px] border border-border bg-surface p-1 shadow-md"
        onKeyDown={(e) => {
          const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
          if (!step) return;
          e.preventDefault();
          const at = dock.tabs.findIndex((x) => x.id === sw.shown);
          const next = dock.tabs[(at + step + dock.tabs.length) % dock.tabs.length]!;
          ref.current?.querySelector<HTMLElement>(`[data-dock-tab="${next.id}"]`)?.focus();
          sw.go(next.id);
        }}
      >
        {dock.tabs.map((tab) => {
          const on = sw.shown === tab.id;
          const label = sideName(tab.id);
          const what =
            tab.id === 'sc'
              ? t('Only in SampConnect')
              : tab.id === 'social'
                ? t(
                    'Social: your private side, with its own history. Your organization can’t see it.',
                  )
                : t('Sends to {name} in {app}. You don’t need to open {app}.', {
                    name,
                    app: label,
                  });
          return (
            <React.Fragment key={tab.id}>
              {tab.id === 'social' ? (
                <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-border" />
              ) : null}
              <button
                type="button"
                role="radio"
                aria-checked={dock.current === tab.id}
                aria-label={
                  tab.unread ? t('{mode}, {n} unread', { mode: label, n: tab.unread }) : label
                }
                title={what}
                tabIndex={sw.shown === tab.id ? 0 : -1}
                data-dock-tab={tab.id}
                data-testid={`chat-dock-${tab.id}`}
                onPointerEnter={() => preloadUiSound(chatSideSound(tab.id))}
                onClick={() => sw.go(tab.id)}
                className="group/tab relative flex h-10 items-center rounded-[14px] px-[5px] outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {/* The colour opens inside its own tab: nothing slides over the other logos. */}
                <motion.span
                  aria-hidden
                  className="sc-side-fill absolute inset-0 rounded-[14px]"
                  style={sideVars(tab.id)}
                  initial={false}
                  animate={{ opacity: on ? 1 : 0 }}
                  transition={{ duration: reduced ? 0 : 0.22 }}
                />
                <motion.span
                  className={cn(
                    'relative transition-transform duration-200 motion-reduce:transition-none',
                    !on && 'group-hover/tab:-translate-y-0.5',
                  )}
                  animate={
                    on && !reduced
                      ? {
                          y: [0, -2, 0],
                          rotate: [0, -10, 6, 0],
                          scale: [0.86, 1.12, 1],
                        }
                      : { y: 0, rotate: 0, scale: 1 }
                  }
                  transition={{ duration: on && !reduced ? 0.55 : 0 }}
                  initial={false}
                >
                  <SideTile side={tab.id} />
                </motion.span>
                <motion.span
                  className="relative overflow-hidden whitespace-nowrap text-label font-semibold text-white"
                  initial={false}
                  animate={{ width: on ? 'auto' : 0, opacity: on ? 1 : 0 }}
                  transition={spring}
                  aria-hidden
                >
                  <span className="block max-w-[10.5rem] truncate pl-2 pr-1.5">{label}</span>
                </motion.span>
                {tab.unread && !on ? (
                  <span
                    aria-hidden
                    data-testid={`chat-dock-unread-${tab.id}`}
                    className="sc-pop-in absolute -right-0.5 -top-0.5 min-w-[17px] rounded-full bg-[#dc2626] px-1 text-center text-[10px] font-bold leading-[17px] text-white ring-2 ring-surface"
                  >
                    {tab.unread > 99 ? '99+' : tab.unread}
                  </span>
                ) : null}
              </button>
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}

/** Behind the messages: the side's soft glow, its faint logo, and the colour that spreads on a switch. */
export function SideBackdrop({ side, wave }: { side: ChatSide; wave: DockSwitch['wave'] }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-[5] overflow-hidden">
      <span className="sc-side-glow absolute inset-0" />
      <span className="sc-side-watermark absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        {side === 'sc' ? (
          <LogoMark className="size-60" tile={false} />
        ) : (
          <SideMark side={side} size={220} />
        )}
      </span>
      {wave ? <span key={wave.n} className="sc-side-wave" style={sideVars(wave.side)} /> : null}
    </div>
  );
}

const SPARKS = Array.from({ length: 12 }, (_, i) => i);
/**
 * Over the messages for a moment after a tap on the switch: the app's logo lands in the middle, a ring opens around it
 * and sparks in the app's colours fly out. Never shown with reduced motion (`wave` stays null then).
 */
export function SideBurst({ wave }: { wave: DockSwitch['wave'] }) {
  if (!wave) return null;
  return (
    <div
      key={wave.n}
      aria-hidden
      data-testid="side-burst"
      className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
      style={{ ...sideVars(wave.side), '--late': `${-wave.late}ms` } as React.CSSProperties}
    >
      <span className="sc-side-burst">
        <span className="sc-side-burst__ring" />
        {SPARKS.map((i) => (
          <i
            key={i}
            style={{ '--a': `${i * 30}deg`, '--far': i % 2 ? 1 : 0.72 } as React.CSSProperties}
          />
        ))}
        <span className="sc-side-burst__logo">
          <SideTile side={wave.side} size={88} className="shadow-xl" />
        </span>
        <span className="sc-side-burst__name sc-side-fill">{sideName(wave.side)}</span>
      </span>
    </div>
  );
}

/**
 * Tells screen readers where the messages go now. On screen the open tab, the colours and "Message Manish in SampForce"
 * say it, so nothing has to lie over the messages.
 */
export function SideStatus({ side }: { side: ChatSide }) {
  const t = useT();
  return (
    <span role="status" className="sr-only" data-testid="chat-side-status">
      {side === 'sc'
        ? t('Only in SampConnect')
        : side === 'social'
          ? t('Private to you two')
          : t('This chat is in {app}', { app: sideName(side) })}
    </span>
  );
}

/** The first time you open a side. */
export function SideEmptyState({ side, name }: { side: ChatSide; name: string }) {
  const t = useT();
  const app = sideName(side);
  return (
    <div className="flex flex-1 items-center justify-center p-6" data-testid="side-empty">
      <div className="flex max-w-sm flex-col items-center gap-3 text-center">
        <span className="sc-side-fill sc-pop-in grid size-16 place-items-center rounded-2xl shadow-lg motion-reduce:animate-none">
          <SideTile side={side} size={44} />
        </span>
        <h2 className="font-display text-h3 text-text">
          {side === 'sc'
            ? t('Only you and {name}, in SampConnect', { name })
            : t('Your {app} chat with {name}', { app, name })}
        </h2>
        <p className="text-label font-normal text-text-muted">
          {side === 'sc'
            ? t('Messages here stay in SampConnect. They don’t show in any of your other apps.')
            : t('Messages here show in {app} and in SampConnect, never in your other apps.', {
                app,
              })}
        </p>
      </div>
    </div>
  );
}

/** "works in SampForce, SampBidx": the apps you share with this person, with their logos. */
export function SharedAppMarks({ apps }: { apps: readonly PartnerProduct[] }) {
  usePartnerApps();
  const names = apps.map(sideName).join(', ');
  if (!apps.length) return null;
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 @max-[30rem]:hidden"
      role="img"
      aria-label={names}
      title={names}
      data-testid="shared-app-marks"
    >
      {apps.map((a) => (
        <SideTile key={a} side={a} size={19} />
      ))}
    </span>
  );
}

/** Beside the dock's Social side: who can't see it. */
export function DockPrivacyNote() {
  const t = useT();
  return (
    <span className="flex shrink-0 items-center gap-1 text-meta text-text-subtle">
      <LockKeyhole className="size-3" aria-hidden />
      {t('Your organization can’t see this side')}
    </span>
  );
}
