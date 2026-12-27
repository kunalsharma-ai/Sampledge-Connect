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
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFeatureShown } from '../../lib/features';
import { DEVICE_ZONE } from '../../state/useCalendy';
import { useJourneyFiles, type Journey } from '../../state/useJourney';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PressableScale } from '../../ui/PressableScale';
import { SwitchRow } from '../Calendy';
import { Slider } from '../Slider';
import { Text } from '../Text';
import { TimeZoneSheet } from '../TimeZoneSheet';
import { Categories } from './goals';
import {
  Bar,
  Card,
  Choose,
  ColorPick,
  Field,
  Flame,
  Hero,
  Input,
  Line,
  LookProvider,
  Num,
  Page,
  Problem,
  Ring,
  SaveRow,
  Sheet,
  Sky,
  Small,
  Tabs,
  flip,
  useCardStyle,
  useLook,
  useRun,
  weekdaysFrom,
} from './kit';

type Look = JourneyPrefs['look'];
const PARTS = [
  { id: 'look', name: 'Look' },
  { id: 'layout', name: 'Layout' },
  { id: 'days', name: 'Days and units' },
  { id: 'reminders', name: 'Reminders' },
  { id: 'score', name: 'Growth score' },
  { id: 'data', name: 'My data' },
] as const;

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
  const [part, setPart] = useState<(typeof PARTS)[number]['id']>('look');
  return (
    <Page title="Settings" text="Make My Journey yours. It follows you to every device.">
      <Tabs value={part} onChange={setPart} tabs={PARTS} />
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

const COLOURS = [
  { id: 'primary', name: 'Main' },
  { id: 'secondary', name: 'Second' },
  { id: 'accent', name: 'Accent' },
] as const;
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
  const c = useTheme().theme.colors;
  const saved = j.s.prefs.look;
  const plus = useFeatureShown('journey.themes');
  const [which, setWhich] = useState<(typeof COLOURS)[number]['id']>('primary');
  const look = draft ?? saved;
  const set = (p: Partial<Look>) => setDraft({ ...look, ...p });
  const t = journeyTheme(look.theme);
  const own = !!(look.primary || look.secondary || look.accent);
  const locked = !plus && (t.premium || own);
  const apply = (
    <Card title="Preview">
      <LookProvider look={look}>
        <Preview />
      </LookProvider>
      {locked ? (
        <Text variant="meta" tone="muted">
          Premium themes and own colours aren’t in your plan. You can look at them, but not keep
          them.
        </Text>
      ) : null}
      <Line>
        <Small
          fill
          title="Apply"
          disabled={!draft || (locked && (look.theme !== saved.theme || own))}
          onPress={() => {
            void j.actions.prefs({ look });
            setDraft(null);
          }}
        />
        <Small title="Undo" disabled={!draft} onPress={() => setDraft(null)} />
      </Line>
    </Card>
  );
  return (
    <>
      {apply}
      <Card title="Theme" hint="Tap one to try it. Nothing is saved until you press Apply.">
        <View style={styles.grid}>
          {JOURNEY_THEMES.map((x) => {
            const on = look.theme === x.id;
            return (
              <PressableScale
                key={x.id}
                onPress={() => set({ theme: x.id, primary: null, secondary: null, accent: null })}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${x.name}${x.premium ? ', premium' : ''}`}
                style={[
                  styles.theme,
                  { borderColor: on ? c.accent : c.border, borderWidth: on ? 2 : 1 },
                ]}
              >
                <LinearGradient
                  colors={[x.sky[0], x.primary, x.sky[1]]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={{ height: 48 }}
                />
                <View style={{ padding: space.sm }}>
                  <Text variant="label" numberOfLines={1}>
                    {x.name}
                  </Text>
                  <Text variant="meta" tone="muted">
                    {x.premium ? (plus ? 'Premium' : '🔒 Premium') : 'Included'}
                  </Text>
                </View>
              </PressableScale>
            );
          })}
        </View>
      </Card>
      <Card title="My colours">
        <Tabs value={which} onChange={setWhich} tabs={COLOURS} />
        <ColorPick value={look[which] ?? t[which]} onChange={(v) => set({ [which]: v })} />
        {look[which] ? (
          <Small title="Use the theme’s colour" onPress={() => set({ [which]: null })} />
        ) : null}
      </Card>
      <Card>
        <Field label="Cards">
          <Choose
            label="Cards"
            value={look.cards}
            onChange={(cards) => set({ cards })}
            options={[
              { id: 'glass', name: 'Glass' },
              { id: 'solid', name: 'Solid' },
              { id: 'soft', name: 'Soft colour' },
            ]}
          />
        </Field>
        <Field label="Background">
          <Choose
            label="Background"
            value={look.background}
            onChange={(background) => set({ background })}
            options={[
              { id: 'gradient', name: 'Flowing light' },
              { id: 'soft', name: 'Soft' },
              { id: 'plain', name: 'Plain' },
            ]}
          />
        </Field>
        <Field label="Light or dark">
          <Choose
            label="Light or dark"
            value={look.mode}
            onChange={(mode) => set({ mode })}
            options={[
              { id: 'app', name: 'Like SampConnect' },
              { id: 'light', name: 'Light' },
              { id: 'dark', name: 'Dark' },
            ]}
          />
        </Field>
      </Card>
    </>
  );
}
function Preview() {
  const c = useTheme().theme.colors;
  const box = useCardStyle();
  const l = useLook();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ borderRadius: radius.lg, overflow: 'hidden', backgroundColor: c.background }}
    >
      <Sky />
      <View style={{ padding: space.md, gap: space.sm }}>
        <Hero>
          <Text variant="label" style={{ color: '#FFFFFF' }}>
            Good morning!
          </Text>
          <Bar value={64} color="#fde68a" label="" />
        </Hero>
        <Line>
          <View style={[box, styles.half]}>
            <Ring value={72} size={56} width={6} to={l.s} label="">
              <Text variant="meta">72%</Text>
            </Ring>
          </View>
          <View style={[box, styles.half]}>
            <Flame size={44} />
          </View>
        </Line>
      </View>
    </View>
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
    <>
      {list.map((id, i) => {
        const off = hidden.includes(id);
        return (
          <Line key={id}>
            <Text variant="label" tone={off ? 'subtle' : 'default'} style={{ flex: 1 }}>
              {name(id)}
            </Text>
            {onOrder ? (
              <>
                <Small
                  icon="arrow-up"
                  label={`Move ${name(id)} up`}
                  disabled={!i}
                  onPress={() => move(i, -1)}
                />
                <Small
                  icon="arrow-down"
                  label={`Move ${name(id)} down`}
                  disabled={i === list.length - 1}
                  onPress={() => move(i, 1)}
                />
              </>
            ) : null}
            <Small
              icon={off ? 'eye-off-outline' : 'eye-outline'}
              label={off ? `Show ${name(id)}` : `Hide ${name(id)}`}
              onPress={() => onHide(flip(hidden, id))}
            />
          </Line>
        );
      })}
    </>
  );
}
const WIDGET_NAMES = {
  habits: 'Today’s habits',
  goals: 'Active goals',
  streak: 'Streak',
  progress: 'Weekly progress',
};
function Layout({ j, allowed }: { j: Journey; allowed: (id: JourneySection) => boolean }) {
  const p = j.s.prefs;
  const [cats, setCats] = useState(false);
  const all = JOURNEY_CARDS.map((c) => c.id as string);
  return (
    <>
      <Card title="Dashboard cards" hint="Put them in your order, hide what you don’t need.">
        <Order
          list={[
            ...p.cards.filter((id) => all.includes(id)),
            ...all.filter((id) => !p.cards.includes(id)),
          ]}
          hidden={p.hiddenCards}
          onOrder={(l) => void j.actions.prefs({ cards: l })}
          onHide={(l) => void j.actions.prefs({ hiddenCards: l })}
          name={(id) => JOURNEY_CARDS.find((c) => c.id === id)!.name}
        />
      </Card>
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
        <Choose
          label="Card on MySpace"
          value={p.widgets}
          onChange={(w) => void j.actions.prefs({ widgets: flip(p.widgets, w) })}
          options={JOURNEY_WIDGETS.map((id) => ({ id, name: WIDGET_NAMES[id] }))}
        />
      </Card>
      <Card title="Categories">
        <Small title="Change categories" onPress={() => setCats(true)} />
      </Card>
      {cats ? <Categories j={j} onClose={() => setCats(false)} /> : null}
    </>
  );
}
const TIMER = [
  ['focus', 'Focus', 240],
  ['short', 'Break', 60],
  ['long', 'Long break', 120],
  ['rounds', 'Rounds', 12],
] as const;
function Days({ j }: { j: Journey }) {
  const p = j.s.prefs;
  const set = j.actions.prefs;
  const [t, setT] = useState(p.pomodoro);
  const [zones, setZones] = useState(false);
  return (
    <>
      <Card title="Days">
        <Field label="The week starts on">
          <Choose
            label="The week starts on"
            value={p.weekStart}
            onChange={(weekStart) => void set({ weekStart })}
            options={[
              { id: 1, name: 'Monday' },
              { id: 0, name: 'Sunday' },
              { id: 6, name: 'Saturday' },
            ]}
          />
        </Field>
        <Field
          label="Rest days for every habit"
          hint="A rest day never breaks a streak and is left out of your score."
        >
          <Choose
            label="Rest days"
            value={p.restDays}
            onChange={(d) =>
              (p.restDays.includes(d) || p.restDays.length < 6) &&
              void set({ restDays: flip(p.restDays, d) })
            }
            options={weekdaysFrom(p.weekStart)}
          />
        </Field>
        <SwitchRow
          title="Streak protection"
          hint={`Lets you protect a missed day yourself, up to ${j.s.protection.perMonth} a month. Protected days are always marked as such.`}
          value={p.protection}
          onChange={(protection) => void set({ protection })}
        />
        <SwitchRow
          title="Use the time zone of my device"
          hint={p.timeZone ?? DEVICE_ZONE}
          value={p.timeZone === null}
          onChange={(on) => void set({ timeZone: on ? null : DEVICE_ZONE })}
        />
        {p.timeZone !== null ? (
          <>
            <Small title="Choose a time zone" onPress={() => setZones(true)} />
            <TimeZoneSheet
              visible={zones}
              value={p.timeZone}
              onPick={(timeZone) => {
                void set({ timeZone });
                setZones(false);
              }}
              onClose={() => setZones(false)}
            />
          </>
        ) : null}
      </Card>
      <Card title="Units" hint="Offered first when you make a habit.">
        <Field label="Distance">
          <Choose
            label="Distance"
            value={p.units.distance}
            onChange={(distance) => void set({ units: { distance } })}
            options={[
              { id: 'km', name: 'km' },
              { id: 'mi', name: 'miles' },
            ]}
          />
        </Field>
        <Field label="Weight">
          <Choose
            label="Weight"
            value={p.units.weight}
            onChange={(weight) => void set({ units: { weight } })}
            options={[
              { id: 'kg', name: 'kg' },
              { id: 'lb', name: 'lb' },
            ]}
          />
        </Field>
        <Field label="Drinks">
          <Choose
            label="Drinks"
            value={p.units.volume}
            onChange={(volume) => void set({ units: { volume } })}
            options={[
              { id: 'l', name: 'litres' },
              { id: 'fl oz', name: 'fl oz' },
            ]}
          />
        </Field>
      </Card>
      <Card title="Pomodoro timer">
        <View style={styles.grid}>
          {TIMER.map(([id, name, max]) => (
            <View key={id} style={{ flexBasis: '45%', flexGrow: 1 }}>
              <Field label={name}>
                <Num
                  label={name}
                  value={t[id]}
                  onChange={(v) =>
                    setT({ ...t, [id]: Math.min(max, Math.max(1, Math.round(v ?? 1))) })
                  }
                />
              </Field>
            </View>
          ))}
        </View>
        <SwitchRow
          title="Soft sound at the end"
          value={t.sound}
          onChange={(sound) => setT({ ...t, sound })}
        />
        <SaveRow
          title="Save"
          disabled={JSON.stringify(t) === JSON.stringify(p.pomodoro)}
          onSave={() => void set({ pomodoro: t })}
        />
      </Card>
    </>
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
const hour = (h: number) =>
  new Date(2024, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
function Hour({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (h: number) => void;
}) {
  return (
    <Line>
      <Text variant="label" style={{ flex: 1 }}>
        {label}
      </Text>
      <Small
        icon="remove"
        label={`Earlier: ${label}`}
        onPress={() => onChange((value + 23) % 24)}
      />
      <Text variant="label" style={{ minWidth: 74, textAlign: 'center' }}>
        {hour(value)}
      </Text>
      <Small icon="add" label={`Later: ${label}`} onPress={() => onChange((value + 1) % 24)} />
    </Line>
  );
}
function Reminders({ j }: { j: Journey }) {
  const p = j.s.prefs;
  const set = j.actions.prefs;
  return (
    <>
      <Card
        title="What to tell me"
        hint="They follow your SampConnect notification settings: sound, pop-ups, phone and quiet hours."
      >
        {NOTIFY.map(([id, name, hint]) => (
          <SwitchRow
            key={id}
            title={name}
            hint={hint}
            value={p.notify[id]}
            onChange={(on) => void set({ notify: { [id]: on } })}
          />
        ))}
      </Card>
      <Card title="When">
        <Hour
          label="Goals and reviews"
          value={p.morningHour}
          onChange={(morningHour) => void set({ morningHour })}
        />
        <Hour
          label="Evening streak check"
          value={p.eveningHour}
          onChange={(eveningHour) => void set({ eveningHour })}
        />
      </Card>
      <Card title="Also by email">
        <SwitchRow
          title="Goal and milestone dates"
          value={p.email.goals}
          onChange={(goals) => void set({ email: { goals } })}
        />
        <SwitchRow
          title="Weekly and monthly reviews"
          value={p.email.reviews}
          onChange={(reviews) => void set({ email: { reviews } })}
        />
      </Card>
    </>
  );
}
function Weights({ j }: { j: Journey }) {
  const [w, setW] = useState(j.s.prefs.score);
  const all = Object.values(w).reduce((a, b) => a + b, 0);
  return (
    <Card
      title="What counts in your growth score"
      hint="Give more weight to what matters to you. Set a part to 0 to leave it out."
    >
      {SCORE_PARTS.map((x) => {
        const share = all ? Math.round((w[x.id] / all) * 100) : 0;
        return (
          <View key={x.id}>
            <Line>
              <Text variant="label" style={{ flex: 1 }}>
                {x.name}
              </Text>
              <Text variant="meta" tone="muted">
                {share}%
              </Text>
            </Line>
            <Slider
              value={w[x.id]}
              min={0}
              max={100}
              step={5}
              label={x.name}
              valueText={`${share}%`}
              onChange={(v) => setW({ ...w, [x.id]: v })}
            />
            <Text variant="meta" tone="muted">
              {x.how}
            </Text>
          </View>
        );
      })}
      <SaveRow
        title="Save"
        disabled={!all || JSON.stringify(w) === JSON.stringify(j.s.prefs.score)}
        onSave={() => void j.actions.prefs({ score: w })}
      />
    </Card>
  );
}
function Data({ j }: { j: Journey }) {
  const files = useJourneyFiles();
  const { run, busy, problem } = useRun();
  const [sure, setSure] = useState(false);
  const [word, setWord] = useState('');
  const mb = j.s.storageUsed / 1024 / 1024;
  return (
    <>
      <Card title="Space for pictures and files">
        <Bar value={(mb / j.s.limits.storageMb) * 100} label="Space used" />
        <Text variant="meta" tone="muted">
          {mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB of {j.s.limits.storageMb} MB
        </Text>
      </Card>
      <Card title="Who can see it">
        <Text variant="label" tone="muted">
          Only you. Workspace owners, admins and the SampConnect Console can’t open your habits,
          goals, journal, boards or files. People see only what you share with them, until you stop.
        </Text>
      </Card>
      <Card title="Take my data with me">
        <Text variant="label" tone="muted">
          Everything you wrote in My Journey in one JSON file.
        </Text>
        <Small
          title="Save or send"
          icon="download-outline"
          busy={busy}
          disabled={!j.online}
          onPress={() => void run(files.save('data', 'my-journey.json', 'application/json'))}
        />
      </Card>
      <Card title="Delete everything">
        <Text variant="label" tone="muted">
          Habits, goals, journal, boards, files, badges and what you shared. This can’t be undone.
        </Text>
        <Small
          title="Delete my journey"
          icon="trash-outline"
          tone="danger"
          disabled={!j.online}
          onPress={() => setSure(true)}
        />
      </Card>
      {sure ? (
        <Sheet
          title="Delete everything in My Journey?"
          text="Download your data first if you may want it later."
          onClose={() => setSure(false)}
        >
          <Field label="Type DELETE to confirm">
            <Input
              label="Type DELETE to confirm"
              autoCapitalize="characters"
              autoCorrect={false}
              value={word}
              onChangeText={setWord}
            />
          </Field>
          <Problem text={problem} />
          <Small
            title="Delete for good"
            icon="trash-outline"
            tone="danger"
            busy={busy}
            disabled={word !== 'DELETE'}
            onPress={() =>
              void run(
                j.request('POST', '/data/delete', { confirm: 'DELETE' }),
                'Everything is deleted',
              ).then((ok) => {
                if (!ok) return;
                setSure(false);
                void j.reload();
              })
            }
          />
        </Sheet>
      ) : null}
    </>
  );
}
const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  theme: { flexBasis: '30%', flexGrow: 1, borderRadius: radius.md, overflow: 'hidden' },
  half: { flex: 1, height: 84, alignItems: 'center', justifyContent: 'center' },
});
