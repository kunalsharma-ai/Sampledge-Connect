'use client';
import * as React from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  ChartNoAxesCombined,
  EyeOff,
  Flame,
  GitMerge,
  Inbox,
  Lightbulb,
  Plus,
  Search,
  Settings2,
  StickyNote,
  Trash2,
} from 'lucide-react';
import {
  VOICE_CATEGORIES,
  VOICE_KINDS,
  VOICE_KIND_INFO,
  VOICE_ISSUES,
  VOICE_MODERATION_VIEWS,
  VOICE_PRIORITIES,
  VOICE_PRIORITY_LABELS,
  VOICE_REPORT_REASONS,
  VOICE_STAGES,
  VOICE_STAGE_LABELS,
  VOICE_STATUSES,
  VOICE_STATUS_LABELS,
  VOICE_TEMPLATE_DEFAULTS,
  VOICE_TEMPLATE_KINDS,
  uuidv7,
  voiceSectionLabel,
  type ModerateIdeaRequest,
  type VoiceAnalytics,
  type VoiceDeskSubmission,
  type VoiceKind,
  type VoiceModerationItem,
  type VoiceModerationView,
  type VoicePage,
  type VoicePerson,
  type VoiceRoute,
  type VoiceSettings,
  type VoiceStage,
  type VoiceStatus,
  type VoiceSummary,
} from '@sampledge/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  StateView,
  Switch,
  Textarea,
  cn,
  useToast,
} from '@sampledge/ui';
import { useEngine } from '@/lib/engine';
import { useVoice, useVoiceActions, useVoiceList } from '@/lib/voice';
import { BarChart, HBars } from '../insights/charts';
import {
  CARD,
  KindTile,
  SELECT,
  StagePill,
  Stars,
  StatusPill,
  VoiceEmpty,
  VoiceText,
  chip,
  when,
} from './voice-ui';
import {
  VoiceBodyCard,
  VoiceConversation,
  VoiceFacts,
  VoiceReplyBox,
  VoiceTimeline,
} from './voice-thread';
import { VOICE_DESK_PATH } from '@/lib/voice';

type Tab = 'submissions' | 'ideas' | 'analytics' | 'settings';

/**
 * The team's desk (docs/your-voice.md → Team desk): a workspace's own inside Your Voice, and the
 * SampConnect team's in the console. The server decides what each may see.
 */
export function VoiceDesk({
  scope,
  manage,
  openId = null,
  onOpen,
}: {
  scope: VoiceRoute;
  manage: boolean;
  openId?: string | null;
  onOpen?: (id: string | null) => void;
}) {
  const [tab, setTab] = React.useState<Tab>('submissions');
  const [own, setOwn] = React.useState<string | null>(null);
  const id = onOpen ? openId : own;
  const open = onOpen ?? setOwn;
  const { online } = useEngine().state;
  const tabs: [Tab, string, typeof Inbox][] = [
    ['submissions', 'Submissions', Inbox],
    ...((manage
      ? [
          ['ideas', 'Public ideas', Lightbulb],
          ['analytics', 'Numbers', ChartNoAxesCombined],
          ['settings', 'Settings', Settings2],
        ]
      : []) as [Tab, string, typeof Inbox][]),
  ];
  if (id)
    return (
      <DeskThread
        key={id}
        id={id}
        scope={scope}
        online={online}
        onBack={() => open(null)}
        onOpen={open}
      />
    );
  return (
    <div className="space-y-4" data-testid="voice-desk">
      {tabs.length > 1 ? (
        <div
          role="tablist"
          aria-label="Team desk"
          className="flex gap-2 overflow-x-auto scroll-fade-x"
        >
          {tabs.map(([t, label, Icon]) => (
            <button
              key={t}
              role="tab"
              type="button"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={cn(chip(tab === t), 'inline-flex items-center gap-1.5')}
            >
              <Icon className="size-4" aria-hidden /> {label}
            </button>
          ))}
        </div>
      ) : null}
      {tab === 'submissions' ? (
        <DeskList scope={scope} onOpen={open} />
      ) : tab === 'ideas' ? (
        <Moderation
          scope={scope}
          online={online}
          onOpen={(x) => {
            open(x);
          }}
        />
      ) : tab === 'analytics' ? (
        <Analytics scope={scope} />
      ) : (
        <DeskSettings scope={scope} online={online} />
      )}
    </div>
  );
}

function useTeam(scope: VoiceRoute) {
  return (
    useVoice<{ items: VoicePerson[] }>(`${VOICE_DESK_PATH[scope]}/team`, ['voice']).data?.items ??
    []
  );
}

/** A row of a list of submissions, for the desk and for "My Voice". */
export function SubmissionRow({
  s,
  onOpen,
  team = false,
}: {
  s: VoiceSummary;
  onOpen: () => void;
  team?: boolean;
}) {
  return (
    <li className="sc-voice-in">
      <button
        type="button"
        data-testid="voice-row"
        onClick={onOpen}
        className={cn(
          CARD,
          'group flex w-full items-start gap-3 p-3.5 text-start transition-all hover:-translate-y-0.5 hover:border-accent hover:shadow-md focus-visible:outline-2 focus-visible:outline-accent',
          s.unread && 'border-accent/60 bg-accent-soft',
        )}
      >
        <KindTile kind={s.kind} size={40} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 truncate text-body font-semibold text-text">{s.title}</span>
            {s.unread ? (
              <span className="rounded-full bg-accent px-2 py-0.5 text-meta font-semibold text-accent-fg">
                New
              </span>
            ) : null}
            {team && s.escalated ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-danger/15 px-2 py-0.5 text-meta font-semibold text-danger">
                <Flame className="size-3" aria-hidden /> Urgent
              </span>
            ) : null}
          </span>
          <span className="mt-0.5 block truncate text-label font-normal text-text-muted">
            {s.latestReply
              ? `${s.latestReply.authorName}: ${s.latestReply.text || 'sent a file'}`
              : s.excerpt}
          </span>
          <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-text-muted">
            <span className="font-mono font-semibold text-accent">{s.ref}</span>
            <span>{s.categoryLabel}</span>
            {team ? <span>{s.requesterName}</span> : null}
            {team && s.priority !== 'normal' ? (
              <span className={cn(s.priority !== 'low' && 'font-semibold text-danger')}>
                {VOICE_PRIORITY_LABELS[s.priority]} priority
              </span>
            ) : null}
            <span>{new Date(s.createdAt).toLocaleDateString()}</span>
            {s.assigneeName ? <span>With {s.assigneeName}</span> : null}
            {s.replyCount ? (
              <span>
                {s.replyCount} {s.replyCount === 1 ? 'reply' : 'replies'}
              </span>
            ) : null}
            {s.stars ? <Stars value={s.stars} /> : null}
          </span>
        </span>
        <StatusPill status={s.status} />
      </button>
    </li>
  );
}

function DeskList({ scope, onOpen }: { scope: VoiceRoute; onOpen: (id: string) => void }) {
  const [text, setText] = React.useState('');
  const [f, setF] = React.useState({
    q: '',
    status: 'active',
    kind: '',
    priority: '',
    assignee: '',
    escalated: '',
  });
  React.useEffect(() => {
    const id = setTimeout(() => setF((x) => ({ ...x, q: text.trim() })), 300);
    return () => clearTimeout(id);
  }, [text]);
  const team = useTeam(scope);
  const params = new URLSearchParams(Object.entries(f).filter(([, v]) => v));
  const list = useVoiceList<VoiceSummary>(
    `${VOICE_DESK_PATH[scope]}/submissions?${params}`,
    (s) => s.id,
  );
  const pick = (k: keyof typeof f, label: string, options: [string, string][]) => (
    <select
      aria-label={label}
      className={cn(SELECT, 'w-auto max-w-44')}
      value={f[k]}
      onChange={(e) => setF({ ...f, [k]: e.target.value })}
    >
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <label className="relative min-w-56 flex-1">
          <Search
            className="pointer-events-none absolute start-3 top-3 size-4 text-text-subtle"
            aria-hidden
          />
          <Input
            type="search"
            className="ps-9"
            aria-label="Search submissions"
            placeholder="Reference, title, name or email"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        {pick('status', 'Status', [
          ['active', 'Needs work'],
          ['all', 'Every status'],
          ...VOICE_STATUSES.map((s): [string, string] => [s, VOICE_STATUS_LABELS[s]]),
        ])}
        {pick('kind', 'Kind', [
          ['', 'Every kind'],
          ...VOICE_KINDS.map((k): [string, string] => [k, VOICE_KIND_INFO[k].label]),
        ])}
        {pick('priority', 'Priority', [
          ['', 'Any priority'],
          ...VOICE_PRIORITIES.map((p): [string, string] => [p, VOICE_PRIORITY_LABELS[p]]),
        ])}
        {pick('assignee', 'Assigned to', [
          ['', 'Anyone'],
          ['me', 'Me'],
          ['none', 'Nobody yet'],
          ...team.map((p): [string, string] => [p.userId, p.name]),
        ])}
        <button
          type="button"
          aria-pressed={!!f.escalated}
          onClick={() => setF({ ...f, escalated: f.escalated ? '' : '1' })}
          className={cn(chip(!!f.escalated), 'inline-flex items-center gap-1.5')}
        >
          <Flame className="size-4" aria-hidden /> Urgent
        </button>
      </div>
      {!list.items ? (
        list.error ? (
          <StateView state="error" description={list.error.message} />
        ) : (
          <StateView state="loading" />
        )
      ) : !list.items.length ? (
        <VoiceEmpty
          kind="kudos"
          title={f.status === 'active' && !f.q ? 'All caught up' : 'Nothing matches'}
          text={
            f.status === 'active' && !f.q
              ? 'New submissions show up here as they arrive.'
              : 'Try other filters.'
          }
        />
      ) : (
        <ul className="space-y-2">
          {list.items.map((s) => (
            <SubmissionRow key={s.id} s={s} team onOpen={() => onOpen(s.id)} />
          ))}
        </ul>
      )}
      {list.next ? (
        <Button
          variant="secondary"
          className="mx-auto flex"
          loading={list.loadingMore}
          onClick={() => void list.loadMore()}
        >
          Show more
        </Button>
      ) : null}
    </div>
  );
}

function DeskThread({
  id,
  scope,
  online,
  onBack,
  onOpen,
}: {
  id: string;
  scope: VoiceRoute;
  online: boolean;
  onBack: () => void;
  onOpen: (id: string) => void;
}) {
  const base = VOICE_DESK_PATH[scope];
  const q = useVoice<VoiceDeskSubmission>(`${base}/submissions/${id}`, ['support', 'voice']);
  const actions = useVoiceActions(scope);
  const team = useTeam(scope);
  const { toast } = useToast();
  const [note, setNote] = React.useState('');
  const [merging, setMerging] = React.useState(false);
  const [intoRef, setIntoRef] = React.useState('');
  const [passing, setPassing] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const item = q.data;
  const unread = item?.unread;
  const read = actions.read;
  React.useEffect(() => {
    if (unread) void read(id);
  }, [unread, id, read]);
  const run = async (fn: () => Promise<VoiceDeskSubmission>, done?: string) => {
    setBusy(true);
    try {
      const next = await fn();
      if (next.id === id) q.set(next);
      if (done) toast({ title: done, tone: 'success' });
      return next;
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
      return null;
    } finally {
      setBusy(false);
    }
  };
  if (!item)
    return q.error ? (
      <StateView
        state="error"
        title="Couldn’t open this submission"
        description={q.error.message}
        action={<Button onClick={onBack}>Back</Button>}
      />
    ) : (
      <StateView state="loading" />
    );
  // Passed on: SampConnect looks after it, the workspace follows along.
  const theirs = item.route !== scope;
  const off = busy || !online || theirs;
  const patch = (b: Parameters<typeof actions.update>[1], done?: string) =>
    void run(() => actions.update<VoiceDeskSubmission>(id, b), done);
  return (
    <div className="space-y-5" data-testid="voice-desk-thread">
      <header className="flex items-start gap-3">
        <Button variant="ghost" size="icon" aria-label="Back" onClick={onBack}>
          <ArrowLeft className="rtl:rotate-180" />
        </Button>
        <KindTile kind={item.kind} />
        <div className="min-w-0 flex-1">
          <h2 className="break-words text-h2 text-text">{item.title}</h2>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-meta text-text-muted">
            <span className="font-mono font-semibold text-accent">{item.ref}</span>
            <StatusPill status={item.status} />
            {item.escalated ? <span className="font-semibold text-danger">Urgent</span> : null}
            {item.rating ? <Stars value={item.rating.stars} /> : null}
          </p>
        </div>
      </header>
      {theirs ? (
        <p className="rounded-xl border border-border bg-surface-raised p-3 text-label font-normal text-text">
          You passed this on. The SampConnect team answers it now; you can still follow it and add
          notes.
        </p>
      ) : null}
      {item.mergedInto ? (
        <button
          type="button"
          onClick={() => onOpen(item.mergedInto!.id)}
          className="flex w-full items-center gap-2 rounded-xl border border-border bg-surface-raised p-3 text-start text-label font-normal text-text hover:border-accent"
        >
          <GitMerge className="size-4 text-accent" aria-hidden /> Joined with {item.mergedInto.ref}.
          Answer there.
        </button>
      ) : null}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-5">
          <VoiceBodyCard item={item} />
          <VoiceConversation item={item} mineIs="team" />
          {!item.mergedInto && !theirs ? (
            <VoiceReplyBox
              item={item}
              side={scope}
              rules={{ images: true, video: true, documents: true, maxMb: 25 }}
              label={`Reply to ${item.requesterName}`}
            />
          ) : null}
          <section
            className="rounded-2xl border border-warning/40 bg-warning/10 p-4"
            aria-label="Team notes"
          >
            <h3 className="flex items-center gap-2 text-label font-semibold text-text">
              <StickyNote className="size-4 text-warning" aria-hidden /> Team notes
              <span className="font-normal text-text-muted">
                {item.requesterName} never sees these
              </span>
            </h3>
            <ul className="mt-2 space-y-2">
              {item.notes.map((n) => (
                <li key={n.noteId} className="rounded-lg bg-surface p-2.5">
                  <p className="text-meta text-text-muted">
                    {n.authorName}, {when(n.createdAt)}
                  </p>
                  <VoiceText text={n.text} />
                </li>
              ))}
            </ul>
            <form
              className="mt-2 flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!note.trim()) return;
                void run(() => actions.note<VoiceDeskSubmission>(id, note.trim())).then(
                  (r) => r && setNote(''),
                );
              }}
            >
              <Textarea
                aria-label="Add a team note"
                placeholder="Add a note for the team"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <Button
                type="submit"
                size="sm"
                variant="secondary"
                disabled={!note.trim() || !online}
              >
                Add
              </Button>
            </form>
          </section>
        </div>
        <aside className="space-y-4">
          <section className={cn(CARD, 'space-y-3 p-4')} aria-label="Manage">
            <Field label="Status" htmlFor="desk-status">
              <select
                id="desk-status"
                className={SELECT}
                value={item.status}
                disabled={off || !!item.mergedInto}
                onChange={(e) => patch({ status: e.target.value as VoiceStatus }, 'Status changed')}
              >
                {VOICE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {VOICE_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Assigned to" htmlFor="desk-assignee">
              <select
                id="desk-assignee"
                className={SELECT}
                value={item.assigneeId ?? ''}
                disabled={off}
                onChange={(e) => patch({ assigneeId: e.target.value || null }, 'Assigned')}
              >
                <option value="">Nobody yet</option>
                {item.assigneeId && !team.some((p) => p.userId === item.assigneeId) ? (
                  <option value={item.assigneeId}>{item.assigneeName ?? 'Former member'}</option>
                ) : null}
                {team.map((p) => (
                  <option key={p.userId} value={p.userId}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Priority" htmlFor="desk-priority">
                <select
                  id="desk-priority"
                  className={SELECT}
                  value={item.priority}
                  disabled={off}
                  onChange={(e) => patch({ priority: e.target.value as never })}
                >
                  {VOICE_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {VOICE_PRIORITY_LABELS[p]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Category" htmlFor="desk-category">
                <select
                  id="desk-category"
                  className={SELECT}
                  value={item.categoryId}
                  disabled={off}
                  onChange={(e) => patch({ categoryId: e.target.value })}
                >
                  {!VOICE_CATEGORIES.some((c) => c.id === item.categoryId) ? (
                    <option value={item.categoryId}>{item.categoryLabel}</option>
                  ) : null}
                  {VOICE_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant={item.escalated ? 'danger' : 'secondary'}
                disabled={off}
                onClick={() => patch({ escalated: !item.escalated })}
              >
                <Flame aria-hidden /> {item.escalated ? 'Not urgent' : 'Mark urgent'}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={off || !!item.mergedInto}
                onClick={() => setMerging(true)}
              >
                <GitMerge aria-hidden /> Join a duplicate
              </Button>
              {scope === 'org' && !theirs ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={off}
                  onClick={() => setPassing(true)}
                >
                  <ArrowUpRight aria-hidden /> Pass on to SampConnect
                </Button>
              ) : null}
            </div>
          </section>
          <section className={cn(CARD, 'p-4')} aria-label="Details">
            <VoiceFacts
              item={item}
              extra={[
                ['From', item.requesterName],
                ['Email', item.requesterEmail],
                ['Workspace', item.organizationName],
                ['Department', item.department],
                [
                  'Rating note',
                  item.rating &&
                    [item.rating.comment, item.rating.suggestion].filter(Boolean).join(' · '),
                ],
              ]}
            />
            {item.merged.length ? (
              <div className="mt-3 border-t border-border pt-3 text-label font-normal">
                <p className="text-text-muted">Joined into this one</p>
                {item.merged.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onOpen(m.id)}
                    className="block max-w-full truncate text-accent hover:underline"
                  >
                    {m.ref} {m.title}
                  </button>
                ))}
              </div>
            ) : null}
          </section>
          <section className={cn(CARD, 'p-4')} aria-label="History">
            <h3 className="mb-3 text-label font-semibold text-text">What happened</h3>
            <VoiceTimeline events={item.events} />
          </section>
        </aside>
      </div>
      <Dialog open={merging} onOpenChange={setMerging}>
        <DialogContent
          title="Join a duplicate"
          description="This one is joined into the other. Its author is told, follows every later status change, and any public support moves over."
        >
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => actions.merge<VoiceDeskSubmission>(id, intoRef.trim()), 'Joined').then(
                (r) => {
                  if (!r) return;
                  setMerging(false);
                  onOpen(r.id);
                },
              );
            }}
          >
            <Field label="Reference of the one to keep" htmlFor="desk-merge">
              <Input
                id="desk-merge"
                value={intoRef}
                placeholder="IS-7K3QF2"
                onChange={(e) => setIntoRef(e.target.value)}
              />
            </Field>
            <Button type="submit" loading={busy} disabled={intoRef.trim().length < 4}>
              Join them
            </Button>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={passing} onOpenChange={setPassing}>
        <DialogContent
          title="Pass on to SampConnect?"
          description={`The SampConnect team will see this submission, with its files, replies and the name and email of ${item.requesterName}. Your team notes stay with you. You can’t take it back.`}
        >
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPassing(false)}>
              Cancel
            </Button>
            <Button
              loading={busy}
              onClick={() => {
                patch({ route: 'platform' }, 'Passed on');
                setPassing(false);
              }}
            >
              Pass on
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const MOD_LABEL: Record<VoiceModerationView, string> = {
  review: 'To check',
  live: 'Public',
  reported: 'Reported',
  hidden: 'Hidden',
};

function Moderation({
  scope,
  online,
  onOpen,
}: {
  scope: VoiceRoute;
  online: boolean;
  onOpen: (id: string) => void;
}) {
  const [view, setView] = React.useState<VoiceModerationView>('review');
  const list = useVoiceList<
    VoiceModerationItem,
    VoicePage<VoiceModerationItem> & { counts: Record<VoiceModerationView, number> }
  >(`${VOICE_DESK_PATH[scope]}/ideas?view=${view}`, (i) => i.idea.ideaId, ['voice']);
  return (
    <div className="space-y-3" data-testid="voice-moderation">
      <p className="text-label font-normal text-text-muted">
        Nothing is public until you approve it here. Take out private details before you do; the
        original submission doesn’t change.
      </p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
        {VOICE_MODERATION_VIEWS.map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            onClick={() => setView(v)}
            className={chip(view === v)}
          >
            {MOD_LABEL[v]} {list.data ? `(${list.data.counts[v]})` : ''}
          </button>
        ))}
      </div>
      {!list.items ? (
        list.error ? (
          <StateView state="error" description={list.error.message} />
        ) : (
          <StateView state="loading" />
        )
      ) : !list.items.length ? (
        <VoiceEmpty
          kind="idea"
          title="Nothing here"
          text="Ideas people allow to be shown wait here for you."
        />
      ) : (
        <ul className="space-y-3">
          {list.items.map((m) => (
            <ModerationCard
              key={m.idea.ideaId}
              m={m}
              scope={scope}
              online={online}
              onOpen={() => onOpen(m.submissionId)}
              onChanged={() => void list.refresh()}
            />
          ))}
        </ul>
      )}
      {list.next ? (
        <Button variant="secondary" onClick={() => void list.loadMore()}>
          Show more
        </Button>
      ) : null}
    </div>
  );
}

function ModerationCard({
  m,
  scope,
  online,
  onOpen,
  onChanged,
}: {
  m: VoiceModerationItem;
  scope: VoiceRoute;
  online: boolean;
  onOpen: () => void;
  onChanged: () => void;
}) {
  const { idea } = m;
  const actions = useVoiceActions(scope);
  const { toast } = useToast();
  const [title, setTitle] = React.useState(idea.title);
  const [text, setText] = React.useState(idea.description);
  const [note, setNote] = React.useState(idea.teamNote);
  const [stage, setStage] = React.useState<VoiceStage>(idea.stage);
  const [busy, setBusy] = React.useState(false);
  const save = async (extra: ModerateIdeaRequest = {}, done = 'Saved') => {
    setBusy(true);
    try {
      await actions.moderate(idea.ideaId, {
        title,
        description: text,
        teamNote: note,
        stage,
        ...extra,
      });
      toast({ title: done, tone: 'success' });
      onChanged();
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className={cn(CARD, 'space-y-3 p-4')} data-testid="moderation-card">
      <div className="flex flex-wrap items-center gap-2 text-meta text-text-muted">
        <button
          type="button"
          onClick={onOpen}
          className="font-mono font-semibold text-accent hover:underline"
        >
          {m.ref}
        </button>
        {idea.type === 'idea' ? <StagePill stage={idea.stage} /> : null}
        <span>From {m.requesterName}</span>
        <span>{idea.authorName ? 'Shown with their name' : 'Shown as Anonymous'}</span>
        <span>
          {idea.votes} {idea.votes === 1 ? 'vote' : 'votes'}, {idea.comments}{' '}
          {idea.comments === 1 ? 'comment' : 'comments'}
        </span>
      </div>
      <Input aria-label="Public title" value={title} onChange={(e) => setTitle(e.target.value)} />
      <Textarea
        aria-label="Public text"
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        {idea.type === 'idea' ? (
          <select
            aria-label="Stage"
            className={SELECT}
            value={stage}
            onChange={(e) => setStage(e.target.value as VoiceStage)}
          >
            {VOICE_STAGES.map((s) => (
              <option key={s} value={s}>
                {VOICE_STAGE_LABELS[s]}
              </option>
            ))}
          </select>
        ) : null}
        <Input
          aria-label="Public note from the team"
          placeholder="Public note from the team (optional)"
          maxLength={600}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      {m.reports.length ? (
        <ul className="space-y-1.5 rounded-lg border border-danger/40 bg-danger/10 p-3 text-label font-normal text-text">
          {m.reports.map((r, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="flex-1">
                {VOICE_REPORT_REASONS[r.reason]}
                {r.comment ? `: comment “${r.comment.text}”` : ''}
              </span>
              {r.comment ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={!online}
                  onClick={() =>
                    void actions
                      .removeComment(idea.ideaId, r.comment!.commentId)
                      .then(onChanged)
                      .catch((e: Error) => toast({ title: e.message, tone: 'danger' }))
                  }
                >
                  <Trash2 aria-hidden /> Remove comment
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {m.state !== 'live' ? (
          <Button
            size="sm"
            loading={busy}
            disabled={!online}
            onClick={() => void save({ state: 'live' }, 'Public now')}
          >
            Approve and publish
          </Button>
        ) : (
          <Button size="sm" loading={busy} disabled={!online} onClick={() => void save()}>
            Save
          </Button>
        )}
        {m.reports.length ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={busy || !online}
            onClick={() => void save({ clearReports: true }, 'Reports cleared')}
          >
            It’s fine, clear reports
          </Button>
        ) : null}
        {m.state !== 'hidden' ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={busy || !online}
            onClick={() => void save({ state: 'hidden' }, 'Hidden')}
          >
            <EyeOff aria-hidden /> {m.state === 'live' ? 'Hide' : 'Keep private'}
          </Button>
        ) : null}
      </div>
    </li>
  );
}

const duration = (ms: number) => {
  const min = Math.round(ms / 60_000);
  if (min < 60) return `${Math.max(1, min)} min`;
  const h = min / 60;
  return h < 48 ? `${h.toFixed(1)} hours` : `${(h / 24).toFixed(1)} days`;
};

function Analytics({ scope }: { scope: VoiceRoute }) {
  const [days, setDays] = React.useState(30);
  const { data: a, error } = useVoice<VoiceAnalytics>(
    `${VOICE_DESK_PATH[scope]}/analytics?days=${days}`,
    ['support', 'voice'],
  );
  const card = (title: string, body: React.ReactNode, empty: boolean) => (
    <section className={cn(CARD, 'p-4')}>
      <h3 className="mb-3 text-label font-semibold text-text">{title}</h3>
      {empty ? <p className="text-label font-normal text-text-muted">Nothing yet.</p> : body}
    </section>
  );
  return (
    <div className="space-y-4" data-testid="voice-analytics">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Period">
        {[7, 30, 90, 365].map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={days === d}
            onClick={() => setDays(d)}
            className={chip(days === d)}
          >
            {d === 365 ? 'Last year' : `Last ${d} days`}
          </button>
        ))}
      </div>
      {!a ? (
        error ? (
          <StateView state="error" description={error.message} />
        ) : (
          <StateView state="loading" />
        )
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {(
              [
                ['Received', String(a.total)],
                ['Open', String(a.open)],
                ['Resolved', String(a.resolved)],
                [
                  'Average first answer',
                  a.avgFirstResponseMs === null ? 'No answers yet' : duration(a.avgFirstResponseMs),
                ],
                [
                  'Satisfaction',
                  a.ratings.average === null ? 'No ratings yet' : `${a.ratings.average} of 5`,
                ],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className={cn(CARD, 'p-4')}>
                <dt className="text-meta text-text-muted">{k}</dt>
                <dd className="mt-1 text-h3 text-text">{v}</dd>
              </div>
            ))}
          </dl>
          {card(
            'Received and resolved each day',
            <BarChart
              labels={a.daily.map((d) => d.date)}
              formatLabel={(d) =>
                new Date(`${d}T00:00:00`).toLocaleDateString(undefined, {
                  day: 'numeric',
                  month: 'short',
                })
              }
              series={[
                { label: 'Received', values: a.daily.map((d) => d.received) },
                { label: 'Resolved', values: a.daily.map((d) => d.resolved) },
              ]}
            />,
            !a.daily.some((d) => d.received || d.resolved),
          )}
          <div className="grid gap-4 md:grid-cols-2">
            {card(
              'What people send',
              <HBars
                items={a.byKind.map((k) => ({
                  key: k.kind,
                  label: VOICE_KIND_INFO[k.kind].label,
                  value: k.count,
                }))}
              />,
              !a.total,
            )}
            {card(
              'Most reported parts of the app',
              <HBars
                items={a.sections.map((s) => ({
                  key: s.sectionId,
                  label: voiceSectionLabel(s.sectionId) ?? s.sectionId,
                  value: s.count,
                }))}
              />,
              !a.sections.length,
            )}
            {card(
              'Common problems',
              <HBars
                items={a.issues.map((s) => ({
                  key: s.issueType,
                  label: VOICE_ISSUES.find((i) => i.id === s.issueType)?.label ?? s.issueType,
                  value: s.count,
                }))}
              />,
              !a.issues.length,
            )}
            {card(
              'Most supported public ideas (all time)',
              <HBars
                items={a.topIdeas.map((i) => ({
                  key: i.ideaId,
                  label: i.title,
                  value: i.votes,
                  note: VOICE_STAGE_LABELS[i.stage],
                }))}
              />,
              !a.topIdeas.length,
            )}
            {card(
              `Ratings (${a.ratings.count})`,
              <HBars
                items={[5, 4, 3, 2, 1].map((n) => ({
                  key: String(n),
                  label: `${n} ${n === 1 ? 'star' : 'stars'}`,
                  value: a.ratings.byStars[n - 1]!,
                }))}
              />,
              !a.ratings.count,
            )}
          </div>
        </>
      )}
    </div>
  );
}

const TEMPLATE_LABEL = {
  received: 'When something is received',
  reply: 'When you answer',
  status: 'When the status changes',
} as const;

function DeskSettings({ scope, online }: { scope: VoiceRoute; online: boolean }) {
  const q = useVoice<VoiceSettings>(`${VOICE_DESK_PATH[scope]}/settings`, ['voice']);
  const actions = useVoiceActions(scope);
  const { directory } = useEngine();
  const { toast } = useToast();
  const [edit, setEdit] = React.useState<VoiceSettings | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [own, setOwn] = React.useState('');
  const [ownKind, setOwnKind] = React.useState<VoiceKind>('feedback');
  const s = edit ?? q.data;
  if (!s)
    return q.error ? (
      <StateView state="error" description={q.error.message} />
    ) : (
      <StateView state="loading" />
    );
  const set = (p: Partial<VoiceSettings>) => setEdit({ ...s, ...p });
  const row = (label: string, checked: boolean, onChange: (v: boolean) => void, hint?: string) => (
    <div className="flex items-center gap-3 py-2">
      <span className="flex-1 text-label font-normal text-text">
        {label}
        {hint ? <span className="block text-meta text-text-muted">{hint}</span> : null}
      </span>
      <Switch label={label} checked={checked} onChange={onChange} />
    </div>
  );
  const box = (title: string, body: React.ReactNode) => (
    <section className={cn(CARD, 'p-4')}>
      <h3 className="mb-2 text-label font-semibold text-text">{title}</h3>
      {body}
    </section>
  );
  const people = [...directory.values()].filter((p) => !s.agentIds.includes(p.userId));
  return (
    <form
      data-testid="voice-settings"
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          q.set(await actions.saveSettings(s));
          setEdit(null);
          toast({ title: 'Saved', tone: 'success' });
        } catch (err) {
          toast({ title: (err as Error).message, tone: 'danger' });
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="grid gap-4 lg:grid-cols-2">
        {box(
          'Who and what',
          <>
            <Field label="Who can send" htmlFor="vs-who">
              <select
                id="vs-who"
                className={SELECT}
                value={s.whoCanSubmit}
                onChange={(e) =>
                  set({ whoCanSubmit: e.target.value as VoiceSettings['whoCanSubmit'] })
                }
              >
                <option value="everyone">Everyone, guests too</option>
                <option value="members">Members, not guests</option>
                <option value="admins">Admins only</option>
              </select>
            </Field>
            {row(
              'IdeaSphere',
              s.ideas,
              (ideas) => set({ ideas }),
              scope === 'org'
                ? 'People here can see and support public ideas'
                : 'Ideas sent to SampConnect can be public',
            )}
            {row('Comments on public ideas', s.comments, (comments) => set({ comments }))}
            {row('Ask for a rating when resolved', s.askRating, (askRating) => set({ askRating }))}
            <Field
              label="Usual answer time (optional)"
              htmlFor="vs-time"
              hint="Shown to people word for word. Leave it empty to promise nothing."
            >
              <Input
                id="vs-time"
                maxLength={80}
                placeholder="Usually within 2 working days"
                value={s.responseTime}
                onChange={(e) => set({ responseTime: e.target.value })}
              />
            </Field>
          </>,
        )}
        {box(
          'Files people can add',
          <>
            {row('Pictures', s.files.images, (images) => set({ files: { ...s.files, images } }))}
            {row('Videos and screen recordings', s.files.video, (video) =>
              set({ files: { ...s.files, video } }),
            )}
            {row('Documents', s.files.documents, (documents) =>
              set({ files: { ...s.files, documents } }),
            )}
            <Field label="Largest file (MB)" htmlFor="vs-mb">
              <Input
                id="vs-mb"
                type="number"
                min={1}
                max={200}
                value={s.files.maxMb}
                onChange={(e) =>
                  set({
                    files: {
                      ...s.files,
                      maxMb: Math.min(200, Math.max(1, Number(e.target.value) || 1)),
                    },
                  })
                }
              />
            </Field>
          </>,
        )}
        {box(
          'Categories',
          <>
            <div className="flex flex-wrap gap-2">
              {[...VOICE_CATEGORIES, ...s.customCategories].map((c) => {
                const on = !s.hiddenCategories.includes(c.id);
                const custom = c.id.startsWith('c-');
                return (
                  <span key={c.id} className="inline-flex items-center">
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        set({
                          hiddenCategories: on
                            ? [...s.hiddenCategories, c.id]
                            : s.hiddenCategories.filter((x) => x !== c.id),
                        })
                      }
                      className={chip(on)}
                    >
                      {c.label}
                    </button>
                    {custom ? (
                      <button
                        type="button"
                        aria-label={`Remove ${c.label}`}
                        className="rounded p-1.5 text-text-muted hover:text-danger"
                        onClick={() =>
                          set({
                            customCategories: s.customCategories.filter((x) => x.id !== c.id),
                          })
                        }
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    ) : null}
                  </span>
                );
              })}
            </div>
            <div className="mt-3 flex gap-2">
              <Input
                aria-label="New category"
                placeholder="New category"
                maxLength={40}
                value={own}
                onChange={(e) => setOwn(e.target.value)}
              />
              <select
                aria-label="Kind of the new category"
                className={cn(SELECT, 'w-auto')}
                value={ownKind}
                onChange={(e) => setOwnKind(e.target.value as VoiceKind)}
              >
                {VOICE_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {VOICE_KIND_INFO[k].label}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                size="icon"
                variant="secondary"
                aria-label="Add category"
                disabled={own.trim().length < 2 || s.customCategories.length >= 20}
                onClick={() => {
                  set({
                    customCategories: [
                      ...s.customCategories,
                      {
                        id: `c-${uuidv7().replace(/-/g, '').slice(-12)}`,
                        label: own.trim(),
                        kind: ownKind,
                      },
                    ],
                  });
                  setOwn('');
                }}
              >
                <Plus />
              </Button>
            </div>
          </>,
        )}
        {scope === 'org'
          ? box(
              'People who answer',
              <>
                <p className="text-meta text-text-muted">
                  Super admins and admins with the Your Voice permission always can. Add members who
                  should answer too; they see submissions, but not settings or numbers.
                </p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {s.agentIds.map((id) => (
                    <li key={id}>
                      <button
                        type="button"
                        aria-label={`Remove ${directory.get(id)?.displayName ?? 'member'}`}
                        onClick={() => set({ agentIds: s.agentIds.filter((x) => x !== id) })}
                        className={cn(chip(true), 'inline-flex items-center gap-1.5')}
                      >
                        {directory.get(id)?.displayName ?? 'Member'}
                        <Trash2 className="size-3.5" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
                <select
                  aria-label="Add a person"
                  className={cn(SELECT, 'mt-2')}
                  value=""
                  onChange={(e) =>
                    e.target.value && set({ agentIds: [...s.agentIds, e.target.value] })
                  }
                >
                  <option value="">Add a person</option>
                  {people.map((p) => (
                    <option key={p.userId} value={p.userId}>
                      {p.displayName}
                    </option>
                  ))}
                </select>
              </>,
            )
          : null}
        {box(
          'Notifications in the app',
          <>
            {row('Confirm to the author', s.notify.received, (received) =>
              set({ notify: { ...s.notify, received } }),
            )}
            {row('New answers', s.notify.reply, (reply) => set({ notify: { ...s.notify, reply } }))}
            {row('Status changes', s.notify.status, (status) =>
              set({ notify: { ...s.notify, status } }),
            )}
            {scope === 'org'
              ? row('Tell the team about new submissions', s.notify.team, (t) =>
                  set({ notify: { ...s.notify, team: t } }),
                )
              : null}
            {row('Public ideas: news for followers', s.notify.ideas, (ideas) =>
              set({ notify: { ...s.notify, ideas } }),
            )}
          </>,
        )}
        {box(
          'Emails to the author',
          <>
            <p className="text-meta text-text-muted">
              Each person can switch these off for themselves. Emails never contain the answer.
            </p>
            {VOICE_TEMPLATE_KINDS.map((k) => (
              <React.Fragment key={k}>
                {row(TEMPLATE_LABEL[k], s.email[k], (v) => set({ email: { ...s.email, [k]: v } }))}
              </React.Fragment>
            ))}
          </>,
        )}
      </div>
      {box(
        'Words of notifications and emails',
        <div className="space-y-3">
          <p className="text-meta text-text-muted">
            {'{name}'}, {'{ref}'}, {'{title}'} and {'{status}'} are filled in. Leave a box empty to
            use the standard words.
          </p>
          {VOICE_TEMPLATE_KINDS.map((k) => (
            <Field key={k} label={TEMPLATE_LABEL[k]} htmlFor={`vs-t-${k}`}>
              <Input
                id={`vs-t-${k}`}
                maxLength={300}
                placeholder={VOICE_TEMPLATE_DEFAULTS[k]}
                value={s.templates[k]}
                onChange={(e) => set({ templates: { ...s.templates, [k]: e.target.value } })}
              />
            </Field>
          ))}
        </div>,
      )}
      <div className="flex justify-end gap-2">
        {edit ? (
          <Button type="button" variant="ghost" onClick={() => setEdit(null)}>
            Undo changes
          </Button>
        ) : null}
        <Button type="submit" loading={busy} disabled={!edit || !online}>
          Save settings
        </Button>
      </div>
    </form>
  );
}

/** The console's page (docs/super-admin.md → Support). */
export function PlatformVoiceTab({ manage }: { manage: boolean }) {
  return (
    <div className="space-y-4">
      <header className="flex items-center gap-3">
        <KindTile kind="feedback" />
        <div>
          <h2 className="text-h2 text-text">Your Voice</h2>
          <p className="text-label font-normal text-text-muted">
            Questions, problems, ideas and thank-yous sent to the SampConnect team.
          </p>
        </div>
      </header>
      <VoiceDesk scope="platform" manage={manage} />
    </div>
  );
}
