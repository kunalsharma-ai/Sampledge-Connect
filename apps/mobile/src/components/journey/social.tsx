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
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useJourneyData, type Journey } from '../../state/useJourney';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { SwitchRow } from '../Calendy';
import { Text } from '../Text';
import {
  Bar,
  Card,
  Choose,
  ColorPick,
  Empty,
  Face,
  Field,
  IconPick,
  Input,
  JDate,
  Line,
  Num,
  Page,
  PeoplePick,
  Problem,
  Ring,
  SaveRow,
  Sheet,
  Small,
  Tabs,
  Tile,
  Waiting,
  confirmDelete,
  flip,
  plural,
  shortDay,
  useRun,
  useSay,
  whenIn,
} from './kit';
import { BoardView } from './vision';

// ─── challenges ──────────────────────────────────────────────────────────────

const leftOf = (c: JourneyChallenge, today: string) =>
  today < c.startDate
    ? `Starts ${whenIn(c.startDate, today)}`
    : today > c.endDate
      ? 'Over'
      : `Ends ${whenIn(c.endDate, today)}`;
export function ChallengesPage({ j, canInvite }: { j: Journey; canInvite: boolean }) {
  const { s } = j;
  const { run } = useRun();
  const c = useTheme().theme.colors;
  const got = useJourneyData<JourneyChallenge[]>(j, '/challenges', 'both');
  const [make, setMake] = useState<Partial<CreateChallenge> | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [join, setJoin] = useState<JourneyChallenge | null>(null);
  const list = got.data ?? [];
  const now = list.filter((x) => x.status === 'joined' && x.endDate >= s.today);
  const invited = list.filter((x) => x.status === 'invited' && x.endDate >= s.today);
  const past = list.filter((x) => x.status === 'joined' && x.endDate < s.today);
  const current = list.find((x) => x.challengeId === open);
  const changed = () => {
    void got.reload();
    void j.reload();
  };
  const card = (x: JourneyChallenge) => (
    <Card
      key={x.challengeId}
      tone={x.color}
      onPress={() => setOpen(x.challengeId)}
      title={x.title}
      hint={`${leftOf(x, s.today)} · ${x.joined > 1 ? `${x.joined} people` : 'just me'}`}
      testID="challenge"
    >
      <Line>
        <Tile icon={x.icon} color={x.color} size={48} />
        <View style={{ flex: 1, gap: 6 }}>
          <Bar value={(x.myDays / x.needDays) * 100} color={x.color} label={x.title} />
          <Text variant="meta" tone="muted">
            {x.finished ? 'Finished 🎉' : `${x.myDays} of ${plural(x.needDays, 'day')}`}
          </Text>
        </View>
      </Line>
    </Card>
  );
  return (
    <Page
      title="Challenges"
      text="Set yourself a stretch of days, alone or with people you know."
      action={<Small fill title="New" icon="add" onPress={() => setMake({})} />}
    >
      {!got.data ? (
        <Waiting error={got.error} retry={() => void got.reload()} />
      ) : (
        <>
          {invited.length ? (
            <Card title="You are invited">
              {invited.map((x) => (
                <View key={x.challengeId} style={{ gap: space.sm }}>
                  <Line>
                    <Tile icon={x.icon} color={x.color} />
                    <View style={{ flex: 1 }}>
                      <Text variant="label">{x.title}</Text>
                      <Text variant="meta" tone="muted">
                        {x.habit.name}, {plural(x.days, 'day')} from {shortDay(x.startDate)}
                      </Text>
                    </View>
                  </Line>
                  <Line>
                    <Small fill title="Join" onPress={() => setJoin(x)} />
                    <Small
                      title="No, thanks"
                      onPress={() =>
                        void run(
                          j.request('PUT', `/challenges/${x.challengeId}/me`, {
                            answer: 'decline',
                          }),
                        ).then(() => got.reload())
                      }
                    />
                  </Line>
                </View>
              ))}
            </Card>
          ) : null}
          {now.map(card)}
          <Card title="Ideas to start from">
            {CHALLENGE_IDEAS.map((x) => (
              <Pressable
                key={x.title}
                onPress={() =>
                  setMake({
                    title: x.title,
                    icon: x.icon,
                    color: x.color,
                    days: x.days,
                    needDays: x.days,
                    habit: { ...x.habit },
                  })
                }
                accessibilityRole="button"
                style={[styles.idea, { borderColor: c.border }]}
              >
                <Tile icon={x.icon} color={x.color} size={36} />
                <Text variant="label" style={{ flex: 1 }}>
                  {x.title}
                </Text>
              </Pressable>
            ))}
          </Card>
          {past.length ? <Text variant="heading">Before</Text> : null}
          {past.map(card)}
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
            changed();
            setOpen(id);
          }}
        />
      ) : null}
      {join ? (
        <JoinSheet
          j={j}
          c={join}
          onClose={() => setJoin(null)}
          onDone={() => {
            setJoin(null);
            changed();
          }}
        />
      ) : null}
      {current && !join && !make ? (
        <ChallengeSheet
          j={j}
          c={current}
          canInvite={canInvite}
          onClose={() => setOpen(null)}
          onChanged={changed}
        />
      ) : null}
    </Page>
  );
}
const COUNTED = ['check', 'count', 'duration', 'quantity'] as const;
function HabitChoice({
  j,
  kind,
  value,
  onChange,
}: {
  j: Journey;
  kind: string;
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <Field label="My habit for it">
      <Choose
        label="My habit for it"
        value={value}
        onChange={onChange}
        options={[
          { id: '', name: 'Make a new habit' },
          ...j.s.habits
            .filter((h) => h.status === 'active' && h.kind === kind)
            .map((h) => ({ id: h.habitId, name: `${h.icon} ${h.name}` })),
        ]}
      />
    </Field>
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
  const { run, busy, problem } = useRun();
  const people = useJourneyData<JourneyPerson[]>(j, canInvite ? '/people' : null, 'social');
  const [f, setF] = useState<CreateChallenge>(() => ({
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
  return (
    <Sheet title="New challenge" onClose={onClose}>
      <Line>
        <IconPick value={f.icon!} color={f.color!} onChange={(icon) => set({ icon })} />
        <Input
          label="Name"
          placeholder="21 mornings outside"
          maxLength={80}
          value={f.title}
          onChangeText={(title) => set({ title })}
          style={{ flex: 1 }}
        />
      </Line>
      <JDate
        label="Starts"
        value={f.startDate}
        weekStart={s.prefs.weekStart}
        onChange={(startDate) => set({ startDate })}
      />
      <Line style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Field label="Days" hint={`Until ${shortDay(addDays(f.startDate, f.days - 1))}`}>
            <Num
              label="Days"
              value={f.days}
              onChange={(v) => {
                const days = Math.min(366, Math.max(1, Math.round(v ?? 3)));
                set({ days, needDays: f.needDays === f.days ? days : Math.min(f.needDays, days) });
              }}
            />
          </Field>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Needed to finish">
            <Num
              label="Days needed to finish"
              value={f.needDays}
              onChange={(v) => set({ needDays: Math.min(f.days, Math.max(1, Math.round(v ?? 1))) })}
            />
          </Field>
        </View>
      </Line>
      <Field label="What everyone does each day">
        <Input
          label="What everyone does each day"
          placeholder="Walk 20 minutes"
          maxLength={80}
          value={f.habit.name}
          onChangeText={(name) => habit({ name })}
        />
      </Field>
      <Field label="Counted as">
        <Choose
          label="Counted as"
          value={f.habit.kind}
          onChange={(kind) =>
            habit({
              kind,
              target: kind === 'check' ? 1 : f.habit.target,
              unit: kind === 'duration' ? 'min' : f.habit.unit,
            })
          }
          options={COUNTED.map((id) => ({
            id,
            name: HABIT_KINDS.find((k) => k.id === id)!.name,
          }))}
        />
      </Field>
      {f.habit.kind !== 'check' ? (
        <Line style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <Field label="How much">
              <Num
                label="How much"
                value={f.habit.target}
                onChange={(v) => habit({ target: v ?? 1 })}
              />
            </Field>
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Unit">
              <Input
                label="Unit"
                maxLength={20}
                value={f.habit.unit ?? ''}
                onChangeText={(unit) => habit({ unit })}
              />
            </Field>
          </View>
        </Line>
      ) : null}
      <HabitChoice
        j={j}
        kind={f.habit.kind}
        value={f.habitId ?? ''}
        onChange={(h) => set({ habitId: h || null })}
      />
      <Field label="Rules or a note">
        <Input
          label="Rules or a note"
          multiline
          maxLength={600}
          value={f.description}
          onChangeText={(description) => set({ description })}
        />
      </Field>
      <Field label="Colour">
        <ColorPick value={f.color!} onChange={(color) => set({ color })} />
      </Field>
      {canInvite ? (
        <Field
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
            <Waiting error={people.error} retry={() => void people.reload()} />
          )}
        </Field>
      ) : null}
      {f.invite!.length ? (
        <>
          <SwitchRow
            title="Show a leaderboard"
            hint="Everyone who joined sees each other’s days."
            value={f.leaderboard!}
            onChange={(leaderboard) => set({ leaderboard })}
          />
          <SwitchRow
            title="Take part without my name"
            hint="Others see “Someone”."
            value={f.anonymous!}
            onChange={(anonymous) => set({ anonymous })}
          />
        </>
      ) : null}
      <Problem text={problem} />
      <SaveRow
        title="Start challenge"
        busy={busy}
        disabled={!j.online || !f.title.trim() || !f.habit.name.trim()}
        onSave={() =>
          void run(j.request('POST', '/challenges', f)).then((ok) => ok && onMade(f.challengeId))
        }
      />
    </Sheet>
  );
}
function JoinSheet({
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
  const { run, busy, problem } = useRun();
  const [habitId, setHabit] = useState('');
  const [anonymous, setAnon] = useState(false);
  return (
    <Sheet title={`Join ${c.title}`} text={c.description || c.habit.name} onClose={onClose}>
      <HabitChoice j={j} kind={c.habit.kind} value={habitId} onChange={setHabit} />
      {c.leaderboard ? (
        <SwitchRow
          title="Take part without my name"
          hint="Others see “Someone”. The person who invited you knows who they asked."
          value={anonymous}
          onChange={setAnon}
        />
      ) : null}
      <Problem text={problem} />
      <SaveRow
        title="Join"
        busy={busy}
        disabled={!j.online}
        onSave={() =>
          void run(
            j.request('PUT', `/challenges/${c.challengeId}/me`, {
              answer: 'join',
              habitId: habitId || null,
              anonymous,
            }),
            'You are in',
          ).then((ok) => ok && onDone())
        }
      />
    </Sheet>
  );
}
const ANSWER = { joined: '', invited: 'invited', left: 'left', declined: 'said no' };
function ChallengeSheet({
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
  const { run, busy, problem } = useRun();
  const colors = useTheme().theme.colors;
  const [invite, setInvite] = useState<string[] | null>(null);
  const people = useJourneyData<JourneyPerson[]>(j, invite ? '/people' : null, 'social');
  const habit = j.s.habits.find((h) => h.habitId === c.habitId);
  const end = (p: Promise<unknown>) =>
    void run(p).then((ok) => {
      if (!ok) return;
      onChanged();
      onClose();
    });
  return (
    <Sheet
      title={`${c.icon} ${c.title}`}
      text={`${c.habit.name}. ${shortDay(c.startDate)} to ${shortDay(c.endDate)}. ${leftOf(c, j.s.today)}.`}
      onClose={onClose}
      testID="challenge-sheet"
    >
      <Line>
        <Ring
          value={Math.min(100, Math.round((c.myDays / c.needDays) * 100))}
          size={92}
          width={9}
          color={c.color}
          label="My progress"
        >
          <Text variant="label">
            {c.myDays}/{c.needDays}
          </Text>
        </Ring>
        <View style={{ flex: 1 }}>
          <Text variant="label">
            {c.finished
              ? 'You finished it. Well done!'
              : `${plural(Math.max(0, c.needDays - c.myDays), 'day')} to go.`}
          </Text>
          {habit ? (
            <Text variant="meta" tone="muted">
              Counted by your habit “{habit.name}”.
            </Text>
          ) : null}
        </View>
      </Line>
      {c.description ? <Text variant="label">{c.description}</Text> : null}
      {c.people.length > 1 ? (
        <Field label={c.leaderboard ? 'Leaderboard' : 'People'}>
          {c.people.map((p, i) => (
            <Line
              key={p.key ?? i}
              style={[styles.rank, p.me ? { backgroundColor: colors.surfaceSunken } : undefined]}
            >
              <Text variant="label" style={{ width: 26, textAlign: 'center' }}>
                {p.status !== 'joined' ? '' : ((p.days ? ['🥇', '🥈', '🥉'][i] : null) ?? i + 1)}
              </Text>
              <Face person={p} />
              <Text variant="label" style={{ flex: 1 }} numberOfLines={1}>
                {p.me ? 'Me' : p.name}
              </Text>
              <Text variant="meta" tone="muted">
                {p.status === 'joined' ? plural(p.days, 'day') : ANSWER[p.status]}
              </Text>
            </Line>
          ))}
        </Field>
      ) : null}
      {invite ? (
        <>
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
            <Waiting error={people.error} retry={() => void people.reload()} />
          )}
          <SaveRow
            title="Invite"
            busy={busy}
            disabled={!invite.length}
            onSave={() =>
              void run(
                j.request('POST', `/challenges/${c.challengeId}/invite`, { people: invite }),
                'Invited',
              ).then((ok) => {
                if (!ok) return;
                setInvite(null);
                onChanged();
              })
            }
          />
        </>
      ) : null}
      <Problem text={problem} />
      <Line wrap>
        {c.mine && canInvite && !invite && c.endDate >= j.s.today ? (
          <Small title="Invite people" icon="person-add-outline" onPress={() => setInvite([])} />
        ) : null}
        {c.status === 'joined' && (c.people.length > 1 || !c.mine) ? (
          <Small
            title="Leave"
            icon="exit-outline"
            onPress={() =>
              confirmDelete(
                'Leave this challenge?',
                'Your habit and its days stay. You are taken off the leaderboard.',
                'Leave',
                () => end(j.request('PUT', `/challenges/${c.challengeId}/me`, { answer: 'leave' })),
              )
            }
          />
        ) : null}
        {c.mine ? (
          <Small
            title="Delete"
            icon="trash-outline"
            tone="danger"
            onPress={() =>
              confirmDelete(
                'Delete this challenge?',
                'It ends for everyone in it. Your habit and its days stay.',
                'Delete',
                () => end(j.request('DELETE', `/challenges/${c.challengeId}`)),
              )
            }
          />
        ) : null}
      </Line>
    </Sheet>
  );
}

// ─── sharing ─────────────────────────────────────────────────────────────────

export interface ToShare {
  kind: ShareKind;
  ref: string;
  title: string;
}
const SEES: Record<ShareKind, string> = {
  habit: 'They see its name, its streak and how often you did it. Not your notes.',
  goal: 'They see its name, progress and milestones reached. Not your notes, steps or files.',
  board: 'They see the board as it is, also after you change it.',
  badge: 'They see the badge.',
  streak: 'They see your current and longest streak.',
  progress: 'They see how much of this week’s plan you did. Not which habits.',
  wrapped: 'They see the numbers of your year. Not which habits or goals.',
};
export function ShareSheet({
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
  const { run, busy, problem } = useRun();
  const people = useJourneyData<JourneyPerson[]>(j, '/people', 'social');
  const circles = useJourneyData<JourneyCircle[]>(j, '/circles', 'social');
  const [picked, setPicked] = useState<string[]>([]);
  const [groups, setGroups] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const id = useRef(uuidv7());
  const joined = (circles.data ?? []).filter((c) => c.status === 'joined');
  return (
    <Sheet title={`Share “${what.title}”`} text={SEES[what.kind]} onClose={onClose} testID="share">
      {people.data ? (
        <PeoplePick people={people.data} picked={picked} max={50} onChange={setPicked} />
      ) : (
        <Waiting error={people.error} retry={() => void people.reload()} />
      )}
      {joined.length ? (
        <Field label="Or a group">
          <Choose
            label="Groups"
            value={groups}
            onChange={(g) => setGroups(flip(groups, g))}
            options={joined.map((c) => ({ id: c.circleId, name: `${c.icon} ${c.name}` }))}
          />
        </Field>
      ) : null}
      <Field label="A few words">
        <Input
          label="A few words"
          placeholder="Cheer me on!"
          maxLength={300}
          value={message}
          onChangeText={setMessage}
        />
      </Field>
      <Text variant="meta" tone="muted">
        You can stop sharing at any time.
      </Text>
      <Problem text={problem} />
      <SaveRow
        title="Share"
        busy={busy}
        disabled={!j.online || !(picked.length + groups.length)}
        onSave={() =>
          void run(
            j.request('POST', '/shares', {
              shareId: id.current,
              kind: what.kind,
              ref: what.ref,
              message: message.trim(),
              people: picked,
              circles: groups,
            }),
            'Shared',
          ).then((ok) => {
            if (!ok) return;
            void j.reload();
            onShared?.();
            onClose();
          })
        }
      />
    </Sheet>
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
  const say = useSay();
  const [tab, setTab] = useState<'feed' | 'groups'>('feed');
  const got = useJourneyData<Feed>(j, '/shares', 'social');
  const [older, setOlder] = useState<Feed | null>(null);
  const [share, setShare] = useState<ToShare | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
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
    >
      <Line wrap>
        <Small
          title="Share my week"
          icon="share-social-outline"
          onPress={() => setShare({ kind: 'progress', ref: '', title: 'My week' })}
        />
        <Small
          title="Share my streak"
          icon="flame-outline"
          onPress={() => setShare({ kind: 'streak', ref: '', title: 'My streak' })}
        />
      </Line>
      <Tabs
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
        <Waiting error={got.error} retry={() => void got.reload()} />
      ) : items.length ? (
        <>
          {items.map((x) => (
            <ShareCard
              key={x.shareId}
              j={j}
              x={x}
              onOpen={x.kind === 'board' ? () => setOpen(x.shareId) : undefined}
              onChanged={() => void got.reload()}
            />
          ))}
          {next ? (
            <Small
              title="Show older"
              onPress={() =>
                void j
                  .request<Feed>('GET', `/shares?before=${encodeURIComponent(next)}`)
                  .then((r) =>
                    setOlder({ items: [...(older?.items ?? []), ...r.items], next: r.next }),
                  )
                  .catch((e: Error) => say(e.message))
              }
            />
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
        <ShareSheet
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
  const c = useTheme().theme.colors;
  const mine = x.cheers.find((y) => y.me);
  const [text, setText] = useState(mine?.text ?? '');
  const cheer = (emoji: string | null) =>
    void run(
      j.request('PUT', `/shares/${x.shareId}/cheer`, { emoji, text: emoji ? text.trim() : '' }),
    ).then((ok) => ok && onChanged());
  return (
    <Card testID="share-card">
      <Line>
        <Face person={x.from} />
        <View style={{ flex: 1 }}>
          <Text variant="label" numberOfLines={1}>
            {x.mine ? 'I shared' : x.from.name}
          </Text>
          <Text variant="meta" tone="muted">
            {shortDay(x.createdAt.slice(0, 10))}
            {x.mine
              ? ` · with ${x.sentTo} ${x.sentTo === 1 ? 'person or group' : 'people or groups'}`
              : ''}
          </Text>
        </View>
        <Small
          title={x.mine ? 'Stop sharing' : 'Hide'}
          disabled={busy}
          onPress={() =>
            void run(
              j.request('DELETE', `/shares/${x.shareId}`),
              x.mine ? 'No longer shared' : 'Hidden',
            ).then((ok) => ok && onChanged())
          }
        />
      </Line>
      <Line style={[styles.shared, { backgroundColor: alpha(x.color, 0.16) }]}>
        <Tile icon={x.icon} color={x.color} size={50} />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{x.title}</Text>
          <Text variant="label" tone="muted">
            {x.detail}
          </Text>
        </View>
        {x.percent !== null ? (
          <Ring value={x.percent} size={54} width={6} color={x.color} label={x.title}>
            <Text variant="meta">{x.percent}%</Text>
          </Ring>
        ) : null}
      </Line>
      {x.message ? <Text variant="label">{x.message}</Text> : null}
      {onOpen ? <Small title="See the board" onPress={onOpen} /> : null}
      {x.cheers.map((y) => (
        <Text key={y.person.key} variant="label">
          {y.emoji} {y.me ? 'Me' : y.person.name} {y.text}
        </Text>
      ))}
      {!x.mine ? (
        <Line wrap>
          {CHEERS.map((e) => {
            const on = mine?.emoji === e;
            return (
              <Pressable
                key={e}
                disabled={busy}
                onPress={() => cheer(on ? null : e)}
                accessibilityRole="button"
                accessibilityLabel={`Cheer ${e}`}
                accessibilityState={{ selected: on }}
                style={[
                  styles.cheer,
                  {
                    borderColor: on ? c.accent : c.border,
                    backgroundColor: on ? alpha(c.accent, 0.16) : 'transparent',
                  },
                ]}
              >
                <Text>{e}</Text>
              </Pressable>
            );
          })}
        </Line>
      ) : null}
      {mine && !x.mine ? (
        <Line>
          <Input
            label="A kind word"
            placeholder="Add a kind word"
            maxLength={200}
            value={text}
            onChangeText={setText}
            style={{ flex: 1 }}
          />
          <Small
            title="Send"
            disabled={busy || text.trim() === mine.text}
            onPress={() => cheer(mine.emoji)}
          />
        </Line>
      ) : null}
    </Card>
  );
}
function OpenShare({ j, id, onClose }: { j: Journey; id: string; onClose: () => void }) {
  const got = useJourneyData<{ share: JourneyShare; board: VisionBoard | null }>(
    j,
    `/shares/${id}`,
    'social',
  );
  return (
    <Sheet title={got.data?.share.title ?? 'Shared with you'} onClose={onClose}>
      {!got.data ? (
        <Waiting error={got.error} retry={() => void got.reload()} />
      ) : got.data.board ? (
        <BoardView board={got.data.board} />
      ) : (
        <ShareCard j={j} x={got.data.share} onChanged={() => void got.reload()} />
      )}
    </Sheet>
  );
}
function Groups({ j }: { j: Journey }) {
  const { run, busy, problem } = useRun();
  const got = useJourneyData<JourneyCircle[]>(j, '/circles', 'social');
  const people = useJourneyData<JourneyPerson[]>(j, '/people', 'social');
  const [edit, setEdit] = useState<{
    id: string | null;
    name: string;
    icon: string;
    people: string[];
  } | null>(null);
  if (!got.data) return <Waiting error={got.error} retry={() => void got.reload()} />;
  const known = [
    ...(people.data ?? []),
    ...got.data.flatMap((c) => c.people).filter((p) => !people.data?.some((x) => x.key === p.key)),
  ].filter((p, i, l) => p.key !== j.s.me.key && l.findIndex((x) => x.key === p.key) === i);
  const leave = (c: JourneyCircle) =>
    confirmDelete(
      c.mine ? `Close “${c.name}”?` : `Leave “${c.name}”?`,
      c.mine
        ? 'The group ends for everyone, and what was shared with it is no longer visible.'
        : 'You no longer see what is shared there, and the group no longer sees what you shared with it.',
      c.mine ? 'Close group' : 'Leave',
      () => void run(j.request('DELETE', `/circles/${c.circleId}`)).then(() => got.reload()),
    );
  return (
    <>
      <Small
        fill
        title="New group"
        icon="add"
        onPress={() => setEdit({ id: null, name: '', icon: '🤝', people: [] })}
      />
      {got.data.map((c) => (
        <Card key={c.circleId}>
          <Line>
            <Tile icon={c.icon} color="#0d9488" />
            <View style={{ flex: 1 }}>
              <Text variant="label">{c.name}</Text>
              <Text variant="meta" tone="muted">
                {c.people
                  .filter((p) => p.status === 'joined')
                  .map((p) => (p.key === j.s.me.key ? 'Me' : p.name))
                  .join(', ')}
              </Text>
            </View>
          </Line>
          <Line wrap>
            {c.status === 'invited' ? (
              <Small
                fill
                title="Join"
                busy={busy}
                onPress={() =>
                  void run(j.request('POST', `/circles/${c.circleId}/join`)).then(() =>
                    got.reload(),
                  )
                }
              />
            ) : null}
            {c.mine ? (
              <Small
                title="Change"
                onPress={() =>
                  setEdit({
                    id: c.circleId,
                    name: c.name,
                    icon: c.icon,
                    people: c.people.map((p) => p.key).filter((k) => k !== j.s.me.key),
                  })
                }
              />
            ) : null}
            <Small
              title={c.mine ? 'Close group' : c.status === 'invited' ? 'No, thanks' : 'Leave'}
              onPress={() => leave(c)}
            />
          </Line>
        </Card>
      ))}
      {!got.data.length ? (
        <Card>
          <Empty
            icon="🫶"
            title="No groups yet"
            text="A small group you share progress with in one go. People join only when they say yes."
          />
        </Card>
      ) : null}
      {edit ? (
        <Sheet title={edit.id ? 'Change group' : 'New group'} onClose={() => setEdit(null)}>
          <Line>
            <IconPick
              value={edit.icon}
              color="#0d9488"
              onChange={(icon) => setEdit({ ...edit, icon })}
            />
            <Input
              label="Name"
              placeholder="Morning runners"
              maxLength={60}
              value={edit.name}
              onChangeText={(name) => setEdit({ ...edit, name })}
              style={{ flex: 1 }}
            />
          </Line>
          <PeoplePick
            people={known}
            picked={edit.people}
            max={Math.min(30, j.s.limits.people - 1)}
            onChange={(p) => setEdit({ ...edit, people: p })}
          />
          <Problem text={problem} />
          <SaveRow
            title="Save"
            busy={busy}
            disabled={!edit.name.trim()}
            onSave={() => {
              const body = { name: edit.name.trim(), icon: edit.icon, people: edit.people };
              void run(
                edit.id
                  ? j.request<JourneyCircle[]>('PUT', `/circles/${edit.id}`, body)
                  : j.request<JourneyCircle[]>('POST', '/circles', body),
                'Saved',
              ).then((r) => {
                if (!r) return;
                got.set(r.value);
                setEdit(null);
              });
            }}
          />
        </Sheet>
      ) : null}
    </>
  );
}
const styles = StyleSheet.create({
  idea: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: space.md,
  },
  rank: { borderRadius: radius.md, paddingVertical: 6, paddingHorizontal: 4 },
  shared: { borderRadius: radius.lg, padding: space.md, gap: space.md },
  cheer: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
