'use client';
import { StatusAvatarCard } from '@/components/avatar/status';
import * as React from 'react';
import { isConnect } from '@/lib/connect-mode';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Briefcase,
  Building2,
  Check,
  Clock,
  Copy,
  Lock,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Share2,
  Sparkles,
  UserCheck,
  UserPlus,
  UserRound,
  Video,
  X,
} from 'lucide-react';
import {
  socialLink,
  type NetworkProfile,
  type Relationship,
  type RichProfile,
  type StatusFeed,
} from '@sampledge/contracts';
import { Avatar, Button, Skeleton, cn, useToast, useZoneSurface } from '@sampledge/ui';
import { useRichProfile } from '@/lib/profile';
import { useNet, useNetwork, useNetworkOptional, newActionId, useStatusFeed } from '@/lib/network';
import { usePresenceLine } from '@/lib/presence';
import { avatarUrl } from '@/components/workspace/helpers';
import { StatusRing } from '../network/status-ring';
import { StatusViewer } from '../network/status';
import { ConnectDialog } from '../network/people';
import { errorText } from '../network/ui';
import { ProfileCover } from './profile-cover';
import { useProfileSafety } from './profile-safety';
import { SocialIcon, socialTint } from './social-icon';
import { useCallChoices } from '@/lib/features';
import { AccountStatusCard } from '../safety/account-status';

export interface ProfilePreviewHandlers {
  onMessage?: (userId: string) => void;
  onCall?: (userId: string, media: 'audio' | 'video') => void;
  onFullProfile: (userId: string) => void;
  onEdit?: () => void;
}

/**
 * The first-glance profile (Instagram/WhatsApp/LinkedIn style) that opens when you tap
 * someone's photo or name in chat: cover, photo with their status ring (tap to watch), name,
 * Connect ID, headline, presence, counts, mutuals, bio and social links, with Message, Voice,
 * Video, Share, Connect/Follow, Block and Report, and "View full profile".
 */
export function ProfilePreviewDialog({
  userId,
  onClose,
  ...handlers
}: { userId: string | null; onClose: () => void } & ProfilePreviewHandlers) {
  const zone = useZoneSurface();
  const reduce = useReducedMotion();
  return (
    <DialogPrimitive.Root open={!!userId} onOpenChange={(o) => !o && onClose()}>
      <AnimatePresence>
        {userId ? (
          <DialogPrimitive.Portal forceMount>
            <DialogPrimitive.Overlay asChild forceMount>
              <motion.div
                className="fixed inset-0 z-[50] bg-black/55 backdrop-blur-sm"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              />
            </DialogPrimitive.Overlay>
            <DialogPrimitive.Content
              {...zone}
              forceMount
              aria-describedby={undefined}
              className="fixed inset-0 z-[51] flex items-end justify-center focus:outline-none sm:items-center sm:p-4"
              onClick={(e) => e.target === e.currentTarget && onClose()}
            >
              <motion.div
                data-testid="profile-preview"
                className="max-h-[92dvh] w-[min(440px,100vw)] overflow-y-auto rounded-t-[28px] bg-bg shadow-2xl ring-1 ring-border sm:rounded-[28px]"
                initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.92, y: 24 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 16 }}
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              >
                <PreviewBody userId={userId} onClose={onClose} {...handlers} />
              </motion.div>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        ) : null}
      </AnimatePresence>
    </DialogPrimitive.Root>
  );
}

function PreviewBody({
  userId,
  onClose,
  onMessage,
  onCall,
  onFullProfile,
  onEdit,
}: { userId: string; onClose: () => void } & ProfilePreviewHandlers) {
  const { data, error, reload } = useRichProfile(userId);
  const net = useNetworkOptional();
  const safety = useProfileSafety(data, () => void reload());
  return (
    <>
      <DialogPrimitive.Title className="sr-only">
        {data?.displayName ?? 'Profile'}
      </DialogPrimitive.Title>
      {error && !data ? (
        <div className="flex flex-col items-center gap-3 p-10 text-center">
          <UserRound className="size-10 text-text-subtle" aria-hidden />
          <p className="text-label text-text-muted">{error}</p>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      ) : !data ? (
        <div className="flex flex-col gap-3 p-4" aria-busy>
          <Skeleton className="h-32 w-full rounded-2xl" />
          <Skeleton className="-mt-12 ml-4 size-24 rounded-full" />
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-64" />
          <Skeleton className="h-16 w-full rounded-xl" />
        </div>
      ) : net && data.handle ? (
        <NetworkPreview
          p={data}
          onClose={onClose}
          safety={safety}
          onMessage={onMessage}
          onCall={onCall}
          onFullProfile={onFullProfile}
          onEdit={onEdit}
        />
      ) : (
        <Card
          p={data}
          onClose={onClose}
          safety={safety}
          onMessage={onMessage}
          onCall={onCall}
          onFullProfile={onFullProfile}
          onEdit={onEdit}
          canChat
        />
      )}
    </>
  );
}

type Safety = ReturnType<typeof useProfileSafety>;

/** Personal space: adds counts, mutuals, status ring, Connect and Follow from the network. */
function NetworkPreview(
  props: {
    p: RichProfile;
    onClose: () => void;
    safety: Safety;
  } & Omit<ProfilePreviewHandlers, 'onFullProfile'> & { onFullProfile: (id: string) => void },
) {
  const { p } = props;
  const { data: person } = useNet<{ profile: NetworkProfile; relationship: Relationship }>(
    p.isSelf ? '/v1/network/me' : `/v1/network/people/${p.userId}`,
    ['connections', 'follows', 'requests', 'blocks', 'profile'],
  );
  const { data: feed } = useStatusFeed(['statuses']);
  const statuses = p.isSelf
    ? (feed?.mine ?? [])
    : (feed?.people.find((x) => x.person.userId === p.userId)?.statuses ?? []);
  // /v1/network/me answers the profile itself (no relationship).
  const profile = (person && 'profile' in person ? person.profile : person) as
    NetworkProfile | undefined;
  const rel = person && 'relationship' in person ? person.relationship : null;
  return (
    <Card
      {...props}
      statuses={statuses}
      counts={profile?.counts}
      publicUrl={profile?.publicUrl ?? null}
      relationship={rel}
      networkPerson={profile ?? null}
      canChat={p.isSelf ? false : (rel?.canMessage ?? rel?.connection === 'connected')}
    />
  );
}

function Card({
  p,
  onClose,
  safety,
  onMessage,
  onCall,
  onFullProfile,
  onEdit,
  statuses = [],
  counts,
  publicUrl,
  relationship,
  networkPerson,
  canChat,
}: {
  p: RichProfile;
  onClose: () => void;
  safety: Safety;
  statuses?: StatusFeed['mine'];
  counts?: NetworkProfile['counts'];
  publicUrl?: string | null;
  relationship?: Relationship | null;
  networkPerson?: NetworkProfile | null;
  canChat: boolean;
} & ProfilePreviewHandlers) {
  const { toast } = useToast();
  const reduce = useReducedMotion();
  const presence = usePresenceLine(p.isSelf ? null : p.userId);
  const [watching, setWatching] = React.useState(false);
  const [photoOpen, setPhotoOpen] = React.useState(false);
  const [bioOpen, setBioOpen] = React.useState(false);
  const banner = avatarUrl(p.bannerUrl);
  const photo = avatarUrl(p.avatarUrl);
  const first = p.displayName.split(' ')[0] ?? p.displayName;
  const blocked = !!p.blockedByMe;

  const share = async () => {
    const url =
      publicUrl ??
      (p.handle
        ? `${window.location.origin}/n/${p.handle}`
        : `${window.location.origin}/app?profile=${p.userId}`);
    const text = `${p.displayName}${p.headline ? ` · ${p.headline}` : ''} on SampConnect`;
    try {
      if (navigator.share) return void (await navigator.share({ title: p.displayName, text, url }));
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    toast({ title: 'Profile link copied', description: url, tone: 'success' });
  };
  const copyId = () =>
    p.handle &&
    void navigator.clipboard
      ?.writeText(`@${p.handle}`)
      .then(() => toast({ title: 'Connect ID copied', tone: 'success' }));

  const stats: { label: string; value: React.ReactNode }[] = counts
    ? [
        { label: 'Connections', value: counts.connections },
        { label: 'Followers', value: counts.followers },
        { label: 'Following', value: counts.following },
      ]
    : [
        p.department ? { label: 'Department', value: p.department } : null,
        p.timeZone
          ? {
              label: 'Local time',
              value: new Date().toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                timeZone: p.timeZone,
              }),
            }
          : null,
        p.joinedAt
          ? {
              label: 'Joined',
              value: new Date(p.joinedAt).toLocaleDateString(undefined, {
                month: 'short',
                year: 'numeric',
              }),
            }
          : null,
      ].filter((x): x is { label: string; value: string } => !!x);

  const choices = useCallChoices();
  const callable = !p.isSelf && !blocked && canChat && !!onCall;
  const actions = [
    !p.isSelf && onMessage && !blocked && canChat
      ? {
          id: 'message',
          label: 'Message',
          icon: MessageCircle,
          run: () => onMessage(p.userId),
          tone: 'from-[#22c55e] to-[#0f766e]',
        }
      : null,
    callable && choices.voice
      ? {
          id: 'voice',
          label: 'Voice',
          icon: Phone,
          run: () => onCall!(p.userId, 'audio'),
          tone: 'from-[#38bdf8] to-[#2563eb]',
        }
      : null,
    callable && choices.video
      ? {
          id: 'video',
          label: 'Video',
          icon: Video,
          run: () => onCall!(p.userId, 'video'),
          tone: 'from-[#a855f7] to-[#6d28d9]',
        }
      : null,
    isConnect()
      ? null
      : {
          id: 'share',
          label: 'Share',
          icon: Share2,
          run: () => void share(),
          tone: 'from-[#f59e0b] to-[#ea580c]',
        },
    p.isSelf && onEdit
      ? {
          id: 'edit',
          label: 'Edit',
          icon: Pencil,
          run: onEdit,
          tone: 'from-[#64748b] to-[#334155]',
        }
      : null,
  ].filter((x): x is NonNullable<typeof x> => !!x);

  const fade = (i: number) =>
    reduce
      ? {}
      : {
          initial: { opacity: 0, y: 10 },
          animate: { opacity: 1, y: 0 },
          transition: { delay: 0.04 * i + 0.08, duration: 0.3 },
        };

  return (
    <div className="relative">
      {/* Cover */}
      <ProfileCover
        url={banner}
        framing={p.bannerFraming}
        seed={p.displayName + p.userId}
        rounded={false}
        testId="preview-cover"
      >
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-bg/70" />
        <div className="absolute right-3 top-3 flex items-center gap-1.5">
          {safety.actions ? (
            <div className="flex items-center gap-1.5 [&_button]:size-8 [&_button]:rounded-full [&_button]:border-0 [&_button]:bg-black/40 [&_button]:text-white [&_button]:backdrop-blur [&_button:hover]:bg-black/60">
              {safety.actions}
            </div>
          ) : null}
          <DialogPrimitive.Close
            aria-label="Close"
            className="grid size-8 place-items-center rounded-full bg-black/40 text-white backdrop-blur hover:bg-black/60"
          >
            <X className="size-4" />
          </DialogPrimitive.Close>
        </div>
      </ProfileCover>

      <div className="relative px-5 pb-5">
        {/* Photo with status ring */}
        <div className="-mt-14 flex items-end justify-between gap-3">
          <motion.button
            type="button"
            className="relative rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            whileHover={reduce ? undefined : { scale: 1.04, rotate: -1.5 }}
            whileTap={reduce ? undefined : { scale: 0.97 }}
            onClick={() =>
              statuses.length ? setWatching(true) : photo ? setPhotoOpen(true) : null
            }
            aria-label={
              statuses.length
                ? `Watch ${first}’s status`
                : photo
                  ? `View ${first}’s photo`
                  : p.displayName
            }
            data-testid="preview-photo"
          >
            {statuses.length ? (
              <StatusRing statuses={statuses} size="lg">
                <PreviewAvatar p={p} photo={photo} />
              </StatusRing>
            ) : (
              <span className="block rounded-full bg-[conic-gradient(from_120deg,#22c55e,#38bdf8,#a855f7,#f59e0b,#22c55e)] p-[3px] shadow-[0_12px_30px_-10px_rgba(0,0,0,.6)]">
                <span className="block rounded-full bg-bg p-[3px]">
                  <PreviewAvatar p={p} photo={photo} />
                </span>
              </span>
            )}
            {p.mood ? (
              <span
                className="absolute -right-1 bottom-1 grid size-8 place-items-center rounded-full border-2 border-bg bg-surface-raised text-base shadow"
                title={p.mood.text ?? undefined}
              >
                {p.mood.emoji}
              </span>
            ) : null}
          </motion.button>
          {statuses.length ? (
            <Button
              size="sm"
              variant="secondary"
              className="mb-1 rounded-full"
              onClick={() => setWatching(true)}
            >
              <Sparkles /> View status
            </Button>
          ) : null}
        </div>

        {/* Name */}
        <motion.div {...fade(0)} className="mt-3">
          <h2 className="flex flex-wrap items-center gap-x-2 font-display text-h2 leading-tight text-text">
            {p.displayName}
            {relationship?.degree ? (
              <span className="rounded-full bg-accent-soft px-2 py-0.5 text-meta font-semibold text-accent">
                {relationship.degree === 1 ? '1st' : relationship.degree === 2 ? '2nd' : '3rd'}
              </span>
            ) : null}
            {p.privateAccount ? (
              <Lock className="size-4 text-text-subtle" aria-label="Private account" />
            ) : null}
          </h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-meta text-text-subtle">
            {p.handle ? (
              <button
                type="button"
                onClick={copyId}
                className="inline-flex items-center gap-1 hover:text-text"
                title="Copy Connect ID"
              >
                @{p.handle} <Copy className="size-3" aria-hidden />
              </button>
            ) : null}
            {p.pronouns ? <span>{p.pronouns}</span> : null}
            {presence ? (
              <span className="inline-flex items-center gap-1" data-testid="preview-presence">
                <span
                  className={cn(
                    'size-1.5 rounded-full',
                    /online|available/i.test(presence) ? 'bg-success' : 'bg-text-subtle',
                  )}
                />
                {presence}
              </span>
            ) : null}
          </p>
          {p.headline || p.title ? (
            <p className="mt-1.5 text-label text-text">
              {p.headline ?? [p.title, p.organizationName].filter(Boolean).join(' · ')}
            </p>
          ) : null}
          <AccountStatusCard userId={p.userId} className="mt-3" />
          {!p.limited ? <StatusAvatarCard userId={p.userId} className="mt-3 w-fit" /> : null}
        </motion.div>

        {/* Counts */}
        {stats.length ? (
          <motion.dl
            {...fade(1)}
            style={{ gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }}
            className="mt-4 grid overflow-hidden rounded-2xl border border-border bg-surface-raised/70 shadow-sm"
          >
            {stats.map((s, i) => (
              <div
                key={s.label}
                className={cn('px-2 py-2.5 text-center', i > 0 && 'border-l border-border')}
              >
                <dd className="truncate font-display text-h3 text-text">{s.value}</dd>
                <dt className="text-[11px] font-medium uppercase tracking-wide text-text-subtle">
                  {s.label}
                </dt>
              </div>
            ))}
          </motion.dl>
        ) : null}
        {relationship?.mutualConnections ? (
          <p className="mt-2 text-meta text-text-muted" data-testid="preview-mutual">
            {relationship.mutualConnections} mutual connection
            {relationship.mutualConnections === 1 ? '' : 's'}
            {relationship.followsYou ? ' · Follows you' : ''}
          </p>
        ) : relationship?.followsYou ? (
          <p className="mt-2 text-meta text-text-muted">Follows you</p>
        ) : null}

        {/* Bio */}
        {p.bio ? (
          <motion.div {...fade(2)} className="mt-3">
            <p
              className={cn(
                'whitespace-pre-wrap text-label text-text-muted',
                !bioOpen && 'line-clamp-3',
              )}
              data-testid="preview-bio"
            >
              {p.bio}
            </p>
            {p.bio.length > 140 || p.bio.split('\n').length > 3 ? (
              <button
                type="button"
                className="text-meta font-semibold text-accent"
                onClick={() => setBioOpen(!bioOpen)}
              >
                {bioOpen ? 'Show less' : 'Read more'}
              </button>
            ) : null}
          </motion.div>
        ) : null}

        {/* Details */}
        <motion.ul {...fade(3)} className="mt-3 flex flex-wrap gap-1.5 text-meta text-text-muted">
          {p.location ? <Chip icon={<MapPin />}>{p.location}</Chip> : null}
          {p.organizationName || networkPerson?.organizationName ? (
            <Chip icon={<Building2 />}>
              {p.organizationName ?? networkPerson?.organizationName}
            </Chip>
          ) : null}
          {p.title && p.headline ? <Chip icon={<Briefcase />}>{p.title}</Chip> : null}
          {p.timeZone && counts ? (
            <Chip icon={<Clock />}>
              {new Date().toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                timeZone: p.timeZone,
              })}{' '}
              local
            </Chip>
          ) : null}
        </motion.ul>

        {/* Socials */}
        {p.socials.length ? (
          <motion.div {...fade(4)} className="mt-3 flex flex-wrap gap-2">
            {p.socials.map((s) => {
              const href = socialLink(s.network, s.value);
              return href ? (
                <a
                  key={s.network}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="grid size-9 place-items-center rounded-xl transition hover:-translate-y-0.5 hover:shadow-md"
                  style={{ background: socialTint(s.network) }}
                  aria-label={s.network}
                  title={s.value}
                >
                  <SocialIcon network={s.network} className="size-4" />
                </a>
              ) : null;
            })}
          </motion.div>
        ) : null}

        {blocked ? (
          <div className="mt-4 rounded-2xl border border-danger/30 bg-danger/10 p-3 text-meta text-text">
            You blocked {first}. They can’t message or call you, or see your profile.
            {safety.onUnblock ? (
              <Button size="sm" variant="secondary" className="ml-2" onClick={safety.onUnblock}>
                Unblock
              </Button>
            ) : null}
          </div>
        ) : null}

        {/* Quick actions */}
        <motion.div {...fade(5)} className="mt-4 flex justify-around gap-2">
          {actions.map((a) => (
            <motion.button
              key={a.id}
              type="button"
              onClick={() => {
                a.run();
                if (a.id !== 'share') onClose();
              }}
              whileHover={reduce ? undefined : { y: -3 }}
              whileTap={reduce ? undefined : { scale: 0.94 }}
              className="group flex min-w-16 flex-col items-center gap-1.5 rounded-2xl px-2 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              data-testid={`preview-${a.id}`}
            >
              <span
                className={cn(
                  'grid size-12 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-[0_10px_24px_-10px_rgba(0,0,0,.7)] ring-1 ring-white/15 [&>svg]:size-5',
                  a.tone,
                )}
              >
                <a.icon />
              </span>
              <span className="text-meta font-medium text-text">{a.label}</span>
            </motion.button>
          ))}
        </motion.div>

        {!p.isSelf && !blocked && relationship && networkPerson ? (
          <ConnectFollow person={networkPerson} r={relationship} />
        ) : null}

        <Button
          variant="secondary"
          className="mt-3 w-full rounded-2xl"
          onClick={() => {
            onClose();
            onFullProfile(p.userId);
          }}
          data-testid="preview-full-profile"
        >
          <UserRound /> View full profile
        </Button>
      </div>

      {statuses.length ? (
        <StatusViewer
          authorId={watching ? p.userId : null}
          onClose={() => setWatching(false)}
          onReplied={onMessage}
        />
      ) : null}
      <PhotoLightbox
        open={photoOpen}
        src={photo}
        name={p.displayName}
        onClose={() => setPhotoOpen(false)}
      />
    </div>
  );
}

function PreviewAvatar({ p, photo }: { p: RichProfile; photo: string | null }) {
  return (
    <Avatar
      name={p.displayName}
      src={photo}
      userId={p.userId}
      size="lg"
      className="[&>span:first-child]:size-24 [&>span:first-child]:text-h2"
    />
  );
}

function Chip({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1 [&>svg]:size-3.5 [&>svg]:text-text-subtle">
      {icon}
      {children}
    </li>
  );
}

/** Connect and Follow, as on People (personal space). */
function ConnectFollow({ person, r }: { person: NetworkProfile; r: Relationship }) {
  const net = useNetwork();
  const { toast } = useToast();
  const [connectOpen, setConnectOpen] = React.useState(false);
  const act = async (label: string, run: () => Promise<unknown>) => {
    try {
      const res = await run();
      toast({
        title: res === null ? `${label} queued` : `${label} done`,
        description: res === null ? 'It will be sent when you’re back online.' : undefined,
        tone: res === null ? 'info' : 'success',
      });
    } catch (e) {
      toast({
        title: `Couldn’t ${label.toLowerCase()}`,
        description: errorText(e),
        tone: 'danger',
      });
    }
  };
  const following = r.following || r.followRequested;
  return (
    <div className="mt-3 grid grid-cols-2 gap-2">
      {r.connection === 'connected' ? (
        <Button variant="secondary" className="rounded-2xl" disabled>
          <UserCheck /> Connected
        </Button>
      ) : r.connection === 'outgoing' ? (
        <Button variant="secondary" className="rounded-2xl" disabled>
          <Check /> Request sent
        </Button>
      ) : r.connection === 'incoming' && r.requestId ? (
        <Button
          className="rounded-2xl"
          onClick={() =>
            act('Accept', () =>
              net.act({
                method: 'POST',
                path: `/v1/network/requests/${r.requestId}/respond`,
                body: { clientActionId: newActionId(), accept: true, circle: 'business' },
                label: `Accept ${person.displayName}`,
                scopes: ['requests', 'connections'],
              }),
            )
          }
        >
          <Check /> Accept request
        </Button>
      ) : r.canRequest ? (
        <Button
          className="rounded-2xl"
          onClick={() => setConnectOpen(true)}
          data-testid="preview-connect"
        >
          <UserPlus /> Connect
        </Button>
      ) : (
        <span />
      )}
      {r.canFollow || following ? (
        <Button
          variant={following ? 'secondary' : 'primary'}
          className="rounded-2xl"
          data-testid="preview-follow"
          onClick={() =>
            act(following ? 'Unfollow' : 'Follow', () =>
              net.act({
                method: following ? 'DELETE' : 'PUT',
                path: `/v1/network/follows/user/${person.userId}`,
                label: `${following ? 'Unfollow' : 'Follow'} ${person.displayName}`,
                scopes: ['follows'],
              }),
            )
          }
        >
          {r.privateAccount && !r.following ? <Lock /> : null}
          {r.following ? 'Following' : r.followRequested ? 'Requested' : 'Follow'}
        </Button>
      ) : null}
      <ConnectDialog person={person} open={connectOpen} onOpenChange={setConnectOpen} />
    </div>
  );
}

/** WhatsApp-style full-size profile photo. */
function PhotoLightbox({
  open,
  src,
  name,
  onClose,
}: {
  open: boolean;
  src: string | null;
  name: string;
  onClose: () => void;
}) {
  return (
    <DialogPrimitive.Root open={open && !!src} onOpenChange={(o) => !o && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[60] bg-black/85 backdrop-blur" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-1/2 z-[61] w-[min(560px,92vw)] -translate-x-1/2 -translate-y-1/2 focus:outline-none"
        >
          <DialogPrimitive.Title className="mb-3 text-center text-label text-white">
            {name}
          </DialogPrimitive.Title>
          {src ? (
            <img src={src} alt={name} className="w-full rounded-3xl object-contain shadow-2xl" />
          ) : null}
          <DialogPrimitive.Close
            aria-label="Close photo"
            className="absolute -right-2 -top-2 grid size-9 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="size-4" />
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
