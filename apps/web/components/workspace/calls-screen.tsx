'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Clapperboard,
  Download,
  FileText,
  Info,
  Mic,
  NotebookPen,
  MessageSquare,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneMissed,
  PhoneOff,
  PhoneOutgoing,
  Search,
  Trash2,
  Users,
  Video,
  CheckSquare,
  Square,
  ListChecks,
} from 'lucide-react';
import { DeleteConfirm, useSelection } from './delete-confirm';
import { SectionIcon } from '../section/section-identity';
import {
  callLogLabel,
  formatCallDuration,
  type CallLogEntry,
  type CallLogFilter,
  type CallRecord,
} from '@sampledge/contracts';
import { absoluteApiUrl, downloadExport, useCallRecordsApi } from '@/lib/call-records';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  StateView,
  Tooltip,
  cn,
  PersonLink,
} from '@sampledge/ui';
import { useCallLog, useOtherCallLog } from '@/lib/call-log';
import { useAccountView } from '@/lib/auth';
import { useCalls } from '@/lib/calls';
import { useAuth } from '@/lib/auth';
import { attachmentUrl, useAttachmentUrl } from '@/lib/uploads';
import { apiRequest } from '@/lib/api';
import { VoicePlayer } from './recordings';
import { avatarUrl, formatDay, formatTime } from './helpers';
import { FeatureHelp } from '../feature-help';
import { CallTimelinePanel } from './call-timeline';
import { useCallChoices, useFeatures } from '@/lib/features';
import { featureUsable } from '@sampledge/contracts';

const FILTERS: { id: CallLogFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'missed', label: 'Missed' },
  { id: 'incoming', label: 'Incoming' },
  { id: 'outgoing', label: 'Outgoing' },
  { id: 'video', label: 'Video' },
  { id: 'voice', label: 'Voice' },
  { id: 'voicemail', label: 'Voicemail' },
];

const clock = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
});
const dateTime = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: 'numeric',
  minute: '2-digit',
});

/** "Ravi Kumar", or "Bid team" / "Ravi, Mia +2" for group calls. */
export function callTitle(e: CallLogEntry): string {
  if (e.group && e.conversationName) return e.conversationName;
  if (!e.group) return e.people[0]?.displayName ?? 'Unknown';
  const names = e.people.map((p) => p.displayName.split(' ')[0]);
  const shown = names.slice(0, 3).join(', ');
  return e.peopleCount > 3 ? `${shown} +${e.peopleCount - 3}` : shown || 'Group call';
}

const isRed = (e: CallLogEntry) => e.outcome === 'missed' || e.outcome === 'declined';

function DirectionIcon({ e, className }: { e: CallLogEntry; className?: string }) {
  const Icon =
    e.outcome === 'missed'
      ? PhoneMissed
      : e.outcome === 'declined'
        ? PhoneOff
        : e.outcome === 'ongoing'
          ? PhoneCall
          : e.direction === 'outgoing'
            ? PhoneOutgoing
            : PhoneIncoming;
  return (
    <Icon
      aria-hidden
      className={cn(
        'size-3.5 shrink-0',
        isRed(e)
          ? 'text-danger'
          : e.outcome === 'ongoing'
            ? 'text-success'
            : e.outcome === 'unanswered'
              ? 'text-warning'
              : 'text-success',
        className,
      )}
    />
  );
}

/** One photo, or a small stack of two for group calls. */
function CallAvatar({ e, size = 'md' }: { e: CallLogEntry; size?: 'md' | 'lg' }) {
  const [a, b] = e.people;
  if (!e.group || !b)
    return <Avatar name={callTitle(e)} who={a?.userId} src={avatarUrl(a?.avatarUrl)} size={size} />;
  const box = size === 'lg' ? 'size-14' : 'size-10';
  return (
    <span className={cn('relative block shrink-0', box)} aria-hidden>
      <span className="absolute left-0 top-0">
        <Avatar name={a!.displayName} who={a!.userId} src={avatarUrl(a!.avatarUrl)} size="sm" />
      </span>
      <span className="absolute bottom-0 right-0 rounded-full ring-2 ring-bg">
        <Avatar name={b.displayName} who={b.userId} src={avatarUrl(b.avatarUrl)} size="sm" />
      </span>
    </span>
  );
}

/**
 * Calls: the call history, like the call log on a phone. Every voice and video call you made,
 * got or missed (both call engines), newest first, with call back, details and recordings.
 * Opening it clears the missed-calls badge on all of your devices.
 */
export function CallsScreen({
  onOpenConversation,
  onSeen,
  missedCount,
  onOther,
  onOpenRecord,
}: {
  onOpenConversation: (conversationId: string) => void;
  /** Opens a call's recording, transcript and notes (Recordings & transcripts). */
  onOpenRecord?: (recordId: string) => void;
  /**
   * A call of your other account (one call log for both, docs/unified-app.md): call back or
   * open the chat there.
   */
  onOther?: (conversationId: string, action: { call?: 'audio' | 'video' }) => void;
  /** Clears the missed-calls badge (called while this screen is open). */
  onSeen: () => void;
  missedCount: number;
}) {
  const [filter, setFilter] = React.useState<CallLogFilter>('all');
  const [query, setQuery] = React.useState('');
  const [detail, setDetail] = React.useState<CallLogEntry | null>(null);
  const [confirmClear, setConfirmClear] = React.useState(false);
  // Select several calls and delete them together (docs/delete-controls.md).
  const sel = useSelection<string>();
  const [confirmSelected, setConfirmSelected] = React.useState(false);
  const [removing, setRemoving] = React.useState(false);
  const log = useCallLog(filter);
  const historyOff = !featureUsable(useFeatures(), 'calls.history');
  const account = useAccountView();
  const otherItems = useOtherCallLog(filter);
  const otherIds = React.useMemo(() => new Set(otherItems.map((e) => e.callId)), [otherItems]);
  const isOther = (e: CallLogEntry) => otherIds.has(e.callId);
  const merged = React.useMemo(
    () =>
      log.items === null
        ? null
        : [...log.items, ...otherItems].sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    [log.items, otherItems],
  );
  const calls = useCalls();
  const enabled = calls.config?.enabled !== false;

  // Being on this screen means the missed calls have been seen, also ones arriving now.
  React.useEffect(() => {
    if (missedCount > 0 && log.online) onSeen();
  }, [missedCount, log.online, onSeen]);

  const q = query.trim().toLowerCase();
  const items = (merged ?? []).filter(
    (e) =>
      !q ||
      callTitle(e).toLowerCase().includes(q) ||
      e.people.some((p) => p.displayName.toLowerCase().includes(q)),
  );
  const groups: { day: string; items: CallLogEntry[] }[] = [];
  for (const e of items) {
    const day = formatDay(e.startedAt);
    const g = groups.at(-1);
    if (g?.day === day) g.items.push(e);
    else groups.push({ day, items: [e] });
  }

  // Recent people to call in one tap: the latest one-to-one calls, one per person. The same
  // person can have more than one chat (work and personal accounts, or an older chat), so
  // a person counts once by account and by name; their newest call wins.
  const quick = React.useMemo(() => {
    const seen = new Set<string>();
    const out: CallLogEntry[] = [];
    for (const e of merged ?? []) {
      const person = e.people[0];
      if (e.group || !person) continue;
      const keys = [
        `c:${e.conversationId}`,
        `u:${person.userId}`,
        `n:${person.displayName.trim().toLowerCase().replace(/\s+/g, ' ')}`,
      ];
      if (keys.some((k) => seen.has(k))) continue;
      for (const k of keys) seen.add(k);
      out.push(e);
      if (out.length === 8) break;
    }
    return out;
  }, [merged]);

  const callBack = (e: CallLogEntry, media = e.media) => {
    if (isOther(e))
      return onOther?.(e.conversationId, { call: media === 'video' ? 'video' : 'audio' });
    const live = calls.live.get(e.conversationId);
    if (live) return void calls.join(live.callId, { video: media === 'video' });
    void calls.start(e.conversationId, media);
  };

  const totalMissed = (merged ?? []).filter((e) => e.outcome === 'missed').length;

  return (
    <main className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0">
      <header className="sc-screen-header flex h-[60px] shrink-0 items-center gap-3 border-b border-border px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <span className="relative flex">
            <span aria-hidden className="sc-pulse-ring" />
            <SectionIcon section="calls" icon={Phone} size={34} />
          </span>
          <h1 className="font-display text-h3 text-text">Calls</h1>
          <FeatureHelp id="call-history" />
        </div>
        <div className="ml-auto flex items-center gap-2">
          <label className="relative hidden sm:block">
            <span className="sr-only">Search calls</span>
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-text-subtle" />
            <input
              value={query}
              onChange={(ev) => setQuery(ev.target.value)}
              placeholder="Search calls"
              data-shortcut="app.findHere"
              className="h-8 w-48 rounded-md border border-border bg-surface pl-8 pr-2 text-meta text-text placeholder:text-text-subtle focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </label>
          <Button
            variant={sel.on ? 'secondary' : 'ghost'}
            size="sm"
            disabled={!log.items?.length || !log.online}
            onClick={() => (sel.on ? sel.stop() : sel.start())}
            data-testid="calls-select"
          >
            <ListChecks />
            <span className="hidden sm:inline">{sel.on ? 'Done' : 'Select'}</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={!log.items?.length || !log.online}
            onClick={() => setConfirmClear(true)}
          >
            <Trash2 />
            <span className="hidden sm:inline">Clear call log</span>
          </Button>
        </div>
      </header>
      {sel.on ? (
        <div
          data-testid="calls-bulk-bar"
          className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-surface px-4 py-2 sm:px-6"
        >
          <Button
            variant="ghost"
            size="sm"
            onClick={() => sel.setAll(items.filter((e) => !isOther(e)).map((e) => e.callId))}
          >
            <CheckSquare /> Select all
          </Button>
          <span className="text-meta text-text-muted">{sel.count} selected</span>
          <Button
            className="ml-auto"
            variant="danger"
            size="sm"
            disabled={sel.count === 0}
            onClick={() => setConfirmSelected(true)}
            data-testid="calls-delete-selected"
          >
            <Trash2 /> Delete {sel.count || ''}
          </Button>
        </div>
      ) : null}
      <DeleteConfirm
        open={confirmSelected}
        count={sel.count}
        singular="call"
        details={[
          'They leave your call history on all of your devices.',
          'Other people keep theirs, and recordings and notes are not deleted.',
        ]}
        busy={removing}
        onCancel={() => setConfirmSelected(false)}
        onConfirm={async () => {
          setRemoving(true);
          try {
            const ids = [...sel.ids];
            for (let i = 0; i < ids.length; i += 200) await log.remove(ids.slice(i, i + 200));
            sel.stop();
          } finally {
            setRemoving(false);
            setConfirmSelected(false);
          }
        }}
        testId="calls-delete-confirm"
      />

      <div className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-border px-4 py-2.5 sm:px-6 scroll-fade-x">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            role="tab"
            aria-selected={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={cn(
              'shrink-0 rounded-full border px-3.5 py-1 text-meta font-medium transition-colors',
              filter === f.id
                ? f.id === 'missed'
                  ? 'border-danger bg-danger text-white'
                  : 'border-accent bg-accent text-accent-fg'
                : 'border-border bg-surface text-text-muted hover:text-text',
            )}
          >
            {f.label}
            {f.id === 'missed' && totalMissed > 0 && filter !== 'missed' ? (
              <span className="ml-1.5 rounded-full bg-danger px-1.5 text-[10px] font-semibold text-white">
                {totalMissed}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {!log.online ? (
        <p className="border-b border-border bg-warning/10 px-4 py-2 text-meta text-warning sm:px-6">
          You’re offline. Showing calls from your last connection.
        </p>
      ) : !enabled ? (
        <p className="border-b border-border bg-surface px-4 py-2 text-meta text-text-muted sm:px-6">
          Calling isn’t set up in this organization yet, so you can’t call back from here.
        </p>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {historyOff ? (
          <StateView
            state="permission-denied"
            title="Call history isn’t part of your plan"
            description="You can still make and take calls. Ask your workspace owner if you need your call history."
          />
        ) : merged === null ? (
          <StateView state={log.online ? 'loading' : 'offline'} />
        ) : items.length === 0 ? (
          <StateView
            state="empty"
            title={
              q
                ? 'No calls match'
                : filter === 'missed'
                  ? 'No missed calls'
                  : filter === 'voicemail'
                    ? 'No voice messages'
                    : 'No calls yet'
            }
            description="Voice and video calls you make, get or miss in SampConnect show up here, so you can call anyone back in one tap."
          />
        ) : (
          <div className="max-w-4xl px-2 py-3 sm:px-3">
            {filter === 'all' && !q && quick.length > 1 ? (
              <section aria-label="Call again" className="mb-4 px-3">
                <h2 className="pb-2 text-overline uppercase text-text-subtle">Call again</h2>
                <div className="flex gap-3 overflow-x-auto pb-1 scroll-fade-x">
                  {quick.map((e) => (
                    <div
                      key={e.conversationId}
                      className="group flex w-[76px] shrink-0 flex-col items-center gap-2 pt-1"
                    >
                      {/* The call badge sits outside the photo, on the ring's corner, cut out
                          from it by a background-coloured border so the two never blur. */}
                      <button
                        onClick={() => callBack(e, 'audio')}
                        disabled={!enabled}
                        aria-label={`Voice call ${callTitle(e)}`}
                        className="relative flex rounded-full ring-2 ring-[color:var(--sec-line)] ring-offset-2 ring-offset-bg transition group-hover:ring-accent disabled:opacity-60"
                      >
                        <CallAvatar e={e} size="lg" />
                        <span className="absolute -bottom-1.5 -end-1.5 flex size-[22px] items-center justify-center rounded-full border-[3px] border-bg bg-success text-white shadow-sm">
                          <Phone className="size-2.5" />
                        </span>
                      </button>
                      <span className="w-full truncate text-center text-meta text-text">
                        {callTitle(e).split(' ')[0]}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}
            {groups.map((g) => (
              <section key={g.day} className="mb-3">
                <h2 className="px-3 pb-1 pt-2 text-overline uppercase text-text-subtle">{g.day}</h2>
                <ul className="flex flex-col gap-0.5">
                  <AnimatePresence initial={false}>
                    {g.items.map((e) => (
                      <motion.li
                        key={e.callId}
                        layout
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, height: 0 }}
                      >
                        <div className="flex items-center">
                          {sel.on ? (
                            <button
                              type="button"
                              disabled={isOther(e)}
                              onClick={() => sel.toggle(e.callId)}
                              aria-label={sel.has(e.callId) ? 'Unselect call' : 'Select call'}
                              aria-pressed={sel.has(e.callId)}
                              className="ms-2 grid size-8 shrink-0 place-items-center rounded-md text-accent disabled:opacity-30"
                            >
                              {sel.has(e.callId) ? (
                                <CheckSquare className="size-4" />
                              ) : (
                                <Square className="size-4 text-text-muted" />
                              )}
                            </button>
                          ) : null}
                          <div className="min-w-0 flex-1">
                            <CallRow
                              e={e}
                              voicemailPlayer={
                                e.voicemail && e.direction === 'incoming' && !isOther(e) ? (
                                  <VoicemailPlayer e={e} />
                                ) : null
                              }
                              external={
                                account.dual &&
                                (isOther(e)
                                  ? account.space === 'work'
                                  : account.space === 'network')
                              }
                              canCall={enabled && log.online}
                              onOpen={() =>
                                sel.on ? !isOther(e) && sel.toggle(e.callId) : setDetail(e)
                              }
                              onCall={(media) => callBack(e, media)}
                            />
                          </div>
                        </div>
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
              </section>
            ))}
            {log.next ? (
              <div className="flex justify-center py-3">
                <Button variant="secondary" size="sm" onClick={() => void log.loadMore()}>
                  Show older calls
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </div>

      <CallDetailDialog
        entry={detail}
        canCall={enabled && log.online}
        onClose={() => setDetail(null)}
        onCall={(media) => {
          if (detail) callBack(detail, media);
          setDetail(null);
        }}
        onMessage={() => {
          if (detail && isOther(detail)) onOther?.(detail.conversationId, {});
          else if (detail) onOpenConversation(detail.conversationId);
          setDetail(null);
        }}
        onRemove={() => {
          if (detail && !isOther(detail)) void log.remove([detail.callId]);
          setDetail(null);
        }}
        other={!!detail && isOther(detail)}
        onOpenRecord={
          detail && !isOther(detail) && onOpenRecord
            ? (id) => {
                setDetail(null);
                onOpenRecord(id);
              }
            : undefined
        }
      />

      <Dialog open={confirmClear} onOpenChange={setConfirmClear}>
        <DialogContent
          title="Clear your whole call log?"
          description="Every call is removed from your call history on all of your devices. Other people keep theirs, and recordings are not deleted."
        >
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmClear(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirmClear(false);
                void log.clear();
              }}
            >
              Clear call log
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </main>
  );
}

function CallRow({
  e,
  canCall,
  onOpen,
  onCall,
  external = false,
  voicemailPlayer = null,
}: {
  e: CallLogEntry;
  /** The voice message left for you after this call, shown under the row. */
  voicemailPlayer?: React.ReactNode;
  /** A call with someone outside your company (labelled External). */
  external?: boolean;
  canCall: boolean;
  onOpen: () => void;
  onCall: (media: 'audio' | 'video') => void;
}) {
  const choices = useCallChoices(e.group);
  const MediaIcon = e.media === 'video' ? Video : Phone;
  const title = callTitle(e);
  return (
    <div
      className={cn(
        'sc-card group relative flex flex-wrap items-center gap-3 rounded-lg border border-transparent px-3 py-2.5 transition-colors hover:bg-surface-raised',
        e.outcome === 'ongoing' && 'bg-success/10',
      )}
    >
      {/* The name, outcome and time are text: Ctrl+A and copy include them (docs/select-all.md). */}
      <button
        onClick={onOpen}
        data-selectable
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
        aria-label={`${title}, ${callLogLabel(e)} ${e.media === 'video' ? 'video' : 'voice'} call, ${formatTime(e.startedAt)}. Details`}
      >
        <CallAvatar e={e} />
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              'flex items-center gap-1.5 truncate text-label font-semibold',
              isRed(e) ? 'text-danger' : 'text-text',
            )}
          >
            <span className="truncate">{title}</span>
            {external ? (
              <span className="shrink-0 select-none rounded-full bg-[color-mix(in_oklab,#F59E0B_22%,transparent)] px-1.5 text-[10px] font-semibold leading-4 text-text">
                External
              </span>
            ) : null}
            {e.group ? <Users className="size-3.5 shrink-0 text-text-subtle" aria-hidden /> : null}
          </span>
          <span className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 text-meta text-text-muted [&>span]:whitespace-nowrap">
            <DirectionIcon e={e} />
            <span>{callLogLabel(e)}</span>
            <span aria-hidden>·</span>
            <MediaIcon className="size-3.5" aria-hidden />
            <span>{e.media === 'video' ? 'Video' : 'Voice'}</span>
            {e.durationSec != null ? (
              <>
                <span aria-hidden>·</span>
                <span>{formatCallDuration(e.durationSec)}</span>
              </>
            ) : null}
            {e.record ? (
              <RecordBadges r={e.record} />
            ) : e.recordings.length ? (
              <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-accent-soft px-1.5 text-[11px] text-text">
                <Clapperboard className="size-3" aria-hidden />
                Recorded
              </span>
            ) : null}
          </span>
        </span>
        <span className="shrink-0 text-meta text-text-subtle">{formatTime(e.startedAt)}</span>
      </button>
      {e.voicemail && e.direction === 'outgoing' ? (
        <span className="hidden shrink-0 items-center gap-1 rounded-full bg-accent-soft px-2 text-[11px] text-text sm:inline-flex">
          <Mic className="size-3" aria-hidden /> Voice message left
        </span>
      ) : null}
      {e.outcome === 'ongoing' ? (
        <Tooltip content="Join call">
          <button
            onClick={() => onCall(e.media)}
            disabled={!canCall}
            aria-label={`Join ${title}`}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-success px-3 text-label text-white shadow-md transition disabled:opacity-40"
          >
            <MediaIcon className="size-4" /> Join
          </button>
        </Tooltip>
      ) : (
        <span className="flex shrink-0 items-center gap-1" data-testid="call-row-actions">
          {choices.voice ? (
            <Tooltip content="Voice call">
              <button
                onClick={() => onCall('audio')}
                disabled={!canCall}
                aria-label={`Voice call ${title}`}
                className="flex size-9 items-center justify-center rounded-full text-success transition hover:bg-success/15 disabled:opacity-40"
              >
                <Phone className="size-[18px]" />
              </button>
            </Tooltip>
          ) : null}
          {choices.video ? (
            <Tooltip content="Video call">
              <button
                onClick={() => onCall('video')}
                disabled={!canCall}
                aria-label={`Video call ${title}`}
                className="flex size-9 items-center justify-center rounded-full text-[#8B5CF6] transition hover:bg-[#8B5CF6]/15 disabled:opacity-40"
              >
                <Video className="size-[18px]" />
              </button>
            </Tooltip>
          ) : null}
        </span>
      )}
      <Tooltip content="Call info">
        <button
          onClick={onOpen}
          aria-label={`Call info, ${title}`}
          className="hidden size-8 shrink-0 items-center justify-center rounded-full text-text-subtle hover:bg-surface hover:text-text sm:flex"
        >
          <Info className="size-4" />
        </button>
      </Tooltip>
      {voicemailPlayer ? <div className="basis-full pl-[52px]">{voicemailPlayer}</div> : null}
    </div>
  );
}

/**
 * A voice message left after a call you didn't answer (docs/call-status.md → Voicemail):
 * "New" until you play it, then marked played on all your devices.
 */
function VoicemailPlayer({ e }: { e: CallLogEntry }) {
  const { getAccessToken } = useAuth();
  const vm = e.voicemail!;
  const { url } = useAttachmentUrl(vm.attachmentId, getAccessToken);
  const [heard, setHeard] = React.useState(!!vm.listenedAt);
  const markHeard = () => {
    if (heard) return;
    setHeard(true);
    void getAccessToken().then((token) =>
      apiRequest('POST', `/v1/calls/${e.callId}/voicemail/listened`, { token }).catch(() =>
        setHeard(false),
      ),
    );
  };
  return (
    <div
      className="mt-1 flex flex-wrap items-center gap-2"
      onClickCapture={markHeard}
      data-testid="voicemail"
    >
      <VoicePlayer src={url} durationMs={vm.durationMs} label="Voicemail" />
      {heard ? null : (
        <span className="rounded-full bg-danger px-1.5 text-[10px] font-semibold leading-4 text-white">
          New
        </span>
      )}
    </div>
  );
}

const STATE_LABEL: Record<string, string> = {
  joined: 'In the call',
  left: 'Joined',
  missed: 'Missed',
  declined: 'Declined',
  ringing: 'Ringing',
};

function CallDetailDialog({
  entry: e,
  canCall,
  onClose,
  onCall,
  onMessage,
  onRemove,
  onOpenRecord,
  other,
}: {
  entry: CallLogEntry | null;
  /** A call of the other account: its history is read there. */
  other?: boolean;
  canCall: boolean;
  onClose: () => void;
  onCall: (media: 'audio' | 'video') => void;
  onMessage: () => void;
  onRemove: () => void;
  onOpenRecord?: (recordId: string) => void;
}) {
  const choices = useCallChoices(!!e?.group);
  const { getAccessToken, session } = useAuth();
  const myId = session?.user.userId;
  const nameOf = (userId: string | null, fallback: string | null) =>
    userId && userId === myId
      ? 'You'
      : (e?.people.find((p) => p.userId === userId)?.displayName ?? fallback ?? 'Someone');
  const play = async (recordingId: string) => {
    const url = await attachmentUrl(recordingId, getAccessToken);
    window.open(url, '_blank', 'noopener');
  };
  return (
    <Dialog open={!!e} onOpenChange={(o) => !o && onClose()}>
      {e ? (
        <DialogContent
          title="Call details"
          description={dateTime.format(new Date(e.startedAt))}
          className="w-[min(960px,calc(100vw-2rem))]"
        >
          <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <CallAvatar e={e} size="lg" />
                <div className="min-w-0">
                  <p className="truncate font-display text-h3 text-text">{callTitle(e)}</p>
                  <p className="flex items-center gap-1.5 text-meta text-text-muted">
                    <DirectionIcon e={e} />
                    {callLogLabel(e)} {e.media === 'video' ? 'video' : 'voice'} call
                    {e.durationSec != null ? ` · ${formatCallDuration(e.durationSec)}` : ''}
                  </p>
                  <p className="text-meta text-text-subtle" data-testid="call-timings">
                    {e.direction === 'outgoing' ? 'Dialled' : 'Rang'} at{' '}
                    {clock.format(new Date(e.startedAt))}
                    {e.endedAt ? ` · ended ${clock.format(new Date(e.endedAt))}` : ''}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {choices.voice ? (
                  <Button variant="secondary" disabled={!canCall} onClick={() => onCall('audio')}>
                    <Phone /> Voice
                  </Button>
                ) : null}
                {choices.video ? (
                  <Button variant="secondary" disabled={!canCall} onClick={() => onCall('video')}>
                    <Video /> Video
                  </Button>
                ) : null}
                <Button variant="secondary" onClick={onMessage}>
                  <MessageSquare /> Message
                </Button>
              </div>
              <section>
                <h3 className="pb-1.5 text-overline uppercase text-text-subtle">
                  {e.group
                    ? `People (${e.peopleCount + 1}${e.guestCount ? ` + ${e.guestCount} guests` : ''})`
                    : 'With'}
                </h3>
                <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto">
                  {e.people.map((p) => (
                    <li key={p.userId} className="flex items-center gap-2.5 rounded-md px-1 py-1">
                      <Avatar
                        profileId={p.userId}
                        name={p.displayName}
                        src={avatarUrl(p.avatarUrl)}
                        size="sm"
                      />
                      <span className="min-w-0 flex-1 truncate text-label text-text">
                        <PersonLink userId={p.userId} name={p.displayName} />
                        {p.userId === e.startedBy ? (
                          <span className="ml-1.5 text-meta text-text-subtle">
                            started the call
                          </span>
                        ) : null}
                      </span>
                      <span
                        className={cn(
                          'text-meta',
                          p.state === 'missed' || p.state === 'declined'
                            ? 'text-danger'
                            : 'text-text-muted',
                        )}
                      >
                        {STATE_LABEL[p.state] ?? p.state}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
              {e.record ? <RecordSection entry={e} onOpenRecord={onOpenRecord} /> : null}
              {e.recordings.length ? (
                <section>
                  <h3 className="pb-1.5 text-overline uppercase text-text-subtle">Recordings</h3>
                  <div className="flex flex-wrap gap-2">
                    {e.recordings.map((r, i) => (
                      <Button
                        key={r.recordingId}
                        size="sm"
                        variant="secondary"
                        onClick={() => void play(r.recordingId)}
                      >
                        <Clapperboard /> Play recording {e.recordings.length > 1 ? i + 1 : ''}
                        {r.durationMs
                          ? ` · ${formatCallDuration(Math.round(r.durationMs / 1000))}`
                          : ''}
                      </Button>
                    ))}
                  </div>
                </section>
              ) : null}
              <div className="flex justify-between border-t border-border pt-3">
                <span className="text-meta text-text-subtle">
                  {e.engine === 'jitsi' ? 'Jitsi Meet call' : 'SampConnect call'}
                </span>
                <Button variant="ghost" size="sm" onClick={onRemove}>
                  <Trash2 /> Remove from call log
                </Button>
              </div>
            </div>
            <div className="min-w-0 md:border-s md:border-border md:ps-6">
              {other ? (
                <p className="text-meta text-text-muted">
                  This call is in your other account: open it there to see its activity.
                </p>
              ) : (
                <CallTimelinePanel callId={e.callId} startedAt={e.startedAt} nameOf={nameOf} />
              )}
            </div>
          </div>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

const TRANSCRIPT_WORD: Record<string, string> = {
  waiting: 'Transcript after the call',
  queued: 'Transcribing soon',
  processing: 'Transcribing…',
  ready: 'Transcript',
  failed: 'Transcript failed',
  not_configured: 'Transcript waiting',
};

/** What a call kept, in the call log row: audio, video, transcript, notes. */
function RecordBadges({ r }: { r: NonNullable<CallLogEntry['record']> }) {
  const chip =
    'ml-1 inline-flex items-center gap-1 rounded-full bg-accent-soft px-1.5 text-[11px] text-text';
  const live = r.status === 'recording' || r.status === 'consent';
  return (
    <span className="inline-flex flex-wrap items-center" data-testid="call-record-badges">
      {live ? (
        <span className={cn(chip, 'bg-danger/15 text-danger')}>
          <span className="size-1.5 animate-pulse rounded-full bg-danger" aria-hidden /> REC
        </span>
      ) : null}
      {r.video ? (
        <span className={chip} title="Video recording">
          <Video className="size-3" aria-hidden /> Video
        </span>
      ) : null}
      {r.audio ? (
        <span className={chip} title="Audio recording">
          <Mic className="size-3" aria-hidden /> Audio
        </span>
      ) : null}
      {r.transcript !== 'off' ? (
        <span className={chip} title={TRANSCRIPT_WORD[r.transcript] ?? 'Transcript'}>
          <FileText className="size-3" aria-hidden />
          {r.transcript === 'ready'
            ? 'Transcript'
            : (TRANSCRIPT_WORD[r.transcript] ?? 'Transcript')}
        </span>
      ) : null}
      {r.notesCount ? (
        <span className={chip} title="Notes">
          <NotebookPen className="size-3" aria-hidden /> {r.notesCount}
        </span>
      ) : null}
    </span>
  );
}

/** Call info: this call's recording, transcript and notes, with downloads. */
function RecordSection({
  entry: e,
  onOpenRecord,
}: {
  entry: CallLogEntry;
  onOpenRecord?: (recordId: string) => void;
}) {
  const api = useCallRecordsApi();
  const r0 = e.record!;
  const [rec, setRec] = React.useState<CallRecord | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!onOpenRecord) return;
    api
      .get(r0.recordId)
      .then(setRec)
      .catch((x: Error) => setError(x.message));
  }, [api, r0.recordId, onOpenRecord]);
  // Downloads follow the workspace rule (playing is always there through Open).
  const mayDownload = rec?.canDownload !== false;
  const files = (rec?.files ?? []).filter(
    (f) =>
      mayDownload &&
      !f.hidden &&
      (f.status === 'ready' || f.status === 'partial') &&
      f.attachmentId,
  );
  const fail = (x: Error) => setError(x.message);
  return (
    <section data-testid="call-record-section">
      <h3 className="pb-1.5 text-overline uppercase text-text-subtle">
        Recording, transcript and notes
      </h3>
      <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-3">
        <RecordBadges r={r0} />
        {r0.transcript === 'ready' ? (
          <p className="text-meta text-text-muted">{r0.segmentCount} transcript lines</p>
        ) : null}
        {onOpenRecord ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => onOpenRecord(r0.recordId)}>
              <Clapperboard /> Open
            </Button>
            {files.map((f) => (
              <Button
                key={f.fileId}
                size="sm"
                variant="secondary"
                onClick={() =>
                  void api
                    .fileUrl(r0.recordId, f.fileId, true)
                    .then((u) => window.location.assign(absoluteApiUrl(u.url)))
                    .catch(fail)
                }
              >
                <Download /> {f.kind === 'video' ? 'Video' : 'Audio'}
                {f.part > 1 ? ` part ${f.part}` : ''}
              </Button>
            ))}
            {r0.transcript === 'ready' && mayDownload ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void downloadExport(api, r0.recordId, 'transcript.txt').catch(fail)}
              >
                <Download /> Transcript
              </Button>
            ) : null}
            {r0.notesCount && mayDownload ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void downloadExport(api, r0.recordId, 'notes.md').catch(fail)}
              >
                <Download /> Notes
              </Button>
            ) : null}
          </div>
        ) : (
          <p className="text-meta text-text-muted">Open it from your other account.</p>
        )}
        {error ? <p className="text-meta text-danger">{error}</p> : null}
      </div>
    </section>
  );
}
