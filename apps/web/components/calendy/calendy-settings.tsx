'use client';
import * as React from 'react';
import {
  CALENDY_BACKDROPS,
  CALENDY_LAYERS,
  CALENDY_LOOKS,
  CLOCK_STYLES,
  HOLIDAY_COUNTRIES,
  INDIA_REGIONS,
  MOVABLE_DATES_LAST_YEAR,
  SPECIAL_DAY_CATEGORIES,
  specialDayDef,
  type CalendarOrgPolicy,
  type CalendyPrefs,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Switch, TimeSelect, cn, useToast } from '@sampledge/ui';
import { DEVICE_ZONE, type Calendy } from '@/lib/calendy';
import { useWorldOptions, useWorldRequest } from '@/lib/world';
import { TimeZoneSelect } from '../time-zone-select';
import { selectClass } from '../workspace/work-ui';
import { ReminderPicker } from './event-dialogs';
import { CountriesField } from './publish';
import { KindMark } from './views';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function Row({
  title,
  hint,
  children,
}: {
  title: React.ReactNode;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-4 py-2">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-label text-text">{title}</p>
        {hint ? <p className="text-meta text-text-muted">{hint}</p> : null}
      </div>
      {children}
    </div>
  );
}

function Pills<T extends string | number>({
  options,
  picked,
  onToggle,
  label,
}: {
  options: { id: T; label: string }[];
  picked: T[];
  onToggle: (id: T) => void;
  label: string;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={picked.includes(o.id)}
          onClick={() => onToggle(o.id)}
          className={cn(
            'rounded-full border px-3 py-1 text-meta',
            picked.includes(o.id)
              ? 'border-accent bg-accent-soft font-medium text-text'
              : 'border-border text-text-muted hover:text-text',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const flip = <T,>(l: T[], x: T) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]);

/** My Calendar → Settings. Each change is saved at once and follows you to every device. */
export function CalendySettings({
  open,
  onClose,
  calendy,
  specialDays,
  world,
}: {
  open: boolean;
  onClose: () => void;
  calendy: Calendy;
  specialDays: boolean;
  /** Shared events are on for this person. */
  world: boolean;
}) {
  const p = calendy.prefs;
  const set = (patch: Partial<CalendyPrefs>) => void calendy.actions.prefs(patch);
  const r = p.specialReminders;
  const look = (patch: Partial<CalendyPrefs['look']>) => set({ look: { ...p.look, ...patch } });
  const clock = (patch: Partial<CalendyPrefs['clock']>) => set({ clock: { ...p.clock, ...patch } });
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="My Calendar settings"
        className="w-[min(640px,calc(100vw-2rem))]"
        data-testid="calendy-settings"
      >
        <h3 className="text-title font-semibold text-text">Look</h3>
        <div className="divide-y divide-border">
          <div className="py-2.5">
            <p className="mb-2 text-label text-text">Colours of the clock</p>
            <div
              className="flex flex-wrap gap-2.5"
              role="radiogroup"
              aria-label="Colours of the clock"
            >
              {CALENDY_LOOKS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  role="radio"
                  aria-checked={p.look.theme === l.id}
                  onClick={() => look({ theme: l.id })}
                  className="flex flex-col items-center gap-1 text-meta text-text"
                >
                  <span
                    className={cn(
                      'h-10 w-[70px] rounded-lg transition-transform hover:scale-105',
                      p.look.theme === l.id && 'ring-2 ring-text ring-offset-2 ring-offset-surface',
                    )}
                    style={{
                      background: `linear-gradient(120deg, ${(l.colors ?? ['#1e3a8a', '#0ea5e9', '#f59e0b']).join(', ')})`,
                    }}
                  />
                  {l.label}
                </button>
              ))}
            </div>
          </div>
          <Row title="Clock">
            <select
              aria-label="Clock"
              value={p.clock.style}
              onChange={(e) => clock({ style: e.target.value as typeof p.clock.style })}
              className={cn(selectClass, 'h-9 w-auto')}
            >
              {CLOCK_STYLES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </Row>
          <Row title="Background of the calendar">
            <select
              aria-label="Background of the calendar"
              value={p.look.backdrop}
              onChange={(e) => look({ backdrop: e.target.value as typeof p.look.backdrop })}
              className={cn(selectClass, 'h-9 w-auto capitalize')}
            >
              {CALENDY_BACKDROPS.map((b) => (
                <option key={b} value={b}>
                  {b[0]!.toUpperCase() + b.slice(1)}
                </option>
              ))}
            </select>
          </Row>
          <Row title="Compact" hint="More on the screen, with less space around it">
            <Switch
              label="Compact"
              checked={p.look.compact}
              onChange={(compact) => look({ compact })}
            />
          </Row>
        </div>
        <h3 className="mt-5 text-title font-semibold text-text">Time and dates</h3>
        <div className="divide-y divide-border">
          <Row title="Hours">
            <select
              aria-label="Hours"
              value={p.clock.hours}
              onChange={(e) => clock({ hours: e.target.value as typeof p.clock.hours })}
              className={cn(selectClass, 'h-9 w-auto')}
            >
              <option value="auto">Like this device</option>
              <option value="12">12 hours (AM/PM)</option>
              <option value="24">24 hours</option>
            </select>
          </Row>
          <Row title="Dates">
            <select
              aria-label="Dates"
              value={p.look.dates}
              onChange={(e) => look({ dates: e.target.value as typeof p.look.dates })}
              className={cn(selectClass, 'h-9 w-auto')}
            >
              <option value="auto">Like this device</option>
              <option value="dmy">Day, month, year</option>
              <option value="mdy">Month, day, year</option>
              <option value="ymd">Year, month, day</option>
            </select>
          </Row>
          <Row
            title="Follow this device’s time zone"
            hint="Off: always show one time zone, also when you travel"
          >
            <Switch
              label="Follow this device’s time zone"
              checked={!p.fixedZone}
              onChange={(on) => set({ fixedZone: on ? null : DEVICE_ZONE })}
            />
          </Row>
          {p.fixedZone ? (
            <div className="py-2">
              <TimeZoneSelect value={p.fixedZone} onChange={(z) => set({ fixedZone: z })} />
            </div>
          ) : null}
        </div>
        <h3 className="mt-5 text-title font-semibold text-text">Reminders</h3>
        <div className="divide-y divide-border">
          <div className="py-2.5">
            <ReminderPicker
              label="New events start with"
              allDay={false}
              value={p.defaultReminders}
              onChange={(defaultReminders) => set({ defaultReminders })}
            />
          </div>
          <Row title="Email me my reminders too" hint="As well as in the app">
            <Switch
              label="Email me my reminders too"
              checked={p.emailReminders}
              onChange={(emailReminders) => set({ emailReminders })}
            />
          </Row>
        </div>
        {world ? (
          <div className="py-2.5">
            <CountriesField
              label="Public events on my calendar from (none = the whole world)"
              value={p.worldCountries}
              onChange={(worldCountries) => set({ worldCountries })}
            />
          </div>
        ) : null}
        {world ? <OrgRules /> : null}
        {specialDays ? (
          <>
            <h3 className="mt-5 text-title font-semibold text-text">Festivals and special days</h3>
            <p className="mb-1 mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-text-muted">
              <span className="flex items-center gap-1.5">
                <KindMark kind="official" /> Official holiday
              </span>
              <span className="flex items-center gap-1.5">
                <KindMark kind="cultural" /> Cultural occasion
              </span>
              <span className="flex items-center gap-1.5">
                <KindMark kind="observance" /> International observance
              </span>
            </p>
            <div className="divide-y divide-border">
              {SPECIAL_DAY_CATEGORIES.map((c) => (
                <Row
                  key={c.id}
                  title={
                    <>
                      <span
                        aria-hidden
                        className="size-3 rounded-full"
                        style={{ background: c.color }}
                      />
                      {c.label}
                    </>
                  }
                  hint={c.hint}
                >
                  <Switch
                    label={c.label}
                    checked={p.categories[c.id] !== false}
                    onChange={(on) => set({ categories: { ...p.categories, [c.id]: on } })}
                  />
                </Row>
              ))}
            </div>
            <p className="mb-1.5 mt-4 text-label text-text">Countries whose holidays you follow</p>
            <Pills
              label="Countries"
              options={HOLIDAY_COUNTRIES.map((c) => ({ id: c.code, label: `${c.flag} ${c.name}` }))}
              picked={p.countries}
              onToggle={(c) => {
                const next = flip(p.countries, c);
                if (next.length) set({ countries: next });
              }}
            />
            {p.countries.includes('IN') && p.categories.regional !== false ? (
              <>
                <p className="mb-1.5 mt-4 text-label text-text">
                  Regions of India{' '}
                  <span className="font-normal text-text-muted">
                    ({p.regions.length ? 'only these' : 'all'})
                  </span>
                </p>
                <Pills
                  label="Regions of India"
                  options={INDIA_REGIONS.map((x) => ({ id: x.id, label: x.label }))}
                  picked={p.regions}
                  onToggle={(x) => set({ regions: flip(p.regions, x) })}
                />
              </>
            ) : null}
            {p.hidden.length ? (
              <>
                <p className="mb-1.5 mt-4 text-label text-text">Days you hid</p>
                <div className="flex flex-wrap gap-1.5">
                  {p.hidden.map((id) => (
                    <Button
                      key={id}
                      size="sm"
                      variant="secondary"
                      onClick={() => set({ hidden: p.hidden.filter((x) => x !== id) })}
                    >
                      Show {specialDayDef(id)?.name ?? id}
                    </Button>
                  ))}
                </div>
              </>
            ) : null}
            <div className="mt-3 divide-y divide-border border-t border-border">
              <Row title="Tell me about special days" hint="In the app and as a notification">
                <select
                  aria-label="Tell me about special days"
                  value={r.scope}
                  onChange={(e) =>
                    set({ specialReminders: { ...r, scope: e.target.value as typeof r.scope } })
                  }
                  className={cn(selectClass, 'h-9 w-auto')}
                >
                  <option value="major">The big ones</option>
                  <option value="all">All of them</option>
                  <option value="off">Never</option>
                </select>
              </Row>
              {r.scope !== 'off' ? (
                <Row title="When">
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <Pills
                      label="Days before"
                      options={[
                        { id: 7, label: 'A week before' },
                        { id: 1, label: 'The day before' },
                        { id: 0, label: 'On the day' },
                      ]}
                      picked={r.daysBefore}
                      onToggle={(d) => {
                        const next = flip(r.daysBefore, d);
                        if (next.length) set({ specialReminders: { ...r, daysBefore: next } });
                      }}
                    />
                    <TimeSelect
                      aria-label="At"
                      stepMinutes={60}
                      value={`${String(r.hour).padStart(2, '0')}:00`}
                      onChange={(e) =>
                        set({
                          specialReminders: { ...r, hour: Number(e.target.value.slice(0, 2)) },
                        })
                      }
                      className="h-9 w-auto"
                    />
                  </div>
                </Row>
              ) : null}
            </div>
          </>
        ) : null}
        <h3 className="mt-5 text-title font-semibold text-text">Calendars shown</h3>
        <p className="text-meta text-text-muted">
          Switching one off only hides it. Nothing is deleted.
        </p>
        <div className="divide-y divide-border">
          {CALENDY_LAYERS.filter(
            (l) => world || ['personal', 'meetings', 'birthdays', 'journey'].includes(l.id),
          ).map((l) => {
            const id = l.id as keyof typeof p.layers;
            return (
              <Row
                key={id}
                title={
                  <>
                    <span
                      aria-hidden
                      className="size-3 rounded-full"
                      style={{ background: l.color }}
                    />
                    {l.label}
                  </>
                }
                hint={l.hint}
              >
                <Switch
                  label={l.label}
                  checked={p.layers[id]}
                  onChange={(on) => set({ layers: { ...p.layers, [id]: on } })}
                />
              </Row>
            );
          })}
          <Row title="Week starts on">
            <select
              aria-label="Week starts on"
              value={p.weekStart}
              onChange={(e) =>
                set({ weekStart: Number(e.target.value) as CalendyPrefs['weekStart'] })
              }
              className={cn(selectClass, 'h-9 w-auto')}
            >
              {([1, 0, 6] as const).map((d) => (
                <option key={d} value={d}>
                  {DAYS[d]}
                </option>
              ))}
            </select>
          </Row>
          <div className="py-2">
            <p className="mb-1.5 text-label text-text">Weekend days</p>
            <Pills
              label="Weekend days"
              options={[1, 2, 3, 4, 5, 6, 0].map((d) => ({ id: d, label: DAYS[d]!.slice(0, 3) }))}
              picked={p.weekendDays}
              onToggle={(d) => set({ weekendDays: flip(p.weekendDays, d) })}
            />
          </div>
        </div>
        <p className="mt-4 text-meta text-text-subtle">
          Festivals that follow the moon are listed up to {MOVABLE_DATES_LAST_YEAR} and can move by
          a day where you live.
        </p>
      </DialogContent>
    </Dialog>
  );
}

/** Who may publish in this organization (Super Admins; docs/global-calendar.md). */
function OrgRules() {
  const options = useWorldOptions(true);
  const request = useWorldRequest();
  const { toast } = useToast();
  const [policy, setPolicy] = React.useState<CalendarOrgPolicy | null>(null);
  if (!options.data?.canSetPolicy) return null;
  const now = policy ?? options.data.policy;
  const save = async (patch: Partial<CalendarOrgPolicy>) => {
    const next = { ...now, ...patch };
    setPolicy(next);
    try {
      await request('PUT', '/policy', next);
      toast({ title: 'Saved for your organization', tone: 'success' });
    } catch (e) {
      setPolicy(null);
      toast({ title: (e as Error).message, tone: 'danger' });
    }
  };
  const rows = [
    {
      key: 'organization',
      title: 'Events for the whole organization',
      choices: [
        ['admins', 'Admins'],
        ['everyone', 'Everyone'],
      ],
    },
    {
      key: 'teams',
      title: 'Events for a team or department',
      choices: [
        ['admins', 'Admins'],
        ['members', 'Its members too'],
      ],
    },
    {
      key: 'public',
      title: 'Public events, outside the organization',
      choices: [
        ['nobody', 'Nobody'],
        ['admins', 'Admins'],
        ['everyone', 'Everyone'],
      ],
    },
  ] as const;
  return (
    <>
      <h3 className="mt-5 text-title font-semibold text-text">Who may publish here</h3>
      <p className="text-meta text-text-muted">
        For {options.data.organizationName ?? 'your organization'}. Only Super Admins see this.
      </p>
      <div className="divide-y divide-border" data-testid="calendy-org-rules">
        {rows.map((r) => (
          <Row key={r.key} title={r.title}>
            <select
              aria-label={r.title}
              value={now[r.key]}
              onChange={(e) => void save({ [r.key]: e.target.value })}
              className={cn(selectClass, 'h-9 w-auto')}
            >
              {r.choices.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </Row>
        ))}
      </div>
    </>
  );
}
