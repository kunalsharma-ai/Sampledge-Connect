'use client';
import * as React from 'react';
import { GitCompareArrows } from 'lucide-react';
import {
  HUB_UPDATE_LABEL,
  hubMetric,
  hubUpdates,
  hubValueText,
  type HubMetricId,
  type HubSectionData,
  type HubUpdateKind,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { HubIcon, Look } from './look';
import { ChangePill, Panel, longDate, useHub } from './parts';

const KINDS: HubUpdateKind[] = ['up', 'new', 'down', 'same'];
const FIRST = 8;

/** Every figure next to the period before, labelled, the clearest change first. */
export function UpdatesPanel({ d, ids }: { d: HubSectionData; ids?: readonly HubMetricId[] }) {
  const hub = useHub();
  const [kind, setKind] = React.useState<HubUpdateKind | 'all'>('all');
  const [more, setMore] = React.useState(false);
  const all = React.useMemo(() => hubUpdates(d.metrics, ids), [d, ids]);
  if (!hub.compare || !all.length) return null;
  const has = (k: HubUpdateKind) => all.some((u) => u.kind === k);
  const on = kind !== 'all' && has(kind) ? kind : 'all';
  const list = all.filter((u) => on === 'all' || u.kind === on);
  return (
    <Panel
      title="What changed"
      icon={GitCompareArrows}
      subtitle={`Compared with ${longDate(d.range.compareFrom)} to ${longDate(d.range.compareTo)}`}
      testId="insights-updates"
      action={
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kind of change">
          {(['all', ...KINDS.filter(has)] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={on === k}
              onClick={() => setKind(k)}
              className={cn(
                'rounded-full border px-3 py-1 text-meta transition',
                on === k
                  ? 'sc-ins-vivid border-transparent'
                  : 'border-border text-text-muted hover:border-border-strong hover:text-text',
              )}
            >
              {k === 'all' ? 'All' : HUB_UPDATE_LABEL[k]}{' '}
              <span className="tabular-nums">
                {k === 'all' ? all.length : all.filter((u) => u.kind === k).length}
              </span>
            </button>
          ))}
        </div>
      }
    >
      <ul className="grid gap-x-6 gap-y-1 lg:grid-cols-2">
        {list.slice(0, more ? undefined : FIRST).map((u, i) => {
          const info = hubMetric(u.id);
          const top = Math.max(Math.abs(u.value), Math.abs(u.previous)) || 1;
          return (
            <li key={u.id} className="sc-ins-rise" style={{ ['--i' as string]: i }}>
              <Look section={info.section}>
                <button
                  type="button"
                  onClick={() => hub.openMetric(u.id, d.metrics[u.id]!)}
                  className="group flex w-full items-center gap-3 rounded-xl p-2 text-left outline-none transition hover:bg-surface-raised focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <HubIcon section={info.section} size={36} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-label text-text">{info.label}</span>
                      <ChangePill u={u} labelled />
                    </span>
                    <Bar
                      label="Now"
                      share={Math.abs(u.value) / top}
                      text={hubValueText(u.value, info.unit)}
                      strong
                    />
                    <Bar
                      label="Before"
                      share={Math.abs(u.previous) / top}
                      text={hubValueText(u.previous, info.unit)}
                    />
                  </span>
                </button>
              </Look>
            </li>
          );
        })}
      </ul>
      {list.length > FIRST ? (
        <Button variant="ghost" size="sm" className="mt-2" onClick={() => setMore(!more)}>
          {more ? 'Show fewer' : `Show all ${list.length}`}
        </Button>
      ) : null}
    </Panel>
  );
}

function Bar({
  label,
  share,
  text,
  strong,
}: {
  label: string;
  share: number;
  text: string;
  strong?: boolean;
}) {
  return (
    <span className="mt-1 flex items-center gap-2 text-meta text-text-muted">
      <span className="w-11 shrink-0">{label}</span>
      <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-sunken">
        <span
          className={cn(
            'sc-fill block h-full rounded-full',
            strong ? 'sc-ins-vivid' : 'bg-text-subtle/60',
          )}
          style={{ width: `${share * 100}%` }}
        />
      </span>
      <span className={cn('w-20 shrink-0 text-right tabular-nums', strong && 'text-text')}>
        {text}
      </span>
    </span>
  );
}
