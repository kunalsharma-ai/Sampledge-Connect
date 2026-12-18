'use client';
import * as React from 'react';
import {
  AlarmClock,
  CakeSlice,
  Eye,
  EyeOff,
  Flag,
  Gift,
  MessageCircleHeart,
  PartyPopper,
  Share2,
  Trash2,
  Video,
} from 'lucide-react';
import { WISH_REACTIONS, type BirthdayCelebration, type BirthdayWish } from '@sampledge/contracts';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  Textarea,
  cn,
  useToast,
  PersonLink,
} from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { toApiUrl } from '@/lib/config';
import {
  cardSvg,
  shareLinks,
  useCelebrationActions,
  useCelebrationState,
  usePendingWishes,
} from '@/lib/celebrations';
import { relativeShort } from '../workspace/helpers';
import { AnimatedCard, GreetingStudio } from './studio';
import { Confetti } from './effects';

const QUICK_WISHES = [
  'Happy birthday! 🎂 Wishing you a fantastic year ahead!',
  'Many happy returns of the day! 🎉',
  'Happy birthday! Hope your day is as amazing as you are ✨',
  'Wishing you health, happiness and success. Happy birthday! 🥳',
  'Have a wonderful birthday and a great year ahead! 🎈',
];

const CELEBRATIONS = [
  { emoji: '🎆', label: 'Fireworks', text: 'Lighting up the sky for you! 🎆 Happy birthday!' },
  {
    emoji: '🍰',
    label: 'Virtual cake',
    text: 'Here’s a slice of virtual cake just for you 🍰 Happy birthday!',
  },
  { emoji: '🎁', label: 'A gift', text: 'A little gift of good wishes 🎁 Happy birthday!' },
  {
    emoji: '🥂',
    label: 'A toast',
    text: 'Raising a toast to you 🥂 Cheers to another amazing year!',
  },
  {
    emoji: '🎶',
    label: 'A song',
    text: '🎶 Happy birthday to you, happy birthday dear friend! 🎶',
  },
  { emoji: '🏆', label: 'A trophy', text: '🏆 Awarding you the title of Birthday Champion!' },
];

/**
 * The six ways to celebrate someone (from the birthday notification, their profile and their
 * birthday page): a quick wish, a personalised card, share a greeting, a video message (in
 * chat), a special celebration, or "remind me later".
 */
export function WishOptions({
  person,
  canPost,
  postBlockedReason,
  videoEnabled,
  onMessage,
  compact,
}: {
  person: { userId: string; displayName: string };
  canPost: boolean;
  postBlockedReason: string | null;
  videoEnabled: boolean;
  onMessage?: (userId: string) => void;
  compact?: boolean;
}) {
  const [dialog, setDialog] = React.useState<null | 'wish' | 'card' | 'share' | 'celebrate'>(null);
  const actions = useCelebrationActions();
  const { toast } = useToast();
  const first = person.displayName.split(' ')[0];
  const opts = [
    { id: 'wish', icon: MessageCircleHeart, label: 'Send birthday wishes', needsPost: true },
    { id: 'card', icon: Gift, label: 'Create a personalised card', needsPost: true },
    { id: 'share', icon: Share2, label: 'Share a birthday greeting', needsPost: false },
    {
      id: 'video',
      icon: Video,
      label: 'Record a video message',
      needsPost: true,
      hidden: !videoEnabled || !onMessage,
    },
    { id: 'celebrate', icon: PartyPopper, label: 'Send a special celebration', needsPost: true },
    { id: 'later', icon: AlarmClock, label: 'Remind me later', needsPost: false },
  ] as const;
  return (
    <>
      <div
        className={cn(
          'grid gap-2',
          compact ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2 lg:grid-cols-3',
        )}
      >
        {opts
          .filter((o) => !('hidden' in o && o.hidden))
          .map((o) => {
            const disabled = o.needsPost && !canPost;
            const Icon = o.icon;
            return (
              <button
                key={o.id}
                disabled={disabled}
                title={disabled ? (postBlockedReason ?? undefined) : undefined}
                onClick={() => {
                  if (o.id === 'later') {
                    void actions.remind(person.userId, person.displayName, 'later');
                    toast({
                      title: `We’ll remind you about ${first}’s birthday in 3 hours`,
                      tone: 'success',
                    });
                  } else if (o.id === 'video') {
                    void actions.wish(person.userId, person.displayName, {
                      kind: 'video',
                      text: 'I recorded a birthday video message for you in chat 🎥',
                    });
                    onMessage?.(person.userId);
                    toast({
                      title: `Opened your chat with ${first}`,
                      description:
                        'Tap the camera to record your birthday video. It stays private between you two.',
                    });
                  } else setDialog(o.id);
                }}
                className={cn(
                  'group flex items-center gap-2.5 rounded-xl border border-border bg-surface/70 px-3 py-2.5 text-left text-label text-text shadow-sm backdrop-blur transition-all',
                  disabled
                    ? 'cursor-not-allowed opacity-50'
                    : 'hover:-translate-y-0.5 hover:border-pink-400/60 hover:shadow-md',
                )}
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-pink-500 to-amber-400 text-white shadow">
                  <Icon className="size-4" />
                </span>
                {o.label}
              </button>
            );
          })}
      </div>
      {!canPost && postBlockedReason ? (
        <p className="mt-2 text-meta text-text-subtle">{postBlockedReason}</p>
      ) : null}
      <QuickWishDialog
        open={dialog === 'wish'}
        onOpenChange={(v) => setDialog(v ? 'wish' : null)}
        person={person}
      />
      <CelebrateDialog
        open={dialog === 'celebrate'}
        onOpenChange={(v) => setDialog(v ? 'celebrate' : null)}
        person={person}
      />
      <ShareDialog
        open={dialog === 'share'}
        onOpenChange={(v) => setDialog(v ? 'share' : null)}
        person={person}
      />
      {dialog === 'card' ? (
        <GreetingStudio open onOpenChange={(v) => setDialog(v ? 'card' : null)} person={person} />
      ) : null}
    </>
  );
}

function QuickWishDialog({
  open,
  onOpenChange,
  person,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  person: { userId: string; displayName: string };
}) {
  const [text, setText] = React.useState(QUICK_WISHES[0]!);
  const actions = useCelebrationActions();
  const { toast } = useToast();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={`Wish ${person.displayName}`}
        description="It goes on their birthday wall."
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_WISHES.map((w) => (
              <button
                key={w}
                onClick={() => setText(w)}
                className={cn(
                  'rounded-full border px-3 py-1 text-meta',
                  text === w
                    ? 'border-accent bg-accent-soft text-text'
                    : 'border-border text-text-muted hover:text-text',
                )}
              >
                {w}
              </button>
            ))}
          </div>
          <Textarea
            rows={4}
            value={text}
            maxLength={1000}
            onChange={(e) => setText(e.target.value)}
          />
          <Button
            disabled={!text.trim()}
            onClick={() => {
              void actions.wish(person.userId, person.displayName, {
                kind: 'message',
                text: text.trim(),
              });
              toast({
                title: 'Your birthday wishes have been sent successfully! 🎉',
                tone: 'success',
              });
              onOpenChange(false);
            }}
          >
            <CakeSlice /> Send wishes
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CelebrateDialog({
  open,
  onOpenChange,
  person,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  person: { userId: string; displayName: string };
}) {
  const [pick, setPick] = React.useState(0);
  const [text, setText] = React.useState(CELEBRATIONS[0]!.text);
  const actions = useCelebrationActions();
  const { toast } = useToast();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="A special celebration"
        description={`Send ${person.displayName.split(' ')[0]} something that lights up their wall.`}
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-2">
            {CELEBRATIONS.map((c, i) => (
              <button
                key={c.label}
                aria-pressed={pick === i}
                onClick={() => {
                  setPick(i);
                  setText(c.text);
                }}
                className={cn(
                  'flex flex-col items-center gap-1 rounded-xl border p-3 text-meta transition-transform hover:scale-[1.03]',
                  pick === i
                    ? 'border-accent bg-accent-soft text-text'
                    : 'border-border text-text-muted',
                )}
              >
                <span className="text-3xl">{c.emoji}</span>
                {c.label}
              </button>
            ))}
          </div>
          <Textarea
            rows={3}
            value={text}
            maxLength={1000}
            onChange={(e) => setText(e.target.value)}
          />
          <Button
            disabled={!text.trim()}
            onClick={() => {
              void actions.wish(person.userId, person.displayName, {
                kind: 'celebration',
                text: text.trim(),
              });
              toast({ title: 'Your celebration is on its way! 🎆', tone: 'success' });
              onOpenChange(false);
            }}
          >
            <PartyPopper /> Send celebration
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ShareDialog({
  open,
  onOpenChange,
  person,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  person: { displayName: string };
}) {
  const [text, setText] = React.useState(
    `Happy birthday, ${person.displayName}! 🎂🎉 Wishing you a wonderful year ahead!`,
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Share a birthday greeting"
        description="Send it on WhatsApp, SMS, email or social apps."
      >
        <div className="flex flex-col gap-3">
          <Textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            {shareLinks(text).map((l) => (
              <a
                key={l.id}
                href={l.href}
                target="_blank"
                rel="noreferrer noopener"
                className="rounded-lg border border-border px-3 py-1.5 text-label text-text hover:bg-surface-raised"
              >
                {l.label}
              </a>
            ))}
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void navigator.clipboard?.writeText(text)}
            >
              Copy
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** One wish on the wall. */
function WishCard({
  w,
  isOwner,
  me,
  pending,
}: {
  w: BirthdayWish;
  isOwner: boolean;
  me: string;
  pending?: boolean;
}) {
  const actions = useCelebrationActions();
  const { policy } = useCelebrationState();
  const { toast } = useToast();
  const mine = w.authorId === me;
  const myReaction = w.reactions.find((r) => r.mine)?.emoji ?? null;
  const tone =
    w.kind === 'card'
      ? 'from-fuchsia-500/15 to-amber-400/15'
      : w.kind === 'celebration'
        ? 'from-sky-500/15 to-violet-500/15'
        : w.kind === 'video'
          ? 'from-emerald-500/15 to-teal-400/15'
          : 'from-pink-500/10 to-rose-400/10';
  return (
    <article
      className={cn(
        'sc-pop-in relative rounded-2xl border border-border bg-gradient-to-br p-3 shadow-sm',
        tone,
        w.hidden && 'opacity-60',
        pending && 'opacity-70',
      )}
    >
      <header className="flex items-center gap-2">
        <Avatar
          profileId={w.authorId}
          name={w.authorName}
          src={w.authorAvatarUrl ? toApiUrl(w.authorAvatarUrl) : null}
          size="sm"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-label text-text">
            <PersonLink userId={w.authorId} name={w.authorName} />
          </p>
          <p className="text-meta text-text-subtle">
            {pending
              ? 'Waiting to send…'
              : `${w.kind === 'card' ? 'sent a card' : w.kind === 'video' ? 'sent a video message' : w.kind === 'celebration' ? 'sent a celebration' : 'wished'} · ${relativeShort(w.createdAt)}`}
            {w.hidden ? ' · hidden from the wall' : ''}
          </p>
        </div>
        {!pending ? (
          <div className="flex gap-0.5">
            {isOwner ? (
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={w.hidden ? 'Show on the wall' : 'Hide from the wall'}
                onClick={() => void actions.hide(w.wishId, !w.hidden)}
              >
                {w.hidden ? <Eye /> : <EyeOff />}
              </Button>
            ) : null}
            {mine || isOwner ? (
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Remove"
                onClick={() => void actions.removeWish(w.wishId)}
              >
                <Trash2 />
              </Button>
            ) : (
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Report"
                onClick={() => {
                  void actions.report(w.wishId, 'inappropriate');
                  toast({ title: 'Thanks, an admin will take a look' });
                }}
              >
                <Flag />
              </Button>
            )}
          </div>
        ) : null}
      </header>
      {w.card ? (
        <div className="mt-2 max-w-[260px]">
          <AnimatedCard svg={cardSvg(w.card, w.text, w.authorName, policy)} animation="none" />
        </div>
      ) : null}
      {w.private && !w.text ? (
        <p className="mt-2 text-label font-normal italic text-text-muted">
          🔒 A private message for the birthday person
        </p>
      ) : w.text && !w.card ? (
        <p
          className={cn(
            'mt-2 whitespace-pre-wrap text-body text-text',
            w.kind === 'celebration' && 'text-h3 font-display',
          )}
        >
          {w.text}
        </p>
      ) : null}
      {!pending ? (
        <footer className="mt-2 flex flex-wrap items-center gap-1">
          {WISH_REACTIONS.map((e) => {
            const r = w.reactions.find((x) => x.emoji === e);
            return (
              <button
                key={e}
                aria-pressed={myReaction === e}
                aria-label={`React ${e}`}
                onClick={() => void actions.react(w.wishId, myReaction === e ? null : e)}
                className={cn(
                  'flex h-7 items-center gap-1 rounded-full px-2 text-meta transition-transform hover:scale-110',
                  myReaction === e
                    ? 'bg-accent-soft ring-1 ring-accent/50'
                    : r
                      ? 'bg-surface-raised'
                      : 'opacity-50 hover:opacity-100',
                )}
              >
                {e}
                {r ? <span className="text-text-muted">{r.count}</span> : null}
              </button>
            );
          })}
        </footer>
      ) : null}
    </article>
  );
}

/** The birthday wishes wall: newest first, with wishes still waiting to send on top. */
export function WishesWall({ data }: { data: BirthdayCelebration }) {
  const { session } = useAuth();
  const me = session!.user.userId;
  const pending = usePendingWishes(data.person.userId);
  const [burst, setBurst] = React.useState(0);
  const prev = React.useRef(data.wishCount);
  React.useEffect(() => {
    if (data.wishCount > prev.current) setBurst((b) => b + 1);
    prev.current = data.wishCount;
  }, [data.wishCount]);
  const pendingWishes: BirthdayWish[] = pending.map((a) => {
    const b = a.body as {
      kind: BirthdayWish['kind'];
      text: string;
      card: BirthdayWish['card'];
      clientId: string;
    };
    return {
      wishId: b.clientId,
      userId: data.person.userId,
      year: data.year,
      authorId: me,
      authorName: session!.user.displayName,
      authorAvatarUrl: null,
      kind: b.kind,
      text: b.text ?? '',
      card: b.card ?? null,
      private: b.kind === 'video',
      reactions: [],
      hidden: false,
      createdAt: new Date().toISOString(),
    };
  });
  return (
    <section className="relative" aria-label="Birthday wishes wall">
      {burst ? (
        <Confetti
          key={burst}
          colors={['#ff5d8f', '#ffc93c', '#5ee7b0', '#6aa9ff']}
          running={false}
          burst={80}
        />
      ) : null}
      {data.wallHidden && !data.isSelf ? (
        <p className="mb-3 rounded-lg border border-dashed border-border px-3 py-2 text-meta text-text-subtle">
          {data.person.displayName.split(' ')[0]} keeps their wall private. Your wishes still reach
          them.
        </p>
      ) : null}
      {data.wishes.length + pendingWishes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border px-4 py-10 text-center">
          <p className="text-3xl">🎈</p>
          <p className="mt-2 text-label text-text">No wishes yet</p>
          <p className="text-meta text-text-subtle">
            {data.isSelf
              ? 'Wishes from your connections will show up here.'
              : 'Be the first to wish them!'}
          </p>
        </div>
      ) : (
        <div className="columns-1 gap-3 sm:columns-2 xl:columns-3 [&>*]:mb-3 [&>*]:break-inside-avoid">
          {pendingWishes.map((w) => (
            <WishCard key={w.wishId} w={w} isOwner={false} me={me} pending />
          ))}
          {data.wishes.map((w) => (
            <WishCard key={w.wishId} w={w} isOwner={data.isSelf} me={me} />
          ))}
        </div>
      )}
    </section>
  );
}
