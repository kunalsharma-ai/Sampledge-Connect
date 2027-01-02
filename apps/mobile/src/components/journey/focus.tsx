import { uuidv7, type FocusSession, type StartFocus } from '@sampledge/contracts';
import Storage from 'expo-sqlite/kv-store';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { playTune } from '../../lib/tune';
import { useJourneyData, type Journey } from '../../state/useJourney';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';
import {
  Card,
  Choose,
  Columns,
  Field,
  Input,
  Line,
  Num,
  Page,
  Ring,
  Small,
  Waiting,
  plural,
  shortDay,
  useLook,
  useSay,
} from './kit';

const clock = (sec: number) => {
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600);
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  return `${h ? `${h}:` : ''}${m}:${String(s % 60).padStart(2, '0')}`;
};
export const minutesText = (sec: number) => {
  const m = Math.round(sec / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim();
};
const chime = () =>
  playTune([
    { hz: 523, ms: 260 },
    { hz: 659, ms: 260 },
    { hz: 784, ms: 520 },
  ]);
interface History {
  items: FocusSession[];
  days: { date: string; seconds: number }[];
}
/** The break is only a countdown on this phone; focused time is measured by the server. */
const BREAK = 'jy:break';
interface Rest {
  until: number;
  minutes: number;
}
const readBreak = (): Rest | null => {
  try {
    const b = JSON.parse(Storage.getItemSync(BREAK) ?? 'null') as Rest | null;
    return b && b.until > Date.now() ? b : null;
  } catch {
    return null;
  }
};

export function FocusPage({ j }: { j: Journey }) {
  const { s } = j;
  const p = s.prefs.pomodoro;
  const say = useSay();
  const look = useLook();
  const c = useTheme().theme.colors;
  const [mode, setMode] = useState<'pomodoro' | 'deep' | 'own'>('pomodoro');
  const [own, setOwn] = useState<number | null>(45);
  const [label, setLabel] = useState('');
  const [goalId, setGoal] = useState('');
  const [habitId, setHabit] = useState('');
  const [busy, setBusy] = useState(false);
  const [rest, setRest] = useState(readBreak);
  const [now, setNow] = useState(Date.now);
  const past = useJourneyData<History>(j, '/focus');
  const f = s.focus;
  const minutes =
    mode === 'pomodoro'
      ? p.focus
      : mode === 'deep'
        ? 90
        : Math.min(240, Math.max(1, Math.round(own ?? 25)));
  useEffect(() => {
    if (!f && !rest) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [f, rest]);
  const left = f
    ? f.status === 'running' && f.endsAt
      ? (new Date(f.endsAt).getTime() - now) / 1000
      : f.minutes * 60 - f.seconds
    : 0;
  const doneToday = (past.data?.items ?? []).filter(
    (x) => x.date === s.today && x.status === 'done',
  ).length;
  const send = async (path: string, body?: StartFocus) => {
    setBusy(true);
    try {
      const out = await j.request<FocusSession>('POST', path, body);
      await j.reload();
      void past.reload();
      return out;
    } catch (e) {
      say((e as Error).message);
      void j.reload();
      return null;
    } finally {
      setBusy(false);
    }
  };
  const keepBreak = (b: Rest | null) => {
    setRest(b);
    void (b ? Storage.setItem(BREAK, JSON.stringify(b)) : Storage.removeItem(BREAK)).catch(
      () => undefined,
    );
  };
  const takeBreak = (min: number) => keepBreak({ until: Date.now() + min * 60_000, minutes: min });
  // The time is up: the server closes the session and counts it.
  const ended = useRef('');
  useEffect(() => {
    if (!f || f.status !== 'running' || left > 0 || ended.current === f.sessionId) return;
    ended.current = f.sessionId;
    if (p.sound) chime();
    void send(`/focus/${f.sessionId}/finish`).then((out) => {
      if (!out) return;
      say(`Focus done: ${minutesText(out.seconds)}`);
      if (f.minutes === p.focus) takeBreak((doneToday + 1) % p.rounds === 0 ? p.long : p.short);
    });
  });
  const restLeft = rest ? (rest.until - now) / 1000 : 0;
  useEffect(() => {
    if (!rest || restLeft > 0) return;
    if (p.sound) chime();
    keepBreak(null);
    say('Break over. Ready for the next one?');
  });
  const goals = s.goals.filter((g) => g.status === 'active');
  const habits = s.habits.filter((h) => h.status === 'active');
  const goal = s.goals.find((g) => g.goalId === f?.goalId);
  const face = (time: string, word: string) => (
    <View style={{ alignItems: 'center' }}>
      <Text
        variant="display"
        accessibilityRole="timer"
        style={{ fontVariant: ['tabular-nums'], fontSize: 44, lineHeight: 54 }}
      >
        {time}
      </Text>
      <Text variant="label" tone="muted">
        {word}
      </Text>
    </View>
  );
  return (
    <Page
      title="Focus Zone"
      text="One thing at a time. The timer keeps going if you close this page."
    >
      <Card testID="focus-timer">
        <View style={{ alignItems: 'center', gap: space.lg, paddingVertical: space.md }}>
          {f ? (
            <>
              <Ring
                value={Math.round(Math.max(0, Math.min(1, 1 - left / (f.minutes * 60))) * 100)}
                size={230}
                width={14}
                to={look.s}
                label="Focus time gone"
              >
                {face(clock(left), f.status === 'paused' ? 'Paused' : 'Focus')}
              </Ring>
              <Text style={{ textAlign: 'center' }}>
                {f.label || goal?.title || 'Stay with it'}
              </Text>
              <Line>
                <Small
                  fill
                  title={f.status === 'paused' ? 'Continue' : 'Pause'}
                  icon={f.status === 'paused' ? 'play' : 'pause'}
                  disabled={busy || !j.online}
                  onPress={() =>
                    void send(`/focus/${f.sessionId}/${f.status === 'paused' ? 'resume' : 'pause'}`)
                  }
                />
                <Small
                  title="Finish now"
                  icon="stop"
                  disabled={busy || !j.online}
                  onPress={() => void send(`/focus/${f.sessionId}/finish`)}
                />
              </Line>
            </>
          ) : rest ? (
            <>
              <Ring
                value={Math.round((1 - restLeft / (rest.minutes * 60)) * 100)}
                size={230}
                width={14}
                color="#059669"
                to="#63ab89"
                label="Break time gone"
              >
                {face(clock(restLeft), 'Break')}
              </Ring>
              <Text tone="muted" style={{ textAlign: 'center' }}>
                Stand up, drink some water, look far away.
              </Text>
              <Small title="End the break" onPress={() => keepBreak(null)} />
            </>
          ) : (
            <View style={{ alignSelf: 'stretch', gap: space.lg }}>
              <Text
                variant="display"
                style={{
                  textAlign: 'center',
                  fontSize: 52,
                  lineHeight: 62,
                  fontVariant: ['tabular-nums'],
                }}
              >
                {clock(minutes * 60)}
              </Text>
              <Choose
                label="Kind of focus"
                value={mode}
                onChange={setMode}
                options={[
                  { id: 'pomodoro', name: `Pomodoro ${p.focus} min` },
                  { id: 'deep', name: 'Deep work 90 min' },
                  { id: 'own', name: 'My own time' },
                ]}
              />
              {mode === 'own' ? (
                <Field label="Minutes">
                  <Num label="Minutes" value={own} onChange={setOwn} width={100} />
                </Field>
              ) : null}
              <Field label="What are you working on?">
                <Input
                  label="What are you working on?"
                  placeholder="Chapter 3"
                  maxLength={120}
                  value={label}
                  onChangeText={setLabel}
                />
              </Field>
              {goals.length ? (
                <Field label="For a goal">
                  <Choose
                    label="For a goal"
                    value={goalId}
                    onChange={setGoal}
                    options={[
                      { id: '', name: 'No goal' },
                      ...goals.map((g) => ({ id: g.goalId, name: `${g.icon} ${g.title}` })),
                    ]}
                  />
                </Field>
              ) : null}
              {habits.length ? (
                <Field label="For a habit">
                  <Choose
                    label="For a habit"
                    value={habitId}
                    onChange={setHabit}
                    options={[
                      { id: '', name: 'No habit' },
                      ...habits.map((h) => ({ id: h.habitId, name: `${h.icon} ${h.name}` })),
                    ]}
                  />
                </Field>
              ) : null}
              <Line style={{ justifyContent: 'center' }}>
                <Small
                  fill
                  title="Start"
                  icon="play"
                  disabled={busy || !j.online}
                  onPress={() =>
                    void send('/focus', {
                      sessionId: uuidv7(),
                      minutes,
                      label: label.trim(),
                      goalId: goalId || null,
                      habitId: habitId || null,
                    })
                  }
                />
                <Small title={`Break ${p.short} min`} onPress={() => takeBreak(p.short)} />
              </Line>
              {!j.online ? (
                <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
                  Focus time is counted by the server, so this needs a connection.
                </Text>
              ) : null}
            </View>
          )}
          <Line>
            <View
              accessible
              accessibilityLabel={`${doneToday} finished today`}
              style={{ flexDirection: 'row', gap: 6 }}
            >
              {Array.from({ length: p.rounds }, (_, i) => {
                const on =
                  i < doneToday % p.rounds || (doneToday > 0 && doneToday % p.rounds === 0);
                return (
                  <View
                    key={i}
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: on ? c.accent : c.textSubtle,
                      backgroundColor: on ? c.accent : 'transparent',
                    }}
                  />
                );
              })}
            </View>
          </Line>
        </View>
      </Card>
      <Card title="Focus time" hint={`${minutesText(s.focusToday)} today`}>
        {past.data ? (
          <Columns
            label="Focused minutes in the last 14 days"
            rows={past.data.days.map((d) => ({
              id: d.date,
              label: String(Number(d.date.slice(8))),
              value: Math.round(d.seconds / 60),
              tip: `${shortDay(d.date)}: ${minutesText(d.seconds)}`,
            }))}
          />
        ) : (
          <Waiting error={past.error} retry={() => void past.reload()} />
        )}
      </Card>
      <Card title="Sessions">
        {past.data?.items.length ? (
          past.data.items.slice(0, 20).map((x) => (
            <Line key={x.sessionId}>
              <Text>{x.status === 'done' ? '✅' : '⏹️'}</Text>
              <Text variant="label" style={{ flex: 1 }} numberOfLines={1}>
                {x.label || s.goals.find((g) => g.goalId === x.goalId)?.title || 'Focus'}
              </Text>
              <Text variant="meta" tone="muted">
                {minutesText(x.seconds)} · {shortDay(x.date)}
              </Text>
            </Line>
          ))
        ) : (
          <Text variant="meta" tone="muted">
            Your finished sessions appear here. {plural(25, 'focused minute')} earn 5 XP.
          </Text>
        )}
      </Card>
    </Page>
  );
}
