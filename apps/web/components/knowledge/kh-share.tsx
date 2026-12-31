'use client';
import * as React from 'react';
import { Building2, Hash, LogOut, Search, Share2, UsersRound, X } from 'lucide-react';
import {
  KH_ROLE_LABEL,
  KH_SHARE_ROLES,
  type KhItemSummary,
  type KhShareRole,
  type KhShareTarget,
  type KhShares,
} from '@sampledge/contracts';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  Input,
  Switch,
  cn,
  useToast,
  LogoLoader,
} from '@sampledge/ui';
import { useKhApi } from '@/lib/knowledge';
import { avatarUrl } from '../workspace/helpers';

const keyOf = (t: { type: string; id: string }) => `${t.type}|${t.id}`;
const NOUN = { notebook: 'notebook', section: 'section', page: 'page', note: 'note' } as const;

function Face({ t }: { t: Pick<KhShareTarget, 'type' | 'id' | 'name' | 'avatarUrl'> }) {
  if (t.type === 'user')
    return (
      <Avatar
        name={t.name}
        who={t.id}
        src={avatarUrl(t.avatarUrl ?? null) ?? undefined}
        size="sm"
        profile={false}
      />
    );
  const Icon = t.type === 'everyone' ? Building2 : t.type === 'chat' ? Hash : UsersRound;
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent/15 text-accent">
      <Icon className="size-4" aria-hidden />
    </span>
  );
}

function RoleSelect({
  value,
  onChange,
  label,
  disabled,
}: {
  value: KhShareRole;
  onChange: (r: KhShareRole) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as KhShareRole)}
      className="h-9 shrink-0 rounded-md border border-border bg-surface px-2 text-meta font-semibold text-text focus:outline-none focus:ring-2 focus:ring-accent/40"
    >
      {[...KH_SHARE_ROLES].reverse().map((r) => (
        <option key={r} value={r}>
          {KH_ROLE_LABEL[r].name}
        </option>
      ))}
    </select>
  );
}

/**
 * Who can open a note, page or notebook, and what they may do (docs/knowledge-hub.md → Sharing).
 * People, groups, group chats and channels, or everyone in the workspace.
 */
export function ShareDialog({
  open,
  onOpenChange,
  item,
  onLeft,
  allowEveryone = true,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  item: Pick<KhItemSummary, 'itemId' | 'kind' | 'title' | 'role'>;
  onLeft?: () => void;
  allowEveryone?: boolean;
}) {
  const api = useKhApi();
  const { toast } = useToast();
  const [data, setData] = React.useState<KhShares | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [q, setQ] = React.useState('');
  const [found, setFound] = React.useState<KhShareTarget[] | null>(null);
  const [picked, setPicked] = React.useState<KhShareTarget[]>([]);
  const [role, setRole] = React.useState<KhShareRole>('editor');
  const [notify, setNotify] = React.useState(true);
  const [message, setMessage] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const id = item.itemId;

  React.useEffect(() => {
    if (!open) return;
    setData(null);
    setError(null);
    setPicked([]);
    setQ('');
    setMessage('');
    api.shares(id).then(setData, (e: Error) => setError(e.message));
  }, [open, id, api]);
  const manage = data?.canManage === true;
  React.useEffect(() => {
    if (!open || !manage) return;
    let off = false;
    const t = setTimeout(
      () =>
        api.shareTargets(q.trim()).then(
          (l) => !off && setFound(l),
          () => !off && setFound([]),
        ),
      q ? 180 : 0,
    );
    return () => {
      off = true;
      clearTimeout(t);
    };
  }, [open, manage, q, api]);

  const run = async (fn: () => Promise<KhShares>, done?: string) => {
    setBusy(true);
    try {
      setData(await fn());
      if (done) toast({ title: done, tone: 'success' });
      return true;
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const has = new Set([...(data?.shares ?? []), ...picked].map(keyOf));
  const options = (found ?? []).filter(
    (t) => !has.has(keyOf(t)) && (allowEveryone || t.type !== 'everyone'),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={`Share “${item.title || 'Untitled'}”`}
        description={
          item.kind === 'notebook'
            ? 'People get every section and page in this notebook, also ones added later.'
            : item.kind === 'page'
              ? 'People get this page and its subpages.'
              : 'Only the people you add here can open it.'
        }
        className="w-[min(600px,calc(100vw-2rem))]"
      >
        <div className="space-y-4" data-testid="kh-share-dialog">
          {error ? <p className="text-label text-danger">{error}</p> : null}
          {manage ? (
            <section className="space-y-2.5">
              <div className="rounded-xl border border-border focus-within:border-accent">
                {picked.length ? (
                  <ul className="flex flex-wrap gap-1.5 p-2 pb-0">
                    {picked.map((t) => (
                      <li
                        key={keyOf(t)}
                        className="flex items-center gap-1 rounded-full bg-accent/15 py-1 pe-1 ps-2.5 text-meta font-semibold text-text"
                      >
                        {t.name}
                        <button
                          type="button"
                          aria-label={`Don’t add ${t.name}`}
                          onClick={() => setPicked((p) => p.filter((x) => keyOf(x) !== keyOf(t)))}
                          className="grid size-5 place-items-center rounded-full hover:bg-surface"
                        >
                          <X className="size-3" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
                  <Input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    aria-label="Add people, groups or chats"
                    placeholder="Add people, groups or chats"
                    className="border-0 bg-transparent pl-9 shadow-none focus-visible:ring-0"
                    data-testid="kh-share-search"
                  />
                </div>
                <ul
                  className="max-h-44 overflow-y-auto border-t border-border p-1"
                  aria-label="People and groups you can add"
                >
                  {options.map((t) => (
                    <li key={keyOf(t)}>
                      <button
                        type="button"
                        onClick={() => {
                          setPicked((p) => [...p, t]);
                          setQ('');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-start hover:bg-surface-raised"
                        data-testid="kh-share-target"
                      >
                        <Face t={t} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-label font-semibold text-text">
                            {t.name}
                          </span>
                          <span className="block truncate text-meta text-text-muted">
                            {t.detail}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                  {found && !options.length ? (
                    <li className="px-2 py-2 text-meta text-text-muted">
                      {q ? 'Nobody found with that name.' : 'Everyone here has it already.'}
                    </li>
                  ) : null}
                </ul>
              </div>
              {picked.length ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <RoleSelect label="What they may do" value={role} onChange={setRole} />
                    <span className="min-w-0 flex-1 text-meta text-text-muted">
                      {KH_ROLE_LABEL[role].can}
                    </span>
                    <span className="flex items-center gap-2 text-meta text-text">
                      <Switch checked={notify} onChange={setNotify} label="Tell them" />
                      Tell them
                    </span>
                  </div>
                  {notify ? (
                    <Input
                      value={message}
                      maxLength={500}
                      onChange={(e) => setMessage(e.target.value)}
                      aria-label="Message"
                      placeholder="Add a message (optional)"
                    />
                  ) : null}
                  <div className="flex justify-end">
                    <Button
                      loading={busy}
                      data-testid="kh-share-send"
                      onClick={async () => {
                        const n = picked.length;
                        const ok = await run(
                          () =>
                            api.setShares(id, {
                              set: picked.map((t) => ({ type: t.type, id: t.id, role })),
                              notify,
                              message: message.trim() || undefined,
                            }),
                          n === 1 ? `Shared with ${picked[0]!.name}` : `Shared with ${n}`,
                        );
                        if (ok) {
                          setPicked([]);
                          setMessage('');
                        }
                      }}
                    >
                      <Share2 /> Share
                    </Button>
                  </div>
                </>
              ) : null}
            </section>
          ) : null}

          {data ? (
            <section>
              <h3 className="mb-1.5 text-label font-bold text-text">Who has access</h3>
              <ul className="divide-y divide-border rounded-xl border border-border">
                <li className="flex items-center gap-2.5 px-3 py-2">
                  <Face
                    t={{
                      type: 'user',
                      id: data.owner.userId,
                      name: data.owner.name,
                      avatarUrl: data.owner.avatarUrl,
                    }}
                  />
                  <span className="min-w-0 flex-1 truncate text-label font-semibold text-text">
                    {data.owner.name}
                  </span>
                  <span className="text-meta text-text-muted">Owner</span>
                </li>
                {data.shares.map((s) => (
                  <li key={keyOf(s)} className="flex items-center gap-2.5 px-3 py-2">
                    <Face t={s} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-label font-semibold text-text">
                        {s.name}
                      </span>
                      {s.members ? (
                        <span className="block text-meta text-text-muted">
                          {s.members} {s.members === 1 ? 'person' : 'people'}
                        </span>
                      ) : null}
                    </span>
                    {manage ? (
                      <>
                        <RoleSelect
                          label={`What ${s.name} may do`}
                          value={s.role}
                          disabled={busy}
                          onChange={(r) =>
                            void run(() =>
                              api.setShares(id, {
                                set: [{ type: s.type, id: s.id, role: r }],
                                notify: false,
                              }),
                            )
                          }
                        />
                        <button
                          type="button"
                          aria-label={`Stop sharing with ${s.name}`}
                          title="Stop sharing"
                          disabled={busy}
                          onClick={() =>
                            void run(
                              () => api.setShares(id, { remove: [{ type: s.type, id: s.id }] }),
                              `${s.name} can’t open it any more`,
                            )
                          }
                          className="grid size-9 shrink-0 place-items-center rounded-md text-text-muted hover:bg-danger/10 hover:text-danger"
                        >
                          <X className="size-4" />
                        </button>
                      </>
                    ) : (
                      <span className="text-meta text-text-muted">
                        {KH_ROLE_LABEL[s.role].name}
                      </span>
                    )}
                  </li>
                ))}
                {data.inherited.map((s) => (
                  <li
                    key={`in-${keyOf(s)}-${s.from}`}
                    className="flex items-center gap-2.5 px-3 py-2"
                  >
                    <Face t={s} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-label font-semibold text-text">
                        {s.name}
                      </span>
                      <span className="block truncate text-meta text-text-muted">
                        Through {s.from}
                      </span>
                    </span>
                    <span className="text-meta text-text-muted">{KH_ROLE_LABEL[s.role].name}</span>
                  </li>
                ))}
              </ul>
              {!data.shares.length && !data.inherited.length ? (
                <p className="mt-2 text-meta text-text-muted">
                  Only {manage ? 'you' : data.owner.name} can open this {NOUN[item.kind]}. Workspace
                  admins can’t.
                </p>
              ) : null}
            </section>
          ) : !error ? (
            <LogoLoader label="Loading…" size="sm" row />
          ) : null}
          {data && item.role !== 'owner' && data.shares.length ? (
            <Button
              variant="ghost"
              size="sm"
              className={cn('text-danger')}
              onClick={async () => {
                try {
                  await api.leave(id);
                  onOpenChange(false);
                  onLeft?.();
                } catch (e) {
                  toast({
                    title: 'That didn’t work',
                    description: (e as Error).message,
                    tone: 'danger',
                  });
                }
              }}
            >
              <LogOut /> Remove it from my list
            </Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
