'use client';
import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { BriefcaseBusiness, LockKeyhole, Sparkles } from 'lucide-react';
import type { ChatMode, Conversation } from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { cn, useToast } from '@sampledge/ui';
import { useAccountEntry } from '@/lib/accounts';
import { useAccountView } from '@/lib/auth';
import { rememberMode, type ChatSides } from '@/lib/social-side';

const MODES = [
  { id: 'work', label: 'Work', icon: BriefcaseBusiness },
  { id: 'social', label: 'Social', icon: Sparkles },
] as const;

/** How long the thumb slides before the other side comes on screen. */
const SLIDE_MS = 220;

/**
 * The Work / Social switch of a chat (docs/messaging.md → Work and Social mode). The two sides
 * are separate chats with their own history, files, theme and notification settings; Social
 * lives in your SampConnect Network account, out of your organization's reach.
 */
export function ChatModeToggle({
  sides,
  onOpen,
}: {
  sides: ChatSides;
  onOpen: (target: Record<string, unknown>) => void;
}) {
  const t = useT();
  const { toast } = useToast();
  const { visible } = useAccountView();
  const reduced = useReducedMotion();
  const network = useAccountEntry('network');
  // The thumb moves first, then the other side opens with its thumb already there.
  const [shown, setShown] = React.useState<ChatMode>(sides.mode);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (visible && !busy) setShown(sides.mode);
  }, [visible, busy, sides.mode]);

  const go = async (to: ChatMode) => {
    if (busy || to === sides.mode) return;
    setShown(to);
    setBusy(true);
    const slid = new Promise((r) => setTimeout(r, reduced ? 0 : SLIDE_MS));
    try {
      if (to === 'work') {
        await slid;
        if (sides.work) {
          rememberMode(sides.work.conversationId, 'work');
          onOpen({
            space: 'work',
            type: 'message',
            conversationId: sides.work.conversationId,
          });
        } else if (sides.workUserId)
          onOpen({ space: 'work', type: 'person', userId: sides.workUserId });
        return;
      }
      let social = sides.social;
      if (!social && sides.work && network) {
        social = await network.call<Conversation>('POST', '/v1/network/social-side', {
          workConversationId: sides.work.conversationId,
        });
        await network.db.conversations.put(social);
        void network.engine.syncNow();
      }
      await slid;
      if (!social) throw new Error(t('Social isn’t ready yet. Try again in a moment.'));
      if (sides.work) rememberMode(sides.work.conversationId, 'social');
      onOpen({ space: 'network', type: 'message', conversationId: social.conversationId });
    } catch (e) {
      setShown(sides.mode);
      toast({
        title: t('Couldn’t open the Social side'),
        description: (e as Error).message,
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label={t('Chat mode')}
      aria-busy={busy}
      data-testid="chat-mode"
      data-mode={sides.mode}
      className="relative flex shrink-0 items-center rounded-full border border-border bg-surface-sunken p-0.5"
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        void go(sides.mode === 'work' ? 'social' : 'work');
      }}
    >
      {MODES.map((m) => {
        const on = shown === m.id;
        const waiting = sides.unread[m.id];
        return (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={sides.mode === m.id}
            aria-label={
              waiting ? t('{mode}, {n} unread', { mode: t(m.label), n: waiting }) : t(m.label)
            }
            tabIndex={sides.mode === m.id ? 0 : -1}
            data-testid={`chat-mode-${m.id}`}
            title={
              m.id === 'work'
                ? t('Work: your organization’s chat')
                : t(
                    'Social: your private side, with its own history. Your organization can’t see it.',
                  )
            }
            onClick={() => void go(m.id)}
            className={cn(
              'relative flex h-7 items-center gap-1.5 rounded-full px-2.5 text-meta font-semibold transition-colors duration-200',
              on ? (m.id === 'social' ? 'text-white' : 'text-accent-fg') : 'text-text-muted',
              !on && 'hover:text-text',
            )}
          >
            {on ? (
              <motion.span
                layoutId={`chat-mode-thumb-${sides.mode}`}
                aria-hidden
                className={cn(
                  'absolute inset-0 rounded-full shadow-sm',
                  m.id === 'social' ? 'sc-social-fill' : 'bg-accent',
                )}
                transition={
                  reduced ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 36 }
                }
              />
            ) : null}
            <m.icon
              className={cn(
                'relative size-3.5 transition-transform duration-300 motion-reduce:transition-none',
                on && (m.id === 'social' ? 'rotate-12 scale-110' : 'scale-110'),
              )}
              aria-hidden
            />
            <span className={cn('relative', !on && '@max-[34rem]:hidden')}>{t(m.label)}</span>
            {waiting ? (
              <span
                aria-hidden
                data-testid={`chat-mode-unread-${m.id}`}
                className="sc-pop-in relative min-w-4 rounded-full bg-danger px-1 text-center text-[10px] font-bold leading-4 text-white"
              >
                {waiting > 99 ? '99+' : waiting}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** A chat that only has a Social side (someone outside your organization). */
export function SocialOnlyChip() {
  const t = useT();
  return (
    <span
      data-testid="chat-mode-only"
      title={t('A SampConnect Network chat. It isn’t part of your organization.')}
      className="sc-social-fill flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-meta font-semibold text-white"
    >
      <Sparkles className="size-3.5" aria-hidden />
      {t('Social')}
    </span>
  );
}

/** Beside the switch on the Social side: who can't see it. */
export function SocialPrivacyNote() {
  const t = useT();
  return (
    <span
      data-testid="chat-mode-private"
      className="flex shrink-0 items-center gap-1 text-meta text-text-subtle @max-[48rem]:hidden"
    >
      <LockKeyhole className="size-3" aria-hidden />
      {t('Your organization can’t see this side')}
    </span>
  );
}

/** The first time you open a Social side. */
export function SocialEmptyState({ group }: { group: boolean }) {
  const t = useT();
  return (
    <div className="flex flex-1 items-center justify-center p-6" data-testid="social-empty">
      <div className="flex max-w-sm flex-col items-center gap-3 text-center">
        <span className="sc-social-fill sc-pop-in flex size-14 items-center justify-center rounded-2xl text-white shadow-lg motion-reduce:animate-none">
          <Sparkles className="size-6" aria-hidden />
        </span>
        <h2 className="font-display text-h3 text-text">{t('Your Social side')}</h2>
        <p className="text-label font-normal text-text-muted">
          {group
            ? t(
                'For the people of this group who are in your network. Chat, share and play games here: it has its own history, and your work chat stays as it is.',
              )
            : t(
                'Chat, share and play games here. It has its own history, and your work chat stays as it is.',
              )}
        </p>
        <p className="flex items-center gap-1.5 text-meta text-text-subtle">
          <LockKeyhole className="size-3" aria-hidden />
          {t('Your organization can’t see this side')}
        </p>
      </div>
    </div>
  );
}
