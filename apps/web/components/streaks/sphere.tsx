'use client';
import * as React from 'react';
import { inConnect, isConnect } from '@/lib/connect-mode';
import { Flag, Forward, MessageCircle, SmilePlus, Sparkles, Trash2, X } from 'lucide-react';
import {
  ACHIEVEMENT_COMMENT_MAX,
  ACHIEVEMENT_REACTIONS,
  AUDIENCE_INFO,
  CONGRATS,
  SPHERE_FILTERS,
  SPHERE_FILTER_LABELS,
  reactionInfo,
  type AchievementComment,
  type AchievementPost,
  type AchievementReaction,
  type SimilarPerson,
  type SphereFilter,
  type SphereHighlights,
  type StreaksOverview,
} from '@sampledge/contracts';
import { Button, PersonLink, StateView, cn, useToast } from '@sampledge/ui';
import { useEngineChange } from '@/lib/engine';
import { useStreaksApi, type AchievementReportReason } from '@/lib/streaks';
import { useSphere } from './sphere-context';
import { PillRow, RingPhoto, ago } from './sphere-ui';

/** StreakSphere: everyone's verified achievements, with reactions, comments and challenges. */
export function SphereTab({
  data,
  focus,
  onFocused,
  onSettings,
  onVisible,
}: {
  data: StreaksOverview;
  /** One achievement to show on top (a notification, a card in a chat). */
  focus: string | null;
  onFocused: () => void;
  onSettings: () => void;
  /** The person confirmed who sees their achievements. */
  onVisible: () => void;
}) {
  const api = useStreaksApi();
  const [filter, setFilter] = React.useState<SphereFilter>('all');
  const [category, setCategory] = React.useState('');
  const [items, setItems] = React.useState<AchievementPost[] | null>(null);
  const [next, setNext] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [top, setTop] = React.useState<SphereHighlights | null>(null);
  const [similar, setSimilar] = React.useState<SimilarPerson[]>([]);
  const [one, setOne] = React.useState<AchievementPost | null>(null);

  const load = React.useCallback(async () => {
    try {
      const p = await api.feed({ filter, category: category || undefined });
      setItems(p.items);
      setNext(p.next);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api, filter, category]);
  React.useEffect(() => {
    setItems(null);
    void load();
  }, [load]);
  React.useEffect(() => {
    let live = true;
    api.highlights().then(
      (h) => live && setTop(h),
      () => undefined,
    );
    api.similar().then(
      (s) => live && setSimilar(s),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [api]);
  React.useEffect(() => {
    if (!focus) return;
    api.post(focus).then(setOne, () => setOne(null));
    onFocused();
  }, [api, focus, onFocused]);
  const more = async () => {
    setBusy(true);
    try {
      const p = await api.feed({ filter, category: category || undefined, before: next! });
      setItems((old) => {
        const have = new Set(old?.map((x) => x.id));
        return [...(old ?? []), ...p.items.filter((x) => !have.has(x.id))];
      });
      setNext(p.next);
    } finally {
      setBusy(false);
    }
  };
  const change = (p: AchievementPost) => {
    setItems((l) => l?.map((x) => (x.id === p.id ? p : x)) ?? null);
    setOne((o) => (o?.id === p.id ? p : o));
  };
  const drop = (id: string) => {
    setItems((l) => l?.filter((x) => x.id !== id) ?? null);
    setOne((o) => (o?.id === id ? null : o));
  };

  if (!data.social.visible || !data.social.feed)
    return (
      <StateView
        state="empty"
        title="StreakSphere is off right now"
        description="SampConnect switched sharing achievements off. Your own streaks go on as usual."
      />
    );
  return (
    <div className="flex flex-col gap-5" data-testid="sphere">
      {!data.visibilityChosen ? (
        <VisibilityNote data={data} onSettings={onSettings} onVisible={onVisible} />
      ) : null}
      {top?.highlights.length ? <Highlights data={top} /> : null}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-3">
          <PillRow
            label="Show"
            value={filter}
            onChange={setFilter}
            options={SPHERE_FILTERS.map((f) => ({ id: f, label: SPHERE_FILTER_LABELS[f] }))}
          />
          <PillRow
            label="Category"
            value={category}
            onChange={setCategory}
            options={[
              { id: '', label: 'Every category' },
              ...data.categories.map((c) => ({
                id: c.id.replace(/^cat-/, ''),
                label: `${c.emoji} ${c.title}`,
              })),
            ]}
          />
          {one ? <PostCard post={one} onChange={change} onGone={drop} open highlighted /> : null}
          {error ? (
            <StateView
              state="error"
              title="StreakSphere didn’t load"
              description={error}
              action={
                <Button size="sm" variant="secondary" onClick={() => void load()}>
                  Try again
                </Button>
              }
            />
          ) : null}
          {!items && !error
            ? [0, 1, 2].map((i) => (
                <div key={i} className="h-44 animate-pulse rounded-3xl bg-surface-raised" />
              ))
            : null}
          {items?.length === 0 ? (
            <StateView
              state="empty"
              title={filter === 'network' ? 'Quiet in your network' : 'Nothing here yet'}
              description="Seven days in a row put you on StreakSphere. Will you be the first?"
            />
          ) : null}
          {items
            ?.filter((p) => p.id !== one?.id)
            .map((p) => (
              <PostCard key={p.id} post={p} onChange={change} onGone={drop} />
            ))}
          {next ? (
            <Button variant="secondary" disabled={busy} onClick={() => void more()}>
              Show more
            </Button>
          ) : null}
        </div>
        <Aside top={top} similar={similar} />
      </div>
    </div>
  );
}

/** Once: who can see your achievements, with the choice right there. */
function VisibilityNote({
  data,
  onSettings,
  onVisible,
}: {
  data: StreaksOverview;
  onSettings: () => void;
  onVisible: () => void;
}) {
  const who = AUDIENCE_INFO[data.prefs.visibility];
  return (
    <div
      className="flex flex-wrap items-center gap-3 rounded-2xl border border-accent/40 bg-accent/10 px-4 py-3"
      data-testid="visibility-note"
    >
      <p className="min-w-0 flex-1 basis-64 text-label text-text">
        Your streaks, badges and level are visible to <b>{inConnect(who.inline)}</b>. What you did
        stays private: only the counts are shown.
      </p>
      <div className="flex gap-2">
        <Button size="sm" onClick={onVisible}>
          Fine with me
        </Button>
        <Button size="sm" variant="secondary" onClick={onSettings}>
          Change who sees them
        </Button>
      </div>
    </div>
  );
}

const TINT: Record<SphereHighlights['highlights'][number]['id'], string> = {
  streak: 'from-[#c2410c] to-[#be123c]',
  consistent: 'from-[#047857] to-[#0f766e]',
  badges: 'from-[#6d28d9] to-[#a21caf]',
  trending: 'from-[#1d4ed8] to-[#6d28d9]',
};

function Highlights({ data }: { data: SphereHighlights }) {
  const { openPerson } = useSphere();
  return (
    <div className="scroll-fade-x flex gap-3 overflow-x-auto pb-1" data-testid="highlights">
      {data.highlights.map((h, i) => (
        <button
          key={h.id}
          type="button"
          onClick={() => openPerson(h.person.userId)}
          className={cn(
            'sc-rise flex min-w-60 flex-1 items-center gap-3 rounded-2xl bg-gradient-to-br p-3.5 text-left text-white transition hover:-translate-y-0.5',
            TINT[h.id],
          )}
          style={{ animationDelay: `${i * 70}ms` }}
        >
          <RingPhoto person={h.person} days={h.id === 'streak' ? h.value : 0} />
          <span className="min-w-0">
            <span className="block text-[11px] text-white/90">
              {h.emoji} {h.title}
            </span>
            <span className="block truncate text-label font-bold">
              {h.person.me ? 'You' : h.person.name}
            </span>
            <span className="block text-meta font-black">
              {h.value.toLocaleString()} {h.unit}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}

function Aside({ top, similar }: { top: SphereHighlights | null; similar: SimilarPerson[] }) {
  if (!top?.champions.length && !similar.length) return null;
  return (
    <aside className="flex flex-col gap-5">
      {top?.champions.length ? (
        <section>
          <h2 className="mb-2 text-label font-bold text-text">Category champions this month</h2>
          <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
            {top.champions.map((c) => (
              <li key={c.category.id} className="flex items-center gap-3 px-3 py-2.5">
                <span
                  className="flex size-9 shrink-0 items-center justify-center rounded-full text-lg"
                  style={{ background: `${c.category.color}26` }}
                >
                  {c.category.emoji}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[11px] text-text-muted">
                    {c.category.label}
                  </span>
                  <span className="block truncate text-label font-semibold text-text">
                    {c.person.me ? (
                      'You'
                    ) : (
                      <PersonLink userId={c.person.userId} name={c.person.name} />
                    )}
                  </span>
                </span>
                <span className="text-meta font-bold text-text">{c.value}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {similar.length ? (
        <section>
          <h2 className="mb-2 text-label font-bold text-text">Same interests as you</h2>
          <ul className="flex flex-col gap-3">
            {similar.slice(0, 6).map((s) => (
              <li key={s.person.userId} className="flex items-center gap-3">
                <RingPhoto person={s.person} days={s.current} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label font-semibold text-text">
                    <PersonLink userId={s.person.userId} name={s.person.name} />
                  </span>
                  <span className="block truncate text-[11px] text-text-muted">
                    {s.shared.map((c) => `${c.emoji} ${c.label}`).join(' · ')}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </aside>
  );
}

/** One achievement: who, what, the streak card itself, reactions, comments and sharing. */
export function PostCard({
  post: p,
  onChange,
  onGone,
  open = false,
  highlighted = false,
}: {
  post: AchievementPost;
  onChange: (p: AchievementPost) => void;
  onGone: (id: string) => void;
  open?: boolean;
  highlighted?: boolean;
}) {
  const api = useStreaksApi();
  const { toast } = useToast();
  const sphere = useSphere();
  const [talking, setTalking] = React.useState(open);
  const act = async (fn: () => Promise<unknown>, done?: string) => {
    try {
      await fn();
      if (done) toast({ tone: 'success', title: done });
    } catch (e) {
      toast({ tone: 'danger', title: (e as Error).message });
    }
  };
  return (
    <article
      className={cn(
        'rounded-3xl border bg-surface',
        highlighted ? 'border-accent' : 'border-border',
      )}
      data-testid="achievement-post"
    >
      <header className="flex items-center gap-3 px-4 pb-3 pt-4">
        <RingPhoto person={p.person} days={p.streakNow} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-label font-bold text-text">
            <PersonLink userId={p.person.userId} name={p.person.name} />
            {p.person.me ? <span className="font-normal text-text-muted"> (you)</span> : null}
          </p>
          <p className="truncate text-meta text-text-muted">
            {p.category ? `${p.category.emoji} ${p.category.label} · ` : ''}
            <time dateTime={p.at} title={new Date(p.at).toLocaleString()}>
              {ago(p.at)}
            </time>
          </p>
        </div>
        {p.can.remove ? (
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Take off StreakSphere"
            onClick={() =>
              void act(async () => {
                await api.removePost(p.id);
                onGone(p.id);
              }, 'Taken off StreakSphere. The achievement stays yours.')
            }
          >
            <Trash2 />
          </Button>
        ) : p.can.report ? (
          <ReportMenu
            onReport={(r) => void act(() => api.report('post', p.id, r), 'Reported. Thank you.')}
          />
        ) : null}
      </header>
      <div
        className="relative mx-4 flex items-center gap-4 overflow-hidden rounded-2xl px-4 py-4 text-white"
        style={{
          background: `linear-gradient(120deg, color-mix(in srgb, ${p.color} 45%, #1e1b4b), #1e1b4b)`,
        }}
      >
        <span
          className="sc-badge-shine flex size-16 shrink-0 items-center justify-center rounded-full bg-white/15 text-4xl sm:size-20 sm:text-5xl"
          aria-hidden
        >
          {p.badge?.emoji ?? p.emoji}
        </span>
        <div className="min-w-0">
          {p.team ? <p className="text-meta font-semibold text-white/90">Team {p.team}</p> : null}
          <h3 className="text-title font-black leading-tight">{p.title}</h3>
          <p className="mt-0.5 text-meta text-white/90">{p.body}</p>
          <p className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-bold">
            {p.days ? (
              <span className="rounded-full bg-white/20 px-2 py-0.5">🔥 {p.days} days</span>
            ) : null}
            {p.points ? (
              <span className="rounded-full bg-white/20 px-2 py-0.5">
                +{p.points.toLocaleString()} SC
              </span>
            ) : null}
            {p.badge ? (
              <span className="rounded-full bg-white/20 px-2 py-0.5">🏅 {p.badge.title}</span>
            ) : null}
          </p>
        </div>
      </div>
      <ReactionLine post={p} />
      <footer className="flex flex-wrap items-center gap-1 px-2 pb-2">
        {p.can.react ? (
          <ReactButton
            mine={p.myReaction}
            onPick={(r) => void act(async () => onChange(await api.react(p.id, r)))}
          />
        ) : null}
        {/* SampConnect in a panel: only the team writes in public, so people react and nothing more. */}
        {!isConnect() && (p.can.comment || p.commentCount) ? (
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={talking}
            onClick={() => setTalking(!talking)}
          >
            <MessageCircle /> {p.person.me ? 'Comments' : 'Congratulate'}
            {p.commentCount ? ` (${p.commentCount})` : ''}
          </Button>
        ) : null}
        {isConnect() ? null : (
          <Button size="sm" variant="ghost" onClick={() => sphere.share(p)}>
            <Forward /> Share
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          className="ms-auto"
          onClick={() => sphere.openPerson(p.person.userId)}
        >
          View profile
        </Button>
      </footer>
      {talking ? (
        <Comments post={p} onCount={(n) => onChange({ ...p, commentCount: p.commentCount + n })} />
      ) : null}
    </article>
  );
}

function ReactionLine({ post: p }: { post: AchievementPost }) {
  const api = useStreaksApi();
  const [who, setWho] = React.useState<Awaited<ReturnType<typeof api.reactions>> | null>(null);
  if (!p.reactionCount) return <div className="h-2" />;
  return (
    <div className="px-4 pb-1 pt-2.5">
      <button
        type="button"
        className="flex items-center gap-1.5 text-meta text-text-muted hover:underline"
        aria-expanded={!!who}
        onClick={() =>
          who ? setWho(null) : void api.reactions(p.id).then(setWho, () => undefined)
        }
      >
        <span className="flex text-base leading-none">
          {p.reactions.slice(0, 4).map((r) => (
            <span key={r.id} title={reactionInfo(r.id).label}>
              {reactionInfo(r.id).emoji}
            </span>
          ))}
        </span>
        {p.reactionCount.toLocaleString()}
      </button>
      {who ? (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-meta text-text">
          {who.map((w) => (
            <li key={w.person.userId}>
              {reactionInfo(w.reaction).emoji}{' '}
              <PersonLink userId={w.person.userId} name={w.person.name} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Six ways to cheer. Picking the same one again takes it back. */
export function ReactButton({
  mine,
  onPick,
}: {
  mine: AchievementReaction | null;
  onPick: (r: AchievementReaction | null) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const info = mine ? reactionInfo(mine) : null;
  return (
    <span
      className="relative"
      onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
    >
      <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
        {info ? (
          <span key={mine} className="sc-react-pop text-lg leading-none">
            {info.emoji}
          </span>
        ) : (
          <SmilePlus />
        )}
        {info?.label ?? 'React'}
      </Button>
      {open ? (
        <span
          role="group"
          aria-label="Pick a reaction"
          className="sc-pop-in absolute bottom-full left-0 z-20 mb-1 flex gap-0.5 rounded-full border border-border bg-surface p-1 shadow-lg"
        >
          {ACHIEVEMENT_REACTIONS.map((r) => (
            <button
              key={r.id}
              type="button"
              title={r.label}
              aria-label={r.label}
              aria-pressed={mine === r.id}
              onClick={() => {
                setOpen(false);
                onPick(mine === r.id ? null : r.id);
              }}
              className={cn(
                'flex size-10 items-center justify-center rounded-full text-2xl transition hover:-translate-y-1 hover:scale-125 motion-reduce:transform-none',
                mine === r.id && 'bg-accent/20',
              )}
            >
              {r.emoji}
            </button>
          ))}
        </span>
      ) : null}
    </span>
  );
}

const REASONS: Record<AchievementReportReason, string> = {
  fake: 'It looks fake',
  spam: 'Spam',
  offensive: 'Offensive',
  other: 'Something else',
};
function ReportMenu({ onReport }: { onReport: (r: AchievementReportReason) => void }) {
  const [open, setOpen] = React.useState(false);
  return (
    <span
      className="relative"
      onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
    >
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label="Report"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Flag />
      </Button>
      {open ? (
        <span className="absolute right-0 top-full z-20 flex w-44 flex-col rounded-xl border border-border bg-surface p-1 shadow-lg">
          {(Object.keys(REASONS) as AchievementReportReason[]).map((r) => (
            <button
              key={r}
              type="button"
              className="rounded-lg px-3 py-2 text-left text-meta text-text hover:bg-surface-raised"
              onClick={() => {
                setOpen(false);
                onReport(r);
              }}
            >
              {REASONS[r]}
            </button>
          ))}
        </span>
      ) : null}
    </span>
  );
}

function Comments({ post: p, onCount }: { post: AchievementPost; onCount: (n: number) => void }) {
  const api = useStreaksApi();
  const { toast } = useToast();
  const [list, setList] = React.useState<AchievementComment[] | null>(null);
  const [text, setText] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const load = React.useCallback(
    () => void api.comments(p.id).then(setList, () => setList([])),
    [api, p.id],
  );
  React.useEffect(load, [load]);
  useEngineChange(['streaks'], load);
  const fail = (e: unknown) => toast({ tone: 'danger', title: (e as Error).message });
  const send = async (body: string) => {
    if (!body.trim() || busy) return;
    setBusy(true);
    try {
      const c = await api.comment(p.id, body.trim());
      setList((l) => [...(l ?? []), c]);
      setText('');
      onCount(1);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (id: string) => {
    try {
      await api.removeComment(id);
      setList((l) => l?.filter((c) => c.id !== id) ?? null);
      onCount(-1);
    } catch (e) {
      fail(e);
    }
  };
  return (
    <div className="border-t border-border px-4 py-3">
      <ul className="flex flex-col gap-2.5">
        {list?.map((c) => (
          <li key={c.id} className="group flex items-start gap-2.5">
            <RingPhoto person={c.person} size="sm" />
            <div className="min-w-0 flex-1 rounded-2xl bg-surface-raised px-3 py-2">
              <p className="text-meta text-text-muted">
                <b className="text-text">
                  <PersonLink userId={c.person.userId} name={c.person.name} />
                </b>{' '}
                · {ago(c.at)}
              </p>
              <p className="whitespace-pre-wrap break-words text-label text-text">{c.text}</p>
            </div>
            {c.canDelete ? (
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Delete comment"
                onClick={() => void remove(c.id)}
              >
                <X />
              </Button>
            ) : (
              <ReportMenu
                onReport={(r) =>
                  void api
                    .report('comment', c.id, r)
                    .then(() => toast({ tone: 'success', title: 'Reported. Thank you.' }), fail)
                }
              />
            )}
          </li>
        ))}
      </ul>
      {p.can.comment ? (
        <>
          {p.person.me ? null : (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {CONGRATS.map((c) => (
                <button
                  key={c}
                  type="button"
                  disabled={busy}
                  onClick={() => void send(c)}
                  className="rounded-full border border-border px-3 py-1 text-meta text-text transition hover:bg-surface-raised disabled:opacity-50"
                >
                  {c}
                </button>
              ))}
            </div>
          )}
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void send(text);
            }}
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={ACHIEVEMENT_COMMENT_MAX}
              aria-label="Write a comment"
              placeholder="Write something kind"
              className="min-w-0 flex-1 rounded-full border border-border bg-surface px-4 py-2 text-label text-text placeholder:text-text-muted"
            />
            <Button type="submit" size="sm" disabled={busy || !text.trim()}>
              <Sparkles /> Send
            </Button>
          </form>
        </>
      ) : null}
    </div>
  );
}
