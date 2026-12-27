import {
  JOURNAL_PROMPTS,
  JOURNEY_MOODS,
  JournalSchema,
  dayDiff,
  journalIsEmpty,
  weekStartOf,
  type JournalEntry,
  type JournalFields,
} from '@sampledge/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useJourneyData, type Journey } from '../../state/useJourney';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';
import { MonthNav } from './habits';
import {
  AddFile,
  Card,
  Field,
  Input,
  Line,
  Page,
  Picture,
  Small,
  Tabs,
  Waiting,
  longDay,
  useSay,
  weekdaysFrom,
} from './kit';
import { DayNav } from './planner';

const BLANK = JournalSchema.parse({});
const fieldsOf = ({ date: _d, updatedAt: _u, ...f }: JournalEntry): JournalFields => f;
const moodOf = (id: string | null) => JOURNEY_MOODS.find((m) => m.id === id);
/** The first prompts are always open; the others open when wanted. */
const FIRST = ['achieved', 'wentWell', 'improve', 'highlight'];

export function JournalPage({ j }: { j: Journey }) {
  const { s } = j;
  const c = useTheme().theme.colors;
  const [tab, setTab] = useState<'write' | 'month' | 'history'>('write');
  const [date, setDate] = useState(s.today);
  const month = date.slice(0, 7);
  const got = useJourneyData<{ items: JournalEntry[] }>(j, `/journal?month=${month}`);
  const byDay = new Map((got.fresh ? got.data?.items : undefined)?.map((e) => [e.date, e]));
  const last = (d: string) => (d > s.today ? s.today : d);
  const open = (d: string) => {
    setDate(d);
    setTab('write');
  };
  const first = `${month}-01`;
  const lead = dayDiff(weekStartOf(first, s.prefs.weekStart), first);
  const count = new Date(
    Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0),
  ).getUTCDate();
  return (
    <Page
      title="My Journal"
      text="Private. Nobody else can read it, not even your workspace’s admins."
    >
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'write', name: 'Write' },
          { id: 'month', name: 'Month' },
          { id: 'history', name: 'Look back' },
        ]}
      />
      {tab === 'history' ? (
        <LookBack j={j} onOpen={open} />
      ) : tab === 'month' ? (
        <Card>
          <MonthNav month={month} onChange={(m) => setDate(last(`${m}-01`))} />
          <View style={styles.week}>
            {weekdaysFrom(s.prefs.weekStart).map((d) => (
              <Text key={d.id} variant="meta" tone="subtle" style={styles.weekday}>
                {d.name.slice(0, 2)}
              </Text>
            ))}
            {Array.from({ length: lead }, (_, i) => (
              <View key={`l${i}`} style={styles.day} />
            ))}
            {Array.from({ length: count }, (_, i) => {
              const d = `${month}-${String(i + 1).padStart(2, '0')}`;
              const e = byDay.get(d);
              const mood = moodOf(e?.mood ?? null);
              return (
                <Pressable
                  key={d}
                  disabled={d > s.today}
                  onPress={() => open(d)}
                  accessibilityRole="button"
                  accessibilityLabel={`${longDay(d)}${e ? `, written${mood ? `, ${mood.name}` : ''}` : ''}`}
                  style={[styles.day, { opacity: d > s.today ? 0.35 : 1 }]}
                >
                  <View
                    style={[
                      styles.dayIn,
                      { backgroundColor: e ? alpha(c.accent, 0.18) : c.surfaceSunken },
                      d === date && { borderWidth: 2, borderColor: c.accent },
                    ]}
                  >
                    <Text variant="label">{mood?.emoji ?? i + 1}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </Card>
      ) : (
        <>
          <DayNav
            date={date}
            today={s.today}
            weekStart={s.prefs.weekStart}
            onChange={(d) => setDate(last(d))}
          />
          {got.fresh && got.data ? (
            <Editor key={date} j={j} date={date} had={byDay.get(date)} />
          ) : (
            <Waiting error={got.error} retry={() => void got.reload()} />
          )}
        </>
      )}
    </Page>
  );
}
function Editor({ j, date, had }: { j: Journey; date: string; had: JournalEntry | undefined }) {
  const c = useTheme().theme.colors;
  const [v, setV] = useState<JournalFields>(had ? fieldsOf(had) : BLANK);
  const [saved, setSaved] = useState(true);
  const [more, setMore] = useState(() =>
    JOURNAL_PROMPTS.some((p) => !FIRST.includes(p.id) && v[p.id]),
  );
  const latest = useRef(v);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const save = useCallback(() => {
    clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    void j.actions.journal(date, latest.current).then(() => setSaved(true));
  }, [date, j.actions]);
  // Saved a moment after the last key, and when the page is left.
  useEffect(() => save, [save]);
  useEffect(() => {
    // Changed on another device while nothing is being typed here.
    if (had && !dirty.current) {
      latest.current = fieldsOf(had);
      setV(latest.current);
    }
  }, [had]);
  const put = (p: Partial<JournalFields>) => {
    latest.current = { ...latest.current, ...p };
    dirty.current = true;
    setV(latest.current);
    setSaved(false);
    clearTimeout(timer.current);
    timer.current = setTimeout(save, 1200);
  };
  const thanks = [
    ...v.gratitude,
    ...(v.gratitude.length < 5 && v.gratitude.every((x) => x.trim()) ? [''] : []),
  ];
  const ask = (p: (typeof JOURNAL_PROMPTS)[number]) => (
    <Field key={p.id} label={p.name}>
      <Input
        label={p.name}
        multiline
        maxLength={5000}
        value={v[p.id]}
        onChangeText={(t) => put({ [p.id]: t })}
      />
    </Field>
  );
  return (
    <Card
      title={longDay(date)}
      testID="journal"
      action={
        <Text variant="meta" tone="muted" accessibilityLiveRegion="polite">
          {journalIsEmpty(v) ? 'Empty page' : saved ? 'Saved' : 'Saving…'}
        </Text>
      }
    >
      <Field label="How was the day?">
        <Line>
          {JOURNEY_MOODS.map((m) => {
            const on = v.mood === m.id;
            return (
              <Pressable
                key={m.id}
                onPress={() => put({ mood: on ? null : m.id })}
                accessibilityRole="button"
                accessibilityLabel={m.name}
                accessibilityState={{ selected: on }}
                style={[
                  styles.mood,
                  {
                    borderColor: on ? c.accent : c.border,
                    backgroundColor: on ? alpha(c.accent, 0.16) : 'transparent',
                  },
                ]}
              >
                <Text style={{ fontSize: 24, lineHeight: 32 }}>{m.emoji}</Text>
              </Pressable>
            );
          })}
        </Line>
      </Field>
      <Field label="Energy">
        <Line>
          {[1, 2, 3, 4, 5].map((n) => (
            <Pressable
              key={n}
              onPress={() => put({ energy: v.energy === n ? null : n })}
              accessibilityRole="button"
              accessibilityLabel={`Energy ${n} of 5`}
              accessibilityState={{ selected: v.energy === n }}
              style={{ padding: 6, opacity: (v.energy ?? 0) >= n ? 1 : 0.25 }}
            >
              <Text style={{ fontSize: 24, lineHeight: 32 }}>⚡</Text>
            </Pressable>
          ))}
        </Line>
      </Field>
      {JOURNAL_PROMPTS.filter((p) => FIRST.includes(p.id)).map(ask)}
      <Field label="I’m grateful for">
        {thanks.map((x, i) => (
          <Input
            key={i}
            label={`Grateful for ${i + 1}`}
            placeholder={i ? 'And one more' : 'Something small counts too'}
            maxLength={300}
            value={x}
            onChangeText={(t) =>
              put({
                gratitude: thanks
                  .map((y, k) => (k === i ? t : y))
                  .filter((y, k, l) => y || k < l.length - 1),
              })
            }
          />
        ))}
      </Field>
      <Small
        title={more ? 'Fewer questions' : 'More questions'}
        icon={more ? 'chevron-up' : 'chevron-down'}
        onPress={() => setMore(!more)}
      />
      {more ? JOURNAL_PROMPTS.filter((p) => !FIRST.includes(p.id)).map(ask) : null}
      <Line wrap>
        {v.photoIds.map((id) => (
          <View key={id}>
            <Picture
              fileId={id}
              alt="Journal photo"
              style={{ width: 92, height: 92, borderRadius: radius.md }}
            />
            <Small
              icon="close"
              label="Remove photo"
              onPress={() => put({ photoIds: v.photoIds.filter((x) => x !== id) })}
            />
          </View>
        ))}
      </Line>
      {v.photoIds.length < 6 ? (
        <AddFile
          title="Add a photo"
          onDone={(f) => put({ photoIds: [...latest.current.photoIds, f.fileId] })}
        />
      ) : null}
    </Card>
  );
}
type Pages = { items: JournalEntry[]; more: boolean };
function LookBack({ j, onOpen }: { j: Journey; onOpen: (d: string) => void }) {
  const say = useSay();
  const [q, setQ] = useState('');
  const [find, setFind] = useState('');
  const [older, setOlder] = useState<(Pages & { of: string }) | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setFind(q.trim()), 350);
    return () => clearTimeout(t);
  }, [q]);
  const path = `/journal${find ? `?q=${encodeURIComponent(find)}` : ''}`;
  const got = useJourneyData<Pages>(j, path);
  const extra = older?.of === path ? older : null;
  const items = [...(got.data?.items ?? []), ...(extra?.items ?? [])];
  const more = extra ? extra.more : got.data?.more;
  return (
    <>
      <Input
        label="Search the journal"
        placeholder="Search your pages"
        value={q}
        onChangeText={setQ}
      />
      {!got.data ? (
        <Waiting error={got.error} retry={() => void got.reload()} />
      ) : (
        <>
          {items.map((e) => (
            <Card key={e.date} onPress={() => onOpen(e.date)} title={longDay(e.date)}>
              <Line style={{ alignItems: 'flex-start' }}>
                <Text style={{ fontSize: 26, lineHeight: 34 }}>
                  {moodOf(e.mood)?.emoji ?? '📔'}
                </Text>
                <Text variant="label" tone="muted" numberOfLines={3} style={{ flex: 1 }}>
                  {[...JOURNAL_PROMPTS.map((p) => e[p.id]), ...e.gratitude]
                    .filter((x) => x.trim())
                    .join('\n')}
                </Text>
                {e.photoIds[0] ? (
                  <Picture
                    fileId={e.photoIds[0]}
                    alt=""
                    style={{ width: 60, height: 60, borderRadius: radius.md }}
                  />
                ) : null}
              </Line>
            </Card>
          ))}
          {!items.length ? (
            <Text variant="label" tone="muted">
              {find ? 'No page has these words.' : 'Your pages appear here once you write.'}
            </Text>
          ) : null}
          {more ? (
            <Small
              title="Older pages"
              onPress={() =>
                void j
                  .request<Pages>('GET', `${path}${find ? '&' : '?'}before=${items.at(-1)!.date}`)
                  .then((r) =>
                    setOlder({
                      of: path,
                      items: [...(extra?.items ?? []), ...r.items],
                      more: r.more,
                    }),
                  )
                  .catch((e: Error) => say(e.message))
              }
            />
          ) : null}
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  week: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: `${100 / 7}%`, textAlign: 'center', paddingBottom: 4 },
  day: { width: `${100 / 7}%`, aspectRatio: 1, padding: 2 },
  dayIn: {
    flex: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mood: {
    flex: 1,
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
