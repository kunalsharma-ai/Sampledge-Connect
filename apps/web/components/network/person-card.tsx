'use client';
import * as React from 'react';
import {
  Ban,
  Check,
  EllipsisVertical,
  Flag,
  Link2,
  MapPin,
  Plus,
  UserMinus,
  UserRoundPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  DiscoverCard,
  MutualConnectionsPage,
  NetworkPerson,
  PersonWithRelationship,
  Relationship,
} from '@sampledge/contracts';
import { Avatar, Button, Dialog, DialogContent, Skeleton, cn, useToast } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toApiUrl } from '@/lib/config';
import { useNetworkConfig } from '@/lib/network';
import { ConfirmDialog } from '../games/confirm-dialog';
import { FramedImage, bannerGradient } from '../profile/profile-cover';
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

/** Follow, remove, report and block, away from the main button. */
export function MoreActions({
  person,
  relation,
  onChanged,
  className,
}: {
  person: NetworkPerson;
  relation: Relationship;
  onChanged?: () => void;
  className?: string;
}) {
  const act = useAct();
  const { toast } = useToast();
  const config = useNetworkConfig();
  const [open, setOpen] = React.useState(false);
  const [report, setReport] = React.useState(false);
  const [ask, setAsk] = React.useState<'block' | 'remove' | null>(null);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent | KeyboardEvent) => {
      if (
        e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  const follow = relation.following || relation.followRequested;
  const items = [
    ...(relation.canFollow || follow
      ? [
          {
            label: follow ? 'Unfollow' : 'Follow',
            icon: UserRoundPlus,
            run: () => void followAction(act, person, relation).then(onChanged),
          },
        ]
      : []),
    ...(config?.parts.shareProfile
      ? [
          {
            label: 'Copy profile link',
            icon: Link2,
            run: () =>
              void navigator.clipboard
                ?.writeText(`${window.location.origin}/n/${person.handle}`)
                .then(() => toast({ title: 'Profile link copied', tone: 'success' }))
                .catch(() => undefined),
          },
        ]
      : []),
    ...(relation.connection === 'connected'
      ? [{ label: 'Remove connection', icon: UserMinus, run: () => setAsk('remove') }]
      : []),
    { label: 'Report', icon: Flag, run: () => setReport(true) },
    { label: 'Block', icon: Ban, run: () => setAsk('block') },
  ];
  return (
    <div ref={ref} className="relative">
      <Button
        size="icon-sm"
        variant="ghost"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More for ${person.displayName}`}
        className={cn('rounded-full', className)}
        onClick={() => setOpen(!open)}
      >
        <EllipsisVertical />
      </Button>
      {open ? (
        <div
          role="menu"
          className="absolute end-0 top-full z-20 mt-1 min-w-48 rounded-xl border border-border bg-surface p-1 shadow-lg"
        >
          {items.map((i) => (
            <button
              key={i.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                i.run();
              }}
              className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 text-start text-label font-normal text-text hover:bg-surface-raised"
            >
              <i.icon className="size-4 text-text-muted" aria-hidden /> {i.label}
            </button>
          ))}
        </div>
      ) : null}
      {report ? (
        <ReportDialog
          targetType="user"
          targetId={person.userId}
          name={person.displayName}
          blockName={person.displayName}
          open
          onOpenChange={setReport}
          onSent={onChanged}
        />
      ) : null}
      {ask ? (
        <ConfirmDialog
          open
          title={ask === 'block' ? `Block ${person.displayName}?` : `Remove ${person.displayName}?`}
          description={
            ask === 'block'
              ? 'You will not see each other any more, and nobody is told.'
              : 'You can no longer write to each other until one of you connects again.'
          }
          confirm={ask === 'block' ? 'Block' : 'Remove'}
          cancel="Cancel"
          tone="danger"
          onConfirm={async () => {
            await (ask === 'block'
              ? act('PUT', `blocks/${person.userId}`, `Block ${person.displayName}`, [
                  'blocks',
                  'connections',
                ])
              : act('DELETE', `connections/${person.userId}`, `Remove ${person.displayName}`, [
                  'connections',
                ]));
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
      onClick={() => void followAction(act, person, r).then(onChanged)}
    >
      {on ? <Check /> : <Plus />}
    </Button>
  );
}

/** The cover somebody chose, small, or their own soft colours. */
function MiniCover({ person, card }: { person: NetworkPerson; card?: DiscoverCard }) {
  const url = card?.coverUrl ? toApiUrl(card.coverUrl) : null;
  const f = card?.coverFraming;
  return (
    <div
      aria-hidden
      className="relative aspect-[3] overflow-hidden rounded-t-[inherit]"
      style={{ background: bannerGradient(person.displayName + person.userId) }}
    >
      {url && f ? (
        <FramedImage src={url} framing={f} size={f} aspect={3} />
      ) : url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
      ) : null}
    </div>
  );
}

/** A discovery card: cover, photo, name, a line about them, what you share, one button. */
export function PersonTile({
  person,
  relation,
  card,
  reason,
  onMessage,
  onChanged,
  onDismiss,
}: {
  person: NetworkPerson;
  relation: Relationship;
  card?: DiscoverCard;
  /** Why they are suggested. */
  reason?: string | null;
  onMessage: OnMessage;
  onChanged?: () => void;
  /** Puts a suggestion away for good. */
  onDismiss?: () => void;
}) {
  const { openProfile } = useProfileViewer();
  const line = headlineOf(person, card);
  const tags = [...(card?.interests ?? []), ...(card?.skills ?? [])].slice(0, 2);
  return (
    <article
      aria-label={person.displayName}
      data-testid={onDismiss ? 'suggestion' : 'connect-person'}
      className="group relative flex h-full flex-col rounded-2xl border border-border bg-surface shadow-sm transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md motion-reduce:hover:translate-y-0"
    >
      <MiniCover person={person} card={card} />
      <div className="absolute end-1.5 top-1.5 z-10">
        {onDismiss ? (
          <button
            type="button"
            aria-label={`Don’t suggest ${person.displayName}`}
            title="Don’t suggest"
            onClick={onDismiss}
            className="grid size-7 place-items-center rounded-full bg-black/35 text-white backdrop-blur transition-colors hover:bg-black/60"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        ) : (
          <MoreActions
            person={person}
            relation={relation}
            onChanged={onChanged}
            className="bg-black/30 text-white backdrop-blur hover:bg-black/55 hover:text-white"
          />
        )}
      </div>
      <button
        type="button"
        onClick={() => openProfile(person.userId)}
        className="-mt-8 flex min-w-0 flex-col items-center rounded-2xl px-3 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <span
          aria-hidden
          className="relative rounded-full bg-surface p-[3px] transition-transform duration-200 group-hover:scale-[1.03] motion-reduce:group-hover:scale-100"
        >
          <Avatar
            name={person.displayName}
            src={person.avatarUrl ? toApiUrl(person.avatarUrl) : null}
            userId={person.userId}
            profile={false}
            size="lg"
            className="[&>span:first-child]:size-16 [&>span:first-child]:text-h3"
          />
        </span>
        <span className="mt-1.5 line-clamp-1 max-w-full break-all text-label font-semibold text-text">
          {person.displayName}
        </span>
        <span className="mt-0.5 line-clamp-2 min-h-8 max-w-full break-words text-[12.5px] leading-4 text-text-muted">
          {line || `@${person.handle}`}
        </span>
        {card?.location ? (
          <span className="mt-1 flex max-w-full items-center gap-1 text-[12px] text-text-subtle">
            <MapPin className="size-3 shrink-0" aria-hidden />
            <span className="truncate">{card.city || card.location}</span>
          </span>
        ) : null}
        {tags.length ? (
          <span className="mt-1.5 flex max-w-full flex-wrap justify-center gap-1">
            {tags.map((s) => (
              <span
                key={s}
                className="max-w-full truncate rounded-full border border-border bg-surface-raised px-2 py-px text-[11px] text-text-muted"
              >
                {s}
              </span>
            ))}
          </span>
        ) : null}
      </button>
      <div className="mt-auto px-3 pb-3 pt-2">
        <div className="mb-2 flex min-h-4 justify-center text-[12px] leading-4 text-text-muted">
          {relation.mutualConnections ? (
            <MutualButton person={person} count={relation.mutualConnections} />
          ) : reason ? (
            <span className="line-clamp-1">{reason}</span>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5">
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
  testId = 'network-person',
}: {
  person: NetworkPerson;
  card?: DiscoverCard;
  relation?: Relationship;
  /** Under the headline (a message, a date). */
  detail?: React.ReactNode;
  children?: React.ReactNode;
  testId?: string;
}) {
  const { openProfile } = useProfileViewer();
  return (
    <li
      aria-label={person.displayName}
      data-testid={testId}
      className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3 sm:flex-nowrap sm:px-4"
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
      <div className="min-w-0 flex-1 basis-40">
        <button
          type="button"
          onClick={() => openProfile(person.userId)}
          className="block max-w-full truncate text-start text-label font-semibold text-text hover:underline"
        >
          {person.displayName}
        </button>
        <p className="truncate text-meta text-text-muted">
          {headlineOf(person, card) || `@${person.handle}`}
        </p>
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

export function PeopleSkeleton({ tiles }: { tiles?: boolean }) {
  return tiles ? (
    <div role="status" aria-label="Loading people" className={TILES}>
      {Array.from({ length: 8 }, (_, i) => (
        <Skeleton key={i} className="h-60 rounded-2xl" />
      ))}
    </div>
  ) : (
    <div role="status" aria-label="Loading people" className="flex flex-col gap-2">
      {Array.from({ length: 5 }, (_, i) => (
        <Skeleton key={i} className="h-16 rounded-2xl" />
      ))}
    </div>
  );
}
export const TILES = 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4';

// ─── connections in common ───────────────────────────────────────────────────

/** "6 mutual connections": opens who they are. */
export function MutualButton({
  person,
  count,
  className,
}: {
  person: Pick<NetworkPerson, 'userId' | 'displayName'>;
  count: number;
  className?: string;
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
        data-testid="mutual-open"
      >
        <Users className="size-3.5" aria-hidden />
        {count} mutual connection{count === 1 ? '' : 's'}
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
