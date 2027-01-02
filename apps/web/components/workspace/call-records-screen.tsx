'use client';
import { AnimatedLogo } from '../brand';
import * as React from 'react';
import { useCopyProtected } from '@/lib/copy-protection';
import {
  AlertTriangle,
  ArrowLeft,
  AudioLines,
  CalendarClock,
  Check,
  Clapperboard,
  Copy,
  Download,
  FileText,
  History,
  NotebookPen,
  Pause,
  Pencil,
  Phone,
  Play,
  RotateCcw,
  RotateCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserRound,
  Video,
  X,
  MessagesSquare,
  UserPlus,
  Maximize,
  PictureInPicture2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CALL_NOTE_KIND_LABEL,
  CALL_RECORD_EXPORT_GROUPS,
  buildCallSummary,
  CALL_NOTE_KINDS,
  CALL_RECORD_STATUS_LABEL,
  TRANSCRIPT_STATUS_LABEL,
  formatCallDuration,
  formatTimestamp,
  segmentAt,
  transcriptAs,
  type CallNote,
  type CallNoteHistory,
  type CallSummary,
  type CallNoteKind,
  type CallRecord,
  type CallRecordExport,
  type CallRecordFile,
  type CallRecordTab,
  type CallTranscript,
  type CallTranscriptSegment,
} from '@sampledge/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  StateView,
  cn,
  useToast,
  PersonLink,
  ZonePanel,
  LogoSpinner,
} from '@sampledge/ui';
import { PeoplePicker } from './work-ui';
import {
  absoluteApiUrl,
  downloadExport,
  useCallRecordChange,
  useCallRecordList,
  useCallRecordsApi,
} from '@/lib/call-records';
import type { DirectoryEntry } from '@/lib/engine';
import { formatBytes } from '@/lib/uploads';
import { SectionIcon } from '../section/section-identity';
import { nameOf } from './helpers';

/**
 * Calls → Recordings & transcripts (docs/call-records.md): every call you recorded,
 * transcribed or wrote notes about. Tabs for all records, audio, video, transcripts and notes;
 * search through names, words said and notes; a player with the transcript beside it (click a
 * sentence to jump there); notes with follow-ups and reminders; downloads.
 */

const TABS: {
  id: CallRecordTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'all', label: 'All recordings', icon: Clapperboard },
  { id: 'audio', label: 'Audio', icon: AudioLines },
  { id: 'video', label: 'Video', icon: Video },
  { id: 'transcripts', label: 'Transcripts', icon: FileText },
  { id: 'notes', label: 'Meeting notes', icon: NotebookPen },
];

const when = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
const dayFmt = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const SPEAKER_TONES = [
  '#34d399',
  '#6cb491',
  '#f472b6',
  '#fbbf24',
  '#febd56',
  '#f87171',
  '#2dd4bf',
  '#fb923c',
];
const toneOf = (name: string, names: string[]) =>
  SPEAKER_TONES[Math.max(0, names.indexOf(name)) % SPEAKER_TONES.length]!;

const STATUS_TONE: Record<CallRecord['status'], string> = {
  consent: 'bg-warning/15 text-warning',
  recording: 'bg-danger/15 text-danger',
  processing: 'bg-accent/15 text-accent',
  ready: 'bg-success/15 text-success',
  partial: 'bg-warning/15 text-warning',
  failed: 'bg-danger/15 text-danger',
  declined: 'bg-surface-raised text-text-muted',
  notes: 'bg-surface-raised text-text-muted',
};

const KIND_TONE: Record<CallNoteKind, string> = {
  note: 'bg-surface-raised text-text-muted',
  point: 'bg-[#2b9c6b]/15 text-[#068456] dark:text-[#8ad3af]',
  requirement: 'bg-[#c4693d]/15 text-[#984110] dark:text-[#febd56]',
  commitment: 'bg-[#f59e0b]/15 text-[#b45309] dark:text-[#fcd34d]',
  decision: 'bg-[#10b981]/15 text-[#047857] dark:text-[#6ee7b7]',
  action: 'bg-[#ef4444]/15 text-[#b91c1c] dark:text-[#fca5a5]',
};

function Chip({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
        className,
      )}
    >
      {children}
    </span>
  );
}

function filesOf(r: CallRecord) {
  return r.files.filter((f) => !f.hidden && f.status !== 'deleted');
}

export function CallRecordsScreen({
  me,
  directory,
  online,
  initialRecordId,
  onOpenConversation,
}: {
  me: string;
  directory: Map<string, DirectoryEntry>;
  online: boolean;
  initialRecordId?: string | null;
  onOpenConversation?: (conversationId: string) => void;
}) {
  const [tab, setTab] = React.useState<CallRecordTab>('all');
  const [query, setQuery] = React.useState('');
  const [media, setMedia] = React.useState<'audio' | 'video' | undefined>();
  const [open, setOpen] = React.useState<string | null>(initialRecordId ?? null);
  // A search hit in a transcript opens the recording where it is said.
  const [openAt, setOpenAt] = React.useState<number | null>(null);
  React.useEffect(() => {
    if (initialRecordId) setOpen(initialRecordId);
  }, [initialRecordId]);
  const [participant, setParticipant] = React.useState('');
  const [has, setHas] = React.useState<'' | 'recording' | 'transcript' | 'notes'>('');
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const list = useCallRecordList(tab === 'notes' ? 'notes' : tab, query.trim(), {
    media,
    participant: participant || undefined,
    has: has || undefined,
    from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
    to: to ? new Date(`${to}T23:59:59.999`).toISOString() : undefined,
  });
  // People to filter by: everyone in the calls listed (and the one chosen).
  const people = React.useMemo(() => {
    const m = new Map<string, string>();
    for (const r of list.data?.items ?? [])
      for (const p of r.participants) if (p.userId && p.userId !== me) m.set(p.userId, p.name);
    if (participant && !m.has(participant)) m.set(participant, nameOf(participant, directory));
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [list.data, participant, me, directory]);
  const filtered = !!(participant || has || from || to);
  const select =
    'h-7 shrink-0 rounded-md border border-border bg-surface px-1.5 text-meta text-text focus:outline-none focus:ring-2 focus:ring-accent';

  return (
    <main className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0" data-testid="call-records">
      <header className="sc-screen-header flex h-[60px] shrink-0 items-center gap-3 border-b border-border px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <SectionIcon section="calls" icon={Clapperboard} size={34} />
          <div className="min-w-0">
            <h1 className="truncate font-display text-h3 text-text">
              Recordings &amp; transcripts
            </h1>
          </div>
        </div>
        <label className="relative ml-auto hidden sm:block">
          <span className="sr-only">Search recordings, transcripts and notes</span>
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-text-subtle" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search names, words said, notes, call ID"
            className="h-8 w-72 rounded-md border border-border bg-surface pl-8 pr-2 text-meta text-text placeholder:text-text-subtle focus:outline-none focus:ring-2 focus:ring-accent"
            data-testid="records-search"
          />
        </label>
      </header>
      <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-border px-4 py-2.5 scroll-fade-x sm:px-6">
        <div role="tablist" aria-label="Record type" className="flex shrink-0 items-center gap-1.5">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                'flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1 text-meta font-medium transition-colors',
                tab === t.id
                  ? 'border-accent bg-accent text-accent-fg'
                  : 'border-border bg-surface text-text-muted hover:text-text',
              )}
            >
              <t.icon className="size-3.5" />
              {t.label}
            </button>
          ))}
        </div>
        <span className="mx-1 h-5 w-px shrink-0 bg-border" />
        {(
          [
            [undefined, 'All calls'],
            ['audio', 'Voice calls'],
            ['video', 'Video calls'],
          ] as const
        ).map(([m, label]) => (
          <button
            key={label}
            onClick={() => setMedia(m)}
            className={cn(
              'shrink-0 rounded-md px-2.5 py-1 text-meta',
              media === m
                ? 'bg-surface-raised font-semibold text-text'
                : 'text-text-muted hover:text-text',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {tab !== 'notes' ? (
        <div
          className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-border px-4 py-2 scroll-fade-x sm:px-6"
          data-testid="records-filters"
        >
          <SlidersHorizontal className="size-3.5 shrink-0 text-text-subtle" aria-hidden />
          <select
            value={participant}
            onChange={(e) => setParticipant(e.target.value)}
            className={select}
            aria-label="Participant"
          >
            <option value="">Anyone</option>
            {people.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <select
            value={has}
            onChange={(e) => setHas(e.target.value as typeof has)}
            className={select}
            aria-label="What was kept"
            data-testid="records-filter-has"
          >
            <option value="">Anything kept</option>
            <option value="recording">With a recording</option>
            <option value="transcript">With a transcript</option>
            <option value="notes">With notes</option>
          </select>
          <label className="flex shrink-0 items-center gap-1 text-meta text-text-muted">
            From
            <input
              type="date"
              value={from}
              max={to || undefined}
              onChange={(e) => setFrom(e.target.value)}
              className={select}
            />
          </label>
          <label className="flex shrink-0 items-center gap-1 text-meta text-text-muted">
            To
            <input
              type="date"
              value={to}
              min={from || undefined}
              onChange={(e) => setTo(e.target.value)}
              className={select}
            />
          </label>
          {filtered ? (
            <button
              onClick={() => {
                setParticipant('');
                setHas('');
                setFrom('');
                setTo('');
              }}
              className="shrink-0 rounded-md px-2 py-1 text-meta text-accent hover:underline"
            >
              Clear filters
            </button>
          ) : null}
        </div>
      ) : null}
      <label className="relative border-b border-border px-4 py-2 sm:hidden">
        <Search className="pointer-events-none absolute left-6 top-1/2 size-3.5 -translate-y-1/2 text-text-subtle" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search names, words said, notes, call ID"
          className="h-9 w-full rounded-md border border-border bg-surface pl-8 pr-2 text-meta text-text"
        />
      </label>
      {list.data && !list.data.transcriptionConfigured ? (
        <p
          className="border-b border-border bg-warning/10 px-4 py-2 text-meta text-warning sm:px-6"
          data-testid="stt-missing"
        >
          Transcripts need a speech-to-text server. None is set up yet, so recordings are kept and
          transcribed once an admin adds one in Settings → Integrations → Speech-to-text.
        </p>
      ) : null}
      <div className="flex min-h-0 flex-1">
        <ZonePanel
          as="section"
          zone="list"
          className={cn(
            'min-h-0 w-full shrink-0 overflow-y-auto border-r border-border lg:w-[400px]',
            open && 'hidden lg:block',
          )}
          aria-label="Recordings"
        >
          {tab === 'notes' ? (
            <NotesList
              query={query.trim()}
              me={me}
              directory={directory}
              onOpen={setOpen}
              openId={open}
            />
          ) : list.data === null ? (
            <StateView state={online ? 'loading' : 'offline'} />
          ) : list.data.items.length === 0 ? (
            <StateView
              state="empty"
              title={query ? 'Nothing matches' : 'No recordings yet'}
              description="In a voice or video call, press Record and choose audio, video and a transcript. Everyone in the call is asked first. Notes you write during or after a call show up here too."
            />
          ) : (
            <ul className="flex flex-col gap-1 p-2">
              {list.data.items.map((r) => (
                <li key={r.recordId}>
                  <RecordRow
                    r={r}
                    active={open === r.recordId}
                    onOpen={() => {
                      setOpen(r.recordId);
                      setOpenAt(r.matchAtMs ?? null);
                    }}
                  />
                </li>
              ))}
              {list.data.nextBefore ? (
                <li className="p-2 text-center">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void list.loadMore()}
                    disabled={list.loadingMore}
                  >
                    Show older
                  </Button>
                </li>
              ) : null}
            </ul>
          )}
        </ZonePanel>
        <section
          className={cn('min-h-0 min-w-0 flex-1 overflow-y-auto', !open && 'hidden lg:block')}
        >
          {open ? (
            <RecordDetail
              key={open}
              recordId={open}
              startAtMs={openAt}
              me={me}
              directory={directory}
              onBack={() => setOpen(null)}
              onDeleted={() => void list.reload()}
              onOpenConversation={onOpenConversation}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center text-text-muted">
              <div className="flex gap-3">
                <AudioLines className="size-8 text-success" />
                <Clapperboard className="size-8 text-accent" />
                <FileText className="size-8 text-warning" />
                <NotebookPen className="size-8 text-[#c4693d]" />
              </div>
              <p className="max-w-sm text-body">
                Pick a call to play its audio or video, read the transcript with speaker names, and
                keep notes and follow-ups.
              </p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function RecordRow({ r, active, onOpen }: { r: CallRecord; active: boolean; onOpen: () => void }) {
  const files = filesOf(r);
  const hasAudio = files.some((f) => f.kind === 'audio');
  const hasVideo = files.some((f) => f.kind === 'video');
  return (
    <button
      onClick={onOpen}
      className={cn(
        'w-full rounded-xl border px-3 py-2.5 text-left transition',
        active ? 'border-accent bg-accent/5' : 'border-transparent hover:bg-surface-raised',
      )}
      data-testid="record-row"
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            'mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full',
            r.media === 'video' ? 'bg-accent/15 text-accent' : 'bg-success/15 text-success',
          )}
        >
          {r.media === 'video' ? <Video className="size-4" /> : <Phone className="size-4" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-label text-text">{r.title}</span>
            <Chip className={cn('ml-auto shrink-0', STATUS_TONE[r.status])}>
              {r.status === 'recording' || r.status === 'processing' ? (
                <LogoSpinner className="size-3" />
              ) : null}
              {CALL_RECORD_STATUS_LABEL[r.status]}
            </Chip>
          </span>
          <span className="block text-meta text-text-muted">
            {r.media === 'video' ? 'Video call' : 'Voice call'} ·{' '}
            {when.format(new Date(r.callStartedAt))} ·{' '}
            {formatCallDuration(Math.round(r.durationMs / 1000))}
          </span>
          <span className="mt-1 flex flex-wrap gap-1">
            {hasVideo ? (
              <Chip className="bg-accent/10 text-accent">
                <Clapperboard className="size-3" />
                Video
              </Chip>
            ) : null}
            {hasAudio ? (
              <Chip className="bg-success/10 text-success">
                <AudioLines className="size-3" />
                Audio
              </Chip>
            ) : null}
            {r.transcript.status !== 'off' ? (
              <Chip
                className={
                  r.transcript.status === 'ready'
                    ? 'bg-warning/10 text-warning'
                    : 'bg-surface-raised text-text-muted'
                }
              >
                <FileText className="size-3" />
                {r.transcript.status === 'ready'
                  ? `Transcript · ${r.transcript.segmentCount} line${r.transcript.segmentCount === 1 ? '' : 's'}`
                  : TRANSCRIPT_STATUS_LABEL[r.transcript.status]}
              </Chip>
            ) : null}
            {r.notesCount ? (
              <Chip className="bg-[#c4693d]/10 text-[#ad5427]">
                <NotebookPen className="size-3" />
                {r.notesCount} note{r.notesCount === 1 ? '' : 's'}
              </Chip>
            ) : null}
            {r.nextFollowUpAt ? (
              <Chip className="bg-danger/10 text-danger">
                <CalendarClock className="size-3" />
                Follow up {dayFmt.format(new Date(r.nextFollowUpAt))}
              </Chip>
            ) : null}
          </span>
          {r.match ? (
            <span className="mt-1 block truncate text-meta italic text-text-muted">
              {r.matchAtMs != null ? (
                <span className="me-1 font-mono not-italic text-accent">
                  {formatTimestamp(r.matchAtMs)}
                </span>
              ) : null}
              “{r.match}”
            </span>
          ) : r.transcript.preview ? (
            <span className="mt-1 block truncate text-meta text-text-subtle">
              {r.transcript.preview}
            </span>
          ) : null}
        </span>
      </div>
    </button>
  );
}

// ---------- detail ----------

function RecordDetail({
  recordId,
  me,
  directory,
  onBack,
  onDeleted,
  onOpenConversation,
  startAtMs,
}: {
  recordId: string;
  /** Open at this moment of the call (a search hit). */
  startAtMs?: number | null;
  me: string;
  directory: Map<string, DirectoryEntry>;
  onBack: () => void;
  onDeleted: () => void;
  onOpenConversation?: (conversationId: string) => void;
}) {
  const api = useCallRecordsApi();
  const { toast } = useToast();
  const [r, setR] = React.useState<CallRecord | null>(null);
  const [tr, setTr] = React.useState<CallTranscript | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [fileId, setFileId] = React.useState<string | null>(null);
  const [src, setSrc] = React.useState<{ url: string; kind: 'audio' | 'video' } | null>(null);
  const [pos, setPos] = React.useState(0);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [notes, setNotes] = React.useState<CallNote[]>([]);
  const [showActivity, setShowActivity] = React.useState(false);
  const player = React.useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const pendingSeek = React.useRef<number | null>(null);

  const load = React.useCallback(async () => {
    try {
      const [rec, t] = await Promise.all([api.get(recordId), api.transcript(recordId)]);
      setR(rec);
      setTr(t);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api, recordId]);
  React.useEffect(() => void load(), [load]);
  useCallRecordChange((e) => {
    if (!e.recordId || e.recordId === recordId) void load();
  });

  const files = r
    ? filesOf(r).filter((f) => f.attachmentId && (f.status === 'ready' || f.status === 'partial'))
    : [];
  const file =
    files.find((f) => f.fileId === fileId) ??
    files.find((f) => f.kind === 'video') ??
    files[0] ??
    null;
  const startedAt = React.useRef(false);
  React.useEffect(() => {
    if (startedAt.current || startAtMs == null || !files.length) return;
    startedAt.current = true;
    const target =
      files
        .filter((f) => f.offsetMs <= startAtMs)
        .sort((a, b) => b.offsetMs - a.offsetMs)
        .find((f) => !file || f.kind === file.kind) ?? file;
    if (!target) return;
    pendingSeek.current = Math.max(0, (startAtMs - target.offsetMs) / 1000);
    setFileId(target.fileId);
  });
  React.useEffect(() => {
    if (!file) return setSrc(null);
    let gone = false;
    void api.fileUrl(recordId, file.fileId).then((u) => {
      if (!gone) setSrc({ url: absoluteApiUrl(u.url), kind: file.kind });
    });
    return () => {
      gone = true;
    };
  }, [api, recordId, file?.fileId, file?.kind]);

  // Position on the record's timeline (file offset + current time).
  const timelineMs = (file?.offsetMs ?? 0) + pos * 1000;
  const segs = tr?.status === 'ready' ? tr.segments : [];
  const active = segmentAt(segs, timelineMs);

  const seekTo = (ms: number) => {
    const target =
      files
        .filter((f) => f.offsetMs <= ms)
        .sort((a, b) => b.offsetMs - a.offsetMs)
        .find((f) => !file || f.kind === file.kind) ?? file;
    if (!target) return;
    if (target.fileId !== file?.fileId) {
      pendingSeek.current = (ms - target.offsetMs) / 1000;
      setFileId(target.fileId);
      return;
    }
    const el = player.current;
    if (!el) return;
    el.currentTime = Math.max(0, (ms - target.offsetMs) / 1000);
    void el.play().catch(() => undefined);
  };

  if (error && !r)
    return (
      <StateView
        state="error"
        title="Couldn’t open this recording"
        description={error}
        action={
          <Button size="sm" variant="secondary" onClick={() => void load()}>
            Try again
          </Button>
        }
      />
    );
  if (!r) return <StateView state="loading" />;
  const speakers = [...new Set(segs.map((s) => s.speakerName))];
  const summary = buildCallSummary(notes, segs, me);

  const exportGroups = CALL_RECORD_EXPORT_GROUPS.map((g) => ({
    label: g.label,
    items: g.items.filter((e) =>
      e.what.startsWith('transcript')
        ? segs.length > 0
        : e.what.startsWith('notes')
          ? notes.length > 0 || r.notesCount > 0
          : true,
    ),
  })).filter((g) => g.items.length);

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6" data-testid="record-detail">
      <div className="mb-4 flex flex-wrap items-start gap-3">
        <button
          onClick={onBack}
          className="rounded-md p-1.5 text-text-muted hover:bg-surface-raised lg:hidden"
          aria-label="Back to the list"
        >
          <ArrowLeft className="size-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-h2 text-text">{r.title}</h2>
          <p className="text-meta text-text-muted">
            {r.media === 'video' ? 'Video call' : 'Voice call'} ·{' '}
            {when.format(new Date(r.callStartedAt))} ·{' '}
            {formatCallDuration(Math.round(r.durationMs / 1000))}
            {r.expiresAt
              ? ` · deleted automatically on ${dayFmt.format(new Date(r.expiresAt))}`
              : ''}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-meta text-text-muted">
            <UserRound className="size-3.5" />
            {r.participants.map((p) => p.name).join(', ') || 'Participants unknown'}
          </p>
        </div>
        <Chip className={cn('mt-1', STATUS_TONE[r.status])}>
          {CALL_RECORD_STATUS_LABEL[r.status]}
        </Chip>
        {onOpenConversation ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onOpenConversation(r.conversationId)}
          >
            <MessagesSquare /> Open chat
          </Button>
        ) : null}
        {r.canShare || r.sharedWith.length ? (
          <ShareButton r={r} directory={directory} onChanged={setR} />
        ) : null}
        {r.canDownload ? (
          <DownloadMenu
            files={files}
            onFile={async (f) => {
              const u = await api.fileUrl(recordId, f.fileId, true);
              window.location.assign(absoluteApiUrl(u.url));
            }}
            groups={exportGroups}
            onExport={(what) =>
              void downloadExport(api, recordId, what).catch((e: Error) =>
                toast({ title: e.message, tone: 'danger' }),
              )
            }
          />
        ) : null}
        {r.canDelete ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowActivity((x) => !x)}
            aria-label="Access history"
          >
            <History />
          </Button>
        ) : null}
        {r.canDelete && filesOf(r).length + (r.transcript.status === 'off' ? 0 : 1) > 0 ? (
          confirmDelete ? (
            <Button
              size="sm"
              variant="danger"
              onClick={async () => {
                try {
                  await api.remove(recordId);
                  toast({ title: 'Recording and transcript deleted. Notes are kept.' });
                  setConfirmDelete(false);
                  onDeleted();
                  void load();
                } catch (e) {
                  toast({ title: (e as Error).message, tone: 'danger' });
                }
              }}
            >
              Delete recording and transcript?
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setConfirmDelete(true)}
              aria-label="Delete"
            >
              <Trash2 />
            </Button>
          )
        ) : null}
      </div>

      {showActivity ? (
        <ActivityPanel recordId={recordId} onClose={() => setShowActivity(false)} />
      ) : null}

      <FileProblems r={r} />
      <CallSummaryCard summary={summary} notesCount={notes.length} onSeek={seekTo} />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-4">
          {files.length ? (
            <div className="overflow-hidden rounded-2xl border border-border bg-[#070f0b]">
              {files.length > 1 ? (
                <div className="flex flex-wrap gap-1 border-b border-white/10 p-2">
                  {files.map((f) => (
                    <button
                      key={f.fileId}
                      onClick={() => setFileId(f.fileId)}
                      className={cn(
                        'flex items-center gap-1.5 rounded-full px-3 py-1 text-meta',
                        f.fileId === file?.fileId
                          ? 'bg-white text-[#0F1D17]'
                          : 'text-white/75 hover:bg-white/10',
                      )}
                      data-testid={`play-${f.kind}`}
                    >
                      {f.kind === 'video' ? (
                        <Clapperboard className="size-3.5" />
                      ) : (
                        <AudioLines className="size-3.5" />
                      )}
                      {f.kind === 'video' ? 'Video' : 'Audio'}
                      {files.some((x) => x.part > 1) ? ` · part ${f.part}` : ''}
                    </button>
                  ))}
                </div>
              ) : null}
              <Player
                key={src?.url}
                src={src}
                durationMs={file?.durationMs ?? null}
                media={player}
                onTime={setPos}
                onReady={() => {
                  if (pendingSeek.current !== null && player.current) {
                    player.current.currentTime = pendingSeek.current;
                    pendingSeek.current = null;
                    void player.current.play().catch(() => undefined);
                  }
                }}
                speaker={active >= 0 ? segs[active]!.speakerName : null}
                caption={active >= 0 ? segs[active]!.text : null}
              />
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-2xl border border-dashed border-border p-5 text-meta text-text-muted">
              {r.status === 'recording' || r.status === 'processing' ? (
                <AnimatedLogo className="size-10" />
              ) : (
                <AudioLines className="size-5" />
              )}
              {r.status === 'recording'
                ? 'Recording now. The files appear here when the recording stops.'
                : r.status === 'processing'
                  ? 'Saving the recording…'
                  : r.status === 'declined'
                    ? 'Someone in the call didn’t allow recording, so nothing was recorded.'
                    : 'No audio or video was kept for this call.'}
            </div>
          )}
          <TranscriptPanel
            r={r}
            tr={tr}
            active={active}
            speakers={speakers}
            onSeek={seekTo}
            onChanged={setTr}
          />
        </div>
        <NotesPanel
          r={r}
          me={me}
          directory={directory}
          currentMs={files.length ? Math.round(timelineMs) : null}
          onSeek={seekTo}
          onNotes={setNotes}
        />
      </div>
    </div>
  );
}

/** Share with people in the workspace who weren't in the call (workspace rule decides who). */
function ShareButton({
  r,
  directory,
  onChanged,
}: {
  r: CallRecord;
  directory: Map<string, DirectoryEntry>;
  onChanged: (r: CallRecord) => void;
}) {
  const api = useCallRecordsApi();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [picked, setPicked] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  const inCall = new Set(r.participants.map((p) => p.userId).filter(Boolean) as string[]);
  const shared = new Set(r.sharedWith.map((x) => x.userId));
  const candidates = [...directory.keys()].filter((id) => !inCall.has(id) && !shared.has(id));
  const fail = (e: Error) => toast({ title: e.message, tone: 'danger' });
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => setOpen(true)}
        data-testid="record-share"
      >
        <UserPlus /> Share{r.sharedWith.length ? ` · ${r.sharedWith.length}` : ''}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          title="Share this recording"
          description="People in your workspace who weren’t in the call can open it, play it and read the transcript. They can’t edit it. Everyone in the call can see who it was shared with."
        >
          {r.sharedWith.length ? (
            <section className="mb-4">
              <h3 className="pb-1.5 text-overline uppercase text-text-subtle">Shared with</h3>
              <ul className="flex flex-col gap-1">
                {r.sharedWith.map((x) => (
                  <li key={x.userId} className="flex items-center gap-2 text-label text-text">
                    <span className="min-w-0 flex-1 truncate">
                      {directory.get(x.userId)?.displayName ?? 'Someone'}
                      <span className="ms-1.5 text-meta text-text-subtle">
                        by {directory.get(x.by)?.displayName ?? 'someone'} ·{' '}
                        {dayFmt.format(new Date(x.at))}
                      </span>
                    </span>
                    {r.canShare ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          void api.unshare(r.recordId, x.userId).then(onChanged).catch(fail)
                        }
                      >
                        Remove
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {r.canShare ? (
            <>
              <PeoplePicker
                candidates={candidates}
                picked={picked}
                onChange={setPicked}
                directory={directory}
                label="Share with"
                emptyText="Everyone here was in the call or already has it."
              />
              <div className="mt-4 flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button
                  disabled={!picked.length || busy}
                  data-testid="record-share-confirm"
                  onClick={async () => {
                    setBusy(true);
                    try {
                      onChanged(await api.share(r.recordId, picked));
                      toast({
                        title: `Shared with ${picked.length} ${picked.length === 1 ? 'person' : 'people'}. They were notified.`,
                      });
                      setPicked([]);
                    } catch (e) {
                      fail(e as Error);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Share
                </Button>
              </div>
            </>
          ) : (
            <p className="text-meta text-text-muted">
              Your workspace lets only some people share recordings.
            </p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function FileProblems({ r }: { r: CallRecord }) {
  const bad = r.files.filter((f) => (f.status === 'failed' || f.status === 'partial') && f.error);
  if (!bad.length) return null;
  return (
    <div className="mb-4 space-y-1.5">
      {bad.map((f) => (
        <p
          key={f.fileId}
          className={cn(
            'flex items-start gap-2 rounded-lg px-3 py-2 text-meta',
            f.status === 'failed' ? 'bg-danger/10 text-danger' : 'bg-warning/10 text-warning',
          )}
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            {f.kind === 'video' ? 'Video' : 'Audio'}
            {f.part > 1 ? ` part ${f.part}` : ''}: {f.error}
          </span>
        </p>
      ))}
    </div>
  );
}

function DownloadMenu({
  files,
  onFile,
  groups,
  onExport,
}: {
  files: CallRecordFile[];
  onFile: (f: CallRecordFile) => Promise<void>;
  groups: { label: string; items: { what: CallRecordExport; label: string }[] }[];
  onExport: (what: CallRecordExport) => void;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <span className="relative">
      <Button
        size="sm"
        variant="secondary"
        onClick={() => setOpen((o) => !o)}
        data-testid="record-download"
      >
        <Download /> Download
      </Button>
      {open ? (
        <div
          className="absolute right-0 top-10 z-20 w-72 rounded-xl border border-border bg-surface p-1.5 shadow-xl"
          onMouseLeave={() => setOpen(false)}
        >
          {files.map((f) => (
            <button
              key={f.fileId}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-meta hover:bg-surface-raised"
              onClick={() => {
                setOpen(false);
                void onFile(f);
              }}
            >
              {f.kind === 'video' ? (
                <Clapperboard className="size-4 text-accent" />
              ) : (
                <AudioLines className="size-4 text-success" />
              )}
              <span className="flex-1">
                {f.kind === 'video' ? 'Video' : 'Audio'}
                {f.part > 1 ? ` part ${f.part}` : ''}
              </span>
              <span className="text-text-subtle">{formatBytes(f.sizeBytes)}</span>
            </button>
          ))}
          {groups.map((g, gi) => (
            <div key={g.label}>
              {files.length || gi ? <div className="my-1 h-px bg-border" /> : null}
              <p className="px-2.5 pb-0.5 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-text-subtle">
                {g.label}
              </p>
              <div className="flex flex-wrap gap-1 px-1.5 pb-1">
                {g.items.map((e) => (
                  <button
                    key={e.what}
                    className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[12px] hover:bg-surface-raised"
                    data-testid={`export-${e.what}`}
                    onClick={() => {
                      setOpen(false);
                      onExport(e.what);
                    }}
                  >
                    <FileText className="size-3.5 text-text-muted" />
                    {e.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </span>
  );
}

/** Audio or video with play/pause, 10 s back and forward, speed, and the line being said. */
function Player({
  src,
  durationMs,
  media,
  onTime,
  onReady,
  speaker,
  caption,
}: {
  src: { url: string; kind: 'audio' | 'video' } | null;
  durationMs: number | null;
  media: React.RefObject<(HTMLVideoElement & HTMLAudioElement) | null>;
  onTime: (s: number) => void;
  onReady: () => void;
  speaker: string | null;
  caption: string | null;
}) {
  const [playing, setPlaying] = React.useState(false);
  const [t, setT] = React.useState(0);
  const [dur, setDur] = React.useState((durationMs ?? 0) / 1000);
  const [rate, setRate] = React.useState(1);
  const [volume, setVolume] = React.useState(1);
  const [muted, setMuted] = React.useState(false);
  const box = React.useRef<HTMLDivElement>(null);
  const fixing = React.useRef(false);
  const peaks = useWaveform(src?.kind === 'audio' ? src.url : null);
  if (!src)
    return (
      <div className="flex h-40 items-center justify-center text-white/60">
        <AnimatedLogo className="size-10" />
      </div>
    );
  const el = () => media.current;
  const common = {
    ref: media as React.RefObject<HTMLVideoElement & HTMLAudioElement>,
    src: src.url,
    preload: 'metadata' as const,
    onLoadedMetadata: () => {
      const m = el();
      if (!m) return;
      // Browser recordings (WebM) don't say how long they are: find out once, so seeking works.
      if (!Number.isFinite(m.duration)) {
        fixing.current = true;
        m.currentTime = 1e9;
      } else {
        setDur(m.duration);
        onReady();
      }
    },
    onDurationChange: () => {
      const m = el();
      if (m && Number.isFinite(m.duration)) setDur(m.duration);
    },
    onTimeUpdate: () => {
      const m = el();
      if (!m) return;
      if (fixing.current) {
        fixing.current = false;
        if (Number.isFinite(m.duration)) setDur(m.duration);
        m.currentTime = 0;
        onReady();
        return;
      }
      setT(m.currentTime);
      onTime(m.currentTime);
    },
    onPlay: () => setPlaying(true),
    onPause: () => setPlaying(false),
    onEnded: () => setPlaying(false),
  };
  const jump = (d: number) => {
    const m = el();
    if (m) m.currentTime = Math.max(0, Math.min(dur || 1e9, m.currentTime + d));
  };
  const pip = async () => {
    const m = el() as HTMLVideoElement | null;
    if (!m) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await m.requestPictureInPicture();
    } catch {
      // not allowed here (e.g. before the video loads)
    }
  };
  const fullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void box.current?.requestFullscreen?.().catch(() => undefined);
  };
  return (
    <div
      ref={box}
      className="bg-[#0a1711] [&:fullscreen]:flex [&:fullscreen]:flex-col [&:fullscreen]:justify-center"
    >
      {src.kind === 'video' ? (
        <div className="relative bg-black">
          <video
            {...common}
            className="aspect-video w-full"
            playsInline
            data-testid="record-video"
          />
          {caption ? (
            <p className="pointer-events-none absolute inset-x-6 bottom-4 mx-auto w-fit max-w-[90%] rounded-lg bg-black/70 px-3 py-1.5 text-center text-meta text-white">
              {speaker ? <b className="text-white/80">{speaker}: </b> : null}
              {caption}
            </p>
          ) : null}
        </div>
      ) : (
        <div className="relative flex h-40 items-center justify-center overflow-hidden bg-[radial-gradient(ellipse_at_center,#123a32,#070b14_70%)]">
          <audio {...common} data-testid="record-audio" />
          <Waveform
            peaks={peaks}
            progress={dur ? t / dur : 0}
            playing={playing}
            onSeek={(f) => {
              const m = el();
              if (m && dur) m.currentTime = f * dur;
            }}
          />
          {caption ? (
            <p className="absolute inset-x-6 bottom-3 mx-auto w-fit max-w-[90%] truncate rounded-lg bg-black/60 px-3 py-1 text-center text-meta text-white">
              {speaker ? <b className="text-white/80">{speaker}: </b> : null}
              {caption}
            </p>
          ) : null}
        </div>
      )}
      <div className="px-3 pt-2">
        <input
          type="range"
          min={0}
          max={Math.max(1, dur)}
          step={0.1}
          value={Math.min(t, dur || t)}
          onChange={(e) => {
            const m = el();
            if (m) m.currentTime = Number(e.target.value);
          }}
          className="w-full accent-emerald-400"
          aria-label="Position"
        />
      </div>
      <div className="flex items-center gap-2 px-3 pb-2.5 pt-1 text-white">
        <button
          className="rounded-full p-2 hover:bg-white/10"
          onClick={() => jump(-10)}
          aria-label="Back 10 seconds"
        >
          <RotateCcw className="size-4" />
        </button>
        <button
          className="flex size-10 items-center justify-center rounded-full bg-white text-[#0F1D17]"
          onClick={() => {
            const m = el();
            if (!m) return;
            if (m.paused) void m.play();
            else m.pause();
          }}
          aria-label={playing ? 'Pause' : 'Play'}
          data-testid="player-toggle"
        >
          {playing ? <Pause className="size-4" /> : <Play className="ml-0.5 size-4" />}
        </button>
        <button
          className="rounded-full p-2 hover:bg-white/10"
          onClick={() => jump(10)}
          aria-label="Forward 10 seconds"
        >
          <RotateCw className="size-4" />
        </button>
        <span className="w-24 text-center font-mono text-meta tabular-nums text-white/80">
          {formatTimestamp(t * 1000)} / {formatTimestamp((dur || 0) * 1000)}
        </span>
        <span className="flex-1" />
        <button
          className="rounded-md px-2 py-1 text-meta text-white/80 hover:bg-white/10"
          onClick={() => {
            const next = rate >= 2 ? 0.75 : rate === 0.75 ? 1 : rate + 0.25;
            setRate(next);
            const m = el();
            if (m) m.playbackRate = next;
          }}
          aria-label="Playback speed"
        >
          {rate}×
        </button>
        <button
          className="rounded-full p-2 hover:bg-white/10"
          onClick={() => {
            const m = el();
            if (!m) return;
            m.muted = !m.muted;
            setMuted(m.muted);
          }}
          aria-label={muted ? 'Unmute' : 'Mute'}
          data-testid="player-mute"
        >
          {muted || volume === 0 ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={muted ? 0 : volume}
          onChange={(e) => {
            const m = el();
            const v = Number(e.target.value);
            setVolume(v);
            setMuted(v === 0);
            if (m) {
              m.volume = v;
              m.muted = v === 0;
            }
          }}
          className="hidden w-20 accent-emerald-400 sm:block"
          aria-label="Volume"
        />
        {src.kind === 'video' && 'pictureInPictureEnabled' in document ? (
          <button
            className="rounded-full p-2 hover:bg-white/10"
            onClick={() => void pip()}
            aria-label="Picture in picture"
            data-testid="player-pip"
          >
            <PictureInPicture2 className="size-4" />
          </button>
        ) : null}
        <button
          className="rounded-full p-2 hover:bg-white/10"
          onClick={fullscreen}
          aria-label="Full screen"
          data-testid="player-fullscreen"
        >
          <Maximize className="size-4" />
        </button>
      </div>
    </div>
  );
}

/**
 * The real loudness of an audio recording, as bars: the file is decoded on this device once
 * (files over 60 MB are skipped and show a flat line). Nothing is sent anywhere.
 */
function useWaveform(url: string | null, bars = 96): number[] | null {
  const [peaks, setPeaks] = React.useState<number[] | null>(null);
  React.useEffect(() => {
    setPeaks(null);
    if (!url || typeof AudioContext === 'undefined') return;
    const ctl = new AbortController();
    void (async () => {
      try {
        const res = await fetch(url, { signal: ctl.signal });
        if (Number(res.headers.get('content-length') ?? 0) > 60 * 1024 * 1024) return;
        const buf = await res.arrayBuffer();
        const ac = new AudioContext();
        const audio = await ac.decodeAudioData(buf).finally(() => void ac.close());
        const data = audio.getChannelData(0);
        const step = Math.max(1, Math.floor(data.length / bars));
        const out: number[] = [];
        for (let b = 0; b < bars; b++) {
          let sum = 0;
          const from = b * step;
          const to = Math.min(data.length, from + step);
          for (let i = from; i < to; i += 16) sum += data[i]! * data[i]!;
          out.push(Math.sqrt(sum / Math.max(1, (to - from) / 16)));
        }
        const max = Math.max(...out, 1e-4);
        if (!ctl.signal.aborted) setPeaks(out.map((v) => v / max));
      } catch {
        // can't decode here: the flat line stays
      }
    })();
    return () => ctl.abort();
  }, [url, bars]);
  return peaks;
}

function Waveform({
  peaks,
  progress,
  playing,
  onSeek,
}: {
  peaks: number[] | null;
  progress: number;
  playing: boolean;
  onSeek: (fraction: number) => void;
}) {
  const bars = peaks ?? Array.from({ length: 96 }, () => 0.06);
  return (
    <div
      className="flex h-20 w-[min(90%,720px)] cursor-pointer items-center gap-[2px]"
      data-testid="record-waveform"
      data-ready={peaks ? 'true' : 'false'}
      onClick={(ev) => {
        const r = ev.currentTarget.getBoundingClientRect();
        onSeek(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)));
      }}
      aria-hidden
    >
      {bars.map((v, i) => (
        <span
          key={i}
          className={cn(
            'min-w-[2px] flex-1 rounded-full transition-colors',
            i / bars.length < progress ? 'bg-emerald-300' : 'bg-white/25',
            playing && !peaks && 'animate-pulse',
          )}
          style={{ height: `${Math.max(4, v * 100)}%` }}
        />
      ))}
    </div>
  );
}

function TranscriptPanel({
  r,
  tr,
  active,
  speakers,
  onSeek,
  onChanged,
}: {
  r: CallRecord;
  tr: CallTranscript | null;
  active: number;
  speakers: string[];
  onSeek: (ms: number) => void;
  onChanged: (t: CallTranscript) => void;
}) {
  const copyProtected = useCopyProtected();
  const api = useCallRecordsApi();
  const { toast } = useToast();
  const [find, setFind] = React.useState('');
  const [editing, setEditing] = React.useState<number | null>(null);
  const [draft, setDraft] = React.useState('');
  const [follow, setFollow] = React.useState(true);
  const [rename, setRename] = React.useState<{ from: string; to: string } | null>(null);
  const listRef = React.useRef<HTMLOListElement>(null);
  const status = tr?.status ?? r.transcript.status;
  const segs = tr?.status === 'ready' ? tr.segments : [];
  React.useEffect(() => {
    if (!follow || active < 0 || editing !== null) return;
    const node = listRef.current?.querySelector<HTMLElement>(`[data-i="${segs[active]?.i}"]`);
    node?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [active, follow, editing, segs]);
  const q = find.trim().toLowerCase();
  const shown = q
    ? segs.filter(
        (s) => s.text.toLowerCase().includes(q) || s.speakerName.toLowerCase().includes(q),
      )
    : segs;

  const save = async (patch: {
    segments: { i: number; text?: string }[];
    renameSpeaker?: { from: string; to: string };
  }) => {
    if (!tr) return;
    try {
      onChanged(
        await api.editTranscript(r.recordId, {
          revision: tr.revision,
          segments: patch.segments.length ? patch.segments : [{ i: segs[0]!.i }],
          renameSpeaker: patch.renameSpeaker,
        }),
      );
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    }
  };

  return (
    <section
      className="rounded-2xl border border-border bg-surface"
      aria-label="Transcript"
      data-testid="transcript-panel"
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
        <FileText className="size-4 text-warning" />
        <h3 className="text-label text-text">Transcript</h3>
        {tr?.language ? (
          <Chip className="bg-surface-raised text-text-muted">{tr.language.toUpperCase()}</Chip>
        ) : null}
        {tr?.editedAt ? <span className="text-[11px] text-text-subtle">corrected</span> : null}
        {tr?.fromLive ? (
          <span
            className="text-[11px] text-text-subtle"
            title="Made from the live transcript during the call. A transcript of the recording replaces it when one is made."
            data-testid="transcript-from-live"
          >
            from the live transcript
          </span>
        ) : null}
        {segs.length ? (
          <>
            <label className="relative ml-auto">
              <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-text-subtle" />
              <input
                value={find}
                onChange={(e) => setFind(e.target.value)}
                placeholder="Find in transcript"
                className="h-8 w-44 rounded-md border border-border bg-bg pl-7 pr-2 text-meta"
              />
            </label>
            <label className="flex items-center gap-1 text-meta text-text-muted">
              <input
                type="checkbox"
                checked={follow}
                onChange={(e) => setFollow(e.target.checked)}
              />
              Follow
            </label>
            {copyProtected ? null : (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  void navigator.clipboard.writeText(transcriptAs(segs, 'txt', r.title));
                  toast({ title: 'Transcript copied' });
                }}
                aria-label="Copy transcript"
              >
                <Copy />
              </Button>
            )}
          </>
        ) : null}
      </div>
      {speakers.length > 1 || (speakers.length === 1 && tr?.canEdit) ? (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-border px-4 py-2 text-meta">
          <span className="text-text-subtle">Speakers:</span>
          {speakers.map((sp) =>
            rename?.from === sp ? (
              <span key={sp} className="flex items-center gap-1">
                <input
                  autoFocus
                  value={rename.to}
                  onChange={(e) => setRename({ from: sp, to: e.target.value })}
                  className="h-7 w-32 rounded border border-border bg-bg px-1.5"
                />
                <button
                  aria-label="Save name"
                  onClick={() => {
                    if (rename.to.trim())
                      void save({
                        segments: [],
                        renameSpeaker: { from: sp, to: rename.to.trim() },
                      });
                    setRename(null);
                  }}
                >
                  <Check className="size-4 text-success" />
                </button>
                <button aria-label="Cancel" onClick={() => setRename(null)}>
                  <X className="size-4" />
                </button>
              </span>
            ) : (
              <button
                key={sp}
                disabled={!tr?.canEdit}
                onClick={() => setRename({ from: sp, to: sp })}
                className="flex items-center gap-1 rounded-full border border-border px-2 py-0.5 hover:bg-surface-raised disabled:hover:bg-transparent"
                title={tr?.canEdit ? 'Rename this speaker everywhere' : undefined}
              >
                <span
                  className="size-2 rounded-full"
                  style={{ background: toneOf(sp, speakers) }}
                />
                {sp}
                {tr?.canEdit ? <Pencil className="size-3 text-text-subtle" /> : null}
              </button>
            ),
          )}
        </div>
      ) : null}
      {status !== 'ready' ? (
        <TranscriptState r={r} tr={tr} onChanged={onChanged} />
      ) : segs.length === 0 ? (
        <p className="p-4 text-meta text-text-muted">No speech was heard in this recording.</p>
      ) : (
        <ol
          ref={listRef}
          className="max-h-[520px] space-y-0.5 overflow-y-auto p-2"
          data-testid="transcript-lines"
        >
          {shown.map((s) => {
            const on = segs[active]?.i === s.i;
            return (
              <li key={s.i} data-i={s.i}>
                {editing === s.i ? (
                  <div className="rounded-lg border border-accent p-2">
                    <textarea
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      rows={2}
                      className="w-full resize-none rounded border border-border bg-bg p-1.5 text-body"
                      autoFocus
                    />
                    <div className="mt-1 flex justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                        Cancel
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => {
                          void save({ segments: [{ i: s.i, text: draft }] });
                          setEditing(null);
                        }}
                      >
                        Save
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => onSeek(s.startMs)}
                    onKeyDown={(e) => e.key === 'Enter' && onSeek(s.startMs)}
                    className={cn(
                      'group flex cursor-pointer gap-3 rounded-lg px-2.5 py-2 transition-colors',
                      on ? 'bg-accent/10 ring-1 ring-accent/40' : 'hover:bg-surface-raised',
                    )}
                    data-testid="transcript-line"
                    data-active={on || undefined}
                  >
                    <span className="w-14 shrink-0 pt-0.5 font-mono text-[11px] tabular-nums text-accent">
                      {formatTimestamp(s.startMs)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className="block text-[12px] font-semibold"
                        style={{ color: toneOf(s.speakerName, speakers) }}
                      >
                        {s.speakerName}
                        {s.edited ? (
                          <span className="ml-1 font-normal text-text-subtle">· edited</span>
                        ) : null}
                      </span>
                      <span className="block text-body text-text">{highlight(s.text, q)}</span>
                    </span>
                    {tr?.canEdit ? (
                      <button
                        className="invisible self-start rounded p-1 text-text-subtle hover:text-text group-hover:visible"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditing(s.i);
                          setDraft(s.text);
                        }}
                        aria-label="Correct this line"
                      >
                        <Pencil className="size-3.5" />
                      </button>
                    ) : null}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function highlight(text: string, q: string) {
  if (!q) return text;
  const i = text.toLowerCase().indexOf(q);
  if (i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded bg-warning/30 px-0.5 text-text">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

function TranscriptState({
  r,
  tr,
  onChanged,
}: {
  r: CallRecord;
  tr: CallTranscript | null;
  onChanged: (t: CallTranscript) => void;
}) {
  const api = useCallRecordsApi();
  const { toast } = useToast();
  const status = tr?.status ?? r.transcript.status;
  const err = tr?.error ?? r.transcript.error;
  const canAsk =
    filesOf(r).some((f) => f.status === 'ready' || f.status === 'partial') ||
    r.files.some((f) => f.hidden && f.status !== 'deleted');
  const ask = async () => {
    try {
      onChanged(await api.requestTranscript(r.recordId));
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    }
  };
  const busy = status === 'queued' || status === 'processing' || status === 'waiting';
  return (
    <div
      className="flex flex-wrap items-center gap-3 p-4 text-meta text-text-muted"
      data-testid="transcript-state"
    >
      {busy ? (
        <AnimatedLogo className="size-10" />
      ) : status === 'failed' || status === 'not_configured' ? (
        <AlertTriangle className="size-5 text-warning" />
      ) : (
        <FileText className="size-5" />
      )}
      <span className="min-w-0 flex-1">
        <b className="block text-text">{TRANSCRIPT_STATUS_LABEL[status]}</b>
        {status === 'waiting'
          ? 'The transcript is made once the recording is saved.'
          : status === 'queued'
            ? 'In the queue for your speech-to-text server.'
            : status === 'processing'
              ? 'Your speech-to-text server is listening to the recording…'
              : status === 'off'
                ? 'No transcript was asked for this call.'
                : err}
      </span>
      {(status === 'off' || status === 'failed') && canAsk ? (
        <Button size="sm" onClick={() => void ask()}>
          {status === 'failed' ? 'Try again' : 'Make a transcript'}
        </Button>
      ) : null}
    </div>
  );
}

// ---------- notes ----------

function NotesPanel({
  r,
  me,
  directory,
  currentMs,
  onSeek,
  onNotes,
}: {
  r: CallRecord;
  me: string;
  directory: Map<string, DirectoryEntry>;
  currentMs: number | null;
  onSeek: (ms: number) => void;
  onNotes: (notes: CallNote[]) => void;
}) {
  const api = useCallRecordsApi();
  const [notes, setNotes] = React.useState<CallNote[] | null>(null);
  const [historyOf, setHistoryOf] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (notes) onNotes(notes);
  }, [notes, onNotes]);
  const [editing, setEditing] = React.useState<CallNote | 'new' | null>(null);
  const load = React.useCallback(async () => {
    try {
      setNotes((await api.notes({ recordId: r.recordId })).items);
    } catch {
      setNotes((x) => x ?? []);
    }
  }, [api, r.recordId]);
  React.useEffect(() => void load(), [load]);
  useCallRecordChange((e) => {
    if (e.recordId === r.recordId) void load();
  });
  return (
    <section
      className="self-start rounded-2xl border border-border bg-surface xl:sticky xl:top-4"
      aria-label="Notes"
      data-testid="notes-panel"
    >
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        <NotebookPen className="size-4 text-[#c4693d]" />
        <h3 className="flex-1 text-label text-text">Meeting notes</h3>
        <Button size="sm" onClick={() => setEditing('new')} data-testid="add-note">
          Add note
        </Button>
      </div>
      {editing ? (
        <NoteEditor
          callId={r.callId}
          note={editing === 'new' ? null : editing}
          currentMs={currentMs}
          participants={r.participants}
          directory={directory}
          onDone={(n) => {
            setEditing(null);
            if (n)
              setNotes((x) =>
                [...(x ?? []).filter((y) => y.noteId !== n.noteId), n].sort((a, b) =>
                  a.createdAt.localeCompare(b.createdAt),
                ),
              );
          }}
        />
      ) : null}
      {notes === null ? (
        <div className="p-4">
          <LogoSpinner className="size-4" />
        </div>
      ) : notes.length === 0 && !editing ? (
        <p className="p-4 text-meta text-text-muted">
          Keep discussion points, client requirements, commitments, decisions and follow-ups for
          this call. Notes are private to you unless you share them.
        </p>
      ) : (
        <ul className="space-y-2 p-3">
          {notes.map((n) => (
            <li
              key={n.noteId}
              className={cn('rounded-xl border border-border p-3', n.done && 'opacity-60')}
              data-testid="note"
            >
              <div className="mb-1 flex flex-wrap items-center gap-1.5">
                <Chip className={KIND_TONE[n.kind]}>{CALL_NOTE_KIND_LABEL[n.kind]}</Chip>
                {n.atMs !== null ? (
                  <button
                    className="rounded-full bg-accent/10 px-2 py-0.5 font-mono text-[11px] text-accent hover:bg-accent/20"
                    onClick={() => onSeek(n.atMs!)}
                  >
                    ▶ {formatTimestamp(n.atMs)}
                  </button>
                ) : null}
                {n.duringCall ? (
                  <span className="text-[11px] text-text-subtle">during the call</span>
                ) : null}
                {n.shared ? (
                  <span className="text-[11px] text-text-subtle">· shared</span>
                ) : (
                  <span className="text-[11px] text-text-subtle">· private</span>
                )}
                {n.authorId !== me ? (
                  <span className="text-[11px] text-text-subtle">
                    · {n.authorName || nameOf(n.authorId, directory)}
                  </span>
                ) : null}
                {n.editedBy && n.editedAt && n.editedBy !== n.authorId ? (
                  <button
                    className="text-[11px] text-text-subtle underline-offset-2 hover:underline"
                    onClick={() => setHistoryOf((x) => (x === n.noteId ? null : n.noteId))}
                    data-testid="note-edited"
                  >
                    · edited by {n.editedBy === me ? 'you' : n.editedByName}{' '}
                    {when.format(new Date(n.editedAt))}
                  </button>
                ) : null}
                {n.canEdit ? (
                  <span className="ml-auto flex gap-0.5">
                    <button
                      className="rounded p-1 text-text-subtle hover:text-text"
                      aria-label={n.done ? 'Mark not done' : 'Mark done'}
                      onClick={async () => {
                        await api
                          .updateNote(n.noteId, { done: !n.done, revision: n.revision })
                          .catch(() => undefined);
                        void load();
                      }}
                    >
                      <Check className="size-3.5" />
                    </button>
                    <button
                      className="rounded p-1 text-text-subtle hover:text-text"
                      aria-label="Edit note"
                      onClick={() => setEditing(n)}
                    >
                      <Pencil className="size-3.5" />
                    </button>
                    {n.canDelete ? (
                      <button
                        className="rounded p-1 text-text-subtle hover:text-danger"
                        aria-label="Delete note"
                        onClick={async () => {
                          await api.removeNote(n.noteId);
                          void load();
                        }}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    ) : null}
                  </span>
                ) : null}
              </div>
              <p
                className={cn('whitespace-pre-wrap text-body text-text', n.done && 'line-through')}
              >
                {n.text}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-2 text-[11px]">
                {n.contact ? (
                  <span className="flex items-center gap-1 text-text-muted">
                    <UserRound className="size-3" />
                    {n.contact.name}
                  </span>
                ) : null}
                {n.followUpAt ? (
                  <span
                    className={cn(
                      'flex items-center gap-1',
                      !n.done && Date.parse(n.followUpAt) < Date.now()
                        ? 'text-danger'
                        : 'text-warning',
                    )}
                  >
                    <CalendarClock className="size-3" />
                    Follow up {dayFmt.format(new Date(n.followUpAt))}
                  </span>
                ) : null}
                {n.versions > 0 ? (
                  <button
                    className="flex items-center gap-1 text-text-subtle hover:text-text"
                    onClick={() => setHistoryOf((x) => (x === n.noteId ? null : n.noteId))}
                  >
                    <History className="size-3" />
                    {n.versions} earlier version{n.versions === 1 ? '' : 's'}
                  </button>
                ) : null}
                {n.remindAt ? (
                  <span className="text-text-subtle">
                    {n.remindedAt ? 'Reminded' : `Reminder ${when.format(new Date(n.remindAt))}`}
                  </span>
                ) : null}
              </div>
              {historyOf === n.noteId ? <NoteHistory noteId={n.noteId} me={me} /> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Earlier versions of a note, newest first: who changed it and when. */
function NoteHistory({ noteId, me }: { noteId: string; me: string }) {
  const api = useCallRecordsApi();
  const [h, setH] = React.useState<CallNoteHistory | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    void api
      .noteHistory(noteId)
      .then(setH)
      .catch((e: Error) => setError(e.message));
  }, [api, noteId]);
  if (error) return <p className="mt-2 text-[11px] text-danger">{error}</p>;
  if (!h) return <LogoSpinner className="mt-2 size-3.5" />;
  return (
    <ol className="mt-2 space-y-1.5 border-l-2 border-border pl-3" data-testid="note-history">
      {h.versions.length === 0 ? (
        <li className="text-[11px] text-text-subtle">No earlier versions.</li>
      ) : null}
      {h.versions.map((v) => (
        <li key={v.revision} className="text-[12px]">
          <span className="text-text-subtle">
            {v.byId === me ? 'You' : <PersonLink userId={v.byId} name={v.byName} />} ·{' '}
            {when.format(new Date(v.at))}
          </span>
          <p className="whitespace-pre-wrap text-text-muted">{v.text}</p>
        </li>
      ))}
    </ol>
  );
}

/** Decisions, action items, key moments and who spoke, built from notes + transcript. */
function CallSummaryCard({
  summary,
  notesCount,
  onSeek,
}: {
  summary: CallSummary;
  notesCount: number;
  onSeek: (ms: number) => void;
}) {
  const empty =
    !summary.decisions.length &&
    !summary.actions.length &&
    !summary.moments.length &&
    !summary.speakers.length;
  return (
    <section
      className="mb-4 rounded-2xl border border-border bg-surface p-4"
      aria-label="Call summary"
      data-testid="call-summary"
    >
      <h3 className="mb-2 flex items-center gap-2 text-label text-text">
        <Sparkles className="size-4 text-accent" /> Call summary
        <span className="ml-auto text-[11px] font-normal text-text-subtle">
          {notesCount} note{notesCount === 1 ? '' : 's'} · {summary.shared.length} shared ·{' '}
          {summary.mine.length} private to you
        </span>
      </h3>
      {empty ? (
        <p className="text-meta text-text-muted">
          Nothing to summarise yet. Decisions, action items and timestamped notes from the call
          appear here, with who spoke from the transcript.
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <SummaryList title="Decisions" items={summary.decisions.map((n) => n.text)} />
          <SummaryList
            title="Action items"
            items={summary.actions.map(
              (n) =>
                n.text + (n.followUpAt ? ` (by ${dayFmt.format(new Date(n.followUpAt))})` : ''),
            )}
          />
          <div>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-text-subtle">
              Key moments
            </p>
            {summary.moments.length ? (
              <ul className="space-y-1">
                {summary.moments.slice(0, 8).map((m) => (
                  <li key={m.note.noteId} className="flex gap-1.5 text-meta">
                    {m.note.atMs !== null ? (
                      <button
                        className="shrink-0 font-mono text-[11px] text-accent hover:underline"
                        onClick={() => onSeek(m.note.atMs!)}
                        title="Play from here"
                      >
                        {formatTimestamp(m.atMs)}
                      </button>
                    ) : (
                      <span className="shrink-0 font-mono text-[11px] text-text-subtle">
                        {formatTimestamp(m.atMs)}
                      </span>
                    )}
                    <span className="line-clamp-2 text-text">{m.label}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-meta text-text-subtle">None</p>
            )}
          </div>
          <div>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-text-subtle">
              Who spoke
            </p>
            {summary.speakers.length ? (
              <ul className="space-y-1">
                {summary.speakers.map((s) => (
                  <li key={s.name} className="text-meta">
                    <div className="flex justify-between text-text">
                      <span className="truncate">{s.name}</span>
                      <span className="text-text-subtle">{s.share}%</span>
                    </div>
                    <div className="mt-0.5 h-1 rounded-full bg-surface-raised">
                      <div
                        className="h-1 rounded-full bg-accent"
                        style={{ width: `${s.share}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-meta text-text-subtle">No transcript</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function SummaryList({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-text-subtle">
        {title}
      </p>
      {items.length ? (
        <ul className="list-disc space-y-1 pl-4 text-meta text-text">
          {items.slice(0, 8).map((t, i) => (
            <li key={i} className="line-clamp-3">
              {t}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-meta text-text-subtle">None</p>
      )}
    </div>
  );
}

const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

function NoteEditor({
  callId,
  note,
  currentMs,
  participants,
  directory,
  onDone,
}: {
  callId: string;
  note: CallNote | null;
  currentMs: number | null;
  participants: CallRecord['participants'];
  directory: Map<string, DirectoryEntry>;
  onDone: (n: CallNote | null) => void;
}) {
  const api = useCallRecordsApi();
  const [kind, setKind] = React.useState<CallNoteKind>(note?.kind ?? 'note');
  const [text, setText] = React.useState(note?.text ?? '');
  const [atNow, setAtNow] = React.useState(
    note ? note.atMs !== null : currentMs !== null && currentMs > 0,
  );
  const [followUp, setFollowUp] = React.useState(note?.followUpAt?.slice(0, 10) ?? '');
  const [remind, setRemind] = React.useState(toLocalInput(note?.remindAt ?? null));
  const [shared, setShared] = React.useState(note?.shared ?? false);
  const [contact, setContact] = React.useState(note?.contact?.name ?? '');
  const [error, setError] = React.useState<string | null>(null);
  const people = React.useMemo(() => {
    const out = new Map<string, string>();
    for (const p of participants) if (p.userId) out.set(p.name, p.userId);
    for (const [id, d] of directory) if (out.size < 400) out.set(d.displayName, id);
    return out;
  }, [participants, directory]);
  const save = async () => {
    const c = contact.trim();
    const contactValue = c
      ? people.has(c)
        ? { type: 'user' as const, id: people.get(c)!, name: c }
        : {
            type: 'contact' as const,
            id: `ext:${c
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .slice(0, 56)}`,
            name: c,
          }
      : null;
    const body = {
      kind,
      text: text.trim(),
      atMs: atNow ? (note?.atMs ?? currentMs) : null,
      followUpAt: followUp ? new Date(`${followUp}T09:00:00`).toISOString() : null,
      remindAt: remind ? new Date(remind).toISOString() : null,
      contact: contactValue,
      shared,
    };
    try {
      onDone(
        note
          ? await api.updateNote(note.noteId, { ...body, revision: note.revision })
          : await api.createNote({ callId, ...body, clientId: crypto.randomUUID() }),
      );
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <div className="space-y-2.5 border-b border-border p-3" data-testid="note-editor">
      <div className="flex flex-wrap gap-1">
        {CALL_NOTE_KINDS.map((k) => (
          <button
            key={k}
            onClick={() => setKind(k)}
            className={cn(
              'rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
              kind === k
                ? KIND_TONE[k] + ' ring-1 ring-current'
                : 'text-text-muted hover:bg-surface-raised',
            )}
          >
            {CALL_NOTE_KIND_LABEL[k]}
          </button>
        ))}
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={4}
        autoFocus
        placeholder="What was discussed, required, promised or decided…"
        className="w-full resize-y rounded-lg border border-border bg-bg p-2 text-body"
        data-testid="note-text"
      />
      <div className="grid gap-2 text-meta text-text-muted sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          Follow-up date
          <input
            type="date"
            value={followUp}
            onChange={(e) => setFollowUp(e.target.value)}
            className="h-8 rounded-md border border-border bg-bg px-2 text-text"
          />
        </label>
        <label className="flex flex-col gap-1">
          Remind me
          <input
            type="datetime-local"
            value={remind}
            onChange={(e) => setRemind(e.target.value)}
            className="h-8 rounded-md border border-border bg-bg px-2 text-text"
          />
        </label>
        <label className="flex flex-col gap-1 sm:col-span-2">
          Contact or client
          <input
            list="note-contacts"
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            placeholder="Pick someone or type a client name"
            className="h-8 rounded-md border border-border bg-bg px-2 text-text"
          />
          <datalist id="note-contacts">
            {[...people.keys()].map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-meta text-text-muted">
        {currentMs !== null || note?.atMs !== null ? (
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={atNow} onChange={(e) => setAtNow(e.target.checked)} />
            Link to {formatTimestamp(note?.atMs ?? currentMs ?? 0)} in the recording
          </label>
        ) : null}
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />
          Share with everyone in the call
        </label>
      </div>
      {error ? <p className="text-meta text-danger">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={() => onDone(null)}>
          Cancel
        </Button>
        <Button
          size="sm"
          disabled={!text.trim()}
          onClick={() => void save()}
          data-testid="note-save"
        >
          Save note
        </Button>
      </div>
    </div>
  );
}

function NotesList({
  query,
  me,
  directory,
  onOpen,
  openId,
}: {
  query: string;
  me: string;
  directory: Map<string, DirectoryEntry>;
  onOpen: (recordId: string) => void;
  openId: string | null;
}) {
  const api = useCallRecordsApi();
  const [followUps, setFollowUps] = React.useState(false);
  const [notes, setNotes] = React.useState<CallNote[] | null>(null);
  const load = React.useCallback(async () => {
    try {
      setNotes((await api.notes({ q: query || undefined, followUps })).items);
    } catch {
      setNotes((x) => x ?? []);
    }
  }, [api, query, followUps]);
  React.useEffect(() => {
    const t = setTimeout(() => void load(), query ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, query]);
  useCallRecordChange(() => void load());
  return (
    <div>
      <div className="flex gap-1.5 p-2">
        <button
          onClick={() => setFollowUps(false)}
          className={cn(
            'rounded-full px-3 py-1 text-meta',
            !followUps ? 'bg-surface-raised font-semibold text-text' : 'text-text-muted',
          )}
        >
          All notes
        </button>
        <button
          onClick={() => setFollowUps(true)}
          className={cn(
            'rounded-full px-3 py-1 text-meta',
            followUps ? 'bg-surface-raised font-semibold text-text' : 'text-text-muted',
          )}
        >
          Open follow-ups
        </button>
      </div>
      {notes === null ? (
        <StateView state="loading" />
      ) : notes.length === 0 ? (
        <StateView
          state="empty"
          title={followUps ? 'No open follow-ups' : 'No notes yet'}
          description="Notes you write in a call (Notes button) or on a recording show up here."
        />
      ) : (
        <ul className="flex flex-col gap-1 p-2">
          {notes.map((n) => (
            <li key={n.noteId}>
              <button
                onClick={() => onOpen(n.recordId)}
                className={cn(
                  'w-full rounded-xl border px-3 py-2.5 text-left',
                  openId === n.recordId
                    ? 'border-accent bg-accent/5'
                    : 'border-transparent hover:bg-surface-raised',
                )}
                data-testid="notes-row"
              >
                <span className="flex items-center gap-1.5">
                  <Chip className={KIND_TONE[n.kind]}>{CALL_NOTE_KIND_LABEL[n.kind]}</Chip>
                  <span className="truncate text-meta text-text-muted">{n.callTitle}</span>
                  <span className="ml-auto shrink-0 text-[11px] text-text-subtle">
                    {dayFmt.format(new Date(n.createdAt))}
                  </span>
                </span>
                <span
                  className={cn(
                    'mt-1 line-clamp-2 text-body text-text',
                    n.done && 'line-through opacity-60',
                  )}
                >
                  {n.text}
                </span>
                <span className="mt-1 flex flex-wrap gap-2 text-[11px] text-text-muted">
                  {n.contact ? (
                    <span className="flex items-center gap-1">
                      <UserRound className="size-3" />
                      {n.contact.name}
                    </span>
                  ) : null}
                  {n.followUpAt ? (
                    <span className="flex items-center gap-1 text-warning">
                      <CalendarClock className="size-3" />
                      Follow up {dayFmt.format(new Date(n.followUpAt))}
                    </span>
                  ) : null}
                  {n.authorId !== me ? (
                    <span>
                      by <PersonLink userId={n.authorId} name={nameOf(n.authorId, directory)} />
                    </span>
                  ) : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ActivityPanel({ recordId, onClose }: { recordId: string; onClose: () => void }) {
  const api = useCallRecordsApi();
  const [items, setItems] = React.useState<
    { action: string; actorName: string; at: string }[] | null
  >(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    void api.activity(recordId).then(
      (r) => setItems(r.items),
      (e: Error) => setError(e.message),
    );
  }, [api, recordId]);
  const label = (a: string) =>
    ({
      'call_record.request': 'asked to record',
      'call_record.start': 'recording started',
      'call_record.stop': 'stopped the recording',
      'call_record.consent.accept': 'allowed recording',
      'call_record.consent.decline': 'did not allow recording',
      'call_record.open': 'opened',
      'call_record.download': 'downloaded a file',
      'call_record.export': 'downloaded transcript or notes',
      'call_record.delete': 'deleted the recording',
      'call_record.file.delete': 'deleted a file',
      'call_record.file.stored': 'file saved',
      'call_record.file.failed': 'file failed',
      'call_record.share': 'shared it',
      'call_record.unshare': 'removed a share',
      'call_record.transcript.done': 'transcript made',
      'call_record.transcript.edit': 'corrected the transcript',
      'call_record.transcript.request': 'asked for a transcript',
      'call_record.note.create': 'added a note',
      'call_record.note.update': 'edited a note',
      'call_record.note.delete': 'deleted a note',
    })[a] ?? a;
  return (
    <div
      className="mb-4 rounded-2xl border border-border bg-surface p-3"
      data-testid="record-activity"
    >
      <div className="mb-2 flex items-center gap-2">
        <History className="size-4 text-text-muted" />
        <h3 className="flex-1 text-label">Access history</h3>
        <button onClick={onClose} aria-label="Close">
          <X className="size-4" />
        </button>
      </div>
      {error ? <p className="text-meta text-danger">{error}</p> : null}
      <ul className="max-h-56 space-y-1 overflow-y-auto text-meta">
        {(items ?? []).map((x, i) => (
          <li key={i} className="flex gap-2">
            <span className="w-40 shrink-0 text-text-subtle">{when.format(new Date(x.at))}</span>
            <span className="text-text">
              <b>{x.actorName}</b> {label(x.action)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export type { CallTranscriptSegment };
