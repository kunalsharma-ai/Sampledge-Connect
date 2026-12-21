'use client';
import { AvatarNameBadge } from '@/components/avatar/status';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowDownAZ, Clock, MessageCircle, Search, UserMinus, Users } from 'lucide-react';
import {
  PROFILE_PEOPLE_KINDS,
  type ProfilePeopleItem,
  type ProfilePeopleKind,
  type ProfilePeopleList,
} from '@sampledge/contracts';
import {
  Avatar,
  Badge,
  Button,
  Dialog,
  DialogContent,
  Input,
  Skeleton,
  cn,
  useToast,
  PersonLink,
} from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toApiUrl } from '@/lib/config';
import { useNetworkOptional } from '@/lib/network';
import { errorText } from '../network/ui';

const LABEL: Record<ProfilePeopleKind, string> = {
  followers: 'Followers',
  following: 'Following',
  connections: 'Connections',
};
type Sort = 'recent' | 'name' | 'mutual';

/**
 * Someone's followers, following or connections, Instagram / LinkedIn style: tabs, search,
 * sort (recent, A–Z, mutuals first), and per person Message, Follow / Follow back / Unfollow,
 * and on your own lists Remove connection. Tapping a person opens their profile.
 */
export function PeopleListDialog({
  target,
  onClose,
  onOpenProfile,
  onMessage,
}: {
  target: { userId: string; kind: ProfilePeopleKind; name?: string } | null;
  onClose: () => void;
  onOpenProfile: (userId: string) => void;
  onMessage?: (userId: string) => void;
}) {
  const { session, getAccessToken } = useAuth();
  const net = useNetworkOptional();
  const { toast } = useToast();
  const [kind, setKind] = React.useState<ProfilePeopleKind>('followers');
  const [q, setQ] = React.useState('');
  const [sort, setSort] = React.useState<Sort>('recent');
  const [data, setData] = React.useState<ProfilePeopleList | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const self = target?.userId === session!.user.userId;

  React.useEffect(() => {
    if (target) {
      setKind(target.kind);
      setQ('');
    }
  }, [target]);

  const load = React.useCallback(async () => {
    if (!target) return;
    try {
      const r = await apiRequest<ProfilePeopleList>(
        'GET',
        `/v1/profiles/${target.userId}/people?kind=${kind}&q=${encodeURIComponent(q)}`,
        { token: await getAccessToken() },
      );
      setData(r);
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }, [target, kind, q, getAccessToken]);

  React.useEffect(() => {
    setData(null);
    const t = setTimeout(() => void load(), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  const act = async (label: string, method: 'PUT' | 'DELETE', path: string, scopes: string[]) => {
    if (!net) return;
    try {
      await net.act({ method, path, label, scopes: scopes as never });
      void load();
    } catch (e) {
      toast({
        title: `Couldn’t ${label.toLowerCase()}`,
        description: errorText(e),
        tone: 'danger',
      });
    }
  };

  const items = React.useMemo(() => {
    const list = [...(data?.items ?? [])];
    if (sort === 'name')
      list.sort((a, b) => a.person.displayName.localeCompare(b.person.displayName));
    if (sort === 'mutual') list.sort((a, b) => Number(b.mutual) - Number(a.mutual));
    return list;
  }, [data, sort]);

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={target?.name ? `${target.name} · ${LABEL[kind]}` : LABEL[kind]}
        className="flex max-h-[86dvh] w-[min(560px,calc(100vw-2rem))] flex-col"
      >
        <div className="flex min-h-0 flex-col gap-3" data-testid="people-list">
          <div className="grid grid-cols-3 gap-1 rounded-2xl bg-surface-sunken p-1" role="tablist">
            {PROFILE_PEOPLE_KINDS.map((k) => (
              <button
                key={k}
                role="tab"
                aria-selected={kind === k}
                onClick={() => setKind(k)}
                className={cn(
                  'relative rounded-xl px-3 py-2 text-label transition',
                  kind === k ? 'text-white' : 'text-text-muted hover:text-text',
                )}
                data-testid={`people-tab-${k}`}
              >
                {kind === k ? (
                  <motion.span
                    layoutId="people-tab"
                    className="absolute inset-0 rounded-xl bg-gradient-to-r from-accent to-accent-2 shadow"
                  />
                ) : null}
                <span className="relative">
                  {LABEL[k]}
                  {kind === k && data ? ` · ${data.total}` : ''}
                </span>
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search
                className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle"
                aria-hidden
              />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search by name or @Connect ID"
                className="pl-9"
                aria-label="Search this list"
              />
            </div>
            <div
              className="flex rounded-xl border border-border p-0.5"
              role="radiogroup"
              aria-label="Sort"
            >
              {(
                [
                  ['recent', Clock, 'Newest first'],
                  ['name', ArrowDownAZ, 'Name A–Z'],
                  ['mutual', Users, 'Mutuals first'],
                ] as const
              ).map(([id, Icon, label]) => (
                <button
                  key={id}
                  role="radio"
                  aria-checked={sort === id}
                  aria-label={label}
                  title={label}
                  onClick={() => setSort(id)}
                  className={cn(
                    'grid size-9 place-items-center rounded-lg transition',
                    sort === id ? 'bg-accent-soft text-accent' : 'text-text-muted hover:text-text',
                  )}
                >
                  <Icon className="size-4" />
                </button>
              ))}
            </div>
          </div>
          <div className="-mx-2 min-h-[200px] flex-1 overflow-y-auto px-2">
            {error ? (
              <p className="py-10 text-center text-label text-text-muted">{error}</p>
            ) : !data ? (
              <div className="flex flex-col gap-3 py-2">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} className="h-14 w-full rounded-2xl" />
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-12 text-center">
                <span className="grid size-14 place-items-center rounded-3xl bg-gradient-to-br from-accent to-accent-2 text-white shadow-lg">
                  <Users className="size-6" />
                </span>
                <p className="text-label text-text">
                  {q ? 'Nobody matches that search' : `No ${LABEL[kind].toLowerCase()} yet`}
                </p>
              </div>
            ) : (
              <ul className="flex flex-col gap-1">
                <AnimatePresence initial={false}>
                  {items.map((x, i) => (
                    <motion.li
                      key={x.person.userId}
                      layout
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: Math.min(i, 12) * 0.025 }}
                    >
                      <PersonRow
                        x={x}
                        kind={kind}
                        ownList={self}
                        onOpen={() => onOpenProfile(x.person.userId)}
                        onMessage={onMessage ? () => onMessage(x.person.userId) : undefined}
                        onFollow={(on) =>
                          void act(
                            on ? 'Follow' : 'Unfollow',
                            on ? 'PUT' : 'DELETE',
                            `/v1/network/follows/user/${x.person.userId}`,
                            ['follows'],
                          )
                        }
                        onRemove={() =>
                          void act(
                            'Remove connection',
                            'DELETE',
                            `/v1/network/connections/${x.person.userId}`,
                            ['connections'],
                          )
                        }
                        canAct={!!net}
                      />
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PersonRow({
  x,
  kind,
  ownList,
  onOpen,
  onMessage,
  onFollow,
  onRemove,
  canAct,
}: {
  x: ProfilePeopleItem;
  kind: ProfilePeopleKind;
  ownList: boolean;
  onOpen: () => void;
  onMessage?: () => void;
  onFollow: (on: boolean) => void;
  onRemove: () => void;
  canAct: boolean;
}) {
  const p = x.person;
  const r = x.relationship;
  return (
    <div
      className="group flex items-center gap-3 rounded-2xl p-2 transition hover:bg-surface-raised"
      data-testid="people-row"
    >
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <Avatar
          name={p.displayName}
          src={p.avatarUrl ? toApiUrl(p.avatarUrl) : null}
          size="md"
          userId={p.userId}
        />
        <span className="min-w-0">
          <span className="flex items-center gap-1.5 truncate text-label text-text">
            <PersonLink userId={p.userId} name={p.displayName} />
            <AvatarNameBadge userId={p.userId} />
            {x.isSelf ? <Badge tone="accent">You</Badge> : null}
            {x.mutual && !x.isSelf ? <Badge tone="accent">Mutual</Badge> : null}
            {r.followsYou && !x.isSelf && !(ownList && kind === 'followers') ? (
              <Badge>Follows you</Badge>
            ) : null}
          </span>
          <span className="block truncate text-meta text-text-subtle">
            @{p.handle}
            {p.headline ? ` · ${p.headline}` : ''}
          </span>
        </span>
      </button>
      {x.isSelf || !canAct ? null : (
        <div className="flex shrink-0 items-center gap-1.5">
          {r.connection === 'connected' && onMessage ? (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={`Message ${p.displayName}`}
              onClick={onMessage}
            >
              <MessageCircle />
            </Button>
          ) : null}
          {r.following || r.followRequested ? (
            <Button size="sm" variant="secondary" onClick={() => onFollow(false)}>
              {r.followRequested ? 'Requested' : 'Following'}
            </Button>
          ) : r.canFollow ? (
            <Button size="sm" onClick={() => onFollow(true)}>
              {r.followsYou ? 'Follow back' : 'Follow'}
            </Button>
          ) : null}
          {ownList && kind === 'connections' ? (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={`Remove ${p.displayName} from your connections`}
              title="Remove connection"
              onClick={onRemove}
            >
              <UserMinus />
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
