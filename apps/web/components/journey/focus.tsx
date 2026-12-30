'use client';
import * as React from 'react';
import { Pause, Play, Square } from 'lucide-react';
import { uuidv7, type FocusSession, type StartFocus } from '@sampledge/contracts';
import { Button, Input, cn, useToast } from '@sampledge/ui';
import { useJourneyData, type Journey } from '@/lib/journey';
import {
  Card,
  Chips,
  Columns,
  Field,
  JButton,
  Num,
  Page,
  Ring,
  Select,
  Waiting,
  plural,
  shortDay,
} from './ui';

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
/** Three soft notes, made here: no file to load. */
function chime() {
  try {
    const ac = new AudioContext();
    [523, 659, 784].forEach((f, i) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      const t = ac.currentTime + i * 0.22;
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      o.connect(g).connect(ac.destination);
      o.start(t);
      o.stop(t + 1);
    });
    setTimeout(() => void ac.close(), 2500);
  } catch {
    // No sound on this device.
  }
}
interface History {
  items: FocusSession[];
  days: { date: string; seconds: number }[];
}
/** The break is only a countdown on this device; focused time is measured by the server. */
const BREAK = 'jy:break';
const readBreak = (): { until: number; minutes: number } | null => {
  try {
    const b = JSON.parse(localStorage.getItem(BREAK) ?? 'null') as {
      until: number;
      minutes: number;
    } | null;
    return b && b.until > Date.now() ? b : null;
  } catch {
    return null;
  }
};
export function FocusPage({ j }: { j: Journey }) {
  const { s } = j;
  const p = s.prefs.pomodoro;
  const { toast } = useToast();
  const [mode, setMode] = React.useState<'pomodoro' | 'deep' | 'own'>('pomodoro');
  const [own, setOwn] = React.useState<number | null>(45);
  const [label, setLabel] = React.useState('');
  const [goalId, setGoal] = React.useState('');
  const [habitId, setHabit] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [rest, setRest] = React.useState(readBreak);
  const [now, setNow] = React.useState(Date.now);
  const past = useJourneyData<History>(j, '/focus');
  const f = s.focus;
  const minutes =
    mode === 'pomodoro'
      ? p.focus
      : mode === 'deep'
        ? 90
        : Math.min(240, Math.max(1, Math.round(own ?? 25)));
  React.useEffect(() => {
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
      toast({ title: (e as Error).message, tone: 'danger' });
      void j.reload();
      return null;
    } finally {
      setBusy(false);
    }
  };
  const takeBreak = (min: number) => {
    const b = { until: Date.now() + min * 60_000, minutes: min };
    try {
      localStorage.setItem(BREAK, JSON.stringify(b));
    } catch {
      // Private mode: the break still runs while the page is open.
    }
    setRest(b);
  };
  // The time is up: the server closes the session and counts it.
  const ended = React.useRef('');
  React.useEffect(() => {
    if (!f || f.status !== 'running' || left > 0 || ended.current === f.sessionId) return;
    ended.current = f.sessionId;
    if (p.sound) chime();
    void send(`/focus/${f.sessionId}/finish`).then((out) => {
      if (!out) return;
      toast({ title: `Focus done: ${minutesText(out.seconds)}`, tone: 'success' });
      if (f.minutes === p.focus) takeBreak((doneToday + 1) % p.rounds === 0 ? p.long : p.short);
    });
  });
  const restLeft = rest ? (rest.until - now) / 1000 : 0;
  React.useEffect(() => {
    if (!rest || restLeft > 0) return;
    if (p.sound) chime();
    setRest(null);
    toast({ title: 'Break over. Ready for the next one?' });
  }, [rest, restLeft, p.sound, toast]);
  const goals = s.goals.filter((g) => g.status === 'active');
  const habits = s.habits.filter((h) => h.status === 'active');
  const goal = s.goals.find((g) => g.goalId === f?.goalId);
  return (
    <Page
      title="Focus Zone"
      text="One thing at a time. The timer keeps going if you close this page."
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card testId="focus-timer">
          <div className="flex flex-col items-center gap-5 py-4">
            {f ? (
              <>
                <Ring
                  value={Math.round(Math.max(0, Math.min(1, 1 - left / (f.minutes * 60))) * 100)}
                  size={236}
                  width={14}
                  to="var(--jy-s)"
                  label="Focus time gone"
                >
                  <span>
                    <span
                      className="block font-display text-display font-extrabold tabular-nums text-text"
                      role="timer"
                    >
                      {clock(left)}
                    </span>
                    <span className="block text-label font-normal text-text-muted">
                      {f.status === 'paused' ? 'Paused' : 'Focus'}
                    </span>
                  </span>
                </Ring>
                <p className="text-center text-body text-text">
                  {f.label || goal?.title || 'Stay with it'}
                </p>
                <div className="flex gap-2">
                  <JButton
                    disabled={busy || !j.online}
                    onClick={() =>
                      void send(
                        `/focus/${f.sessionId}/${f.status === 'paused' ? 'resume' : 'pause'}`,
                      )
                    }
                  >
                    {f.status === 'paused' ? <Play /> : <Pause />}{' '}
                    {f.status === 'paused' ? 'Continue' : 'Pause'}
                  </JButton>
                  <Button
                    variant="secondary"
                    disabled={busy || !j.online}
                    onClick={() => void send(`/focus/${f.sessionId}/finish`)}
                  >
                    <Square /> Finish now
                  </Button>
                </div>
              </>
            ) : rest ? (
              <>
                <Ring
                  value={Math.round((1 - restLeft / (rest.minutes * 60)) * 100)}
                  size={236}
                  width={14}
                  color="#059669"
                  to="#0ea5e9"
                  label="Break time gone"
                >
                  <span>
                    <span className="block font-display text-display font-extrabold tabular-nums text-text">
                      {clock(restLeft)}
                    </span>
                    <span className="block text-label font-normal text-text-muted">Break</span>
                  </span>
                </Ring>
                <p className="text-body text-text-muted">
                  Stand up, drink some water, look far away.
                </p>
                <Button
                  variant="secondary"
                  onClick={() => {
                    localStorage.removeItem(BREAK);
                    setRest(null);
                  }}
                >
                  End the break
                </Button>
              </>
            ) : (
              <form
                className="flex w-full max-w-md flex-col gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send('/focus', {
                    sessionId: uuidv7(),
                    minutes,
                    label: label.trim(),
                    goalId: goalId || null,
                    habitId: habitId || null,
                  });
                }}
              >
                <p className="text-center font-display text-display font-extrabold tabular-nums text-text">
                  {clock(minutes * 60)}
                </p>
                <Chips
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
                    <Num value={own} min={1} max={240} step={1} onChange={setOwn} />
                  </Field>
                ) : null}
                <Field label="What are you working on?">
                  <Input
                    value={label}
                    maxLength={120}
                    placeholder="Chapter 3"
                    onChange={(e) => setLabel(e.target.value)}
                  />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="For a goal">
                    <Select
                      value={goalId}
                      onChange={setGoal}
                      options={[
                        { id: '', name: 'No goal' },
                        ...goals.map((g) => ({ id: g.goalId, name: `${g.icon} ${g.title}` })),
                      ]}
                    />
                  </Field>
                  <Field label="For a habit">
                    <Select
                      value={habitId}
                      onChange={setHabit}
                      options={[
                        { id: '', name: 'No habit' },
                        ...habits.map((h) => ({ id: h.habitId, name: `${h.icon} ${h.name}` })),
                      ]}
                    />
                  </Field>
                </div>
                <div className="flex justify-center gap-2">
                  <JButton type="submit" size="lg" disabled={busy || !j.online}>
                    <Play /> Start
                  </JButton>
                  <Button
                    type="button"
                    size="lg"
                    variant="secondary"
                    onClick={() => takeBreak(p.short)}
                  >
                    Break {p.short} min
                  </Button>
                </div>
                {!j.online ? (
                  <p className="text-center text-meta text-text-muted">
                    Focus time is counted by the server, so this needs a connection.
                  </p>
                ) : null}
              </form>
            )}
            <span className="flex gap-1.5" role="img" aria-label={`${doneToday} finished today`}>
              {Array.from({ length: p.rounds }, (_, i) => (
                <span
                  key={i}
                  className={cn(
                    'size-3 rounded-full border border-border-strong',
                    i < doneToday % p.rounds || (doneToday > 0 && doneToday % p.rounds === 0)
                      ? 'border-transparent bg-[var(--jy-p)]'
                      : '',
                  )}
                />
              ))}
            </span>
          </div>
        </Card>
        <div className="flex flex-col gap-4">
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
              <Waiting error={past.error} retry={past.reload} />
            )}
          </Card>
          <Card title="Sessions">
            {past.data?.items.length ? (
              <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto">
                {past.data.items.map((x) => (
                  <li key={x.sessionId} className="flex items-center gap-2 text-label font-normal">
                    <span aria-hidden>{x.status === 'done' ? '✅' : '⏹️'}</span>
                    <span className="min-w-0 flex-1 truncate text-text">
                      {x.label || s.goals.find((g) => g.goalId === x.goalId)?.title || 'Focus'}
                    </span>
                    <span className="text-meta text-text-muted">
                      {minutesText(x.seconds)} · {shortDay(x.date)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-meta text-text-muted">
                Your finished sessions appear here. {plural(25, 'focused minute')} earn 5 XP.
              </p>
            )}
          </Card>
        </div>
      </div>
    </Page>
  );
}
