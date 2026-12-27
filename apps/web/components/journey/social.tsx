'use client';
import * as React from 'react';
import { LogOut, Plus, Share2, Trash2, UserPlus } from 'lucide-react';
import {
  CHALLENGE_IDEAS,
  CHEERS,
  HABIT_KINDS,
  addDays,
  uuidv7,
  type CreateChallenge,
  type JourneyChallenge,
  type JourneyCircle,
  type JourneyPerson,
  type JourneyShare,
  type ShareKind,
  type VisionBoard,
} from '@sampledge/contracts';
import { Button, Input, Switch, cn, useToast } from '@sampledge/ui';
import { useJourneyData, type Journey } from '@/lib/journey';
import {
  Bar,
  Card,
  Chips,
  ColorPick,
  Confirm,
  Empty,
  Face,
  Field,
  Group,
  IconPick,
  JButton,
  JDialog,
  Num,
  Page,
  PeoplePick,
  Ring,
  Select,
  Tabs,
  Tile,
  Waiting,
  fieldClass,
  flip,
  plural,
  shortDay,
  whenIn,
  whenText,
} from './ui';
import { BoardView } from './vision';

/** Runs something on the server, shows what went wrong. */
function useRun() {
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const run = async <T,>(p: Promise<T>, ok?: string): Promise<{ value: T } | null> => {
    setBusy(true);
    try {
      const value = await p;
      if (ok) toast({ title: ok, tone: 'success' });
      return { value };
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
      return null;
    } finally {
      setBusy(false);
    }
  };
  return { run, busy };
}

// ─── challenges ──────────────────────────────────────────────────────────────

const LEFT = (c: JourneyChallenge, today: string) =>
  today < c.startDate
    ? `Starts ${whenIn(c.startDate, today)}`
    : today > c.endDate
      ? 'Over'
      : `Ends ${whenIn(c.endDate, today)}`;
export function ChallengesPage({ j, canInvite }: { j: Journey; canInvite: boolean }) {
  const { s } = j;
  const got = useJourneyData<JourneyChallenge[]>(j, '/challenges', 'both');
  const [make, setMake] = React.useState<Partial<CreateChallenge> | null>(null);
  const [open, setOpen] = React.useState<string | null>(null);
  const [join, setJoin] = React.useState<JourneyChallenge | null>(null);
  const list = got.data;
  const now = (list ?? []).filter((c) => c.status === 'joined' && c.endDate >= s.today);
  const invited = (list ?? []).filter((c) => c.status === 'invited' && c.endDate >= s.today);
  const past = (list ?? []).filter((c) => c.status === 'joined' && c.endDate < s.today);
  const current = list?.find((c) => c.challengeId === open);
  const card = (c: JourneyChallenge) => (
    <li key={c.challengeId}>
      <button
        type="button"
        onClick={() => setOpen(c.challengeId)}
        data-testid="challenge"
        className="jy-card flex h-full w-full items-center gap-4 p-4 text-start"
        style={{ '--jy-tone': c.color } as React.CSSProperties}
      >
        <Tile icon={c.icon} color={c.color} size={52} />
        <span className="min-w-0 flex-1">
          <span className="block text-label text-text">{c.title}</span>
          <span className="block text-meta text-text-muted">
            {LEFT(c, s.today)} · {c.joined > 1 ? `${c.joined} people` : 'just me'}
          </span>
          <Bar
            value={(c.myDays / c.needDays) * 100}
            color={c.color}
            label={c.title}
            className="mt-2"
          />
          <span className="mt-1 block text-meta tabular-nums text-text-muted">
            {c.finished ? 'Finished 🎉' : `${c.myDays} of ${plural(c.needDays, 'day')}`}
          </span>
        </span>
      </button>
    </li>
  );
  return (
    <Page
      title="Challenges"
      text="Set yourself a stretch of days, alone or with people you know."
      action={
        <JButton onClick={() => setMake({})}>
          <Plus /> New challenge
        </JButton>
      }
    >
      {!list ? (
        <Waiting error={got.error} retry={got.reload} />
      ) : (
        <>
          {invited.length ? (
            <Card title="You are invited">
              <ul className="flex flex-col gap-3">
                {invited.map((c) => (
                  <li key={c.challengeId} className="flex flex-wrap items-center gap-3">
                    <Tile icon={c.icon} color={c.color} />
                    <span className="min-w-0 flex-1 basis-40">
                      <span className="block text-label text-text">{c.title}</span>
                      <span className="text-meta text-text-muted">
                        {c.habit.name}, {plural(c.days, 'day')} from {shortDay(c.startDate)}
                      </span>
                    </span>
                    <JButton size="sm" onClick={() => setJoin(c)}>
                      Join
                    </JButton>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        void j
                          .request('PUT', `/challenges/${c.challengeId}/me`, { answer: 'decline' })
                          .then(got.reload)
                      }
                    >
                      No, thanks
                    </Button>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          {now.length ? <ul className="grid gap-3 lg:grid-cols-2">{now.map(card)}</ul> : null}
          <Card title="Ideas to start from">
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {CHALLENGE_IDEAS.map((c) => (
                <li key={c.title}>
                  <button
                    type="button"
                    onClick={() =>
                      setMake({
                        title: c.title,
                        icon: c.icon,
                        color: c.color,
                        days: c.days,
                        needDays: c.days,
                        habit: { ...c.habit },
                      })
                    }
                    className="jy-lift flex w-full items-center gap-3 rounded-xl border border-border p-3 text-start text-label font-normal text-text"
                  >
                    <Tile icon={c.icon} color={c.color} size={36} /> {c.title}
                  </button>
                </li>
              ))}
            </ul>
          </Card>
          {past.length ? (
            <section>
              <h2 className="mb-2 text-label text-text">Before</h2>
              <ul className="grid gap-3 lg:grid-cols-2">{past.map(card)}</ul>
            </section>
          ) : null}
        </>
      )}
      {make ? (
        <MakeChallenge
          j={j}
          from={make}
          canInvite={canInvite}
          onClose={() => setMake(null)}
          onMade={(id) => {
            setMake(null);
            void got.reload();
            void j.reload();
            setOpen(id);
          }}
        />
      ) : null}
      {join ? (
        <JoinDialog
          j={j}
          c={join}
          onClose={() => setJoin(null)}
          onDone={() => {
            setJoin(null);
            void got.reload();
            void j.reload();
          }}
        />
      ) : null}
      {current && !join ? (
        <ChallengeDialog
          j={j}
          c={current}
          canInvite={canInvite}
          onClose={() => setOpen(null)}
          onChanged={() => {
            void got.reload();
            void j.reload();
          }}
        />
      ) : null}
    </Page>
  );
}
function MakeChallenge({
  j,
  from,
  canInvite,
  onClose,
  onMade,
}: {
  j: Journey;
  from: Partial<CreateChallenge>;
  canInvite: boolean;
  onClose: () => void;
  onMade: (id: string) => void;
}) {
  const { s } = j;
  const { run, busy } = useRun();
  const people = useJourneyData<JourneyPerson[]>(j, canInvite ? '/people' : null, 'social');
  const [f, setF] = React.useState<CreateChallenge>(() => ({
    challengeId: uuidv7(),
    title: '',
    description: '',
    icon: '🏆',
    color: '#f59e0b',
    days: 21,
    startDate: s.today,
    needDays: 21,
    habit: { name: '', kind: 'check', unit: '', target: 1 },
    leaderboard: true,
    habitId: null,
    anonymous: false,
    invite: [],
    ...from,
  }));
  const set = (p: Partial<CreateChallenge>) => setF({ ...f, ...p });
  const habit = (p: Partial<CreateChallenge['habit']>) => set({ habit: { ...f.habit, ...p } });
  const same = s.habits.filter((h) => h.status === 'active' && h.kind === f.habit.kind);
  return (
    <JDialog title="New challenge" onClose={onClose} wide>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run(j.request('POST', '/challenges', f))) onMade(f.challengeId);
        }}
      >
        <div className="flex items-end gap-3">
          <IconPick value={f.icon!} color={f.color!} onChange={(icon) => set({ icon })} />
          <Field label="Name" className="flex-1">
            <Input
              autoFocus
              required
              maxLength={80}
              value={f.title}
              placeholder="21 mornings outside"
              onChange={(e) => set({ title: e.target.value })}
            />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Starts">
            <input
              type="date"
              value={f.startDate}
              onChange={(e) => e.target.value && set({ startDate: e.target.value })}
              className={fieldClass}
            />
          </Field>
          <Field label="Days" hint={`Until ${shortDay(addDays(f.startDate, f.days - 1))}`}>
            <Num
              value={f.days}
              min={3}
              max={366}
              step={1}
              onChange={(v) => {
                const days = Math.max(1, Math.round(v ?? 3));
                set({ days, needDays: f.needDays === f.days ? days : Math.min(f.needDays, days) });
              }}
            />
          </Field>
          <Field label="Days needed to finish">
            <Num
              value={f.needDays}
              min={1}
              max={f.days}
              step={1}
              onChange={(v) => set({ needDays: Math.max(1, Math.round(v ?? 1)) })}
            />
          </Field>
        </div>
        <Field label="What everyone does each day">
          <Input
            required
            maxLength={80}
            value={f.habit.name}
            placeholder="Walk 20 minutes"
            onChange={(e) => habit({ name: e.target.value })}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Counted as">
            <Select
              value={f.habit.kind}
              onChange={(kind) =>
                habit({
                  kind,
                  target: kind === 'check' ? 1 : f.habit.target,
                  unit: kind === 'duration' ? 'min' : f.habit.unit,
                })
              }
              options={HABIT_KINDS.filter((k) =>
                ['check', 'count', 'duration', 'quantity'].includes(k.id),
              ).map((k) => ({
                id: k.id as 'check' | 'count' | 'duration' | 'quantity',
                name: k.name,
              }))}
            />
          </Field>
          {f.habit.kind !== 'check' ? (
            <>
              <Field label="How much">
                <Num value={f.habit.target} min={0.1} onChange={(v) => habit({ target: v ?? 1 })} />
              </Field>
              <Field label="Unit">
                <Input
                  maxLength={20}
                  value={f.habit.unit ?? ''}
                  onChange={(e) => habit({ unit: e.target.value })}
                />
              </Field>
            </>
          ) : null}
        </div>
        <Field label="My habit for it">
          <Select
            value={f.habitId ?? ''}
            onChange={(h) => set({ habitId: h || null })}
            options={[
              { id: '', name: 'Make a new habit' },
              ...same.map((h) => ({ id: h.habitId, name: `${h.icon} ${h.name}` })),
            ]}
          />
        </Field>
        <Field label="Rules or a note">
          <textarea
            rows={2}
            maxLength={600}
            value={f.description}
            onChange={(e) => set({ description: e.target.value })}
            className={fieldClass}
          />
        </Field>
        <Group label="Colour">
          <ColorPick value={f.color!} onChange={(color) => set({ color })} />
        </Group>
        {canInvite ? (
          <Group
            label="Invite people"
            hint="Leave it empty to do it alone. Only people you know can be invited."
          >
            {people.data ? (
              <PeoplePick
                people={people.data}
                picked={f.invite!}
                max={s.limits.people - 1}
                onChange={(invite) => set({ invite })}
              />
            ) : (
              <Waiting error={people.error} retry={people.reload} />
            )}
          </Group>
        ) : null}
        {f.invite!.length ? (
          <div className="flex flex-col gap-2">
            <Toggle
              label="Show a leaderboard"
              hint="Everyone who joined sees each other’s days."
              on={f.leaderboard!}
              set={(leaderboard) => set({ leaderboard })}
            />
            <Toggle
              label="Take part without my name"
              hint="Others see “Someone”."
              on={f.anonymous!}
              set={(anonymous) => set({ anonymous })}
            />
          </div>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <JButton
            type="submit"
            loading={busy}
            disabled={!j.online || !f.title.trim() || !f.habit.name.trim()}
          >
            Start challenge
          </JButton>
        </div>
      </form>
    </JDialog>
  );
}
export function Toggle({
  label,
  hint,
  on,
  set,
  disabled,
}: {
  label: string;
  hint?: string;
  on: boolean;
  set: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="min-w-0 flex-1">
        <span className="block text-label font-normal text-text">{label}</span>
        {hint ? <span className="block text-meta text-text-muted">{hint}</span> : null}
      </span>
      <Switch label={label} checked={on} onChange={set} disabled={disabled} />
    </div>
  );
}
function JoinDialog({
  j,
  c,
  onClose,
  onDone,
}: {
  j: Journey;
  c: JourneyChallenge;
  onClose: () => void;
  onDone: () => void;
}) {
  const { run, busy } = useRun();
  const [habitId, setHabit] = React.useState('');
  const [anonymous, setAnon] = React.useState(false);
  const same = j.s.habits.filter((h) => h.status === 'active' && h.kind === c.habit.kind);
  return (
    <JDialog
      title={`Join ${c.title}`}
      description={c.description || c.habit.name}
      onClose={onClose}
    >
      <div className="flex flex-col gap-4">
        <Field label="My habit for it">
          <Select
            value={habitId}
            onChange={setHabit}
            options={[
              { id: '', name: 'Make a new habit' },
              ...same.map((h) => ({ id: h.habitId, name: `${h.icon} ${h.name}` })),
            ]}
          />
        </Field>
        {c.leaderboard ? (
          <Toggle
            label="Take part without my name"
            hint="Others see “Someone”. The person who invited you knows who they asked."
            on={anonymous}
            set={setAnon}
          />
        ) : null}
        <JButton
          className="self-end"
          loading={busy}
          onClick={async () => {
            if (
              await run(
                j.request('PUT', `/challenges/${c.challengeId}/me`, {
                  answer: 'join',
                  habitId: habitId || null,
                  anonymous,
                }),
                'You are in',
              )
            )
              onDone();
          }}
        >
          Join
        </JButton>
      </div>
    </JDialog>
  );
}
function ChallengeDialog({
  j,
  c,
  canInvite,
  onClose,
  onChanged,
}: {
  j: Journey;
  c: JourneyChallenge;
  canInvite: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { run, busy } = useRun();
  const [invite, setInvite] = React.useState<string[] | null>(null);
  const [sure, setSure] = React.useState<'leave' | 'delete' | null>(null);
  const people = useJourneyData<JourneyPerson[]>(j, invite ? '/people' : null, 'social');
  const habit = j.s.habits.find((h) => h.habitId === c.habitId);
  return (
    <JDialog
      title={`${c.icon} ${c.title}`}
      description={`${c.habit.name}. ${shortDay(c.startDate)} to ${shortDay(c.endDate)}. ${LEFT(c, j.s.today)}.`}
      onClose={onClose}
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-4">
          <Ring
            value={Math.min(100, Math.round((c.myDays / c.needDays) * 100))}
            size={92}
            width={9}
            color={c.color}
            label="My progress"
          >
            <span className="text-label font-bold tabular-nums text-text">
              {c.myDays}/{c.needDays}
            </span>
          </Ring>
          <p className="text-label font-normal text-text">
            {c.finished
              ? 'You finished it. Well done!'
              : `${plural(Math.max(0, c.needDays - c.myDays), 'day')} to go.`}
            {habit ? (
              <span className="block text-meta text-text-muted">
                Counted by your habit “{habit.name}”.
              </span>
            ) : null}
          </p>
        </div>
        {c.description ? (
          <p className="whitespace-pre-wrap text-label font-normal text-text">{c.description}</p>
        ) : null}
        {c.people.length > 1 ? (
          <Group label={c.leaderboard ? 'Leaderboard' : 'People'}>
            <ol className="flex flex-col gap-2">
              {c.people.map((p, i) => (
                <li
                  key={p.key ?? i}
                  className={cn(
                    'flex items-center gap-3 rounded-lg px-2 py-1',
                    p.me && 'bg-surface-sunken',
                  )}
                >
                  <span className="w-6 text-center text-label tabular-nums text-text-muted">
                    {p.status !== 'joined'
                      ? ''
                      : ((p.days ? ['🥇', '🥈', '🥉'][i] : null) ?? i + 1)}
                  </span>
                  <Face person={p} />
                  <span className="min-w-0 flex-1 truncate text-label font-normal text-text">
                    {p.me ? 'Me' : p.name}
                  </span>
                  <span className="text-meta tabular-nums text-text-muted">
                    {p.status === 'joined'
                      ? plural(p.days, 'day')
                      : p.status === 'invited'
                        ? 'invited'
                        : p.status === 'left'
                          ? 'left'
                          : 'said no'}
                  </span>
                </li>
              ))}
            </ol>
          </Group>
        ) : null}
        {invite ? (
          <div>
            {people.data ? (
              <PeoplePick
                people={people.data.filter(
                  (p) => !c.people.some((x) => x.key === p.key && x.status !== 'left'),
                )}
                picked={invite}
                max={Math.max(1, j.s.limits.people - c.people.length)}
                onChange={setInvite}
              />
            ) : (
              <Waiting error={people.error} retry={people.reload} />
            )}
            <JButton
              size="sm"
              className="mt-2"
              loading={busy}
              disabled={!invite.length}
              onClick={async () => {
                if (
                  await run(
                    j.request('POST', `/challenges/${c.challengeId}/invite`, { people: invite }),
                    'Invited',
                  )
                ) {
                  setInvite(null);
                  onChanged();
                }
              }}
            >
              Invite
            </JButton>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2 border-t border-border pt-3">
          {c.mine && canInvite && !invite && c.endDate >= j.s.today ? (
            <Button size="sm" variant="secondary" onClick={() => setInvite([])}>
              <UserPlus /> Invite people
            </Button>
          ) : null}
          {c.status === 'joined' && (c.people.length > 1 || !c.mine) ? (
            <Button size="sm" variant="ghost" onClick={() => setSure('leave')}>
              <LogOut /> Leave
            </Button>
          ) : null}
          {c.mine ? (
            <Button
              size="sm"
              variant="ghost"
              className="ms-auto text-danger"
              onClick={() => setSure('delete')}
            >
              <Trash2 /> Delete
            </Button>
          ) : null}
        </div>
      </div>
      {sure ? (
        <Confirm
          title={sure === 'delete' ? 'Delete this challenge?' : 'Leave this challenge?'}
          text={
            sure === 'delete'
              ? 'It ends for everyone in it. Your habit and its days stay.'
              : 'Your habit and its days stay. You are taken off the leaderboard.'
          }
          yes={sure === 'delete' ? 'Delete' : 'Leave'}
          onYes={async () => {
            const ok = await run<unknown>(
              sure === 'delete'
                ? j.request('DELETE', `/challenges/${c.challengeId}`)
                : j.request('PUT', `/challenges/${c.challengeId}/me`, { answer: 'leave' }),
            );
            if (ok) {
              onChanged();
              onClose();
            }
          }}
          onClose={() => setSure(null)}
        />
      ) : null}
    </JDialog>
  );
}

// ─── sharing ─────────────────────────────────────────────────────────────────

export interface ToShare {
  kind: ShareKind;
  ref: string;
  title: string;
}
export function ShareDialog({
  j,
  what,
  onClose,
  onShared,
}: {
  j: Journey;
  what: ToShare;
  onClose: () => void;
  onShared?: () => void;
}) {
  const { run, busy } = useRun();
  const people = useJourneyData<JourneyPerson[]>(j, '/people', 'social');
  const circles = useJourneyData<JourneyCircle[]>(j, '/circles', 'social');
  const [picked, setPicked] = React.useState<string[]>([]);
  const [groups, setGroups] = React.useState<string[]>([]);
  const [message, setMessage] = React.useState('');
  const id = React.useRef(uuidv7());
  const joined = (circles.data ?? []).filter((c) => c.status === 'joined');
  const SEES: Record<ShareKind, string> = {
    habit: 'They see its name, its streak and how often you did it. Not your notes.',
    goal: 'They see its name, progress and milestones reached. Not your notes, steps or files.',
    board: 'They see the board as it is, also after you change it.',
    badge: 'They see the badge.',
    streak: 'They see your current and longest streak.',
    progress: 'They see how much of this week’s plan you did. Not which habits.',
    wrapped: 'They see the numbers of your year. Not which habits or goals.',
  };
  return (
    <JDialog
      title={`Share “${what.title}”`}
      description={SEES[what.kind]}
      onClose={onClose}
      testId="share"
    >
      <div className="flex flex-col gap-4">
        {people.data ? (
          <PeoplePick people={people.data} picked={picked} max={50} onChange={setPicked} />
        ) : (
          <Waiting error={people.error} retry={people.reload} />
        )}
        {joined.length ? (
          <Group label="Or a group">
            <Chips
              label="Groups"
              value={groups}
              onChange={(g) => setGroups(flip(groups, g))}
              options={joined.map((c) => ({ id: c.circleId, name: `${c.icon} ${c.name}` }))}
            />
          </Group>
        ) : null}
        <Field label="A few words">
          <Input
            maxLength={300}
            value={message}
            placeholder="Cheer me on!"
            onChange={(e) => setMessage(e.target.value)}
          />
        </Field>
        <div className="flex items-center justify-between gap-3">
          <p className="text-meta text-text-muted">You can stop sharing at any time.</p>
          <JButton
            loading={busy}
            disabled={!j.online || !(picked.length + groups.length)}
            onClick={async () => {
              if (
                await run(
                  j.request('POST', '/shares', {
                    shareId: id.current,
                    kind: what.kind,
                    ref: what.ref,
                    message: message.trim(),
                    people: picked,
                    circles: groups,
                  }),
                  'Shared',
                )
              ) {
                void j.reload();
                onShared?.();
                onClose();
              }
            }}
          >
            <Share2 /> Share
          </JButton>
        </div>
      </div>
    </JDialog>
  );
}
type Feed = { items: JourneyShare[]; next: string | null };
export function CirclePage({
  j,
  focus,
  onFocused,
}: {
  j: Journey;
  focus: string | null;
  onFocused: () => void;
}) {
  const [tab, setTab] = React.useState<'feed' | 'groups'>('feed');
  const got = useJourneyData<Feed>(j, '/shares', 'social');
  const [older, setOlder] = React.useState<Feed | null>(null);
  const [share, setShare] = React.useState<ToShare | null>(null);
  const [open, setOpen] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!focus) return;
    if (focus === 'groups') setTab('groups');
    else setOpen(focus);
    onFocused();
  }, [focus, onFocused]);
  const items = [
    ...(got.data?.items ?? []),
    ...(older?.items ?? []).filter((x) => !got.data?.items.some((y) => y.shareId === x.shareId)),
  ];
  const next = older ? older.next : got.data?.next;
  return (
    <Page
      title="Accountability"
      text="Show a goal, a streak or a badge to people you trust, and cheer each other on."
      action={
        <span className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            onClick={() => setShare({ kind: 'progress', ref: '', title: 'My week' })}
          >
            Share my week
          </Button>
          <Button
            variant="secondary"
            onClick={() => setShare({ kind: 'streak', ref: '', title: 'My streak' })}
          >
            Share my streak
          </Button>
        </span>
      }
    >
      <Tabs
        label="Accountability"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'feed', name: 'Shared' },
          { id: 'groups', name: 'Groups' },
        ]}
      />
      {tab === 'groups' ? (
        <Groups j={j} />
      ) : !got.data ? (
        <Waiting error={got.error} retry={got.reload} />
      ) : items.length ? (
        <>
          <ul className="grid gap-3 xl:grid-cols-2" data-testid="shares">
            {items.map((x) => (
              <li key={x.shareId}>
                <ShareCard
                  j={j}
                  x={x}
                  onOpen={x.kind === 'board' ? () => setOpen(x.shareId) : undefined}
                  onChanged={() => void got.reload()}
                />
              </li>
            ))}
          </ul>
          {next ? (
            <Button
              variant="secondary"
              className="self-center"
              onClick={async () => {
                const r = await j.request<Feed>(
                  'GET',
                  `/shares?before=${encodeURIComponent(next)}`,
                );
                setOlder({ items: [...(older?.items ?? []), ...r.items], next: r.next });
              }}
            >
              Show older
            </Button>
          ) : null}
        </>
      ) : (
        <Card>
          <Empty
            icon="🤝"
            title="Nothing is shared"
            text="Everything in My Journey is private until you choose otherwise. Open a goal, habit or badge and press Share."
          />
        </Card>
      )}
      {share ? (
        <ShareDialog
          j={j}
          what={share}
          onClose={() => setShare(null)}
          onShared={() => void got.reload()}
        />
      ) : null}
      {open ? <OpenShare j={j} id={open} onClose={() => setOpen(null)} /> : null}
    </Page>
  );
}
function ShareCard({
  j,
  x,
  onOpen,
  onChanged,
}: {
  j: Journey;
  x: JourneyShare;
  onOpen?: () => void;
  onChanged: () => void;
}) {
  const { run, busy } = useRun();
  const mine = x.cheers.find((c) => c.me);
  const [text, setText] = React.useState(mine?.text ?? '');
  const cheer = (emoji: string | null, words = text) =>
    void run(
      j.request('PUT', `/shares/${x.shareId}/cheer`, { emoji, text: emoji ? words.trim() : '' }),
    ).then((ok) => ok && onChanged());
  return (
    <article className="jy-card flex h-full flex-col gap-3 p-4" data-testid="share-card">
      <header className="flex items-center gap-3">
        <Face person={x.from} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-label text-text">
            {x.mine ? 'I shared' : x.from.name}
          </span>
          <span className="text-meta text-text-muted">
            {shortDay(x.createdAt.slice(0, 10))}
            {x.mine
              ? ` · with ${x.sentTo} ${x.sentTo === 1 ? 'person or group' : 'people or groups'}`
              : ''}
          </span>
        </span>
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() =>
            void run(
              j.request('DELETE', `/shares/${x.shareId}`),
              x.mine ? 'No longer shared' : 'Hidden',
            ).then((ok) => ok && onChanged())
          }
        >
          {x.mine ? 'Stop sharing' : 'Hide'}
        </Button>
      </header>
      <div
        className="flex items-center gap-4 rounded-2xl p-4"
        style={{
          background: `linear-gradient(135deg, color-mix(in srgb, ${x.color} 24%, var(--sc-color-surface)), color-mix(in srgb, ${x.color} 8%, var(--sc-color-surface)))`,
        }}
      >
        <Tile icon={x.icon} color={x.color} size={52} />
        <span className="min-w-0 flex-1">
          <span className="block text-body font-semibold text-text">{x.title}</span>
          <span className="block text-label font-normal text-text-muted">{x.detail}</span>
        </span>
        {x.percent !== null ? (
          <Ring value={x.percent} size={56} width={6} color={x.color} label={x.title}>
            <span className="text-meta tabular-nums text-text">{x.percent}%</span>
          </Ring>
        ) : null}
      </div>
      {x.message ? (
        <p className="whitespace-pre-wrap break-words text-label font-normal text-text">
          {x.message}
        </p>
      ) : null}
      {onOpen ? (
        <Button size="sm" variant="secondary" className="self-start" onClick={onOpen}>
          See the board
        </Button>
      ) : null}
      {x.cheers.length ? (
        <ul className="flex flex-col gap-1">
          {x.cheers.map((c) => (
            <li key={c.person.key} className="text-label font-normal text-text">
              <span aria-hidden>{c.emoji}</span>{' '}
              <b className="font-semibold">{c.me ? 'Me' : c.person.name}</b> {c.text}
            </li>
          ))}
        </ul>
      ) : null}
      {!x.mine ? (
        <div className="mt-auto flex flex-wrap items-center gap-1">
          {CHEERS.map((e) => (
            <button
              key={e}
              type="button"
              aria-pressed={mine?.emoji === e}
              aria-label={`Cheer ${e}`}
              disabled={busy}
              onClick={() => cheer(mine?.emoji === e ? null : e)}
              className="jy-chip grid size-10 place-items-center rounded-full text-body"
            >
              {e}
            </button>
          ))}
          {mine ? (
            <form
              className="flex min-w-40 flex-1 gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                cheer(mine.emoji);
              }}
            >
              <Input
                aria-label="A kind word"
                placeholder="Add a kind word"
                maxLength={200}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <Button
                type="submit"
                variant="secondary"
                disabled={busy || text.trim() === mine.text}
              >
                Send
              </Button>
            </form>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
function OpenShare({ j, id, onClose }: { j: Journey; id: string; onClose: () => void }) {
  const got = useJourneyData<{ share: JourneyShare; board: VisionBoard | null }>(
    j,
    `/shares/${id}`,
    'social',
  );
  return (
    <JDialog title={got.data?.share.title ?? 'Shared with you'} onClose={onClose} wide>
      {!got.data ? (
        <Waiting error={got.error} retry={got.reload} />
      ) : got.data.board ? (
        <BoardView board={got.data.board} />
      ) : (
        <ShareCard j={j} x={got.data.share} onChanged={() => void got.reload()} />
      )}
    </JDialog>
  );
}
function Groups({ j }: { j: Journey }) {
  const { run, busy } = useRun();
  const got = useJourneyData<JourneyCircle[]>(j, '/circles', 'social');
  const people = useJourneyData<JourneyPerson[]>(j, '/people', 'social');
  const [edit, setEdit] = React.useState<{
    id: string | null;
    name: string;
    icon: string;
    people: string[];
  } | null>(null);
  const [leave, setLeave] = React.useState<JourneyCircle | null>(null);
  if (!got.data) return <Waiting error={got.error} retry={got.reload} />;
  const known = [
    ...(people.data ?? []),
    ...got.data.flatMap((c) => c.people).filter((p) => !people.data?.some((x) => x.key === p.key)),
  ].filter((p, i, l) => p.key !== j.s.me.key && l.findIndex((x) => x.key === p.key) === i);
  return (
    <>
      <JButton
        className="self-start"
        onClick={() => setEdit({ id: null, name: '', icon: '🤝', people: [] })}
      >
        <Plus /> New group
      </JButton>
      {got.data.length ? (
        <ul className="grid gap-3 lg:grid-cols-2">
          {got.data.map((c) => (
            <li key={c.circleId} className="jy-card flex flex-col gap-3 p-4">
              <div className="flex items-center gap-3">
                <Tile icon={c.icon} color="var(--jy-s)" />
                <span className="min-w-0 flex-1">
                  <span className="block text-label text-text">{c.name}</span>
                  <span className="text-meta text-text-muted">
                    {c.people
                      .filter((p) => p.status === 'joined')
                      .map((p) => (p.key === j.s.me.key ? 'Me' : p.name))
                      .join(', ')}
                  </span>
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {c.status === 'invited' ? (
                  <JButton
                    size="sm"
                    loading={busy}
                    onClick={() =>
                      void run(
                        j.request<JourneyCircle[]>('POST', `/circles/${c.circleId}/join`),
                      ).then(() => got.reload())
                    }
                  >
                    Join
                  </JButton>
                ) : null}
                {c.mine ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setEdit({
                        id: c.circleId,
                        name: c.name,
                        icon: c.icon,
                        people: c.people.map((p) => p.key).filter((k) => k !== j.s.me.key),
                      })
                    }
                  >
                    Change
                  </Button>
                ) : null}
                <Button size="sm" variant="ghost" onClick={() => setLeave(c)}>
                  {c.mine ? 'Close group' : c.status === 'invited' ? 'No, thanks' : 'Leave'}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <Card>
          <Empty
            icon="🫶"
            title="No groups yet"
            text="A small group you share progress with in one go. People join only when they say yes."
          />
        </Card>
      )}
      {edit ? (
        <JDialog title={edit.id ? 'Change group' : 'New group'} onClose={() => setEdit(null)}>
          <div className="flex flex-col gap-4">
            <div className="flex items-end gap-3">
              <IconPick
                value={edit.icon}
                color="#0d9488"
                onChange={(icon) => setEdit({ ...edit, icon })}
              />
              <Field label="Name" className="flex-1">
                <Input
                  autoFocus
                  maxLength={60}
                  value={edit.name}
                  placeholder="Morning runners"
                  onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                />
              </Field>
            </div>
            <PeoplePick
              people={known}
              picked={edit.people}
              max={Math.min(30, j.s.limits.people - 1)}
              onChange={(p) => setEdit({ ...edit, people: p })}
            />
            <JButton
              className="self-end"
              loading={busy}
              disabled={!edit.name.trim()}
              onClick={async () => {
                const body = { name: edit.name.trim(), icon: edit.icon, people: edit.people };
                const r = await run(
                  edit.id
                    ? j.request<JourneyCircle[]>('PUT', `/circles/${edit.id}`, body)
                    : j.request<JourneyCircle[]>('POST', '/circles', body),
                  'Saved',
                );
                if (r) {
                  got.set(r.value);
                  setEdit(null);
                }
              }}
            >
              Save
            </JButton>
          </div>
        </JDialog>
      ) : null}
      {leave ? (
        <Confirm
          title={leave.mine ? `Close “${leave.name}”?` : `Leave “${leave.name}”?`}
          text={
            leave.mine
              ? 'The group ends for everyone, and what was shared with it is no longer visible.'
              : 'You no longer see what is shared there, and the group no longer sees what you shared with it.'
          }
          yes={leave.mine ? 'Close group' : 'Leave'}
          onYes={() =>
            void run(j.request('DELETE', `/circles/${leave.circleId}`)).then(() => got.reload())
          }
          onClose={() => setLeave(null)}
        />
      ) : null}
    </>
  );
}
