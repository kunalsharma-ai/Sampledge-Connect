'use client';
import * as React from 'react';
import {
  CircleDot,
  FileText,
  LogIn,
  LogOut,
  MonitorUp,
  Phone,
  PhoneOff,
  RefreshCw,
  Video,
  WifiOff,
  XCircle,
} from 'lucide-react';
import {
  callEventGroup,
  callEventText,
  formatTimestamp,
  type CallEvent,
  type CallEventGroup,
} from '@sampledge/contracts';
import { cn, LogoLoader } from '@sampledge/ui';
import { useCallTimeline } from '@/lib/call-log';

const FILTERS: { id: 'all' | CallEventGroup; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'people', label: 'People' },
  { id: 'screen', label: 'Screen share' },
  { id: 'recording', label: 'Recording' },
  { id: 'transcript', label: 'Transcript' },
];

const clock = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
});

function iconFor(e: CallEvent) {
  switch (e.type) {
    case 'call.started':
      return Phone;
    case 'call.ended':
      return PhoneOff;
    case 'person.joined':
    case 'guest.joined':
      return LogIn;
    case 'person.rejoined':
      return RefreshCw;
    case 'person.dropped':
      return WifiOff;
    case 'person.left':
    case 'guest.left':
      return LogOut;
    case 'person.declined':
    case 'recording.refused':
    case 'recording.failed':
    case 'transcript.failed':
      return XCircle;
    case 'media.video':
      return Video;
    case 'screen.started':
    case 'screen.stopped':
      return MonitorUp;
    case 'transcript.ready':
      return FileText;
    default:
      return CircleDot;
  }
}

const TONE: Record<CallEventGroup, string> = {
  call: 'bg-accent-soft text-accent',
  people: 'bg-success/15 text-success',
  screen: 'bg-teal-500/15 text-teal-600 dark:text-teal-300',
  recording: 'bg-danger/15 text-danger',
  transcript: 'bg-warning/15 text-warning',
};

/**
 * A call's activity history in the order things happened, with filters (call details page,
 * docs/call-records.md → Call details). Times are shown as the clock time and as the time into
 * the call. Nothing here is made up: only what the server noted while the call ran.
 */
export function CallTimelinePanel({
  callId,
  startedAt,
  nameOf,
}: {
  callId: string;
  startedAt: string;
  nameOf: (userId: string | null, fallback: string | null) => string;
}) {
  const { events, error } = useCallTimeline(callId);
  const [filter, setFilter] = React.useState<'all' | CallEventGroup>('all');
  const start = new Date(startedAt).getTime();
  const shown = (events ?? []).filter((e) => filter === 'all' || callEventGroup(e.type) === filter);
  const counts = React.useMemo(() => {
    const c = new Map<string, number>();
    for (const e of events ?? [])
      c.set(callEventGroup(e.type), (c.get(callEventGroup(e.type)) ?? 0) + 1);
    return c;
  }, [events]);
  return (
    <section data-testid="call-timeline" aria-label="Call activity">
      <h3 className="pb-1.5 text-overline uppercase text-text-subtle">Activity</h3>
      <div className="flex flex-wrap gap-1.5 pb-2" role="group" aria-label="Show">
        {FILTERS.filter((f) => f.id === 'all' || counts.get(f.id)).map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={cn(
              'min-h-6 rounded-full border px-2.5 py-0.5 text-meta',
              filter === f.id
                ? 'border-accent bg-accent text-accent-fg'
                : 'border-border text-text-muted hover:bg-surface-raised',
            )}
          >
            {f.label}
            {f.id !== 'all' ? ` · ${counts.get(f.id)}` : ''}
          </button>
        ))}
      </div>
      {error ? <p className="text-meta text-danger">{error}</p> : null}
      {!events && !error ? <LogoLoader label="Loading…" size="sm" row /> : null}
      {events && !events.length ? (
        <p className="text-meta text-text-muted">
          No activity was noted for this call. Calls made before this was added show none.
        </p>
      ) : null}
      <ol className="relative flex flex-col gap-0.5 border-s border-border ps-4">
        {shown.map((e) => {
          const Icon = iconFor(e);
          const group = callEventGroup(e.type);
          const at = new Date(e.at);
          const into = Math.max(0, at.getTime() - start);
          return (
            <li key={e.eventId} className="relative py-1" data-type={e.type}>
              <span
                className={cn(
                  'absolute -start-[1.625rem] top-1.5 flex size-5 items-center justify-center rounded-full ring-2 ring-surface',
                  TONE[group],
                )}
                aria-hidden
              >
                <Icon className="size-3" />
              </span>
              <p className="text-label text-text">{callEventText(e, nameOf(e.userId, e.name))}</p>
              <p className="text-meta text-text-subtle">
                <time dateTime={e.at}>{clock.format(at)}</time>
                <span aria-hidden> · </span>
                <span title="Time into the call">{formatTimestamp(into)} in</span>
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
