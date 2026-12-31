'use client';
import * as React from 'react';
import { Bell, BellRing, Forward, Lock, Scale, Swords, UserRound } from 'lucide-react';
import {
  DUEL_DAYS,
  achievementLink,
  type AchievementCompare,
  type AchievementPerson,
  type AchievementPost,
  type AchievementProfile,
  type AchievementStats,
  type StreakId,
} from '@sampledge/contracts';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  Field,
  StateView,
  Textarea,
  cn,
  useToast,
} from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useConversations, useEngine } from '@/lib/engine';
import { useStreaks, useStreaksApi } from '@/lib/streaks';
import { ConversationPicker } from '../workspace/forward';
import { avatarUrl } from '../workspace/helpers';
import { CountUp, FlameBadge } from './flame';
import { ProgressRing, RingPhoto, ago } from './sphere-ui';

const PERIOD = { day: 'Today', week: 'This week', month: 'This month', year: '12 months' } as const;
const HEAT = [0, 28, 52, 76, 100];

/** Someone's achievement profile: verified numbers, as far as they let you see them. */
export function AchieverDialog({
  userId,
  onClose,
  onChallenge,
  onProfile,
}: {
  userId: string | null;
  onClose: () => void;
  onChallenge: (p: AchievementPerson) => void;
  onProfile?: (p: AchievementPerson) => void;
}) {
  const api = useStreaksApi();
  const [data, setData] = React.useState<AchievementProfile | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [comparing, setComparing] = React.useState(false);
  React.useEffect(() => {
    setData(null);
    setError(null);
    setComparing(false);
    if (!userId) return;
    let live = true;
    api
      .achiever(userId)
      .then((d) => live && setData(d))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [api, userId]);
  return (
    <Dialog open={!!userId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={data ? `${data.person.name}’s achievements` : 'Achievements'}
        titleClassName="sr-only"
        bodyClassName="mt-0"
        className="w-[min(760px,calc(100vw-1rem))] p-0"
        data-testid="achiever-dialog"
      >
        {error ? (
          <div className="p-6">
            <StateView state="error" title="This profile isn’t available" description={error} />
          </div>
        ) : !data ? (
          <div className="h-96 animate-pulse bg-surface-raised" aria-busy="true" />
        ) : (
          <>
            <Head data={data} onProfile={onProfile} />
            {!data.visible ? (
              <div className="flex flex-col items-center gap-2 p-10 text-center">
                <Lock className="size-8 text-text-muted" aria-hidden />
                <p className="text-label font-bold text-text">These achievements are private</p>
                <p className="max-w-sm text-meta text-text-muted">
                  {data.person.name} chose who can see them. Connecting may change that.
                </p>
              </div>
            ) : (
              <>
                <Actions
                  data={data}
                  comparing={comparing}
                  onCompare={() => setComparing((v) => !v)}
                  onChallenge={() => onChallenge(data.person)}
                  onTracked={(tracking) =>
                    setData({
                      ...data,
                      tracking,
                      trackers: data.trackers + (tracking ? 1 : -1),
                    })
                  }
                />
                {comparing ? <Compare userId={data.person.userId} /> : <Body data={data} />}
              </>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Head({
  data: d,
  onProfile,
}: {
  data: AchievementProfile;
  onProfile?: (p: AchievementPerson) => void;
}) {
  const s = d.stats;
  const c = d.tier?.color ?? '#7c3aed';
  return (
    <header
      className="relative overflow-hidden px-5 pb-5 pt-7 text-white sm:px-7"
      style={{
        background: `linear-gradient(120deg, color-mix(in srgb, ${c} 55%, #1e1b4b), #1e1b4b 60%, #831843)`,
      }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -right-12 -top-16 size-56 rounded-full bg-white/10 blur-2xl"
      />
      <div className="relative flex flex-wrap items-center gap-4">
        <span data-no-profile>
          <RingPhoto person={d.person} days={s?.current ?? 0} status={s?.status} size="lg" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-h2 font-black" data-no-i18n>
            {d.person.name}
          </p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-white/90">
            {d.person.handle ? <span>@{d.person.handle}</span> : null}
            {d.tier && s ? (
              <span className="sc-badge-shine rounded-full bg-white/20 px-2.5 py-0.5 font-bold">
                {d.tier.emoji} {d.tier.title} · Level {s.level}
              </span>
            ) : null}
            {d.rank ? (
              <span className="rounded-full bg-white/20 px-2.5 py-0.5 font-bold">
                {d.rank.emoji} {d.rank.title}
              </span>
            ) : null}
          </p>
          {onProfile ? (
            <button
              type="button"
              onClick={() => onProfile(d.person)}
              className="mt-2 inline-flex items-center gap-1 text-meta font-semibold underline-offset-4 hover:underline"
            >
              <UserRound className="size-3.5" aria-hidden /> View full profile
            </button>
          ) : null}
        </div>
        {s ? <FlameBadge days={s.current} size={92} /> : null}
      </div>
      {d.levelProgress?.to && s ? (
        <div className="relative mt-4">
          <div className="h-2 overflow-hidden rounded-full bg-white/20">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#fde047] to-[#fb923c]"
              style={{
                width: `${Math.min(100, ((s.points - d.levelProgress.from) / (d.levelProgress.to - d.levelProgress.from)) * 100)}%`,
              }}
            />
          </div>
          <p className="mt-1 text-[11px] text-white/85">
            {(d.levelProgress.to - s.points).toLocaleString()} SC to level {s.level + 1}
          </p>
        </div>
      ) : null}
    </header>
  );
}

function Actions({
  data: d,
  comparing,
  onCompare,
  onChallenge,
  onTracked,
}: {
  data: AchievementProfile;
  comparing: boolean;
  onCompare: () => void;
  onChallenge: () => void;
  onTracked: (on: boolean) => void;
}) {
  const api = useStreaksApi();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  if (d.person.me)
    return (
      <p className="border-b border-border px-5 py-3 text-meta text-text-muted sm:px-7">
        This is what people you allow can see. {d.trackers ? `${d.trackers} track you.` : ''}
      </p>
    );
  const track = async () => {
    setBusy(true);
    try {
      onTracked((await api.track(d.person.userId, !d.tracking)).tracking);
    } catch (e) {
      toast({ tone: 'danger', title: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  if (!d.can.duel && !d.can.compare && !d.can.track) return null;
  return (
    <div className="flex flex-wrap gap-2 border-b border-border px-5 py-3 sm:px-7">
      {d.can.duel ? (
        <Button size="sm" onClick={onChallenge}>
          <Swords /> Challenge
        </Button>
      ) : null}
      {d.can.compare ? (
        <Button size="sm" variant="secondary" aria-pressed={comparing} onClick={onCompare}>
          <Scale /> {comparing ? 'Back to profile' : 'Compare'}
        </Button>
      ) : null}
      {d.can.track ? (
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          aria-pressed={d.tracking}
          onClick={() => void track()}
        >
          {d.tracking ? <BellRing /> : <Bell />} {d.tracking ? 'Tracking' : 'Track'}
        </Button>
      ) : null}
      {d.trackers ? (
        <span className="ms-auto self-center text-meta text-text-muted">{d.trackers} tracking</span>
      ) : null}
    </div>
  );
}

function H({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-2 text-label font-bold text-text">{children}</h3>;
}

function Body({ data: d }: { data: AchievementProfile }) {
  const s = d.stats!;
  const nums: [string, number][] = [
    ['Longest streak', s.longest],
    ['Active streaks', s.activeStreaks],
    ['Streaks built', s.streaksBuilt],
    ['SampCoins', s.points],
    ['Rewards earned', s.badges],
    ['Milestones', s.milestones],
  ];
  return (
    <div className="flex flex-col gap-6 px-5 py-5 sm:px-7">
      <div className="grid items-center gap-4 sm:grid-cols-[auto_1fr]">
        <ProgressRing pct={s.consistency / 100} color="#10b981" size={104} width={10}>
          <span className="block text-h2 font-black text-text">{s.consistency}</span>
          <span className="block text-[10px] text-text-muted">consistency</span>
        </ProgressRing>
        <dl className="grid grid-cols-3 gap-x-3 gap-y-4">
          {nums.map(([label, n]) => (
            <div key={label}>
              <dd className="text-title font-black tabular-nums text-text">
                <CountUp to={n} />
              </dd>
              <dt className="text-[11px] text-text-muted">{label}</dt>
            </div>
          ))}
        </dl>
      </div>

      <section>
        <H>Performance</H>
        <div className="grid grid-cols-4 divide-x divide-border rounded-2xl bg-surface-raised py-3 text-center">
          {d.periods.map((p) => (
            <div key={p.period}>
              <p className="text-label font-black tabular-nums text-text">
                {p.points.toLocaleString()}
              </p>
              <p className="text-[11px] text-text-muted">{PERIOD[p.period]}</p>
              <p className="text-[11px] text-text-muted">
                {p.activeDays} active day{p.activeDays === 1 ? '' : 's'}
              </p>
            </div>
          ))}
        </div>
      </section>

      {d.categories.length ? (
        <section>
          <H>Categories</H>
          <ul className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
            {d.categories.map((c) => (
              <li key={c.id} className="flex items-center gap-3">
                <ProgressRing pct={c.longest / c.badgeDays} color={c.color} size={46} width={5}>
                  <span className="text-lg">{c.emoji}</span>
                </ProgressRing>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1 truncate text-label font-semibold text-text">
                    {c.label}
                    {c.earnedAt ? <span title="Title earned">🏅</span> : null}
                  </span>
                  <span className="block text-[11px] text-text-muted">
                    {c.current ? `🔥 ${c.current} now · ` : ''}best {c.longest}
                    {c.earnedAt ? '' : ` of ${c.badgeDays}`}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <H>Last 26 weeks</H>
        <div
          className="grid grid-flow-col grid-rows-7 gap-[3px] overflow-hidden"
          role="img"
          aria-label={`Active on ${d.heat.filter((h) => h.level).length} of the last ${d.heat.length} days`}
        >
          {d.heat.map((h) => (
            <span
              key={h.day}
              title={h.day}
              className="aspect-square rounded-[3px]"
              style={{
                background: h.level
                  ? `color-mix(in srgb, #f97316 ${HEAT[h.level]}%, var(--sc-color-surface-raised))`
                  : 'var(--sc-color-surface-raised)',
              }}
            />
          ))}
        </div>
      </section>

      {d.showcase.length ? (
        <section>
          <H>Showcase</H>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {d.showcase.map((b) => (
              <li key={b.id} className="text-center" title={b.description}>
                <span
                  className="sc-badge-shine mx-auto flex size-14 items-center justify-center rounded-full text-3xl"
                  style={{ background: `${b.color}33`, boxShadow: `0 0 0 2px ${b.color}` }}
                >
                  {b.emoji}
                </span>
                <span className="mt-1 line-clamp-2 text-[11px] font-semibold text-text">
                  {b.title}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {d.challenges.length ? (
        <section>
          <H>On these challenges now</H>
          <ul className="flex flex-col gap-2">
            {d.challenges.map((c) => (
              <li key={c.id} className="flex items-center gap-3">
                <span className="text-xl">{c.emoji}</span>
                <span className="min-w-0 flex-1 truncate text-meta text-text">{c.title}</span>
                <span className="h-1.5 w-24 overflow-hidden rounded-full bg-surface-raised">
                  <span
                    className="block h-full rounded-full"
                    style={{ width: `${c.pct}%`, background: c.color }}
                  />
                </span>
                <span className="w-9 text-right text-meta font-bold text-text">{c.pct}%</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {d.history.length ? (
        <section>
          <H>Streak history</H>
          <ol className="flex flex-col gap-2 border-s-2 border-border ps-4">
            {d.history.slice(0, 8).map((h) => (
              <li key={h.id} className="relative flex items-baseline gap-2 text-meta text-text">
                <span
                  aria-hidden
                  className="absolute -start-[21px] top-1.5 size-2 rounded-full"
                  style={{ background: h.color }}
                />
                <span className="min-w-0 flex-1">
                  {h.emoji} {h.title}
                </span>
                <time className="shrink-0 text-text-muted" dateTime={h.at}>
                  {ago(h.at)}
                </time>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}

/** You and them, side by side, counted by the same rules. */
function Compare({ userId }: { userId: string }) {
  const api = useStreaksApi();
  const [d, setD] = React.useState<AchievementCompare | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    api
      .compare(userId)
      .then(setD)
      .catch((e: Error) => setError(e.message));
  }, [api, userId]);
  if (error) return <StateView state="error" title="Couldn’t compare" description={error} />;
  if (!d) return <div className="h-72 animate-pulse bg-surface-raised" aria-busy="true" />;
  const row = (label: string, k: keyof AchievementStats) => ({
    label,
    me: Number(d.me.stats[k]),
    them: Number(d.them.stats[k]),
  });
  const rows = [
    row('🔥 Current streak', 'current'),
    row('🏔️ Longest streak', 'longest'),
    row('🎯 Consistency', 'consistency'),
    row('💰 SampCoins', 'points'),
    row('🏅 Rewards', 'badges'),
    ...d.periods
      .filter((p) => p.period === 'week' || p.period === 'month')
      .map((p) => ({
        label: `⚡ SampCoins ${PERIOD[p.period].toLowerCase()}`,
        me: p.me.points,
        them: p.them.points,
      })),
    ...d.categories
      .filter((c) => c.me || c.them)
      .map((c) => ({ label: `${c.emoji} ${c.label}`, me: c.me, them: c.them })),
  ];
  return (
    <div className="px-5 py-5 sm:px-7" data-testid="compare">
      <div className="mb-4 grid grid-cols-[1fr_auto_1fr] items-center text-label font-bold text-text">
        <span className="flex items-center gap-2">
          <Avatar
            name={d.me.person.name}
            who={d.me.person.userId}
            src={avatarUrl(d.me.person.avatarUrl)}
            size="sm"
          />{' '}
          You
        </span>
        <span className="text-meta text-text-muted">vs</span>
        <span className="flex min-w-0 items-center justify-end gap-2">
          <span className="truncate">{d.them.person.name}</span>
          <Avatar
            name={d.them.person.name}
            who={d.them.person.userId}
            src={avatarUrl(d.them.person.avatarUrl)}
            size="sm"
          />
        </span>
      </div>
      <ul className="flex flex-col gap-3">
        {rows.map((r) => {
          const top = Math.max(r.me, r.them, 1);
          return (
            <li key={r.label}>
              <p className="text-center text-meta text-text-muted">{r.label}</p>
              <div className="grid grid-cols-[1fr_1fr] gap-2">
                {(['me', 'them'] as const).map((w) => (
                  <div
                    key={w}
                    className={cn('flex items-center gap-2', w === 'me' && 'flex-row-reverse')}
                  >
                    <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-surface-raised">
                      <span
                        className={cn('block h-full rounded-full', w === 'me' && 'ms-auto')}
                        style={{
                          width: `${(r[w] / top) * 100}%`,
                          background: w === 'me' ? '#f97316' : '#8b5cf6',
                        }}
                      />
                    </span>
                    <span
                      className={cn(
                        'w-14 text-label tabular-nums text-text',
                        w === 'me' && 'text-right',
                        r[w] === top && r[w] > 0 ? 'font-black' : 'text-text-muted',
                      )}
                    >
                      {r[w].toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-center text-[11px] text-text-muted">
        Both sides come from verified activity and the same scoring rules.
      </p>
    </div>
  );
}

/** Challenge one person to keep a streak for some days. */
export function DuelDialog({
  person,
  onClose,
}: {
  person: AchievementPerson | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!person} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={`Challenge ${person?.name ?? ''}`}
        description="Pick a streak you both keep every day. The server counts it for both of you."
        data-testid="duel-dialog"
      >
        {person ? <DuelForm person={person} onClose={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function DuelForm({ person, onClose }: { person: AchievementPerson; onClose: () => void }) {
  const api = useStreaksApi();
  const { toast } = useToast();
  const { data } = useStreaks();
  const [streak, setStreak] = React.useState<StreakId>('overall');
  const [days, setDays] = React.useState<(typeof DUEL_DAYS)[number]>(7);
  const [busy, setBusy] = React.useState(false);
  const kinds = data ? [data.overall, ...data.streaks.filter((s) => !s.off)] : [];
  const send = async () => {
    setBusy(true);
    try {
      await api.createDuel({ userId: person.userId, streak, days });
      toast({
        tone: 'success',
        title: `Challenge sent to ${person.name}`,
        description: 'It starts the day after they accept.',
      });
      onClose();
    } catch (e) {
      toast({ tone: 'danger', title: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-4">
      <div
        className="grid max-h-64 grid-cols-2 gap-2 overflow-y-auto"
        role="group"
        aria-label="Streak"
      >
        {kinds.map((s) => (
          <button
            key={s.kind}
            type="button"
            aria-pressed={streak === s.kind}
            onClick={() => setStreak(s.kind)}
            className={cn(
              'flex items-center gap-2 rounded-xl border p-2.5 text-left text-meta font-semibold text-text transition',
              streak === s.kind
                ? 'border-accent bg-accent/10'
                : 'border-border hover:bg-surface-raised',
            )}
          >
            <span className="text-xl">{s.emoji}</span> {s.title}
          </button>
        ))}
      </div>
      <div className="flex gap-2" role="group" aria-label="Days">
        {DUEL_DAYS.map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={days === d}
            onClick={() => setDays(d)}
            className={cn(
              'flex-1 rounded-xl border py-2 text-label font-bold text-text',
              days === d ? 'border-accent bg-accent/10' : 'border-border',
            )}
          >
            {d} days
          </button>
        ))}
      </div>
      <Button disabled={busy} onClick={() => void send()}>
        <Swords /> Send challenge
      </Button>
    </div>
  );
}

/** Share an achievement in chats: its link becomes a live card for whoever may see it. */
export function ShareAchievementDialog({
  post,
  onClose,
}: {
  post: AchievementPost | null;
  onClose: () => void;
}) {
  const { engine, directory } = useEngine();
  const { session } = useAuth();
  const conversations = useConversations() ?? [];
  const { toast } = useToast();
  const [picked, setPicked] = React.useState<string[]>([]);
  const [text, setText] = React.useState('');
  React.useEffect(() => {
    setPicked([]);
    setText('');
  }, [post?.id]);
  const send = async () => {
    const link = `${window.location.origin}${achievementLink(post!.id)}`;
    for (const id of picked)
      await engine.compose(id, [text.trim(), link].filter(Boolean).join('\n'), { mentions: [] });
    toast({ tone: 'success', title: 'Shared in your chats' });
    onClose();
  };
  return (
    <Dialog open={!!post} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Share this achievement"
        description="People see it as a card, if they may see these achievements."
        data-testid="achievement-share"
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (picked.length) void send();
          }}
        >
          <ConversationPicker
            conversations={conversations}
            me={session!.user.userId}
            directory={directory}
            picked={picked}
            onChange={setPicked}
          />
          <Field label="Add a message (optional)" htmlFor="achievement-text">
            <Textarea
              id="achievement-text"
              rows={2}
              maxLength={2000}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </Field>
          <Button type="submit" disabled={!picked.length}>
            <Forward /> Share
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
