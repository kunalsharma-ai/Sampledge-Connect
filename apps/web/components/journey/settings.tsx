'use client';
import * as React from 'react';
import { ArrowDown, ArrowUp, Download, Eye, EyeOff, Lock, Trash2 } from 'lucide-react';
import {
  JOURNEY_CARDS,
  JOURNEY_SECTIONS,
  JOURNEY_THEMES,
  JOURNEY_WIDGETS,
  SCORE_PARTS,
  journeyTheme,
  type JourneyPrefs,
  type JourneySection,
} from '@sampledge/contracts';
import { Button, Input, cn, useToast } from '@sampledge/ui';
import { DEVICE_ZONE } from '@/lib/calendy';
import { useFeatureShown } from '@/lib/features';
import { useJourneyFiles, type Journey } from '@/lib/journey';
import { TimeZoneSelect } from '../time-zone-select';
import { Categories } from './goals';
import { Toggle } from './social';
import {
  Bar,
  Card,
  Chips,
  Field,
  Flame,
  Group,
  JButton,
  JDialog,
  Num,
  Page,
  Ring,
  Select,
  Tabs,
  Tile,
  fieldClass,
  flip,
  lookProps,
  weekdaysFrom,
} from './ui';

type Look = JourneyPrefs['look'];
const PARTS = [
  { id: 'look', name: 'Look' },
  { id: 'layout', name: 'Layout' },
  { id: 'days', name: 'Days and units' },
  { id: 'reminders', name: 'Reminders' },
  { id: 'score', name: 'Growth score' },
  { id: 'data', name: 'My data' },
] as const;
const hour = (h: number) =>
  new Date(2024, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const HOURS = Array.from({ length: 24 }, (_, id) => ({ id, name: hour(id) }));

export function SettingsPage({
  j,
  preview,
  setPreview,
  allowed,
}: {
  j: Journey;
  preview: Look | null;
  setPreview: (l: Look | null) => void;
  allowed: (id: JourneySection) => boolean;
}) {
  const [part, setPart] = React.useState<(typeof PARTS)[number]['id']>('look');
  return (
    <Page title="Settings" text="Make My Journey yours. It follows you to every device.">
      <Tabs label="Settings" value={part} onChange={setPart} tabs={PARTS} />
      {part === 'look' ? (
        <LookStudio j={j} draft={preview} setDraft={setPreview} />
      ) : part === 'layout' ? (
        <Layout j={j} allowed={allowed} />
      ) : part === 'days' ? (
        <Days j={j} />
      ) : part === 'reminders' ? (
        <Reminders j={j} />
      ) : part === 'score' ? (
        <Weights j={j} />
      ) : (
        <Data j={j} />
      )}
    </Page>
  );
}

/** Tried on the whole screen first, kept only after Apply. */
function LookStudio({
  j,
  draft,
  setDraft,
}: {
  j: Journey;
  draft: Look | null;
  setDraft: (l: Look | null) => void;
}) {
  const saved = j.s.prefs.look;
  const plus = useFeatureShown('journey.themes');
  const look = draft ?? saved;
  const set = (p: Partial<Look>) => setDraft({ ...look, ...p });
  const t = journeyTheme(look.theme);
  const own = !!(look.primary || look.secondary || look.accent);
  const locked = !plus && (t.premium || own);
  const colour = (id: 'primary' | 'secondary' | 'accent', name: string) => (
    <label className="flex items-center gap-2 text-label font-normal text-text">
      <input
        type="color"
        value={look[id] ?? t[id]}
        onChange={(e) => set({ [id]: e.target.value })}
        className="h-9 w-11 rounded border border-border bg-transparent"
      />
      {name}
      {look[id] ? (
        <button
          type="button"
          className="text-meta text-text-muted underline"
          onClick={() => set({ [id]: null })}
        >
          theme’s
        </button>
      ) : null}
    </label>
  );
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex min-w-0 flex-col gap-4">
        <Card title="Theme" hint="Tap one to try it. Nothing is saved until you press Apply.">
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {JOURNEY_THEMES.map((x) => (
              <li key={x.id}>
                <button
                  type="button"
                  aria-pressed={look.theme === x.id}
                  onClick={() => set({ theme: x.id, primary: null, secondary: null, accent: null })}
                  className="jy-chip w-full overflow-hidden rounded-xl text-start text-label"
                >
                  <span
                    className="block h-14"
                    style={{
                      background: `linear-gradient(130deg, ${x.sky[0]}, ${x.primary} 50%, ${x.sky[1]})`,
                    }}
                  />
                  <span className="flex items-center gap-1 px-3 py-2">
                    <span className="flex-1">{x.name}</span>
                    {x.premium ? (
                      plus ? (
                        <span className="text-meta text-text-muted">Premium</span>
                      ) : (
                        <Lock className="size-4" aria-label="Not in your plan" />
                      )
                    ) : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="My colours">
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            {colour('primary', 'Main')}
            {colour('secondary', 'Second')}
            {colour('accent', 'Accent')}
          </div>
        </Card>
        <Card>
          <div className="flex flex-col gap-4">
            <Group label="Cards">
              <Chips
                label="Cards"
                value={look.cards}
                onChange={(cards) => set({ cards })}
                options={[
                  { id: 'glass', name: 'Glass' },
                  { id: 'solid', name: 'Solid' },
                  { id: 'soft', name: 'Soft colour' },
                ]}
              />
            </Group>
            <Group label="Background">
              <Chips
                label="Background"
                value={look.background}
                onChange={(background) => set({ background })}
                options={[
                  { id: 'gradient', name: 'Flowing light' },
                  { id: 'soft', name: 'Soft' },
                  { id: 'plain', name: 'Plain' },
                ]}
              />
            </Group>
            <Group label="Light or dark">
              <Chips
                label="Light or dark"
                value={look.mode}
                onChange={(mode) => set({ mode })}
                options={[
                  { id: 'app', name: 'Like SampConnect' },
                  { id: 'light', name: 'Light' },
                  { id: 'dark', name: 'Dark' },
                ]}
              />
            </Group>
          </div>
        </Card>
      </div>
      <aside className="xl:sticky xl:top-4 xl:self-start">
        <Card title="Preview">
          <div className="jy overflow-hidden rounded-2xl p-3" {...lookProps(look)} aria-hidden>
            <div className="jy-sky" />
            <div className="jy-card jy-hero p-3">
              <p className="text-label">Good morning!</p>
              <Bar value={64} color="#fde68a" label="" className="mt-2" />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <div className="jy-card grid place-items-center p-3">
                <Ring value={72} size={56} width={6} to="var(--jy-s)" label="">
                  <span className="text-meta text-text">72%</span>
                </Ring>
              </div>
              <div className="jy-card grid place-items-center p-3">
                <Flame size={40} />
              </div>
            </div>
            <div className="jy-card mt-2 flex items-center gap-2 p-2">
              <Tile icon="📚" color="var(--jy-a)" size={30} />
              <span className="flex-1 text-meta text-text">Read 20 pages</span>
              <span className="jy-btn rounded-md px-2 py-1 text-meta">Done</span>
            </div>
          </div>
          {locked ? (
            <p className="mt-3 text-meta text-text-muted">
              Premium themes and own colours aren’t in your plan. You can look at them, but not keep
              them.
            </p>
          ) : null}
          <div className="mt-3 flex gap-2">
            <JButton
              className="flex-1"
              disabled={!draft || (locked && (look.theme !== saved.theme || own))}
              onClick={() => {
                void j.actions.prefs({ look });
                setDraft(null);
              }}
            >
              Apply
            </JButton>
            <Button variant="secondary" disabled={!draft} onClick={() => setDraft(null)}>
              Undo
            </Button>
          </div>
        </Card>
      </aside>
    </div>
  );
}
function Order({
  list,
  hidden,
  onOrder,
  onHide,
  name,
}: {
  list: string[];
  hidden: string[];
  onOrder?: (l: string[]) => void;
  onHide: (l: string[]) => void;
  name: (id: string) => string;
}) {
  const move = (i: number, by: number) => {
    const l = [...list];
    [l[i], l[i + by]] = [l[i + by]!, l[i]!];
    onOrder!(l);
  };
  return (
    <ul className="flex flex-col gap-1">
      {list.map((id, i) => {
        const off = hidden.includes(id);
        return (
          <li
            key={id}
            className="flex items-center gap-1 rounded-lg border border-border px-3 py-1"
          >
            <span
              className={cn(
                'flex-1 text-label font-normal',
                off ? 'text-text-subtle' : 'text-text',
              )}
            >
              {name(id)}
            </span>
            {onOrder ? (
              <>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Move ${name(id)} up`}
                  disabled={!i}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Move ${name(id)} down`}
                  disabled={i === list.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown />
                </Button>
              </>
            ) : null}
            <Button
              size="icon-sm"
              variant="ghost"
              aria-pressed={!off}
              aria-label={off ? `Show ${name(id)}` : `Hide ${name(id)}`}
              onClick={() => onHide(flip(hidden, id))}
            >
              {off ? <EyeOff /> : <Eye />}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
function Layout({ j, allowed }: { j: Journey; allowed: (id: JourneySection) => boolean }) {
  const p = j.s.prefs;
  const [cats, setCats] = React.useState(false);
  const all = JOURNEY_CARDS.map((c) => c.id as string);
  const cards = [
    ...p.cards.filter((id) => all.includes(id)),
    ...all.filter((id) => !p.cards.includes(id)),
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Dashboard cards" hint="Put them in your order, hide what you don’t need.">
        <Order
          list={cards}
          hidden={p.hiddenCards}
          onOrder={(l) => void j.actions.prefs({ cards: l })}
          onHide={(l) => void j.actions.prefs({ hiddenCards: l })}
          name={(id) => JOURNEY_CARDS.find((c) => c.id === id)!.name}
        />
      </Card>
      <div className="flex flex-col gap-4">
        <Card title="Menu" hint="Hidden sections keep everything in them.">
          <Order
            list={JOURNEY_SECTIONS.filter(
              (x) => x.id !== 'overview' && x.id !== 'settings' && allowed(x.id),
            ).map((x) => x.id)}
            hidden={p.hiddenSections}
            onHide={(l) => void j.actions.prefs({ hiddenSections: l })}
            name={(id) => JOURNEY_SECTIONS.find((c) => c.id === id)!.name}
          />
        </Card>
        <Card title="Card on MySpace" hint="What the My Journey card on your MySpace page shows.">
          <Chips
            label="Card on MySpace"
            value={p.widgets}
            onChange={(w) => void j.actions.prefs({ widgets: flip(p.widgets, w) })}
            options={JOURNEY_WIDGETS.map((id) => ({
              id,
              name: {
                habits: 'Today’s habits',
                goals: 'Active goals',
                streak: 'Streak',
                progress: 'Weekly progress',
              }[id],
            }))}
          />
        </Card>
        <Card title="Categories">
          <Button variant="secondary" onClick={() => setCats(true)}>
            Change categories
          </Button>
        </Card>
      </div>
      {cats ? <Categories j={j} onClose={() => setCats(false)} /> : null}
    </div>
  );
}
function Days({ j }: { j: Journey }) {
  const p = j.s.prefs;
  const set = j.actions.prefs;
  const pom = p.pomodoro;
  const [t, setT] = React.useState(pom);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Days">
        <div className="flex flex-col gap-4">
          <Group label="The week starts on">
            <Chips
              label="The week starts on"
              value={p.weekStart}
              onChange={(weekStart) => void set({ weekStart })}
              options={[
                { id: 1, name: 'Monday' },
                { id: 0, name: 'Sunday' },
                { id: 6, name: 'Saturday' },
              ]}
            />
          </Group>
          <Group
            label="Rest days for every habit"
            hint="A rest day never breaks a streak and is left out of your score."
          >
            <Chips
              label="Rest days"
              value={p.restDays}
              onChange={(d) =>
                (p.restDays.includes(d) || p.restDays.length < 6) &&
                void set({ restDays: flip(p.restDays, d) })
              }
              options={weekdaysFrom(p.weekStart)}
            />
          </Group>
          <Toggle
            label="Streak protection"
            hint={`Lets you protect a missed day yourself, up to ${j.s.protection.perMonth} a month. Protected days are always marked as such.`}
            on={p.protection}
            set={(protection) => void set({ protection })}
          />
          <Toggle
            label="Use the time zone of my device"
            hint={p.timeZone ?? DEVICE_ZONE}
            on={p.timeZone === null}
            set={(on) => void set({ timeZone: on ? null : DEVICE_ZONE })}
          />
          {p.timeZone !== null ? (
            <TimeZoneSelect value={p.timeZone} onChange={(timeZone) => void set({ timeZone })} />
          ) : null}
        </div>
      </Card>
      <div className="flex flex-col gap-4">
        <Card title="Units" hint="Offered first when you make a habit.">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Distance">
              <Select
                value={p.units.distance}
                onChange={(distance) => void set({ units: { distance } })}
                options={[
                  { id: 'km', name: 'km' },
                  { id: 'mi', name: 'miles' },
                ]}
              />
            </Field>
            <Field label="Weight">
              <Select
                value={p.units.weight}
                onChange={(weight) => void set({ units: { weight } })}
                options={[
                  { id: 'kg', name: 'kg' },
                  { id: 'lb', name: 'lb' },
                ]}
              />
            </Field>
            <Field label="Drinks">
              <Select
                value={p.units.volume}
                onChange={(volume) => void set({ units: { volume } })}
                options={[
                  { id: 'l', name: 'litres' },
                  { id: 'fl oz', name: 'fl oz' },
                ]}
              />
            </Field>
          </div>
        </Card>
        <Card title="Pomodoro timer">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void set({ pomodoro: t });
            }}
          >
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  ['focus', 'Focus', 240],
                  ['short', 'Break', 60],
                  ['long', 'Long break', 120],
                  ['rounds', 'Rounds', 12],
                ] as const
              ).map(([id, name, max]) => (
                <Field key={id} label={name}>
                  <Num
                    value={t[id]}
                    min={1}
                    max={max}
                    step={1}
                    onChange={(v) =>
                      setT({ ...t, [id]: Math.min(max, Math.max(1, Math.round(v ?? 1))) })
                    }
                  />
                </Field>
              ))}
            </div>
            <div className="mt-3">
              <Toggle
                label="Soft sound at the end"
                on={t.sound}
                set={(sound) => setT({ ...t, sound })}
              />
            </div>
            <JButton
              type="submit"
              size="sm"
              className="mt-3"
              disabled={JSON.stringify(t) === JSON.stringify(pom)}
            >
              Save
            </JButton>
          </form>
        </Card>
      </div>
    </div>
  );
}
const NOTIFY = [
  ['habits', 'Habit reminders', 'At the times you set for each habit'],
  ['goals', 'Goals', 'Before a target date or a step is due'],
  ['milestones', 'Milestones', 'Before and on the day'],
  ['weekly', 'Weekly review', 'On the last day of your week'],
  ['monthly', 'Monthly review', 'On the last day of the month'],
  ['streaks', 'Streak in danger', 'In the evening, only when a streak would end'],
  ['achievements', 'Achievements', 'New badges and levels'],
  ['social', 'People', 'Invitations, cheers and things shared with you'],
] as const;
function Reminders({ j }: { j: Journey }) {
  const p = j.s.prefs;
  const set = j.actions.prefs;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card
        title="What to tell me"
        hint="They follow your SampConnect notification settings: sound, pop-ups, phone and quiet hours."
      >
        <div className="flex flex-col gap-3">
          {NOTIFY.map(([id, name, hint]) => (
            <Toggle
              key={id}
              label={name}
              hint={hint}
              on={p.notify[id]}
              set={(on) => void set({ notify: { [id]: on } })}
            />
          ))}
        </div>
      </Card>
      <div className="flex flex-col gap-4">
        <Card title="When">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Goals and reviews">
              <Select
                value={p.morningHour}
                onChange={(morningHour) => void set({ morningHour })}
                options={HOURS}
              />
            </Field>
            <Field label="Evening streak check">
              <Select
                value={p.eveningHour}
                onChange={(eveningHour) => void set({ eveningHour })}
                options={HOURS}
              />
            </Field>
          </div>
        </Card>
        <Card title="Also by email">
          <div className="flex flex-col gap-3">
            <Toggle
              label="Goal and milestone dates"
              on={p.email.goals}
              set={(goals) => void set({ email: { goals } })}
            />
            <Toggle
              label="Weekly and monthly reviews"
              on={p.email.reviews}
              set={(reviews) => void set({ email: { reviews } })}
            />
          </div>
        </Card>
      </div>
    </div>
  );
}
function Weights({ j }: { j: Journey }) {
  const [w, setW] = React.useState(j.s.prefs.score);
  const all = Object.values(w).reduce((a, b) => a + b, 0);
  return (
    <Card
      title="What counts in your growth score"
      hint="Give more weight to what matters to you. Set a part to 0 to leave it out."
    >
      <div className="flex max-w-2xl flex-col gap-4">
        {SCORE_PARTS.map((x) => (
          <label key={x.id} className="block">
            <span className="flex justify-between text-label text-text">
              {x.name}
              <span className="tabular-nums text-text-muted">
                {all ? Math.round((w[x.id] / all) * 100) : 0}%
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={w[x.id]}
              onChange={(e) => setW({ ...w, [x.id]: Number(e.target.value) })}
              className="w-full accent-[var(--jy-p)]"
            />
            <span className="block text-meta text-text-muted">{x.how}</span>
          </label>
        ))}
        <JButton
          className="self-start"
          disabled={!all || JSON.stringify(w) === JSON.stringify(j.s.prefs.score)}
          onClick={() => void j.actions.prefs({ score: w })}
        >
          Save
        </JButton>
      </div>
    </Card>
  );
}
function Data({ j }: { j: Journey }) {
  const files = useJourneyFiles();
  const { toast } = useToast();
  const [sure, setSure] = React.useState(false);
  const [word, setWord] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const mb = j.s.storageUsed / 1024 / 1024;
  const run = async (p: Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await p;
      if (ok) toast({ title: ok, tone: 'success' });
      return true;
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Space for pictures and files">
        <Bar value={(mb / j.s.limits.storageMb) * 100} label="Space used" />
        <p className="mt-2 text-meta text-text-muted">
          {mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB of {j.s.limits.storageMb} MB
        </p>
      </Card>
      <Card title="Who can see it">
        <p className="text-label font-normal text-text-muted">
          Only you. Workspace owners, admins and the SampConnect Console can’t open your habits,
          goals, journal, boards or files. People see only what you share with them, until you stop.
        </p>
      </Card>
      <Card title="Take my data with me">
        <p className="mb-3 text-label font-normal text-text-muted">
          Everything you wrote in My Journey in one JSON file.
        </p>
        <Button
          variant="secondary"
          loading={busy}
          disabled={!j.online}
          onClick={() => void run(files.save('data', 'my-journey.json'))}
        >
          <Download /> Download
        </Button>
      </Card>
      <Card title="Delete everything">
        <p className="mb-3 text-label font-normal text-text-muted">
          Habits, goals, journal, boards, files, badges and what you shared. This can’t be undone.
        </p>
        <Button variant="danger" disabled={!j.online} onClick={() => setSure(true)}>
          <Trash2 /> Delete my journey
        </Button>
      </Card>
      {sure ? (
        <JDialog
          title="Delete everything in My Journey?"
          description="Download your data first if you may want it later."
          onClose={() => setSure(false)}
        >
          <Field label="Type DELETE to confirm">
            <Input
              autoFocus
              value={word}
              onChange={(e) => setWord(e.target.value)}
              className={fieldClass}
            />
          </Field>
          <Button
            variant="danger"
            className="mt-4"
            loading={busy}
            disabled={word !== 'DELETE'}
            onClick={async () => {
              if (
                await run(
                  j.request('POST', '/data/delete', { confirm: 'DELETE' }),
                  'Everything is deleted',
                )
              ) {
                setSure(false);
                void j.reload();
              }
            }}
          >
            Delete for good
          </Button>
        </JDialog>
      ) : null}
    </div>
  );
}
