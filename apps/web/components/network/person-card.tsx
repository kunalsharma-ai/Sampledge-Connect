'use client';
import * as React from 'react';
import { createPortal } from 'react-dom';
import {
  BriefcaseBusiness,
  Ban,
  Bell,
  BellOff,
  Check,
  EllipsisVertical,
  Flag,
  Plus,
  QrCode,
  ShieldHalf,
  ShieldOff,
  UserMinus,
  UserRoundPlus,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  countryByCode,
  type DiscoverCard,
  type MutualConnectionsPage,
  type NetworkPerson,
  type PersonWithRelationship,
  type Relationship,
} from '@sampledge/contracts';
import { Avatar, Button, Dialog, DialogContent, Skeleton, cn } from '@sampledge/ui';
import { Flag as CountryFlag } from '../auth/country';
import { BlueTick } from '../profile/blue-tick';
import { AttributeTags, StatusBadge } from '../profile/status-badge';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toApiUrl } from '@/lib/config';
import { useNetworkConfig, useNetworkOptional } from '@/lib/network';
import { useConnect } from '@/lib/connect';
import { openJobs } from '@/lib/jobs';
import { ConfirmDialog } from '../games/confirm-dialog';
import { ShareProfileDialog } from '../profile/share-profile';
import { bannerGradient } from '../profile/profile-cover';
import { useProfileViewer } from '../profile/profile-viewer';
import { MainAction, useAct } from './connect';
import { ReportDialog } from './report-dialog';
import { errorText } from './ui';

/** How one person looks in every list of the Network (docs/network.md → Cards). */

export interface CardPerson extends PersonWithRelationship {
  card?: DiscoverCard;
}
type OnMessage = ((id: string) => void) | null;

/** Their headline, or what they put as their work. Never what somebody is inside a workspace. */
export const headlineOf = (p: NetworkPerson, card?: DiscoverCard) =>
  p.headline || [card?.title, card?.company].filter(Boolean).join(' at ');

/** Jobs somebody has open: a status that says "Hiring" is no vacancy, this is. */
export function JobsLink({ person, card }: { person: NetworkPerson; card?: DiscoverCard }) {
  const connect = useConnect();
  const n = card?.openJobs ?? 0;
  if (!n || (connect && !connect.has('jobs'))) return null;
  return (
    <button
      type="button"
      onClick={() => openJobs({ by: { userId: person.userId, name: person.displayName } })}
      data-testid="view-jobs"
      className="inline-flex h-6 max-w-full shrink-0 items-center gap-1 rounded-full border border-accent/50 px-2 text-[11.5px] font-semibold text-accent transition-colors hover:bg-accent-soft"
    >
      <BriefcaseBusiness className="size-3 shrink-0" aria-hidden />
      <span className="truncate">{n === 1 ? 'View job' : `View ${n} jobs`}</span>
    </button>
  );
}

/** The flag with the name of the country, and the city or state where they show it. */
export function Place({ card, className }: { card?: DiscoverCard; className?: string }) {
  if (!card?.country) return null;
  const country = countryByCode(card.country)?.name ?? card.country;
  return (
    <span
      data-testid="person-place"
      className={cn(
        'flex min-w-0 items-center gap-1.5 text-[12px] leading-4 text-text-muted',
        className,
      )}
    >
      <CountryFlag code={card.country} className="h-3 w-[18px]" />
      <span className="min-w-0 truncate">
        {[card.city || card.region, country].filter(Boolean).join(', ')}
      </span>
    </span>
  );
}

/**
 * Everything that is not the main button, in one menu: the same on cards, in lists, on the small
 * profile card and on the full profile.
 */
export function MoreActions({
  person,
  relation: given,
  lookUp = false,
  onChanged,
  className,
  size = 'icon-sm',
  variant = 'ghost',
  follow: withFollow = true,
}: {
  person: NetworkPerson;
  relation: Relationship;
  /** The list knows little about them (Connections): ask when the menu opens. */
  lookUp?: boolean;
  onChanged?: () => void;
  className?: string;
  size?: 'icon-sm' | 'icon';
  variant?: 'ghost' | 'secondary';
  /** false where Follow has its own button. */
  follow?: boolean;
}) {
  const act = useAct();
  const config = useNetworkConfig();
  const net = useNetworkOptional();
  const [known, setKnown] = React.useState<Relationship | null>(null);
  const relation = known ?? given;
  const [at, setAt] = React.useState<React.CSSProperties | null>(null);
  const [ask, setAsk] = React.useState<'block' | 'remove' | 'restrict' | 'report' | 'share' | null>(
    null,
  );
  const ref = React.useRef<HTMLDivElement>(null);
  const menu = React.useRef<HTMLDivElement>(null);
  const open = !!at;
  const close = () => setAt(null);
  React.useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (e instanceof KeyboardEvent) {
        if (e.key !== 'Escape') return;
        close();
        ref.current?.querySelector('button')?.focus({ preventScroll: true });
      } else if (![ref, menu].some((r) => r.current?.contains(e.target as Node))) close();
    };
    menu.current?.querySelector('button')?.focus({ preventScroll: true });
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', away);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    ref.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', away);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);
  const first = person.displayName.split(' ')[0] ?? person.displayName;
  const quiet = (kind: 'muted' | 'restricted', on: boolean, done: string) =>
    act(
      on ? 'PUT' : 'DELETE',
      `${kind}/${person.userId}`,
      `${kind} ${person.displayName}`,
      ['connections'],
      undefined,
      done,
    ).then(onChanged);
  const itemsFor = (
    relation: Relationship,
    follow = relation.following || relation.followRequested,
  ): { label: string; icon: LucideIcon; run: () => void; line?: boolean }[] => [
    ...(withFollow && (relation.canFollow || follow)
      ? [
          {
            label: follow ? 'Unfollow' : 'Follow',
            icon: UserRoundPlus,
            run: () => void followAction(act, person, relation).then(onChanged),
          },
        ]
      : []),
    ...(config?.parts.shareProfile
      ? [{ label: 'Share profile', icon: QrCode, run: () => setAsk('share') }]
      : []),
    // A list that doesn't know whether they are muted doesn't offer it.
    ...(relation.muted === undefined || relation.restricted
      ? []
      : [
          relation.muted
            ? {
                label: 'Unmute',
                icon: Bell,
                run: () => void quiet('muted', false, `${first} is no longer muted`),
              }
            : {
                label: 'Mute',
                icon: BellOff,
                run: () => void quiet('muted', true, `${first} is muted`),
              },
        ]),
    ...(relation.restricted === undefined
      ? []
      : relation.restricted
        ? [
            {
              label: 'Lift the restriction',
              icon: ShieldOff,
              run: () => void quiet('restricted', false, `${first} is no longer restricted`),
            },
          ]
        : [{ label: 'Restrict', icon: ShieldHalf, run: () => setAsk('restrict') }]),
    ...(relation.connection === 'connected'
      ? [{ label: 'Remove connection', icon: UserMinus, run: () => setAsk('remove') }]
      : []),
    { label: 'Report', icon: Flag, run: () => setAsk('report'), line: true },
    ...(relation.blocked ? [] : [{ label: 'Block', icon: Ban, run: () => setAsk('block') }]),
  ];
  const items = itemsFor(relation);
  const toggle = async (e: React.MouseEvent<HTMLButtonElement>) => {
    if (open) return close();
    const button = e.currentTarget;
    let now = relation;
    if (lookUp && net) {
      const path = `/v1/network/people/${person.userId}`;
      await net.refresh(path);
      const p = (await net.db.cache.get(path))?.value as
        { relationship?: Relationship } | undefined;
      if (p?.relationship) setKnown((now = p.relationship));
      if (!button.isConnected) return;
    }
    // Fixed to the button and drawn outside the card (`fixed` measures from a card that moves or
    // blurs, which put the menu past the screen), so no card or list around it cuts it off.
    const r = button.getBoundingClientRect();
    const height = itemsFor(now).length * 40 + 24;
    setAt({
      insetInlineEnd: Math.max(
        8,
        // On a phone's narrow card it moves in, so its left side stays on the screen.
        Math.min(
          document.documentElement.clientWidth - r.right,
          document.documentElement.clientWidth - 248,
        ),
      ),
      ...(r.bottom + height > window.innerHeight && r.top > height
        ? { bottom: window.innerHeight - r.top + 4 }
        : { top: r.bottom + 4 }),
    });
  };
  const [title, text, button] =
    ask === 'block'
      ? [
          `Block ${person.displayName}?`,
          'You will not see each other any more, and nobody is told.',
          'Block',
        ]
      : ask === 'restrict'
        ? [
            `Restrict ${person.displayName}?`,
            `You get no notifications from ${first}, and ${first} no longer sees when you are online, typing or have read a message. Nobody is told.`,
            'Restrict',
          ]
        : [
            `Remove ${person.displayName}?`,
            'You can no longer write to each other until one of you connects again.',
            'Remove',
          ];
  return (
    <div ref={ref} className="relative">
      <Button
        size={size}
        variant={variant}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More for ${person.displayName}`}
        className={cn('rounded-full', className)}
        onClick={(e) => void toggle(e)}
        data-testid="more-actions"
      >
        <EllipsisVertical />
      </Button>
      {at
        ? createPortal(
            <div
              ref={menu}
              role="menu"
              style={at}
              className="fixed z-[60] min-w-52 rounded-2xl border border-border bg-surface p-1.5 shadow-lg"
            >
              {items.map((i) => (
                <React.Fragment key={i.label}>
                  {i.line ? <hr className="mx-2 my-1 border-border" /> : null}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      close();
                      i.run();
                    }}
                    className="flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 text-start text-label font-normal text-text hover:bg-surface-raised"
                  >
                    <i.icon className="size-4 text-text-muted" aria-hidden /> {i.label}
                  </button>
                </React.Fragment>
              ))}
            </div>,
            ref.current?.closest('[role="dialog"]') ?? document.body,
          )
        : null}
      {ask === 'share' ? <ShareProfileDialog person={person} onClose={() => setAsk(null)} /> : null}
      {ask === 'report' ? (
        <ReportDialog
          targetType="user"
          targetId={person.userId}
          name={person.displayName}
          blockName={relation.blocked ? undefined : first}
          open
          onOpenChange={(o) => !o && setAsk(null)}
          onSent={onChanged}
        />
      ) : null}
      {ask === 'block' || ask === 'remove' || ask === 'restrict' ? (
        <ConfirmDialog
          open
          title={title!}
          description={text!}
          confirm={button!}
          cancel="Cancel"
          tone="danger"
          onConfirm={async () => {
            if (ask === 'restrict') await quiet('restricted', true, `${first} is restricted`);
            else if (ask === 'block')
              await act('PUT', `blocks/${person.userId}`, `Block ${person.displayName}`, [
                'blocks',
                'connections',
              ]);
            else
              await act('DELETE', `connections/${person.userId}`, `Remove ${person.displayName}`, [
                'connections',
              ]);
            setAsk(null);
            onChanged?.();
          }}
          onClose={() => setAsk(null)}
        />
      ) : null}
    </div>
  );
}

const followAction = (
  act: ReturnType<typeof useAct>,
  person: NetworkPerson,
  r: Relationship,
): Promise<boolean> => {
  const on = r.following || r.followRequested;
  return act(
    on ? 'DELETE' : 'PUT',
    `follows/user/${person.userId}`,
    `${on ? 'Unfollow' : 'Follow'} ${person.displayName}`,
    ['follows'],
    undefined,
    on ? 'Unfollowed' : r.privateAccount ? 'Asked to follow' : 'Following',
  );
};

/** Follow as a small round button beside Connect; nothing where following is off. */
function FollowIcon({
  person,
  relation: r,
  onChanged,
}: {
  person: NetworkPerson;
  relation: Relationship;
  onChanged?: () => void;
}) {
  const act = useAct();
  const [busy, setBusy] = React.useState(false);
  const on = r.following || r.followRequested;
  if (!r.canFollow && !on) return null;
  return (
    <Button
      size="icon-sm"
      variant="secondary"
      className={cn('shrink-0 rounded-full', on && 'text-accent')}
      aria-pressed={!!on}
      aria-label={`${r.following ? 'Following' : r.followRequested ? 'Asked to follow' : 'Follow'} ${person.displayName}`}
      title={r.following ? 'Following' : r.followRequested ? 'Asked to follow' : 'Follow'}
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void followAction(act, person, r)
          .then(onChanged)
          .finally(() => setBusy(false));
      }}
    >
      {on ? <Check /> : <Plus />}
    </Button>
  );
}

const openRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface';

/** What brings two people together, short: who both know, else why they are suggested. */
export function Common({
  person,
  relation,
  reason,
  className,
}: {
  person: NetworkPerson;
  relation: Relationship;
  reason?: string | null;
  className?: string;
}) {
  return (
    <div className={cn('min-h-4 text-[12px] leading-4 text-text-muted', className)}>
      {relation.mutualConnections ? (
        <MutualButton person={person} count={relation.mutualConnections} short />
      ) : reason ? (
        <span className="line-clamp-1">{reason}</span>
      ) : null}
    </div>
  );
}

/** Puts a suggestion away for good. */
export function DismissButton({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={`Don’t suggest ${name}`}
      title="Don’t suggest"
      onClick={onClick}
      className="grid size-7 place-items-center rounded-full text-text-subtle transition-colors hover:bg-surface-raised hover:text-text"
    >
      <X className="size-3.5" aria-hidden />
    </button>
  );
}

interface CardProps {
  person: NetworkPerson;
  relation: Relationship;
  card?: DiscoverCard;
  /** Why they are suggested. */
  reason?: string | null;
  onMessage: OnMessage;
  onChanged?: () => void;
  /** Puts a suggestion away for good. */
  onDismiss?: () => void;
}

/** Grid view: a small tile with the photo, the name, one line and one button. */
export function PersonTile({
  person,
  relation,
  card,
  reason,
  onMessage,
  onChanged,
  onDismiss,
}: CardProps) {
  const { openProfile } = useProfileViewer();
  const main = card?.attributes?.[0];
  const says = headlineOf(person, card);
  return (
    <article
      aria-label={person.displayName}
      data-testid={onDismiss ? 'suggestion' : 'connect-person'}
      className="group relative flex h-full min-w-0 flex-col items-center rounded-2xl border border-border bg-surface p-3 pt-4 text-center shadow-sm transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-1 hover:border-border-strong hover:shadow-lg motion-reduce:hover:translate-y-0"
    >
      <span
        aria-hidden
        className="absolute inset-x-0 top-0 h-11 rounded-t-[inherit] opacity-30 [mask-image:linear-gradient(#000,transparent)]"
        style={{ background: bannerGradient(person.displayName + person.userId) }}
      />
      <div className="absolute end-1 top-1 z-10">
        {onDismiss ? (
          <DismissButton name={person.displayName} onClick={onDismiss} />
        ) : (
          <MoreActions person={person} relation={relation} onChanged={onChanged} />
        )}
      </div>
      <button
        type="button"
        onClick={() => openProfile(person.userId)}
        className={cn('relative flex w-full min-w-0 flex-col items-center rounded-xl', openRing)}
      >
        <Avatar
          name={person.displayName}
          src={person.avatarUrl ? toApiUrl(person.avatarUrl) : null}
          userId={person.userId}
          profile={false}
          size="lg"
          className="transition-transform duration-200 group-hover:scale-105 motion-reduce:group-hover:scale-100 [&>span:first-child]:size-14 [&>span:first-child]:text-body"
        />
        {card?.badge ? <StatusBadge badge={card.badge} small className="mt-1.5" /> : null}
        <span className="mt-2 line-clamp-1 max-w-full break-all text-label font-semibold text-text">
          {person.displayName}
          <BlueTick userId={person.userId} />
        </span>
        {main ? (
          <span className="line-clamp-1 max-w-full break-words text-[12px] font-semibold leading-4 text-accent">
            {main.label}
            {main.credential === 'self_declared' ? (
              <span className="font-normal text-text-muted"> (self-declared)</span>
            ) : null}
          </span>
        ) : null}
        {main && says.toLowerCase().startsWith(main.label.toLowerCase()) ? null : (
          <span className="line-clamp-1 max-w-full break-words text-[12px] leading-4 text-text-muted">
            {says || `@${person.handle}`}
          </span>
        )}
      </button>
      <Place card={card} className="mt-1 max-w-full" />
      {card?.openJobs ? (
        <span className="mt-1.5 max-w-full">
          <JobsLink person={person} card={card} />
        </span>
      ) : null}
      <Common
        person={person}
        relation={relation}
        reason={reason ?? card?.interests?.[0] ?? card?.skills?.[0]}
        className="mt-1 max-w-full"
      />
      <div className="mt-auto flex w-full items-center gap-1.5 pt-2.5">
        <MainAction
          person={person}
          relation={relation}
          onMessage={onMessage}
          onChanged={onChanged}
        />
        {relation.connection !== 'connected' ? (
          <FollowIcon person={person} relation={relation} onChanged={onChanged} />
        ) : null}
      </div>
    </article>
  );
}

/** Card view: the same person with room for what they do, where they are and what they like. */
export function PersonCard({
  person,
  relation,
  card,
  reason,
  onMessage,
  onChanged,
  onDismiss,
}: CardProps) {
  const { openProfile } = useProfileViewer();
  const tags = [...(card?.interests ?? []), ...(card?.skills ?? [])].slice(0, 4);
  return (
    <article
      aria-label={person.displayName}
      data-testid={onDismiss ? 'suggestion' : 'connect-person'}
      className="group relative flex h-full min-w-0 flex-col gap-3 overflow-hidden rounded-2xl border border-border bg-surface p-4 shadow-sm transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-border-strong hover:shadow-lg motion-reduce:hover:translate-y-0"
    >
      <span
        aria-hidden
        className="absolute inset-y-0 start-0 w-1"
        style={{ background: bannerGradient(person.displayName + person.userId) }}
      />
      <div className="flex min-w-0 items-start gap-3">
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          onClick={() => openProfile(person.userId)}
          className="shrink-0 rounded-full"
        >
          <Avatar
            name={person.displayName}
            src={person.avatarUrl ? toApiUrl(person.avatarUrl) : null}
            userId={person.userId}
            profile={false}
            size="lg"
            className="[&>span:first-child]:size-14 [&>span:first-child]:text-body"
          />
        </button>
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => openProfile(person.userId)}
            className={cn(
              'block max-w-full truncate rounded text-start text-label font-semibold text-text hover:underline',
              openRing,
            )}
          >
            {person.displayName}
            <BlueTick userId={person.userId} />
          </button>
          <p className="line-clamp-2 break-words text-meta text-text-muted">
            {headlineOf(person, card) || `@${person.handle}`}
          </p>
          <Place card={card} className="mt-1" />
        </div>
        <div className="-me-1.5 -mt-1.5 shrink-0">
          {onDismiss ? (
            <DismissButton name={person.displayName} onClick={onDismiss} />
          ) : (
            <MoreActions person={person} relation={relation} onChanged={onChanged} />
          )}
        </div>
      </div>
      {card?.badge ? (
        <div>
          <StatusBadge badge={card.badge} small />
        </div>
      ) : null}
      {card?.openJobs ? (
        <div>
          <JobsLink person={person} card={card} />
        </div>
      ) : null}
      {card?.attributes?.length ? <AttributeTags items={card.attributes} max={3} /> : null}
      {tags.length ? (
        <p className="flex flex-wrap gap-1">
          {tags.map((s) => (
            <span
              key={s}
              className="max-w-full truncate rounded-full bg-surface-sunken px-2 py-0.5 text-[11.5px] text-text-muted"
            >
              {s}
            </span>
          ))}
        </p>
      ) : null}
      <div className="mt-auto flex items-center gap-2">
        <Common person={person} relation={relation} reason={reason} className="min-w-0 flex-1" />
        <MainAction
          person={person}
          relation={relation}
          onMessage={onMessage}
          onChanged={onChanged}
          className="rounded-full"
        />
        {relation.connection !== 'connected' ? (
          <FollowIcon person={person} relation={relation} onChanged={onChanged} />
        ) : null}
      </div>
    </article>
  );
}

/** One person on a line: photo, name, headline and whatever fits the list at the end. */
export function PersonItem({
  person,
  card,
  relation,
  detail,
  children,
  tight,
  testId = 'network-person',
}: {
  person: NetworkPerson;
  card?: DiscoverCard;
  relation?: Relationship;
  /** Under the headline (a message, a date). */
  detail?: React.ReactNode;
  children?: React.ReactNode;
  /** One line on a phone too: the buttons are small there. */
  tight?: boolean;
  testId?: string;
}) {
  const { openProfile } = useProfileViewer();
  return (
    <li
      aria-label={person.displayName}
      data-testid={testId}
      className={cn(
        'flex items-center gap-x-3 gap-y-2 px-3 sm:flex-nowrap sm:px-4',
        tight ? 'py-2.5' : 'flex-wrap py-3',
      )}
    >
      <button
        type="button"
        onClick={() => openProfile(person.userId)}
        className="shrink-0 rounded-full transition hover:opacity-90"
        tabIndex={-1}
        aria-hidden
      >
        <Avatar
          name={person.displayName}
          src={person.avatarUrl ? toApiUrl(person.avatarUrl) : null}
          userId={person.userId}
          profile={false}
          size="lg"
          className="[&>span:first-child]:size-12 [&>span:first-child]:text-label"
        />
      </button>
      <div className={cn('min-w-0 flex-1', !tight && 'basis-40')}>
        <button
          type="button"
          onClick={() => openProfile(person.userId)}
          className="block max-w-full truncate text-start text-label font-semibold text-text hover:underline"
        >
          {person.displayName}
          <BlueTick userId={person.userId} />
        </button>
        <p className="truncate text-meta text-text-muted">
          {headlineOf(person, card) || `@${person.handle}`}
        </p>
        {card?.badge || card?.country ? (
          <span className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            {card.badge ? <StatusBadge badge={card.badge} small /> : null}
            <Place card={card} />
            <JobsLink person={person} card={card} />
          </span>
        ) : null}
        {relation?.mutualConnections ? (
          <p className="text-[12px] text-text-subtle">
            <MutualButton person={person} count={relation.mutualConnections} />
          </p>
        ) : null}
        {detail}
      </div>
      <div className="ms-auto flex shrink-0 items-center gap-1.5">{children}</div>
    </li>
  );
}

/** The usual list box around PersonItem. */
export function PeopleBox({ children, label }: { children: React.ReactNode; label?: string }) {
  return (
    <ul
      aria-label={label}
      className="divide-y divide-border rounded-2xl border border-border bg-surface shadow-sm"
    >
      {children}
    </ul>
  );
}

/** The shape of what is coming, so nothing jumps when it arrives. */
export function PeopleSkeleton({ view = 'list' }: { view?: 'grid' | 'list' | 'cards' }) {
  if (view === 'list')
    return (
      <div
        role="status"
        aria-label="Loading people"
        className="divide-y divide-border rounded-2xl border border-border bg-surface"
      >
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3">
            <Skeleton className="size-12 rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-3.5 w-32 rounded-full" />
              <Skeleton className="h-3 w-48 max-w-full rounded-full" />
            </div>
            <Skeleton className="h-8 w-20 rounded-full" />
          </div>
        ))}
      </div>
    );
  return (
    <div role="status" aria-label="Loading people" className={view === 'grid' ? TILES : CARDS}>
      {Array.from({ length: view === 'grid' ? 12 : 6 }, (_, i) => (
        <div
          key={i}
          className={cn(
            'flex gap-3 rounded-2xl border border-border bg-surface p-4',
            view === 'grid' && 'flex-col items-center',
          )}
        >
          <Skeleton className="size-14 shrink-0 rounded-full" />
          <div
            className={cn('flex w-full min-w-0 flex-col gap-2', view === 'grid' && 'items-center')}
          >
            <Skeleton className="h-3.5 w-24 max-w-full rounded-full" />
            <Skeleton className="h-3 w-32 max-w-full rounded-full" />
            <Skeleton className="mt-2 h-8 w-full rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}
export const TILES =
  'grid grid-cols-[repeat(auto-fill,minmax(9.25rem,1fr))] gap-2.5 sm:grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] sm:gap-3';
export const CARDS = 'grid grid-cols-[repeat(auto-fill,minmax(min(17.5rem,100%),1fr))] gap-3';

// ─── connections in common ───────────────────────────────────────────────────

/** "6 mutual connections": opens who they are. */
export function MutualButton({
  person,
  count,
  className,
  short,
}: {
  person: Pick<NetworkPerson, 'userId' | 'displayName'>;
  count: number;
  className?: string;
  /** “2 mutual”, where there is little room. */
  short?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'inline-flex items-center gap-1 rounded-sm hover:text-accent hover:underline',
          className,
        )}
        aria-label={`${count} mutual connection${count === 1 ? '' : 's'} with ${person.displayName}`}
        data-testid="mutual-open"
      >
        <Users className="size-3.5" aria-hidden />
        {short ? `${count} mutual` : `${count} mutual connection${count === 1 ? '' : 's'}`}
      </button>
      {open ? <MutualDialog person={person} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** Who you both know, as far as each of them lets it be seen. */
function MutualDialog({
  person,
  onClose,
}: {
  person: Pick<NetworkPerson, 'userId' | 'displayName'>;
  onClose: () => void;
}) {
  const { getAccessToken } = useAuth();
  const { openProfile } = useProfileViewer();
  const [items, setItems] = React.useState<PersonWithRelationship[] | null>(null);
  const [next, setNext] = React.useState<string | null>(null);
  const [total, setTotal] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const load = React.useCallback(
    async (cursor: string | null) => {
      setBusy(true);
      try {
        const r = await apiRequest<MutualConnectionsPage>(
          'GET',
          `/v1/network/people/${person.userId}/mutual${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
          { token: await getAccessToken() },
        );
        setItems((cur) => (cursor ? [...(cur ?? []), ...r.items] : r.items));
        setNext(r.nextCursor);
        setTotal(r.total);
        setError(null);
      } catch (e) {
        setError(errorText(e));
      } finally {
        setBusy(false);
      }
    },
    [person.userId, getAccessToken],
  );
  React.useEffect(() => void load(null), [load]);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Mutual connections"
        description={
          total
            ? `${total} ${total === 1 ? 'person knows' : 'people know'} you and ${person.displayName}.`
            : `People you and ${person.displayName} both know.`
        }
        className="flex max-h-[80dvh] max-w-md flex-col"
      >
        <div className="-mx-2 min-h-32 flex-1 overflow-y-auto" data-testid="mutual-list">
          {error ? (
            <p className="p-6 text-center text-label font-normal text-text-muted">{error}</p>
          ) : !items ? (
            <div className="px-2">
              <PeopleSkeleton />
            </div>
          ) : items.length ? (
            <ul className="divide-y divide-border">
              {items.map((x) => (
                <PersonItem
                  key={x.person.userId}
                  person={x.person}
                  testId="mutual-person"
                  detail={
                    x.relationship.connection === 'connected' ? (
                      <p className="flex items-center gap-1 text-[12px] text-text-subtle">
                        <Check className="size-3" aria-hidden /> Connected
                      </p>
                    ) : null
                  }
                >
                  <Button
                    size="sm"
                    variant="secondary"
                    className="rounded-full"
                    onClick={() => {
                      onClose();
                      openProfile(x.person.userId);
                    }}
                  >
                    View profile
                  </Button>
                </PersonItem>
              ))}
            </ul>
          ) : (
            <p className="p-6 text-center text-label font-normal text-text-muted">
              No mutual connections to show.
            </p>
          )}
          {next ? (
            <div className="flex justify-center p-2">
              <Button size="sm" variant="ghost" loading={busy} onClick={() => void load(next)}>
                Show more
              </Button>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
