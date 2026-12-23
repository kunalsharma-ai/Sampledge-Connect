'use client';
import * as React from 'react';
import {
  TIME_ZONES,
  canonicalTimeZone,
  timeZoneName,
  timeZoneOffset,
  timeZoneOption,
} from '@sampledge/contracts';

export const DEVICE_TIME_ZONE = canonicalTimeZone(
  Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
);

/** A time zone from a list ("Kolkata, India (GMT+5:30)"), this device's zone first. */
export function TimeZoneSelect({
  value,
  onChange,
  id,
}: {
  value: string;
  onChange: (zone: string) => void;
  id?: string;
}) {
  const current = canonicalTimeZone(value);
  const zones = React.useMemo(
    () =>
      TIME_ZONES.map((z) => ({
        id: z.id,
        label: `${timeZoneName(z.id)} (${timeZoneOffset(z.id)})`,
      })),
    [],
  );
  const listed = zones.some((z) => z.id === current);
  return (
    <select
      id={id}
      value={current}
      onChange={(e) => onChange(e.target.value)}
      className="h-10 w-full min-w-0 rounded-md border border-border bg-surface px-3 text-body text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <optgroup label="This device">
        <option value={DEVICE_TIME_ZONE}>
          {timeZoneName(DEVICE_TIME_ZONE)} ({timeZoneOffset(DEVICE_TIME_ZONE)})
        </option>
      </optgroup>
      <optgroup label="All time zones">
        {!listed ? <option value={current}>{timeZoneOption(current).id}</option> : null}
        {zones
          .filter((z) => z.id !== DEVICE_TIME_ZONE)
          .map((z) => (
            <option key={z.id} value={z.id}>
              {z.label}
            </option>
          ))}
      </optgroup>
    </select>
  );
}
