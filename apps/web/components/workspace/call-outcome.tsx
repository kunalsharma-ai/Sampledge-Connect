'use client';
import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  MessageSquare,
  Mic,
  Phone,
  PhoneMissed,
  PhoneOff,
  RotateCcw,
  SignalZero,
  Video,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  CALL_OUTCOME_INFO,
  MAX_VOICEMAIL_MS,
  announcementFor,
  type Call,
  type CallOutcomeInfo,
  type Conversation,
} from '@sampledge/contracts';
import { useI18n } from '@sampledge/i18n/react';
import { Avatar, Button, cn } from '@sampledge/ui';
import { useCalls } from '@/lib/calls';
import { useCallSounds } from '@/lib/call-sounds';
import { announcementText, playAnnouncement, stopAnnouncement } from '@/lib/call-announcer';
import { usePresenceLine } from '@/lib/presence';
import { useAuth } from '@/lib/auth';
import { apiRequest } from '@/lib/api';
import { uploadFile } from '@/lib/uploads';
import type { RecordedClip } from '@/lib/recorder';
import { RecordClipDialog } from './recordings';
import type { DirectoryEntry } from '@/lib/engine';
import { avatarOf, conversationTitle } from './helpers';

const ICONS: Record<CallOutcomeInfo['icon'], React.ComponentType<{ className?: string }>> = {
  'phone-missed': PhoneMissed,
  'phone-busy': Phone,
  'phone-declined': PhoneOff,
  'wifi-off': WifiOff,
  'signal-off': SignalZero,
  alert: AlertTriangle,
};

const TONES: Record<CallOutcomeInfo['tone'], { chip: string; glow: string }> = {
  neutral: { chip: 'border-white/20 bg-white/10 text-white', glow: '#3B82F6' },
  warning: { chip: 'border-amber-300/50 bg-amber-400/15 text-amber-100', glow: '#F59E0B' },
  danger: { chip: 'border-rose-300/50 bg-rose-500/15 text-rose-100', glow: '#F43F5E' },
};

/**
 * The status screen after a call I made isn't picked up or can't connect
 * (docs/call-status.md): their photo, a clear heading and icon, the voice announcement (in my
 * chosen language, voice and speed, with the words on screen too), their last seen where
 * they allow it, and Call again / Message. Declined and dropped calls show text only.
 */
export function CallOutcomeScreen({
  conversations,
  me,
  directory,
  onOpenConversation,
}: {
  conversations: Conversation[];
  me: string;
  directory: Map<string, DirectoryEntry>;
  onOpenConversation(id: string): void;
}) {
  const calls = useCalls();
  const { prefs } = useCallSounds();
  const { language, t } = useI18n();
  const reduce = useReducedMotion();
  const o = calls.outcome;
  const conv = o ? conversations.find((c) => c.conversationId === o.conversationId) : null;
  const peer = conv?.kind === 'dm' ? (conv.memberIds.find((id) => id !== me) ?? null) : null;
  const lastSeen = usePresenceLine(peer);
  const [speaking, setSpeaking] = React.useState(false);
  const voicemail = useLeaveVoicemail(o?.voicemailCallId ?? null, o?.conversationId ?? null);

  const key = o?.key ?? null;
  React.useEffect(() => {
    if (!o) return;
    const started = playAnnouncement({
      key: o.key,
      outcome: o.outcome,
      prefs,
      appLanguage: language,
      onDone: () => setSpeaking(false),
    });
    setSpeaking(started);
    // Answered elsewhere, closed or replaced: never keep talking.
    return () => stopAnnouncement();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Nobody reads it for long: it closes itself after a minute (not while leaving a message).
  const busyWithMessage = voicemail.state === 'recording' || voicemail.state === 'sending';
  React.useEffect(() => {
    if (!key || busyWithMessage) return;
    const timer = setTimeout(() => calls.clearOutcome(), 60_000);
    return () => clearTimeout(timer);
  }, [key, calls, busyWithMessage]);

  if (!o) return <AnimatePresence />;
  const info = CALL_OUTCOME_INFO[o.outcome];
  const Icon = ICONS[info.icon];
  const tone = TONES[info.tone];
  const name = conv ? conversationTitle(conv, me, directory) : t('Call');
  const spoken = announcementText(o.outcome, prefs, language);
  const showSeen =
    !!lastSeen &&
    (o.outcome === 'offline' || o.outcome === 'unreachable' || o.outcome === 'no_answer');
  const close = () => {
    stopAnnouncement();
    calls.clearOutcome();
  };
  const again = () => {
    close();
    void calls.start(o.conversationId, o.media);
  };

  return (
    <AnimatePresence>
      <motion.div
        key={o.key}
        role="dialog"
        aria-modal="true"
        aria-label={t(info.heading)}
        data-testid="call-outcome"
        data-outcome={o.outcome}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        data-account-overlay="interactive"
        className="pointer-events-auto fixed inset-0 z-[95] flex flex-col items-center justify-center overflow-hidden px-6 text-white"
        style={{
          background: `radial-gradient(110% 80% at 50% 10%, ${tone.glow}33 0%, #070B14 65%)`,
        }}
      >
        <button
          type="button"
          onClick={close}
          aria-label={t('Close')}
          className="absolute right-4 top-4 rounded-full p-2 text-white/70 hover:bg-white/10 hover:text-white"
        >
          <X className="size-5" />
        </button>

        <div className="relative grid place-items-center">
          {speaking && !reduce
            ? [0, 1].map((i) => (
                <motion.span
                  key={i}
                  className="absolute size-32 rounded-full border border-white/30"
                  initial={{ scale: 1, opacity: 0.6 }}
                  animate={{ scale: 1.5, opacity: 0 }}
                  transition={{ duration: 1.8, repeat: Infinity, delay: i * 0.9 }}
                />
              ))
            : null}
          <div className="relative grid size-32 place-items-center">
            <Avatar
              name={name}
              src={avatarOf(peer, directory)}
              size="lg"
              className="scale-[2.28] opacity-90 grayscale-[35%]"
            />
            <span
              className={cn(
                'absolute -bottom-1 -right-1 grid size-11 place-items-center rounded-full border-4 border-[#070B14]',
                info.tone === 'danger'
                  ? 'bg-rose-500'
                  : info.tone === 'warning'
                    ? 'bg-amber-500'
                    : 'bg-slate-600',
              )}
            >
              <Icon className="size-5" />
            </span>
          </div>
        </div>

        <p className="mt-6 font-display text-h1">{name}</p>
        <span
          className={cn('mt-3 rounded-full border px-3 py-1 text-label', tone.chip)}
          data-testid="call-outcome-heading"
        >
          {t(info.heading)}
        </span>
        <p className="mt-3 max-w-md text-center text-body text-white/75">{t(info.detail)}</p>
        {showSeen ? <p className="mt-1 text-meta text-white/55">{lastSeen}</p> : null}
        {spoken ? (
          <p
            className="mt-4 max-w-md text-center text-meta italic text-white/55"
            aria-live="polite"
          >
            “{spoken}”
          </p>
        ) : null}

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Button
            size="lg"
            className="min-w-36 bg-[#12B981] text-white hover:bg-[#10A374]"
            onClick={again}
            data-testid="call-again"
          >
            {o.media === 'video' ? <Video /> : <Phone />}
            {o.outcome === 'disconnected' ? t('Reconnect') : t('Call again')}
          </Button>
          <Button
            size="lg"
            variant="secondary"
            className="min-w-36"
            onClick={() => {
              close();
              onOpenConversation(o.conversationId);
            }}
          >
            <MessageSquare /> {t('Message')}
          </Button>
          {o.voicemailCallId ? (
            voicemail.state === 'sent' ? (
              <span
                className="inline-flex items-center gap-2 rounded-full border border-emerald-300/40 bg-emerald-400/15 px-4 py-2 text-label text-emerald-100"
                data-testid="voicemail-sent"
              >
                <Check className="size-4" /> {t('Voice message sent')}
              </span>
            ) : (
              <Button
                size="lg"
                variant="secondary"
                className="min-w-36"
                disabled={voicemail.state === 'sending'}
                onClick={() => {
                  stopAnnouncement();
                  setSpeaking(false);
                  voicemail.record();
                }}
                data-testid="leave-voicemail"
              >
                <Mic /> {voicemail.state === 'sending' ? t('Sending…') : t('Leave a voice message')}
              </Button>
            )
          ) : null}
          {announcementFor(o.outcome) && prefs.announce ? (
            <Button
              size="lg"
              variant="ghost"
              className="text-white hover:bg-white/10"
              onClick={() => {
                setSpeaking(
                  playAnnouncement({
                    key: null,
                    outcome: o.outcome,
                    prefs,
                    appLanguage: language,
                    onDone: () => setSpeaking(false),
                  }),
                );
              }}
              aria-label={t('Play the announcement again')}
            >
              {speaking ? <Volume2 /> : <RotateCcw />} {t('Replay')}
            </Button>
          ) : null}
        </div>
        {voicemail.error ? (
          <p className="mt-3 text-meta text-rose-200" role="alert">
            {t(voicemail.error)}
          </p>
        ) : null}
        <RecordClipDialog
          kind="voice"
          className="z-[100]"
          sendOnly
          open={voicemail.state === 'recording'}
          onOpenChange={(open) => !open && voicemail.cancel()}
          onDone={(clip) => voicemail.send(clip)}
        />
      </motion.div>
    </AnimatePresence>
  );
}

type VoicemailState = 'idle' | 'recording' | 'sending' | 'sent';

/** Record, upload and leave a voice message for an unanswered call. */
function useLeaveVoicemail(callId: string | null, conversationId: string | null) {
  const { getAccessToken } = useAuth();
  const [state, setState] = React.useState<VoicemailState>('idle');
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    setState('idle');
    setError(null);
  }, [callId]);
  const send = async (clip: RecordedClip) => {
    if (!callId || !conversationId) return;
    if (clip.durationMs > MAX_VOICEMAIL_MS) {
      setState('idle');
      setError('Voice messages after a call are 3 minutes at most');
      return;
    }
    setState('sending');
    setError(null);
    try {
      const a = await uploadFile(
        clip.file,
        conversationId,
        getAccessToken,
        () => undefined,
        new AbortController().signal,
        { recording: 'voice', durationMs: clip.durationMs },
      );
      await apiRequest<Call>('POST', `/v1/calls/${callId}/voicemail`, {
        token: await getAccessToken(),
        body: { attachmentId: a.attachmentId, clientMessageId: crypto.randomUUID() },
      });
      setState('sent');
    } catch (e) {
      setState('idle');
      setError(
        (e as { error?: { message?: string } }).error?.message ??
          'The voice message couldn’t be sent. Try again.',
      );
    }
  };
  return {
    state,
    error,
    record: () => {
      setError(null);
      setState('recording');
    },
    cancel: () => setState((s) => (s === 'recording' ? 'idle' : s)),
    send: (clip: RecordedClip) => void send(clip),
  };
}
