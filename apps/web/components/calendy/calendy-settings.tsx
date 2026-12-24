'use client';
import * as React from 'react';
import {
  HOLIDAY_COUNTRIES,
  INDIA_REGIONS,
  MOVABLE_DATES_LAST_YEAR,
  SPECIAL_DAY_CATEGORIES,
  specialDayDef,
  type CalendyPrefs,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Switch, TimeSelect, cn } from '@sampledge/ui';
import type { Calendy } from '@/lib/calendy';
import { selectClass } from '../workspace/work-ui';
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
}: {
  open: boolean;
  onClose: () => void;
  calendy: Calendy;
  specialDays: boolean;
}) {
  const p = calendy.prefs;
  const set = (patch: Partial<CalendyPrefs>) => void calendy.actions.prefs(patch);
  const r = p.specialReminders;
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="My Calendar settings"
        className="w-[min(640px,calc(100vw-2rem))]"
        data-testid="calendy-settings"
      >
        {specialDays ? (
          <>
            <h3 className="text-title font-semibold text-text">Festivals and special days</h3>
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
        <h3 className="mt-5 text-title font-semibold text-text">The calendar</h3>
        <div className="divide-y divide-border">
          <Row title="Show my work meetings" hint="From Calendar & Meetings">
            <Switch
              label="Show my work meetings"
              checked={p.layers.meetings}
              onChange={(on) => set({ layers: { ...p.layers, meetings: on } })}
            />
          </Row>
          <Row title="Show birthdays" hint="Of people who share theirs with you">
            <Switch
              label="Show birthdays"
              checked={p.layers.birthdays}
              onChange={(on) => set({ layers: { ...p.layers, birthdays: on } })}
            />
          </Row>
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
