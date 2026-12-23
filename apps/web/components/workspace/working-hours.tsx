'use client';
import * as React from 'react';
import { CalendarClock } from 'lucide-react';
import type { MyWorkingHours, WorkingHours } from '@sampledge/contracts';
import { Button, Card, Field, TimeSelect, cn, useToast } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { useMeetingsApi } from '@/lib/meetings';
import { useEngineChange } from '@/lib/engine';
import { DEVICE_TIME_ZONE, TimeZoneSelect } from '../time-zone-select';
import { FeatureHelp } from '../feature-help';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const errText = (e: unknown) =>
  e instanceof ApiFailure ? e.error.message : 'Something went wrong. Try again.';

export type DayRow = { day: number; on: boolean; start: string; end: string };
export interface HoursDraft {
  timeZone: string;
  rows: DayRow[];
}

/** Hours nobody saved yet start in this device's time zone. */
export const toDraft = (w: MyWorkingHours): HoursDraft => ({
  timeZone: w.chosen === false ? DEVICE_TIME_ZONE : w.timeZone,
  rows: [1, 2, 3, 4, 5, 6, 0].map((day) => {
    const d = w.days.find((x) => x.day === day);
    return { day, on: !!d, start: d?.start ?? '10:00', end: d?.end ?? '18:00' };
  }),
});
export const fromDraft = (d: HoursDraft): WorkingHours => ({
  timeZone: d.timeZone,
  days: d.rows.filter((r) => r.on).map(({ day, start, end }) => ({ day, start, end })),
});

/** Time zone and hours per day, used by Settings and Calendar → Availability. */
export function WorkingHoursFields({
  value,
  onChange,
}: {
  value: HoursDraft;
  onChange: (d: HoursDraft) => void;
}) {
  const id = React.useId();
  const patch = (day: number, p: Partial<DayRow>) =>
    onChange({ ...value, rows: value.rows.map((r) => (r.day === day ? { ...r, ...p } : r)) });
  return (
    <div className="space-y-2">
      <Field label="Time zone" htmlFor={id}>
        <TimeZoneSelect
          id={id}
          value={value.timeZone}
          onChange={(timeZone) => onChange({ ...value, timeZone })}
        />
      </Field>
      {value.rows.map((r) => (
        <div key={r.day} className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1">
          <label className="flex w-20 items-center gap-2 text-label text-text">
            <input
              type="checkbox"
              checked={r.on}
              onChange={(e) => patch(r.day, { on: e.target.checked })}
            />
            {DAY_NAMES[r.day]}
          </label>
          {r.on ? (
            <span className="flex items-center gap-2">
              <TimeSelect
                aria-label={`${DAY_NAMES[r.day]} from`}
                value={r.start}
                onChange={(e) => patch(r.day, { start: e.target.value })}
                className="w-28"
              />
              <span className="text-text-subtle">–</span>
              <TimeSelect
                aria-label={`${DAY_NAMES[r.day]} to`}
                value={r.end}
                onChange={(e) => patch(r.day, { end: e.target.value })}
                className="w-28"
              />
            </span>
          ) : (
            <span className="text-meta text-text-subtle">Unavailable</span>
          )}
        </div>
      ))}
    </div>
  );
}

/** Settings card: the hours and time zone people can book you in. */
export function WorkingHoursCard() {
  const api = useMeetingsApi();
  const { toast } = useToast();
  const [draft, setDraft] = React.useState<HoursDraft | null>(null);
  const [dirty, setDirty] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [version, setVersion] = React.useState(0);
  // Saved on another device: show it here too, unless you are mid-edit.
  useEngineChange(['meetings'], (e) => {
    if (e.type === 'reconnected' || (e.type === 'meetings' && e.area === 'working_hours'))
      setVersion((v) => v + 1);
  });
  const editing = React.useRef(false);
  editing.current = dirty;
  React.useEffect(() => {
    let live = true;
    api.getWorkingHours().then(
      (w) => {
        if (!live || editing.current) return;
        setError(null);
        setDraft(toDraft(w));
      },
      (e) => live && setError(errText(e)),
    );
    return () => {
      live = false;
    };
  }, [api, version]);

  const bad = draft?.rows.find((r) => r.on && r.end <= r.start);
  async function save() {
    if (!draft) return;
    setSaving(true);
    setError(null);
    try {
      setDraft(toDraft(await api.setWorkingHours(fromDraft(draft))));
      setDirty(false);
      toast({ title: 'Working hours saved', tone: 'success' });
    } catch (e) {
      setError(errText(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="mt-6 p-5" data-testid="working-hours">
      <div className="flex items-start gap-3">
        <CalendarClock className="mt-0.5 size-5 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <h3 className="text-label text-text">Working hours</h3>
            <FeatureHelp id="working-hours" size="sm" inDialog />
          </div>
          <p className="mt-0.5 text-meta text-text-subtle">
            When people can book you, in your own time zone. Suggested meeting times and booking
            links stay inside these hours.
          </p>
        </div>
      </div>
      {draft ? (
        <div className="mt-4">
          <WorkingHoursFields
            value={draft}
            onChange={(d) => {
              setDraft(d);
              setDirty(true);
            }}
          />
        </div>
      ) : null}
      <div className="mt-4 flex items-center justify-between gap-3">
        <p
          className={cn('text-meta', error || bad ? 'text-danger' : 'text-text-muted')}
          aria-live="polite"
        >
          {error ??
            (bad ? `${DAY_NAMES[bad.day]} has to end after it starts.` : draft ? '' : 'Loading…')}
        </p>
        <Button size="sm" loading={saving} disabled={!draft || !!bad} onClick={() => void save()}>
          Save working hours
        </Button>
      </div>
    </Card>
  );
}
