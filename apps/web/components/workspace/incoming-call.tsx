'use client';
import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  BellOff,
  BellRing,
  BriefcaseBusiness,
  MessageSquare,
  Minimize2,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneMissed,
  PhoneOff,
  Users,
  Video,
  Volume2,
  X,
  VenetianMask,
} from 'lucide-react';
import {
  CALL_QUICK_REPLIES,
  ringtoneFor,
  type CallRingingEvent,
  type Conversation,
} from '@sampledge/contracts';
import { Avatar, Button, Tooltip, cn } from '@sampledge/ui';
import { FiltersFloat } from '@/components/filters/filter-panel';
import { useMemberCallBackground } from '@/lib/call-backgrounds';
import { usePreviewCamera } from '@/lib/camera-filters';
import { useCalls } from '@/lib/calls';
import { useTabCall } from '@/lib/call-session';
import { desktopApp } from '@/lib/desktop';
import { useAuth } from '@/lib/auth';
import { targetUrl } from '@/lib/notification-links';
import { playOnce, useCallSounds, useLoopingSound } from '@/lib/call-sounds';
import { useEngine, type DirectoryEntry } from '@/lib/engine';
import { useEmbedRinging } from '@/lib/embed';
import { useAnnounceCallScreen } from '@/lib/call-screen';
import { LogoMark } from '../brand';
import { TrackVideo } from './calls';
import { avatarOf, avatarUrl, conversationTitle, nameOf } from './helpers';
import { useCallChoices, useFeatureShown } from '@/lib/features';
import { otherAppOf } from '@/lib/company-apps';
import { sideName } from '@/lib/app-chats';
import { useViaApp } from '@/lib/company-apps';
import { embedAllows, embedHidden, embedNotify, embedded } from '@/lib/embed';

/** Initials for the big avatar when the caller has no photo. */
function initialsOf(name: string) {
  const p = name.trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] ?? '?') + (p.length > 1 ? (p.at(-1)?.[0] ?? '') : '')).toUpperCase();
}

/** Voice calls glow green, video calls violet; work calls get a gold edge. */
type Palette = { a: string; b: string; c: string; ring: string };
const PALETTES: Record<'audio' | 'video', Palette> = {
  audio: { a: '#12B981', b: '#0EA5A4', c: '#065F46', ring: 'rgba(18,185,129,0.55)' },
  video: { a: '#8B5CF6', b: '#3B82F6', c: '#312E81', ring: 'rgba(139,92,246,0.55)' },
};

/**
 * Incoming call: a full-window ringing screen with the caller's photo, name and headline, an
 * animated SampConnect mark, pulsing rings and big Accept / Decline buttons. Plays the ringtone
 * the person chose for this kind of call until it is answered, declined, cancelled or times
 * out. It can be shrunk to a corner card to keep working while it rings. When the tab is in the
 * background it also shows a system notification and flashes the tab title.
 */
export function IncomingCall({
  conversations,
  me,
  directory,
}: {
  conversations: Conversation[];
  me: string;
  directory: Map<string, DirectoryEntry>;
}) {
  const calls = useCalls();
  const { prefs } = useCallSounds();
  const reduce = useReducedMotion();
  // Opened inside an app: a call in another app's chat with the same person rings there, not here.
  const via = useViaApp();
  const elsewhere =
    !!via &&
    !!calls.incoming &&
    !conversations.some((c) => c.conversationId === calls.incoming!.conversationId);
  const ring = elsewhere ? null : calls.incoming;
  const [silenced, setSilenced] = React.useState<string | null>(null);
  const [compact, setCompact] = React.useState(false);
  const callId = ring?.call.callId ?? null;
  // Call waiting: a second call during a call shows as the small card, with the soft
  // waiting tone instead of the ringtone, so the call I'm in carries on.
  const inCall = useTabCall();
  const waiting = !!ring && !!inCall;
  React.useEffect(() => setCompact(waiting), [callId, waiting]);

  const conv = ring ? conversations.find((c) => c.conversationId === ring.conversationId) : null;
  const group = ring ? (ring.group ?? (!!conv && conv.kind !== 'dm')) : false;
  const kind = ring?.kind ?? 'business';
  // Inside SampForce only calls from SampForce people ring (lib/embed.ts); the call itself still shows in the panel.
  const allowed = !!ring && embedAllows(ring.callerId);
  const tone =
    ring && allowed && !ring.quiet && silenced !== callId
      ? waiting
        ? prefs.waitingTone === 'none'
          ? null
          : prefs.waitingTone
        : ringtoneFor(prefs, { media: ring.media, group, kind })
      : null;
  const sound = useLoopingSound(tone, {
    volume: waiting ? Math.round(prefs.volume * 0.5) : prefs.volume,
    vibrate: prefs.vibrate && allowed && !ring?.quiet && silenced !== callId && !waiting,
  });
  const caller = ring
    ? directory.has(ring.callerId)
      ? nameOf(ring.callerId, directory)
      : (ring.caller?.name ?? 'Someone')
    : '';
  const photo = ring
    ? (avatarOf(ring.callerId, directory) ?? avatarUrl(ring.caller?.avatarUrl))
    : null;
  const headline = ring ? (directory.get(ring.callerId)?.title ?? ring.caller?.headline) : null;
  const where = !conv
    ? null
    : conv.kind !== 'dm'
      ? conversationTitle(conv, me, directory)
      : conv.app
        ? sideName(conv.app)
        : null;

  // Inside a partner app: tell it a call rings, only for a caller of its circle (as for every other alert).
  useEmbedRinging(ring && allowed ? { callId: ring.call.callId, caller, media: ring.media } : null);
  // Decline pressed on the system notification while this tab is open.
  const declineRef = React.useRef(calls.decline);
  declineRef.current = calls.decline;
  React.useEffect(() => {
    const sw = navigator.serviceWorker;
    if (!callId || !sw) return;
    const on = (e: MessageEvent) => {
      if (e.data?.type === 'decline-call' && e.data.callId === callId)
        void declineRef.current(callId);
    };
    sw.addEventListener('message', on);
    return () => sw.removeEventListener('message', on);
  }, [callId]);
  useBackgroundAlert(ring, caller, where, allowed);
  // The full-screen ring closes any profile left open underneath (lib/call-screen.ts).
  useAnnounceCallScreen(!!ring && !compact);

  const accept = (video?: boolean) => {
    if (!ring) return;
    // Call waiting: join() hangs up the call I'm in first, like a phone's "End & accept".
    void calls.join(ring.call.callId, {
      answer: true,
      ...(video === undefined ? {} : { video }),
    });
  };
  const decline = () => ring && void calls.decline(ring.call.callId);
  const { engine } = useEngine();
  const can = useCallChoices(!!group);

  const pal = PALETTES[ring?.media ?? 'audio'];
  const label = `${group ? 'Group ' : ''}${ring?.media === 'video' ? 'video' : 'voice'} call`;

  return (
    <>
      <AnimatePresence>
        {ring && !compact ? (
          <motion.div
            key={ring.call.callId}
            role="alertdialog"
            aria-modal="true"
            aria-label={`Incoming ${label} from ${caller}`}
            data-call-surface
            data-testid="incoming-call"
            data-no-profile
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduce ? 0.1 : 0.35 }}
            data-account-overlay="interactive"
            className="pointer-events-auto fixed inset-0 z-[90] flex flex-col items-center justify-between overflow-hidden px-6 py-8 text-white"
            style={{ background: `radial-gradient(120% 90% at 50% 0%, ${pal.c} 0%, #070B14 70%)` }}
          >
            <Backdrop pal={pal} reduce={!!reduce} />

            {/* Top: brand and what kind of call */}
            <div className="relative z-10 flex w-full max-w-3xl items-center justify-between">
              <div className="flex items-center gap-2.5">
                <motion.span
                  animate={reduce ? undefined : { rotate: [0, -8, 8, -4, 0], scale: [1, 1.06, 1] }}
                  transition={{ duration: 1.6, repeat: Infinity, repeatDelay: 0.8 }}
                  className="inline-flex"
                >
                  <LogoMark className="size-9 drop-shadow-[0_0_14px_rgba(255,255,255,0.35)]" />
                </motion.span>
                <span className="font-display text-[17px] font-bold tracking-tight">
                  Samp<span className="font-semibold text-white/70">Connect</span>
                </span>
              </div>
              <div className="flex items-center gap-2">
                {kind === 'business' ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#F5B83D]/60 bg-[#F5B83D]/15 px-2.5 py-1 text-meta text-[#FCD58A]">
                    <BriefcaseBusiness className="size-3.5" /> Work
                  </span>
                ) : (
                  <span className="rounded-full border border-white/25 bg-white/10 px-2.5 py-1 text-meta text-white/85">
                    Personal
                  </span>
                )}
                <Tooltip content="Keep it ringing in a corner">
                  <button
                    className="rounded-full p-2 text-white/75 transition-colors hover:bg-white/10 hover:text-white"
                    aria-label="Minimize"
                    onClick={() => setCompact(true)}
                  >
                    <Minimize2 className="size-4" />
                  </button>
                </Tooltip>
              </div>
            </div>

            {ring.media === 'video' ? <SelfPreview /> : null}

            {/* Middle: who is calling */}
            <div className="relative z-10 flex flex-col items-center text-center">
              <div className="relative mb-7 grid place-items-center">
                {!reduce
                  ? [0, 1, 2].map((i) => (
                      <motion.span
                        key={i}
                        className="absolute rounded-full border-2"
                        style={{ borderColor: pal.ring, width: 168, height: 168 }}
                        initial={{ scale: 1, opacity: 0.7 }}
                        animate={{ scale: 2.1, opacity: 0 }}
                        transition={{
                          duration: 2.4,
                          repeat: Infinity,
                          delay: i * 0.8,
                          ease: 'easeOut',
                        }}
                      />
                    ))
                  : null}
                <motion.div
                  animate={reduce ? undefined : { scale: [1, 1.04, 1] }}
                  transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
                  className="relative size-[168px] overflow-hidden rounded-full p-[5px]"
                  style={{
                    background: `conic-gradient(from 0deg, ${pal.a}, ${pal.b}, #F5B83D, ${pal.a})`,
                  }}
                >
                  <div className="size-full overflow-hidden rounded-full bg-[#0B1020]">
                    {photo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={photo} alt="" className="size-full object-cover" />
                    ) : (
                      <span
                        className="grid size-full place-items-center font-display text-[56px] font-semibold"
                        style={{ background: `linear-gradient(135deg, ${pal.a}, ${pal.c})` }}
                      >
                        {initialsOf(caller)}
                      </span>
                    )}
                  </div>
                </motion.div>
                <motion.span
                  className="absolute -bottom-2 right-3 grid size-11 place-items-center rounded-full border-4 border-[#0B1020] text-white shadow-lg"
                  style={{ background: ring.media === 'video' ? pal.a : '#12B981' }}
                  animate={reduce ? undefined : { y: [0, -3, 0] }}
                  transition={{ duration: 1, repeat: Infinity }}
                >
                  {ring.media === 'video' ? (
                    <Video className="size-5" />
                  ) : (
                    <Phone className="size-5" />
                  )}
                </motion.span>
              </div>
              <p className="flex items-center gap-1.5 text-label uppercase tracking-[0.18em] text-white/70">
                {group ? <Users className="size-4" /> : <PhoneIncoming className="size-4" />}
                Incoming {label}
              </p>
              <h2 className="mt-2 max-w-[90vw] truncate font-display text-[40px] font-bold leading-tight tracking-tight">
                {caller}
              </h2>
              {headline ? <p className="mt-1 text-body text-white/75">{headline}</p> : null}
              {where ? <p className="mt-1 text-body text-white/70">in {where}</p> : null}
              <RingingDots />
              {ring.quiet ? (
                <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-meta text-white/80">
                  <BellOff className="size-3.5" /> Do Not Disturb is on, so this call is silent
                </p>
              ) : sound.blocked && tone ? (
                <button
                  onClick={() => sound.retry()}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-meta text-white hover:bg-white/25"
                >
                  <Volume2 className="size-3.5" /> Your browser held the ringtone. Click to hear it
                </button>
              ) : null}
            </div>

            {/* Bottom: answer or decline */}
            <div className="relative z-10 flex w-full max-w-xl flex-col items-center gap-6">
              <div className="flex w-full items-end justify-around">
                <RoundAction
                  shortcut="call.decline"
                  label="Decline"
                  onClick={decline}
                  className="bg-[#EF4444] shadow-[0_10px_40px_rgba(239,68,68,0.45)] hover:bg-[#DC2626]"
                  reduce={!!reduce}
                >
                  <PhoneOff className="size-8" />
                </RoundAction>
                {ring.media === 'video' && can.voice && can.video ? (
                  <RoundAction
                    label="Voice only"
                    onClick={() => accept(false)}
                    small
                    className="bg-white/15 hover:bg-white/25"
                    reduce={!!reduce}
                  >
                    <Phone className="size-6" />
                  </RoundAction>
                ) : null}
                <RoundAction
                  shortcut="call.accept"
                  label={ring.media === 'video' && can.video ? 'Accept video' : 'Accept'}
                  onClick={() => accept()}
                  className="bg-[#12B981] shadow-[0_10px_40px_rgba(18,185,129,0.55)] hover:bg-[#10A374]"
                  wiggle
                  reduce={!!reduce}
                  autoFocus
                >
                  {ring.media === 'video' && can.video ? (
                    <Video className="size-8" />
                  ) : (
                    <PhoneCall className="size-8" />
                  )}
                </RoundAction>
              </div>
              {tone || silenced === callId ? (
                <button
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-meta text-white/75 transition-colors hover:bg-white/10 hover:text-white"
                  onClick={() => setSilenced(silenced === callId ? null : callId)}
                >
                  {silenced === callId ? (
                    <>
                      <BellRing className="size-3.5" /> Ring again
                    </>
                  ) : (
                    <>
                      <BellOff className="size-3.5" /> Silence
                    </>
                  )}
                </button>
              ) : null}
              <QuickReplies
                key={callId}
                onSend={(text) => {
                  decline();
                  void engine.compose(ring.call.conversationId, text);
                }}
              />
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {ring && compact ? (
          <motion.div
            key={`c-${ring.call.callId}`}
            role="alertdialog"
            aria-label={`Incoming ${label} from ${caller}`}
            data-call-surface
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0 }}
            data-account-overlay="interactive"
            className="pointer-events-auto fixed right-4 top-4 z-[90] w-[min(380px,calc(100vw-2rem))] overflow-hidden rounded-2xl text-white shadow-2xl"
            style={{ background: `linear-gradient(135deg, ${pal.c}, #0B1020)` }}
          >
            <button
              className="flex w-full items-center gap-3 p-4 text-left"
              onClick={() => setCompact(false)}
            >
              <span className="relative">
                <span
                  className="absolute -inset-1 animate-ping rounded-full motion-reduce:animate-none"
                  style={{ background: pal.ring }}
                />
                <Avatar name={caller} src={photo} size="lg" userId={ring?.callerId} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-meta text-white/70">
                  {waiting ? `Call waiting · ${label}` : `Incoming ${label}`}
                  {where ? ` · ${where}` : ''}
                </span>
                <span className="block truncate font-display text-h3">{caller}</span>
              </span>
            </button>
            <div className="flex gap-2 border-t border-white/10 p-3">
              <Button
                variant="danger"
                size="sm"
                className="flex-1"
                onClick={decline}
                data-shortcut="call.decline"
              >
                <PhoneOff /> Decline
              </Button>
              <Button
                size="sm"
                className="flex-1 bg-[#12B981] text-white hover:bg-[#10A374]"
                onClick={() => accept()}
                data-shortcut="call.accept"
              >
                {ring.media === 'video' ? <Video /> : <Phone />}{' '}
                {waiting ? 'End & accept' : 'Accept'}
              </Button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <MissedCallNotice directory={directory} />
    </>
  );
}

/**
 * Your own camera while a video call rings (like FaceTime), so you can check how you look
 * before answering. The camera stays off until you tap (camera off by default,
 * CALL_CAMERA_ON_AT_JOIN). Uses the camera picked in call settings and stops when the ring ends.
 */
function SelfPreview() {
  const [on, setOn] = React.useState(false);
  const [filters, setFilters] = React.useState(false);
  const allowed = useFeatureShown('calls.backgrounds');
  const backgrounds = useMemberCallBackground();
  const { track, blocked, status } = usePreviewCamera(on, backgrounds);

  return (
    <div
      className="absolute right-4 top-20 z-20 aspect-video w-36 overflow-hidden rounded-xl border border-white/20 bg-black/40 shadow-2xl backdrop-blur sm:right-8 sm:w-56"
      data-testid="incoming-self-preview"
    >
      {track ? (
        <>
          <TrackVideo track={track} mirror />
          <span className="absolute bottom-1.5 left-1.5 rounded-md bg-black/55 px-1.5 py-0.5 text-[11px] text-white">
            You
          </span>
          {allowed ? (
            <button
              type="button"
              aria-label="Face filters, beauty and backgrounds"
              onClick={() => setFilters((o) => !o)}
              className="absolute bottom-1 right-1 grid size-9 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80"
            >
              <VenetianMask className="size-4" aria-hidden />
            </button>
          ) : null}
          {filters ? (
            <FiltersFloat
              ctl={backgrounds}
              camOn
              status={status}
              onClose={() => setFilters(false)}
            />
          ) : null}
        </>
      ) : (
        <button
          type="button"
          onClick={() => setOn(true)}
          className="flex size-full flex-col items-center justify-center gap-1 text-meta text-white/80 hover:bg-white/10"
        >
          <Video className="size-5" />
          {blocked ? 'Camera blocked' : 'Preview my camera'}
        </button>
      )}
    </div>
  );
}

function Backdrop({ pal, reduce }: { pal: Palette; reduce: boolean }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <motion.div
        className="absolute -left-1/4 top-1/4 size-[70vmax] rounded-full blur-3xl"
        style={{ background: `radial-gradient(circle, ${pal.a}55, transparent 60%)` }}
        animate={reduce ? undefined : { x: [0, 80, -40, 0], y: [0, -60, 30, 0] }}
        transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.div
        className="absolute -right-1/4 bottom-0 size-[60vmax] rounded-full blur-3xl"
        style={{ background: `radial-gradient(circle, ${pal.b}44, transparent 60%)` }}
        animate={reduce ? undefined : { x: [0, -70, 30, 0], y: [0, 40, -50, 0] }}
        transition={{ duration: 16, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.div
        className="absolute left-1/2 top-0 size-[40vmax] -translate-x-1/2 rounded-full blur-3xl"
        style={{ background: 'radial-gradient(circle, #F5B83D22, transparent 60%)' }}
        animate={reduce ? undefined : { opacity: [0.4, 0.9, 0.4] }}
        transition={{ duration: 6, repeat: Infinity }}
      />
      <div className="absolute inset-0 bg-[radial-gradient(transparent_55%,rgba(0,0,0,0.55))]" />
    </div>
  );
}

function RingingDots() {
  return (
    <span className="mt-4 inline-flex items-center gap-1.5 text-meta text-white/70" aria-hidden>
      Ringing
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="size-1.5 rounded-full bg-white/80"
          animate={{ opacity: [0.2, 1, 0.2], y: [0, -3, 0] }}
          transition={{ duration: 1.1, repeat: Infinity, delay: i * 0.18 }}
        />
      ))}
    </span>
  );
}

function RoundAction({
  label,
  onClick,
  className,
  children,
  small,
  wiggle,
  reduce,
  autoFocus,
  shortcut,
}: {
  shortcut?: 'call.accept' | 'call.decline';
  label: string;
  onClick: () => void;
  className: string;
  children: React.ReactNode;
  small?: boolean;
  wiggle?: boolean;
  reduce: boolean;
  autoFocus?: boolean;
}) {
  return (
    <div className="flex flex-col items-center gap-2">
      <motion.button
        type="button"
        aria-label={label}
        data-shortcut={shortcut}
        onClick={onClick}
        autoFocus={autoFocus}
        whileHover={{ scale: 1.08 }}
        whileTap={{ scale: 0.92 }}
        animate={wiggle && !reduce ? { rotate: [0, -12, 12, -10, 10, 0] } : undefined}
        transition={wiggle ? { duration: 0.9, repeat: Infinity, repeatDelay: 0.9 } : undefined}
        className={cn(
          'grid place-items-center rounded-full text-white outline-none ring-white/60 transition-colors focus-visible:ring-4',
          small ? 'size-14' : 'size-[76px]',
          className,
        )}
      >
        {children}
      </motion.button>
      <span className="text-meta text-white/80">{label}</span>
    </div>
  );
}

/**
 * While the tab is hidden: a system notification (click brings the tab forward) and a
 * flashing title, so a ringing call isn't missed behind other windows.
 */
function useBackgroundAlert(
  ring: CallRingingEvent | null,
  caller: string,
  where: string | null,
  allowed: boolean,
) {
  const callId = ring?.call.callId;
  const media = ring?.media;
  const { space } = useAuth();
  const conversationId = ring?.conversationId;
  React.useEffect(() => {
    if (!callId) return;
    // The shared notification link: this account, the chat and the call (docs/notifications.md).
    const url = targetUrl({ type: 'call', space, callId, conversationId });
    const original = document.title;
    let flip = false;
    const flash = setInterval(() => {
      if (!document.hidden) {
        document.title = original;
        return;
      }
      flip = !flip;
      document.title = flip ? `📞 ${caller} is calling…` : original;
    }, 1000);
    let note: Notification | null = null;
    const desktop = desktopApp();
    const show = async () => {
      // Inside SampForce: SampForce shows the call as its own card while its panel is closed; never a system one.
      if (embedded()) {
        if (allowed && embedHidden() && callId)
          embedNotify({
            id: `call-${callId}`,
            title: caller,
            body: `Incoming ${media === 'video' ? 'video' : 'voice'} call${where ? ` in ${where}` : ''}`,
            kind: 'call',
            app: otherAppOf(ring?.callerId),
            target: { type: 'call', space, callId, conversationId },
          });
        return;
      }
      if (!document.hidden) return;
      const body = `Incoming ${media === 'video' ? 'video' : 'voice'} call${where ? ` in ${where}` : ''}`;
      // Desktop app: a native notification that stays until answered; click opens the call.
      if (desktop) {
        desktop.notify({
          title: caller,
          body,
          tag: `call-${callId}`,
          url,
          requireInteraction: true,
          urgent: true,
        });
        return;
      }
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      try {
        const reg = await navigator.serviceWorker?.getRegistration();
        if (reg) {
          await reg.showNotification(caller, {
            body,
            tag: `call-${callId}`,
            requireInteraction: true,
            icon: '/app-icon/192',
            actions: [
              { action: 'answer', title: 'Answer' },
              { action: 'decline', title: 'Decline' },
            ],
            data: { url, callId },
          } as NotificationOptions);
          return;
        }
        note = new Notification(caller, { body, tag: `call-${callId}`, requireInteraction: true });
        note.onclick = () => window.focus();
      } catch {
        /* notifications not available */
      }
    };
    void show();
    document.addEventListener('visibilitychange', show);
    return () => {
      clearInterval(flash);
      document.title = original;
      document.removeEventListener('visibilitychange', show);
      desktop?.closeNotification(`call-${callId}`);
      note?.close();
      void navigator.serviceWorker
        ?.getRegistration()
        .then((reg) => reg?.getNotifications({ tag: `call-${callId}` }))
        .then((ns) => ns?.forEach((n) => n.close()))
        .catch(() => undefined);
    };
  }, [callId, media, caller, where, space, conversationId, allowed]);
}

/** "Missed call from …" with Call back, after a ring ends unanswered on this device. */
function MissedCallNotice({ directory }: { directory: Map<string, DirectoryEntry> }) {
  const calls = useCalls();
  const { prefs } = useCallSounds();
  const m = calls.missed;
  const id = m?.call.callId;
  React.useEffect(() => {
    if (!id) return;
    if (prefs.missed !== 'none' && !prefs.muteIncoming && !m?.quiet)
      playOnce(prefs.missed, prefs.volume);
    const t = setTimeout(() => calls.clearMissed(), 30_000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  if (!m) return null;
  const who = directory.has(m.callerId)
    ? nameOf(m.callerId, directory)
    : (m.caller?.name ?? 'Someone');
  return (
    <div
      role="status"
      data-testid="missed-call"
      data-account-overlay="interactive"
      className="pointer-events-auto fixed bottom-4 right-4 z-[85] flex w-[min(380px,calc(100vw-2rem))] items-center gap-3 rounded-xl border border-border-strong bg-surface-glass p-3 shadow-2xl backdrop-blur-2xl"
    >
      <span className="grid size-10 place-items-center rounded-full bg-danger/15 text-danger">
        <PhoneMissed className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-label text-text">
          Missed {m.media === 'video' ? 'video' : 'voice'} call
        </p>
        <p className="truncate text-meta text-text-muted">{who}</p>
      </div>
      <Button
        size="sm"
        onClick={() => {
          calls.clearMissed();
          void calls.start(m.conversationId, m.media);
        }}
      >
        <Phone /> Call back
      </Button>
      <button
        className="rounded-sm p-1 text-text-subtle hover:text-text"
        aria-label="Dismiss"
        onClick={() => calls.clearMissed()}
      >
        <X className="size-4" />
      </button>
    </div>
  );
}

/**
 * Decline with a message (docs/call-status.md): a few ready replies or your own words, sent
 * into the chat as you decline, like a phone's "Reply with message".
 */
function QuickReplies({ onSend }: { onSend: (text: string) => void }) {
  const [open, setOpen] = React.useState(false);
  const [own, setOwn] = React.useState('');
  if (!open)
    return (
      <button
        className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-meta text-white/75 transition-colors hover:bg-white/10 hover:text-white"
        onClick={() => setOpen(true)}
        data-testid="quick-replies-open"
      >
        <MessageSquare className="size-3.5" /> Reply with a message
      </button>
    );
  return (
    <div
      className="w-full max-w-md rounded-2xl border border-white/15 bg-black/30 p-3 backdrop-blur"
      data-testid="quick-replies"
    >
      <p className="mb-2 text-meta text-white/70">Decline and send:</p>
      <div className="flex flex-col gap-1.5">
        {CALL_QUICK_REPLIES.map((r) => (
          <button
            key={r}
            className="rounded-xl bg-white/10 px-3 py-2 text-left text-label text-white hover:bg-white/20"
            onClick={() => onSend(r)}
          >
            {r}
          </button>
        ))}
      </div>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(ev) => {
          ev.preventDefault();
          if (own.trim()) onSend(own.trim());
        }}
      >
        <input
          value={own}
          onChange={(ev) => setOwn(ev.target.value)}
          maxLength={500}
          placeholder="Write your own…"
          aria-label="Your own reply"
          className="h-9 min-w-0 flex-1 rounded-lg border border-white/20 bg-white/10 px-3 text-label text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40"
        />
        <Button size="sm" type="submit" disabled={!own.trim()}>
          Send
        </Button>
      </form>
    </div>
  );
}
