'use client';
import * as React from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ImagePlus, Search, X } from 'lucide-react';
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
import { Button, Input, cn } from '@sampledge/ui';
import { dayText } from '@/lib/calendy';
import { useJourneyData, type Journey } from '@/lib/journey';
import { DayNav } from './planner';
import {
  Card,
  Field,
  Page,
  Picture,
  Tabs,
  UploadButton,
  Waiting,
  fieldClass,
  longDay,
  weekdaysFrom,
} from './ui';

const BLANK = JournalSchema.parse({});
const fieldsOf = ({ date: _d, updatedAt: _u, ...f }: JournalEntry): JournalFields => f;
const moodOf = (id: string | null) => JOURNEY_MOODS.find((m) => m.id === id);
/** The first prompts are always open; the others open when wanted. */
const FIRST = ['achieved', 'wentWell', 'improve', 'highlight'];

export function JournalPage({ j }: { j: Journey }) {
  const { s } = j;
  const [tab, setTab] = React.useState<'write' | 'history'>('write');
  const [date, setDate] = React.useState(s.today);
  const month = date.slice(0, 7);
  const got = useJourneyData<{ items: JournalEntry[] }>(j, `/journal?month=${month}`);
  const byDay = new Map((got.fresh ? got.data?.items : undefined)?.map((e) => [e.date, e]));
  const open = (d: string) => {
    setDate(d);
    setTab('write');
  };
  const first = `${month}-01`;
  const lead = dayDiff(weekStartOf(first, s.prefs.weekStart), first);
  const count = new Date(
    Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0),
  ).getUTCDate();
  const step = (n: number) => {
    const x = new Date(`${first}T00:00:00Z`);
    x.setUTCMonth(x.getUTCMonth() + n);
    const d = x.toISOString().slice(0, 10);
    setDate(d > s.today ? s.today : d);
  };
  return (
    <Page
      title="My Journal"
      text="Private. Nobody else can read it, not even your workspace’s admins."
    >
      <Tabs
        label="Journal"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'write', name: 'Write' },
          { id: 'history', name: 'Look back' },
        ]}
      />
      {tab === 'history' ? (
        <LookBack j={j} onOpen={open} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="flex min-w-0 flex-col gap-3">
            <DayNav
              date={date}
              today={s.today}
              onChange={(d) => setDate(d > s.today ? s.today : d)}
            />
            {got.fresh && got.data ? (
              <Editor key={date} j={j} date={date} had={byDay.get(date)} />
            ) : (
              <Waiting error={got.error} retry={got.reload} />
            )}
          </div>
          <Card
            className="self-start"
            title={dayText(first, { month: 'long', year: 'numeric' })}
            action={
              <span className="flex">
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Month before"
                  onClick={() => step(-1)}
                >
                  <ChevronLeft className="rtl:rotate-180" />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Month after"
                  disabled={month >= s.today.slice(0, 7)}
                  onClick={() => step(1)}
                >
                  <ChevronRight className="rtl:rotate-180" />
                </Button>
              </span>
            }
          >
            <div className="grid grid-cols-7 gap-1 text-center">
              {weekdaysFrom(s.prefs.weekStart).map((d) => (
                <span key={d.id} className="text-meta text-text-subtle">
                  {d.name.slice(0, 2)}
                </span>
              ))}
              {Array.from({ length: lead }, (_, i) => (
                <span key={`l${i}`} />
              ))}
              {Array.from({ length: count }, (_, i) => {
                const d = `${month}-${String(i + 1).padStart(2, '0')}`;
                const e = byDay.get(d);
                return (
                  <button
                    key={d}
                    type="button"
                    disabled={d > s.today}
                    aria-current={d === date ? 'date' : undefined}
                    aria-label={`${longDay(d)}${e ? `, written${e.mood ? `, ${moodOf(e.mood)!.name}` : ''}` : ''}`}
                    onClick={() => setDate(d)}
                    className={cn(
                      'grid aspect-square place-items-center rounded-lg text-meta tabular-nums text-text-muted hover:bg-surface-raised disabled:opacity-40',
                      e &&
                        'bg-[color-mix(in_srgb,var(--jy-p)_18%,transparent)] font-semibold text-text',
                      d === date && 'ring-2 ring-[var(--jy-p)]',
                    )}
                  >
                    {e?.mood ? moodOf(e.mood)!.emoji : i + 1}
                  </button>
                );
              })}
            </div>
          </Card>
        </div>
      )}
    </Page>
  );
}
function Editor({ j, date, had }: { j: Journey; date: string; had: JournalEntry | undefined }) {
  const [v, setV] = React.useState<JournalFields>(had ? fieldsOf(had) : BLANK);
  const [saved, setSaved] = React.useState(true);
  const [more, setMore] = React.useState(() =>
    JOURNAL_PROMPTS.some((p) => !FIRST.includes(p.id) && v[p.id]),
  );
  const latest = React.useRef(v);
  const dirty = React.useRef(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const save = React.useCallback(() => {
    clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    void j.actions.journal(date, latest.current).then(() => setSaved(true));
  }, [date, j.actions]);
  // Saved a moment after the last key, and when the page is left.
  React.useEffect(() => save, [save]);
  React.useEffect(() => {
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
      <textarea
        rows={3}
        maxLength={5000}
        value={v[p.id]}
        onChange={(e) => put({ [p.id]: e.target.value })}
        className={fieldClass}
      />
    </Field>
  );
  return (
    <Card
      title={longDay(date)}
      testId="journal"
      action={
        <span role="status" className="text-meta text-text-muted">
          {journalIsEmpty(v) ? 'Empty page' : saved ? 'Saved' : 'Saving…'}
        </span>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-x-8 gap-y-3">
          <div role="group" aria-label="Mood">
            <p className="mb-1 text-label text-text">How was the day?</p>
            <div className="flex gap-1">
              {JOURNEY_MOODS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={v.mood === m.id}
                  title={m.name}
                  aria-label={m.name}
                  onClick={() => put({ mood: v.mood === m.id ? null : m.id })}
                  className="jy-chip grid size-11 place-items-center rounded-xl text-h3 aria-pressed:scale-110"
                >
                  {m.emoji}
                </button>
              ))}
            </div>
          </div>
          <div role="group" aria-label="Energy">
            <p className="mb-1 text-label text-text">Energy</p>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={v.energy === n}
                  aria-label={`Energy ${n} of 5`}
                  onClick={() => put({ energy: v.energy === n ? null : n })}
                  className={cn(
                    'grid h-11 w-8 place-items-center text-h3 transition-opacity',
                    (v.energy ?? 0) >= n ? 'opacity-100' : 'opacity-30 grayscale',
                  )}
                >
                  ⚡
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {JOURNAL_PROMPTS.filter((p) => FIRST.includes(p.id)).map(ask)}
        </div>
        <div role="group" aria-label="Gratitude">
          <p className="mb-1 text-label text-text">I’m grateful for</p>
          <div className="flex flex-col gap-2">
            {thanks.map((x, i) => (
              <Input
                key={i}
                aria-label={`Grateful for ${i + 1}`}
                value={x}
                maxLength={300}
                placeholder={i ? 'And one more' : 'Something small counts too'}
                onChange={(e) =>
                  put({
                    gratitude: thanks
                      .map((y, k) => (k === i ? e.target.value : y))
                      .filter((y, k, l) => y || k < l.length - 1),
                  })
                }
              />
            ))}
          </div>
        </div>
        <button
          type="button"
          aria-expanded={more}
          onClick={() => setMore(!more)}
          className="flex items-center gap-1 self-start text-label text-text"
        >
          <ChevronDown className={cn('size-4 transition-transform', more && 'rotate-180')} />{' '}
          {more ? 'Fewer questions' : 'More questions'}
        </button>
        {more ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {JOURNAL_PROMPTS.filter((p) => !FIRST.includes(p.id)).map(ask)}
          </div>
        ) : null}
        <div className="flex flex-wrap items-end gap-2">
          {v.photoIds.map((id) => (
            <span key={id} className="relative">
              <Picture
                fileId={id}
                alt="Journal photo"
                className="size-24 rounded-xl object-cover"
              />
              <button
                type="button"
                aria-label="Remove photo"
                onClick={() => put({ photoIds: v.photoIds.filter((x) => x !== id) })}
                className="absolute -end-2 -top-2 grid size-7 place-items-center rounded-full border border-border bg-surface"
              >
                <X className="size-4" />
              </button>
            </span>
          ))}
          {v.photoIds.length < 6 ? (
            <UploadButton
              accept="image/png,image/jpeg,image/webp"
              onDone={(f) => put({ photoIds: [...latest.current.photoIds, f.fileId] })}
            >
              <ImagePlus /> Add a photo
            </UploadButton>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
function LookBack({ j, onOpen }: { j: Journey; onOpen: (d: string) => void }) {
  const [q, setQ] = React.useState('');
  const [find, setFind] = React.useState('');
  const [older, setOlder] = React.useState<{
    of: string;
    items: JournalEntry[];
    more: boolean;
  } | null>(null);
  React.useEffect(() => {
    const t = setTimeout(() => setFind(q.trim()), 350);
    return () => clearTimeout(t);
  }, [q]);
  const path = `/journal${find ? `?q=${encodeURIComponent(find)}` : ''}`;
  const got = useJourneyData<{ items: JournalEntry[]; more: boolean }>(j, path);
  const extra = older?.of === path ? older : null;
  const items = [...(got.data?.items ?? []), ...(extra?.items ?? [])];
  const more = extra ? extra.more : got.data?.more;
  return (
    <div className="flex flex-col gap-3">
      <div className="relative max-w-md">
        <Search className="absolute start-3 top-3 size-4 text-text-subtle" />
        <Input
          aria-label="Search the journal"
          placeholder="Search your pages"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="ps-9"
        />
      </div>
      {!got.data ? (
        <Waiting error={got.error} retry={got.reload} />
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {items.map((e) => (
              <li key={e.date}>
                <button
                  type="button"
                  onClick={() => onOpen(e.date)}
                  className="jy-card flex w-full gap-3 p-4 text-start"
                >
                  <span className="text-h2" aria-hidden>
                    {moodOf(e.mood)?.emoji ?? '📔'}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-label text-text">{longDay(e.date)}</span>
                    <span className="line-clamp-3 whitespace-pre-wrap text-label font-normal text-text-muted">
                      {[...JOURNAL_PROMPTS.map((p) => e[p.id]), ...e.gratitude]
                        .filter((x) => x.trim())
                        .join('\n')}
                    </span>
                  </span>
                  {e.photoIds[0] ? (
                    <Picture
                      fileId={e.photoIds[0]}
                      alt=""
                      className="size-16 rounded-lg object-cover"
                    />
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
          {!items.length ? (
            <p className="text-label font-normal text-text-muted">
              {find ? 'No page has these words.' : 'Your pages appear here once you write.'}
            </p>
          ) : null}
          {more ? (
            <Button
              variant="secondary"
              className="self-center"
              onClick={async () => {
                const r = await j.request<{ items: JournalEntry[]; more: boolean }>(
                  'GET',
                  `${path}${find ? '&' : '?'}before=${items.at(-1)!.date}`,
                );
                setOlder({ of: path, items: [...(extra?.items ?? []), ...r.items], more: r.more });
              }}
            >
              Older pages
            </Button>
          ) : null}
        </>
      )}
    </div>
  );
}
