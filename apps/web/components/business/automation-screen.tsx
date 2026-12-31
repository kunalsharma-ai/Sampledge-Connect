'use client';
import * as React from 'react';
import {
  ArrowLeft,
  BellRing,
  ClipboardCheck,
  Copy,
  FlaskConical,
  GitBranch,
  GripVertical,
  ListPlus,
  Mail,
  MessageCircle,
  MessageSquareText,
  Pause,
  Play,
  Plus,
  ScrollText,
  Send,
  Sparkles,
  Tags,
  Timer,
  Trash2,
  UserCog,
  UserPlus,
  UsersRound,
  Workflow as WorkflowIcon,
  X,
  Zap,
  MessagesSquare,
  CheckCheck,
  Headset,
  History,
  Hourglass,
  RotateCcw,
  Webhook,
} from 'lucide-react';
import {
  BROADCAST_CHANNELS,
  CHANNEL_GUIDES,
  CONDITION_KINDS,
  CONDITION_LABELS,
  CONDITION_NEEDS_VALUE,
  ENROLLMENT_LABELS,
  EVENT_CONDITIONS,
  LEAD_SOURCES,
  LEAD_SOURCE_LABELS,
  LIFECYCLE_LABELS,
  BOOKING_STEPS,
  BOOKING_STEP_LABELS,
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  LIFECYCLE_STAGES,
  REENTRY,
  REENTRY_LABELS,
  STEP_GROUPS,
  STEP_LABELS,
  TRIGGER_LABELS,
  WORKFLOW_RECIPES,
  WORKFLOW_STATUS_LABELS,
  WorkflowTriggerSchema,
  comesRound,
  conditionText,
  workflowStepText,
  workflowTriggerText,
  type AutomationNames,
  type BroadcastChannel,
  type ConsentChannel,
  type Condition,
  type EnrollmentStatus,
  type StepType,
  type Workflow,
  type WorkflowLogEntry,
  type WorkflowRun,
  type WorkflowStatus,
  type WorkflowStep,
  type WorkflowStepOf,
  type WorkflowTestResult,
  type WorkflowTrigger,
} from '@sampledge/contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  StateView,
  Textarea,
  cn,
  useToast,
  PersonLink,
} from '@sampledge/ui';
import { Duration, MoreStepFields, MoreTriggerFields, selectCls } from './automation-fields';
import { useBusinessChange } from '@/lib/business';
import { useAutomationApi, type AutomationApi, type AutomationOptions } from '@/lib/automation';
import {
  canMove,
  chain,
  insert,
  move,
  newStepId,
  remove,
  replace,
  slotKey,
  type Graph,
  type Slot,
} from '@/lib/workflow-graph';

type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';
type Draft = Pick<
  Workflow,
  | 'name'
  | 'description'
  | 'trigger'
  | 'filters'
  | 'start'
  | 'steps'
  | 'reentry'
  | 'reentryDays'
  | 'exitOnReply'
  | 'fallback'
  | 'utmCampaign'
>;

const STATUS_TONE: Record<WorkflowStatus, Tone> = {
  draft: 'neutral',
  active: 'success',
  paused: 'warning',
};
const RUN_TONE: Record<EnrollmentStatus, Tone> = {
  running: 'accent',
  waiting: 'accent',
  paused: 'warning',
  completed: 'success',
  exited: 'neutral',
  failed: 'danger',
};
const STEP_ICON: Record<StepType, React.ComponentType<{ className?: string }>> = {
  send: Send,
  wait: Timer,
  if: GitBranch,
  update_contact: Tags,
  audience: ListPlus,
  assign_owner: UserCog,
  follow_up: ClipboardCheck,
  notify: BellRing,
  wait_reply: Hourglass,
  reply_chat: MessagesSquare,
  assign_chat: Headset,
  close_chat: CheckCheck,
  add_to_crm: UserPlus,
  start_workflow: WorkflowIcon,
  webhook: Webhook,
};
const STEP_COLOR: Record<StepType, string> = {
  send: 'from-[#c2410c] to-[#be185d]',
  wait: 'from-[#475569] to-[#334155]',
  if: 'from-[#7c3aed] to-[#4f46e5]',
  update_contact: 'from-[#0f766e] to-[#0e7490]',
  audience: 'from-[#0369a1] to-[#1d4ed8]',
  assign_owner: 'from-[#a16207] to-[#c2410c]',
  follow_up: 'from-[#15803d] to-[#0f766e]',
  notify: 'from-[#db2777] to-[#9333ea]',
  wait_reply: 'from-[#475569] to-[#4f46e5]',
  reply_chat: 'from-[#be185d] to-[#7c3aed]',
  assign_chat: 'from-[#a16207] to-[#be185d]',
  close_chat: 'from-[#15803d] to-[#4d7c0f]',
  add_to_crm: 'from-[#0e7490] to-[#1d4ed8]',
  start_workflow: 'from-[#4f46e5] to-[#0369a1]',
  webhook: 'from-[#334155] to-[#0f766e]',
};
const TRIGGER_GROUPS: { label: string; types: WorkflowTrigger['type'][] }[] = [
  {
    label: 'CRM',
    types: ['contact_added', 'lifecycle_changed', 'tag_added', 'deal_stage_changed', 'inactive'],
  },
  {
    label: 'Conversations and chatbot',
    types: ['enquiry', 'bot_option', 'asked_human', 'chat_resolved'],
  },
  {
    label: 'Broadcasts',
    types: ['message_sent', 'link_clicked', 'answered', 'finished', 'replied', 'unsubscribed'],
  },
  { label: 'Orders', types: ['order_placed', 'order_status', 'order_paid'] },
  { label: 'Bookings', types: ['booking_made', 'booking_status'] },
  { label: 'Loyalty and feedback', types: ['level_reached', 'feedback_given'] },
  { label: 'Your website', types: ['form_sent'] },
  { label: 'SampConnect', types: ['joined', 'connected'] },
  { label: 'Date or by hand', types: ['date', 'yearly_date', 'manual'] },
];
const CH_ICON: Record<BroadcastChannel, React.ComponentType<{ className?: string }>> = {
  sampconnect: MessagesSquare,
  whatsapp: MessageCircle,
  email: Mail,
  sms: MessageSquareText,
};
const CHANNELS: ConsentChannel[] = ['whatsapp', 'email', 'sms'];
const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString(undefined, {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      })
    : '—';
const tagList = (s: string) =>
  [
    ...new Set(
      s
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ].slice(0, 10);

function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    let live = true;
    fn().then(
      (d) => live && (setData(d), setError(null)),
      (e: unknown) => live && setError(errText(e)),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { data, error };
}

const blank = (): Draft => ({
  name: 'Untitled workflow',
  description: '',
  trigger: WorkflowTriggerSchema.parse({ type: 'contact_added' }),
  filters: [],
  start: null,
  steps: [],
  reentry: 'once',
  reentryDays: 30,
  exitOnReply: true,
  fallback: 'there',
  utmCampaign: '',
});

const toDraft = (w: Draft): Draft => ({
  name: w.name,
  description: w.description,
  trigger: w.trigger,
  filters: w.filters,
  start: w.start,
  steps: w.steps,
  reentry: w.reentry,
  reentryDays: w.reentryDays,
  exitOnReply: w.exitOnReply,
  fallback: w.fallback,
  utmCampaign: w.utmCampaign,
});

/** Names behind the ids in a workflow, for the shared summaries in contracts. */
function namesOf(o: AutomationOptions | null): AutomationNames {
  return {
    stages: new Map(o?.stages.map((x) => [x.id, x.name])),
    broadcasts: new Map(o?.broadcasts.map((x) => [x.id, x.name])),
    templates: new Map(o?.templates.map((x) => [x.id, x.name])),
    audiences: new Map(o?.audiences.map((x) => [x.id, x.name])),
    people: new Map(
      [...(o?.agents ?? []), ...(o?.team ?? [])].map((x) => [x.userId, x.displayName]),
    ),
    bots: new Map(o?.chatbots.map((x) => [x.id, x.name])),
    teams: new Map(o?.teams.map((x) => [x.id, x.name])),
    workflows: new Map(o?.workflows.map((x) => [x.id, x.name])),
  };
}
const triggerText = (t: WorkflowTrigger, o: AutomationOptions | null) =>
  workflowTriggerText(t, namesOf(o));
const stepSummary = (st: WorkflowStep, o: AutomationOptions | null) =>
  workflowStepText(st, namesOf(o));

function newStep(type: StepType, id: string): WorkflowStep {
  switch (type) {
    case 'send':
      return { id, next: null, type, content: [{ channel: 'email', templateId: '' }] };
    case 'wait':
      return { id, next: null, type, amount: 1, unit: 'days' };
    case 'if':
      return {
        id,
        next: null,
        type,
        match: 'all',
        conditions: [{ kind: 'replied', value: '', negate: false }],
        yes: null,
        no: null,
      };
    case 'update_contact':
      return { id, next: null, type, lifecycle: null, addTags: [], removeTags: [] };
    case 'audience':
      return { id, next: null, type, action: 'add', audienceId: '' };
    case 'assign_owner':
      return { id, next: null, type, userIds: [], keepExisting: true };
    case 'follow_up':
      return { id, next: null, type, text: 'Follow up', dueInDays: 1, assignee: 'owner' };
    case 'notify':
      return { id, next: null, type, to: ['owner'], text: '' };
    case 'wait_reply':
      return { id, next: null, type, for: 'reply', amount: 1, unit: 'days' };
    case 'reply_chat':
      return { id, next: null, type, text: '', links: [] };
    case 'assign_chat':
      return { id, next: null, type, teamId: null, userId: null, priority: null };
    case 'close_chat':
      return { id, next: null, type };
    case 'add_to_crm':
      return { id, next: null, type, addTags: [] };
    case 'start_workflow':
      return { id, next: null, type, workflowId: '' };
    case 'webhook':
      return { id, next: null, type, url: '', retries: 3 };
  }
}

/**
 * Business → Automation (docs/automation.md): workflows that react to the CRM and to
 * campaigns. Every step here runs for real; a test run shows what would happen to one contact
 * without sending or changing anything.
 */
export function AutomationScreen({
  onOpenCrmContact,
  focusId,
  onFocusHandled,
}: {
  onOpenCrmContact?: (id: string) => void;
  /** Opens this workflow (e.g. from a campaign). */
  focusId?: string | null;
  onFocusHandled?: () => void;
}) {
  const api = useAutomationApi();
  const [tick, setTick] = React.useState(0);
  const refresh = React.useCallback(() => setTick((t) => t + 1), []);
  useBusinessChange(['workflows', 'templates', 'audiences', 'pipeline', 'chatbots'], refresh);
  const { data: options } = useLoad<AutomationOptions>(() => api.options(), [api, tick]);
  const [open, setOpen] = React.useState<{ id: string | null; draft?: Draft } | null>(null);
  const [picking, setPicking] = React.useState(false);
  React.useEffect(() => {
    if (!focusId) return;
    setOpen({ id: focusId });
    onFocusHandled?.();
  }, [focusId, onFocusHandled]);

  return (
    <main
      className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0"
      aria-label="Automation"
      data-testid="automation-screen"
    >
      {open ? (
        <Editor
          api={api}
          id={open.id}
          initial={open.draft}
          options={options}
          tick={tick}
          onBack={() => {
            setOpen(null);
            refresh();
          }}
          onSaved={(id) => setOpen({ id })}
          onOpenCrmContact={onOpenCrmContact}
        />
      ) : (
        <>
          <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 md:px-6">
            <span className="grid size-9 place-items-center rounded-lg bg-[linear-gradient(135deg,#7c3aed,#db2777)] text-white shadow-sm">
              <WorkflowIcon className="size-4" />
            </span>
            <div className="min-w-0">
              <h1 className="font-display text-h3 text-text">Automation</h1>
              <p className="text-meta text-text-subtle">
                When something happens, send, wait, branch, tag, assign and tell the team
              </p>
            </div>
            <div className="flex-1" />
            <Button size="sm" onClick={() => setPicking(true)} data-testid="workflow-new">
              <Plus /> New workflow
            </Button>
          </header>
          <WorkflowList
            api={api}
            tick={tick}
            options={options}
            onOpen={(id) => setOpen({ id })}
            onNew={() => setPicking(true)}
          />
        </>
      )}
      {picking ? (
        <RecipePicker
          onClose={() => setPicking(false)}
          onPick={(d) => {
            setPicking(false);
            setOpen({ id: null, draft: d });
          }}
        />
      ) : null}
    </main>
  );
}

// ─── list ──────────────────────────────────────────────────────────────────

function WorkflowList({
  api,
  tick,
  options,
  onOpen,
  onNew,
}: {
  api: AutomationApi;
  tick: number;
  options: AutomationOptions | null;
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const [filter, setFilter] = React.useState('');
  const { data, error } = useLoad<Workflow[]>(() => api.list(filter), [api, tick, filter]);
  const totals = (data ?? []).reduce(
    (a, w) => ({
      on: a.on + (w.status === 'active' ? 1 : 0),
      inside: a.inside + w.counts.inside,
      entered: a.entered + w.counts.entered,
    }),
    { on: 0, inside: 0, entered: 0 },
  );
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <div className="mx-auto grid w-full max-w-5xl gap-3 p-4 md:p-6">
        {!filter && data?.length ? (
          <div className="grid grid-cols-3 gap-3">
            {[
              [
                'Workflows on',
                options?.maxActive != null
                  ? `${options.active} of ${options.maxActive}`
                  : totals.on,
              ],
              ['People in them now', totals.inside],
              ['Have entered', totals.entered],
            ].map(([k, v]) => (
              <div key={k as string} className="rounded-xl border border-border bg-surface p-4">
                <div className="text-meta text-text-subtle">{k}</div>
                <div className="mt-1 font-display text-h2 tabular-nums text-text">{v}</div>
              </div>
            ))}
          </div>
        ) : null}
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show">
          {[
            ['', 'All'],
            ['active', 'On'],
            ['paused', 'Paused'],
            ['draft', 'Drafts'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={filter === id}
              onClick={() => setFilter(id!)}
              className={cn(
                'rounded-full border px-3 py-1 text-meta',
                filter === id
                  ? 'border-accent bg-accent/10 text-text'
                  : 'border-border text-text-muted',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {!data ? (
          error ? (
            <StateView state="error" description={error} />
          ) : (
            <StateView state="loading" title="Loading workflows" />
          )
        ) : data.length ? (
          data.map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={() => onOpen(w.id)}
              className="flex w-full flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-3 text-start transition-colors hover:bg-surface-2"
              data-testid="workflow-row"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-surface-2 text-accent">
                <Zap className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-label font-semibold text-text">{w.name}</span>
                  <Badge tone={STATUS_TONE[w.status]}>{WORKFLOW_STATUS_LABELS[w.status]}</Badge>
                  {w.status !== 'active' && w.problems.length ? (
                    <Badge tone="warning">{w.problems.length} to fix</Badge>
                  ) : null}
                </div>
                <div className="mt-0.5 truncate text-meta text-text-subtle">
                  {triggerText(w.trigger, options)} · {w.steps.length} step
                  {w.steps.length === 1 ? '' : 's'} · by {w.createdBy?.displayName}
                </div>
              </div>
              <div className="grid grid-cols-4 gap-4 text-center text-meta">
                {[
                  ['In it now', w.counts.inside],
                  ['Entered', w.counts.entered],
                  ['Finished', w.counts.completed],
                  ['Left early', w.counts.exited],
                ].map(([k, v]) => (
                  <div key={k as string}>
                    <div className="font-semibold tabular-nums text-text">{v}</div>
                    <div className="text-text-subtle">{k}</div>
                  </div>
                ))}
              </div>
            </button>
          ))
        ) : (
          <StateView
            state="empty"
            title={filter ? 'Nothing here' : 'No workflows yet'}
            description="Start from a ready-made workflow (welcome new leads, follow up when there is no reply, win back quiet contacts) or build your own."
            action={
              filter ? undefined : (
                <Button size="sm" onClick={onNew}>
                  <Sparkles /> Start a workflow
                </Button>
              )
            }
          />
        )}
      </div>
    </div>
  );
}

function RecipePicker({ onClose, onPick }: { onClose: () => void; onPick: (d: Draft) => void }) {
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        title="New workflow"
        description="Start blank or from a ready-made workflow. Nothing runs until you turn it on."
        className="w-[min(760px,calc(100vw-2rem))]"
      >
        <div
          className="grid max-h-[70vh] gap-2 overflow-y-auto pe-1 sm:grid-cols-2"
          data-testid="recipe-picker"
        >
          <button
            type="button"
            onClick={() => onPick(blank())}
            className="rounded-xl border border-dashed border-border-strong p-4 text-start hover:bg-surface-2"
          >
            <div className="flex items-center gap-2 text-label font-semibold text-text">
              <Plus className="size-4" /> Blank workflow
            </div>
            <p className="mt-1 text-meta text-text-subtle">
              Pick a trigger and add steps yourself.
            </p>
          </button>
          {WORKFLOW_RECIPES.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() =>
                onPick({
                  ...blank(),
                  name: r.name,
                  description: r.description,
                  trigger: r.trigger,
                  start: r.start,
                  steps: r.steps,
                  exitOnReply: r.exitOnReply,
                })
              }
              className="rounded-xl border border-border bg-surface p-4 text-start hover:bg-surface-2"
            >
              <div className="flex items-center gap-2 text-label font-semibold text-text">
                <Sparkles className="size-4 text-accent" /> {r.name}
              </div>
              <p className="mt-1 text-meta text-text-subtle">{r.description}</p>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── editor ────────────────────────────────────────────────────────────────

type EditorTab = 'build' | 'people' | 'log' | 'versions';

function Editor({
  api,
  id,
  initial,
  options,
  tick,
  onBack,
  onSaved,
  onOpenCrmContact,
}: {
  api: AutomationApi;
  id: string | null;
  initial?: Draft;
  options: AutomationOptions | null;
  tick: number;
  onBack: () => void;
  onSaved: (id: string) => void;
  onOpenCrmContact?: (id: string) => void;
}) {
  const { toast } = useToast();
  const [own, setOwn] = React.useState(0);
  const { data: w, error } = useLoad<Workflow | null>(
    () => (id ? api.get(id) : Promise.resolve(null)),
    [api, id, tick, own],
  );
  const [draft, setDraft] = React.useState<Draft | null>(initial ?? null);
  const [dirty, setDirty] = React.useState(!id);
  const [tab, setTab] = React.useState<EditorTab>('build');
  const [busy, setBusy] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [adding, setAdding] = React.useState(false);
  React.useEffect(() => {
    if (w && !dirty) setDraft(toDraft(w));
  }, [w, dirty]);
  const editable = !w || w.can.edit;
  const change = (d: Draft) => {
    setDraft(d);
    setDirty(true);
  };
  const act = async <T,>(fn: () => Promise<T>, done: string): Promise<T | undefined> => {
    setBusy(true);
    try {
      const r = await fn();
      toast({ title: done, tone: 'success' });
      setOwn((x) => x + 1);
      return r;
    } catch (e) {
      toast({ title: 'Couldn’t do that', description: errText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    if (!draft) return;
    const saved = await act(() => (id ? api.update(id, draft) : api.create(draft)), 'Saved');
    if (saved) {
      setDirty(false);
      if (!id) onSaved(saved.id);
    }
  };
  if (id && !w)
    return error ? (
      <StateView state="error" description={error} />
    ) : (
      <StateView state="loading" title="Loading the workflow" />
    );
  if (!draft) return null;
  const graph: Graph = { start: draft.start, steps: draft.steps };
  const setGraph = (g: Graph) => change({ ...draft, start: g.start, steps: g.steps });

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="workflow-editor">
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2.5 md:px-5">
        <Button size="icon-sm" variant="ghost" onClick={onBack} aria-label="Back to workflows">
          <ArrowLeft />
        </Button>
        <Input
          aria-label="Workflow name"
          value={draft.name}
          disabled={!editable}
          onChange={(e) => change({ ...draft, name: e.target.value })}
          className="h-9 max-w-xs font-semibold"
        />
        {w ? (
          <Badge tone={STATUS_TONE[w.status]}>{WORKFLOW_STATUS_LABELS[w.status]}</Badge>
        ) : (
          <Badge>Not saved</Badge>
        )}
        <div className="flex-1" />
        {editable ? (
          <Button
            size="sm"
            variant={dirty ? 'primary' : 'secondary'}
            disabled={!dirty || busy}
            onClick={save}
            data-testid="workflow-save"
          >
            Save
          </Button>
        ) : null}
        {w ? (
          <>
            <Button
              size="sm"
              variant="secondary"
              disabled={dirty}
              onClick={() => setTesting(true)}
              data-testid="workflow-test"
            >
              <FlaskConical /> Test
            </Button>
            {w.status === 'active' ? (
              <>
                <Button size="sm" variant="secondary" onClick={() => setAdding(true)}>
                  <UserPlus /> Add people
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => act(() => api.pause(w.id), 'Paused')}
                >
                  <Pause /> Pause
                </Button>
              </>
            ) : w.can.activate ? (
              <Button
                size="sm"
                disabled={busy || dirty || w.problems.length > 0}
                onClick={() => act(() => api.activate(w.id), 'Workflow is on')}
                data-testid="workflow-activate"
              >
                <Play /> Turn on
              </Button>
            ) : null}
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Duplicate"
              onClick={async () => {
                const d = await act(() => api.duplicate(w.id), 'Copied as a draft');
                if (d) onSaved(d.id);
              }}
            >
              <Copy />
            </Button>
            {w.can.edit ? (
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Delete workflow"
                onClick={async () => {
                  if (!window.confirm(`Delete “${w.name}”? People in it leave it.`)) return;
                  if (await act(() => api.remove(w.id), 'Deleted')) onBack();
                }}
              >
                <Trash2 />
              </Button>
            ) : null}
          </>
        ) : null}
      </header>
      {w ? (
        <nav
          className="flex gap-1 border-b border-border px-3 md:px-5"
          aria-label="Workflow sections"
        >
          {(
            [
              ['build', 'Workflow', WorkflowIcon],
              ['people', `People · ${w.counts.inside} in it`, UsersRound],
              ['log', 'Log', ScrollText],
              ['versions', 'Versions', History],
            ] as const
          ).map(([k, label, Icon]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              aria-current={tab === k ? 'page' : undefined}
              className={cn(
                'flex h-10 items-center gap-1.5 border-b-2 px-3 text-label',
                tab === k
                  ? 'border-accent text-text'
                  : 'border-transparent text-text-muted hover:text-text',
              )}
            >
              <Icon className="size-4" /> {label}
            </button>
          ))}
        </nav>
      ) : null}
      <div className="min-h-0 flex-1 overflow-auto">
        {tab === 'build' ? (
          <div className="mx-auto grid w-full max-w-4xl gap-3 p-4 md:p-6">
            {w && w.status === 'active' ? (
              <p className="rounded-lg border border-border bg-surface-2 px-3 py-2 text-meta text-text-muted">
                This workflow is on. Pause it to change it; people in it wait where they are.
                {w.nextFireAt ? ` It starts next on ${when(w.nextFireAt)}.` : ''}
              </p>
            ) : null}
            {w && !dirty && w.status !== 'active' && w.problems.length ? (
              <div
                className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-meta text-text"
                role="status"
              >
                <div className="font-semibold">Fix before turning it on:</div>
                <ul className="ms-4 list-disc">
                  {w.problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {w && !w.can.activate && w.status !== 'active' ? (
              <p className="text-meta text-text-subtle">
                {w.steps.some((s) => s.type === 'webhook')
                  ? 'A Business manager turns on workflows that tell another system.'
                  : 'A Business manager turns workflows on while broadcasts need approval.'}
              </p>
            ) : null}
            <TriggerCard draft={draft} options={options} disabled={!editable} onChange={change} />
            <Flow
              graph={graph}
              from={draft.start}
              slot={{ kind: 'start' }}
              options={options}
              workflowId={id}
              stats={w?.stepStats ?? {}}
              disabled={!editable}
              onChange={setGraph}
            />
            <div className="mx-auto rounded-full border border-border px-3 py-1 text-meta text-text-subtle">
              End
            </div>
          </div>
        ) : tab === 'people' && w ? (
          <People api={api} w={w} tick={tick + own} onOpenCrmContact={onOpenCrmContact} />
        ) : tab === 'versions' && w ? (
          <Versions
            api={api}
            w={w}
            tick={tick + own}
            options={options}
            onRestore={async (v) => {
              if (dirty && !window.confirm('Your changes that are not saved yet are lost. Go on?'))
                return;
              if (await act(() => api.restore(w.id, v), `Version ${v} is back`)) {
                setDirty(false);
                setTab('build');
              }
            }}
          />
        ) : w ? (
          <Log api={api} w={w} tick={tick + own} />
        ) : null}
      </div>
      {testing && w ? <TestDialog api={api} w={w} onClose={() => setTesting(false)} /> : null}
      {adding && w ? (
        <AddPeople
          api={api}
          w={w}
          options={options}
          onClose={() => {
            setAdding(false);
            setOwn((x) => x + 1);
          }}
        />
      ) : null}
    </div>
  );
}

function TriggerCard({
  draft,
  options,
  disabled,
  onChange,
}: {
  draft: Draft;
  options: AutomationOptions | null;
  disabled: boolean;
  onChange: (d: Draft) => void;
}) {
  const t = draft.trigger;
  const setT = (p: Partial<WorkflowTrigger>) => onChange({ ...draft, trigger: { ...t, ...p } });
  return (
    <section
      className="rounded-2xl border border-accent/40 bg-surface p-4 shadow-sm"
      aria-label="Trigger"
      data-testid="workflow-trigger"
    >
      <div className="flex items-center gap-2">
        <span className="grid size-8 place-items-center rounded-lg bg-[linear-gradient(135deg,#7c3aed,#db2777)] text-white">
          <Zap className="size-4" />
        </span>
        <div className="text-label font-semibold text-text">When</div>
        <span className="text-meta text-text-subtle">{triggerText(t, options)}</span>
      </div>
      <fieldset disabled={disabled} className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Trigger" htmlFor="wf-trigger" hint={TRIGGER_LABELS[t.type].hint}>
          <select
            id="wf-trigger"
            className={selectCls}
            value={t.type}
            onChange={(e) =>
              setT({
                type: e.target.value as WorkflowTrigger['type'],
                broadcastId: null,
                answer: '',
              })
            }
          >
            {TRIGGER_GROUPS.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.types.map((k) => (
                  <option key={k} value={k}>
                    {TRIGGER_LABELS[k].label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </Field>
        {t.type === 'contact_added' ? (
          <Field label="From" htmlFor="wf-src">
            <div id="wf-src" className="flex flex-wrap gap-1">
              {LEAD_SOURCES.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={t.sources.includes(s)}
                  onClick={() =>
                    setT({
                      sources: t.sources.includes(s)
                        ? t.sources.filter((x) => x !== s)
                        : [...t.sources, s],
                    })
                  }
                  className={cn(
                    'rounded-full border px-2.5 py-0.5 text-meta',
                    t.sources.includes(s)
                      ? 'border-accent bg-accent/10 text-text'
                      : 'border-border text-text-muted',
                  )}
                >
                  {LEAD_SOURCE_LABELS[s]}
                </button>
              ))}
            </div>
          </Field>
        ) : t.type === 'order_status' ? (
          <Field label="When it is" htmlFor="wf-order">
            <select
              id="wf-order"
              className={selectCls}
              value={t.orderStatus ?? ''}
              onChange={(e) =>
                setT({ orderStatus: (e.target.value || null) as WorkflowTrigger['orderStatus'] })
              }
            >
              <option value="">Any step</option>
              {ORDER_STATUSES.filter((x) => x !== 'new').map((x) => (
                <option key={x} value={x}>
                  {ORDER_STATUS_LABELS[x]}
                </option>
              ))}
            </select>
          </Field>
        ) : t.type === 'booking_status' ? (
          <Field label="When it is" htmlFor="wf-booking">
            <select
              id="wf-booking"
              className={selectCls}
              value={t.bookingStatus ?? ''}
              onChange={(e) =>
                setT({
                  bookingStatus: (e.target.value || null) as WorkflowTrigger['bookingStatus'],
                })
              }
            >
              <option value="">Any step</option>
              {BOOKING_STEPS.filter((x) => x !== 'pending').map((x) => (
                <option key={x} value={x}>
                  {BOOKING_STEP_LABELS[x]}
                </option>
              ))}
            </select>
          </Field>
        ) : t.type === 'feedback_given' ? (
          <Field label="From" htmlFor="wf-feedback">
            <select
              id="wf-feedback"
              className={selectCls}
              value={t.feedback ?? 'any'}
              onChange={(e) => setT({ feedback: e.target.value as WorkflowTrigger['feedback'] })}
            >
              <option value="any">Everybody who answers</option>
              <option value="top">Happy customers</option>
              <option value="low">Unhappy customers</option>
            </select>
          </Field>
        ) : t.type === 'lifecycle_changed' ? (
          <Field label="Becomes" htmlFor="wf-lc">
            <select
              id="wf-lc"
              className={selectCls}
              value={t.lifecycle ?? ''}
              onChange={(e) =>
                setT({ lifecycle: (e.target.value || null) as WorkflowTrigger['lifecycle'] })
              }
            >
              <option value="">Any stage</option>
              {LIFECYCLE_STAGES.map((s) => (
                <option key={s} value={s}>
                  {LIFECYCLE_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
        ) : t.type === 'tag_added' ? (
          <Field label="Tag" htmlFor="wf-tag" hint="Empty = any tag">
            <Input
              id="wf-tag"
              list="wf-tags"
              value={t.tag}
              onChange={(e) => setT({ tag: e.target.value })}
            />
          </Field>
        ) : t.type === 'deal_stage_changed' ? (
          <Field label="Moves to" htmlFor="wf-stage">
            <select
              id="wf-stage"
              className={selectCls}
              value={t.stageId ?? ''}
              onChange={(e) => setT({ stageId: e.target.value || null })}
            >
              <option value="">Any stage</option>
              {options?.stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
        ) : t.type === 'replied' || t.type === 'unsubscribed' ? (
          <Field
            label="On"
            htmlFor="wf-ch"
            hint={
              t.type === 'replied' ? 'Replies on WhatsApp and SampConnect are known' : undefined
            }
          >
            <select
              id="wf-ch"
              className={selectCls}
              value={t.channel ?? ''}
              onChange={(e) =>
                setT({ channel: (e.target.value || null) as BroadcastChannel | null })
              }
            >
              <option value="">Any channel</option>
              {BROADCAST_CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {CHANNEL_GUIDES[c].label}
                </option>
              ))}
            </select>
          </Field>
        ) : t.type === 'inactive' ? (
          <Field label="Days without activity" htmlFor="wf-days">
            <Input
              id="wf-days"
              type="number"
              min={1}
              max={365}
              value={t.days}
              onChange={(e) => setT({ days: Number(e.target.value) || 1 })}
            />
          </Field>
        ) : (
          <MoreTriggerFields t={t} options={options} setT={setT} />
        )}
      </fieldset>
      <details className="mt-3 group">
        <summary className="cursor-pointer text-label text-text-muted">
          Who may enter
          {draft.filters.length
            ? ` · ${draft.filters.length} rule${draft.filters.length === 1 ? '' : 's'}`
            : ''}{' '}
          · re-entry · settings
        </summary>
        <fieldset disabled={disabled} className="mt-3 grid gap-3">
          <ConditionsEditor
            label="Only contacts who match all of these"
            conditions={draft.filters}
            options={options}
            allowEvents={false}
            onChange={(filters) => onChange({ ...draft, filters })}
          />
          <div className="grid gap-3 sm:grid-cols-3">
            {comesRound(t) ? null : (
              <Field label="Can enter" htmlFor="wf-re">
                <select
                  id="wf-re"
                  className={selectCls}
                  value={draft.reentry}
                  onChange={(e) =>
                    onChange({ ...draft, reentry: e.target.value as Draft['reentry'] })
                  }
                >
                  {REENTRY.map((r) => (
                    <option key={r} value={r}>
                      {REENTRY_LABELS[r]}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {draft.reentry === 'after_days' && !comesRound(t) ? (
              <Field label="After days" htmlFor="wf-red">
                <Input
                  id="wf-red"
                  type="number"
                  min={1}
                  max={365}
                  value={draft.reentryDays}
                  onChange={(e) => onChange({ ...draft, reentryDays: Number(e.target.value) || 1 })}
                />
              </Field>
            ) : null}
            <label className="flex items-center gap-2 self-end pb-2 text-label text-text">
              <input
                type="checkbox"
                checked={draft.exitOnReply}
                onChange={(e) => onChange({ ...draft, exitOnReply: e.target.checked })}
              />
              Leave when they reply
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Missing name text"
              htmlFor="wf-fb"
              hint="“Hi {{first_name}}” → “Hi there”"
            >
              <Input
                id="wf-fb"
                value={draft.fallback}
                onChange={(e) => onChange({ ...draft, fallback: e.target.value })}
              />
            </Field>
            <Field label="Campaign tag on links (utm_campaign)" htmlFor="wf-utm">
              <Input
                id="wf-utm"
                value={draft.utmCampaign}
                onChange={(e) => onChange({ ...draft, utmCampaign: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Notes" htmlFor="wf-desc">
            <Textarea
              id="wf-desc"
              rows={2}
              value={draft.description}
              onChange={(e) => onChange({ ...draft, description: e.target.value })}
            />
          </Field>
        </fieldset>
      </details>
      <datalist id="wf-tags">
        {options?.tags.map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
    </section>
  );
}

const isStep = (x: string): x is StepType => x in STEP_LABELS;

/** Drag a step by its handle onto any "+" to move it there. */
const DRAG = 'application/x-workflow-step';

function AddSlot({
  graph,
  slot,
  disabled,
  onChange,
}: {
  graph: Graph;
  slot: Slot;
  disabled: boolean;
  onChange: (g: Graph) => void;
}) {
  const [menu, setMenu] = React.useState(false);
  const [over, setOver] = React.useState(false);
  if (disabled) return <div className="mx-auto h-4 w-px bg-border" aria-hidden />;
  return (
    <div className="relative flex flex-col items-center">
      <div className="h-3 w-px bg-border" aria-hidden />
      <button
        type="button"
        aria-label="Add a step here"
        data-testid={`add-${slotKey(slot)}`}
        onClick={() => setMenu((m) => !m)}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes(DRAG)) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          setOver(false);
          const id = e.dataTransfer.getData(DRAG);
          if (id && canMove(graph, id, slot)) onChange(move(graph, id, slot));
        }}
        className={cn(
          'grid size-7 place-items-center rounded-full border bg-surface text-text-muted transition-all hover:border-accent hover:text-accent',
          over ? 'scale-125 border-accent bg-accent/10 text-accent' : 'border-border',
        )}
      >
        <Plus className="size-3.5" />
      </button>
      <div className="h-3 w-px bg-border" aria-hidden />
      {menu ? (
        <div
          className="absolute top-9 z-20 grid max-h-[60vh] w-72 gap-0.5 overflow-y-auto rounded-xl border border-border bg-surface-raised p-1.5 shadow-lg"
          role="menu"
        >
          {STEP_GROUPS.flatMap((g) => [g.label, ...g.types]).map((t) => {
            if (!isStep(t))
              return (
                <div key={t} className="px-2 pb-0.5 pt-2 text-meta font-semibold text-text-subtle">
                  {t}
                </div>
              );
            const Icon = STEP_ICON[t];
            return (
              <button
                key={t}
                type="button"
                role="menuitem"
                className="flex items-start gap-2 rounded-lg px-2 py-1.5 text-start hover:bg-surface-2"
                onClick={() => {
                  setMenu(false);
                  onChange(insert(graph, slot, newStep(t, newStepId(graph.steps))));
                }}
              >
                <span
                  className={cn(
                    'mt-0.5 grid size-6 shrink-0 place-items-center rounded-md bg-gradient-to-br text-white',
                    STEP_COLOR[t],
                  )}
                >
                  <Icon className="size-3.5" />
                </span>
                <span>
                  <span className="block text-label text-text">{STEP_LABELS[t].label}</span>
                  <span className="block text-meta text-text-subtle">{STEP_LABELS[t].hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function Flow({
  graph,
  from,
  slot,
  options,
  workflowId,
  stats,
  disabled,
  onChange,
}: {
  graph: Graph;
  from: string | null;
  slot: Slot;
  options: AutomationOptions | null;
  workflowId: string | null;
  stats: Workflow['stepStats'];
  disabled: boolean;
  onChange: (g: Graph) => void;
}) {
  const steps = chain(graph, from);
  return (
    <div className="grid min-w-0">
      <AddSlot graph={graph} slot={slot} disabled={disabled} onChange={onChange} />
      {steps.map((s) => (
        <React.Fragment key={s.id}>
          <StepCard
            graph={graph}
            step={s}
            n={graph.steps.indexOf(s) + 1}
            options={options}
            workflowId={workflowId}
            stats={stats[s.id]}
            disabled={disabled}
            onChange={onChange}
          />
          {s.type === 'if' ? (
            <div className="mt-2 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3 rounded-xl border border-dashed border-border p-2">
              {(['yes', 'no'] as const).map((b) => (
                <div key={b} className="min-w-0">
                  <div
                    className={cn(
                      'mx-auto w-fit rounded-full px-2.5 py-0.5 text-meta font-semibold',
                      b === 'yes' ? 'bg-success/15 text-success' : 'bg-danger/10 text-danger',
                    )}
                  >
                    {b === 'yes' ? 'Yes' : 'No'}
                  </div>
                  <Flow
                    graph={graph}
                    from={s[b]}
                    slot={{ kind: b, of: s.id }}
                    options={options}
                    workflowId={workflowId}
                    stats={stats}
                    disabled={disabled}
                    onChange={onChange}
                  />
                </div>
              ))}
            </div>
          ) : null}
          <AddSlot
            graph={graph}
            slot={{ kind: 'next', of: s.id }}
            disabled={disabled}
            onChange={onChange}
          />
        </React.Fragment>
      ))}
    </div>
  );
}

function StepCard({
  graph,
  step,
  n,
  options,
  workflowId,
  stats,
  disabled,
  onChange,
}: {
  graph: Graph;
  step: WorkflowStep;
  n: number;
  options: AutomationOptions | null;
  workflowId: string | null;
  stats?: Workflow['stepStats'][string];
  disabled: boolean;
  onChange: (g: Graph) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const Icon = STEP_ICON[step.type];
  const set = (s: WorkflowStep) => onChange(replace(graph, s));
  return (
    <section
      className={cn(
        'rounded-xl border bg-surface shadow-sm transition-shadow',
        open ? 'border-accent/60 shadow-md' : 'border-border',
      )}
      aria-label={`Step ${n}: ${STEP_LABELS[step.type].label}`}
      data-testid="workflow-step"
    >
      <div className="flex items-center gap-2 p-2.5">
        {!disabled ? (
          <span
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(DRAG, step.id);
              e.dataTransfer.effectAllowed = 'move';
            }}
            className="cursor-grab text-text-subtle"
            title="Drag onto a + to move"
            aria-hidden
          >
            <GripVertical className="size-4" />
          </span>
        ) : null}
        <span
          className={cn(
            'grid size-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br text-white',
            STEP_COLOR[step.type],
          )}
        >
          <Icon className="size-4" />
        </span>
        <button
          type="button"
          className="min-w-0 flex-1 text-start"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
        >
          <div className="text-label font-semibold text-text">{STEP_LABELS[step.type].label}</div>
          <div className="truncate text-meta text-text-subtle">{stepSummary(step, options)}</div>
        </button>
        {stats ? (
          <span
            className="hidden shrink-0 text-meta tabular-nums text-text-muted sm:block"
            title="Since it was turned on"
          >
            {step.type === 'send'
              ? `${stats.sent} sent · ${stats.skipped} skipped${stats.failed ? ` · ${stats.failed} failed` : ''}${stats.clicked ? ` · ${stats.clicked} clicked` : ''}`
              : `${stats.done} passed`}
          </span>
        ) : null}
        {!disabled ? (
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Remove step"
            onClick={() => {
              if (
                step.type === 'if' &&
                (step.yes || step.no) &&
                !window.confirm('Remove this If step and the steps in its branches?')
              )
                return;
              onChange(remove(graph, step.id));
            }}
          >
            <X />
          </Button>
        ) : null}
      </div>
      {open ? (
        <fieldset disabled={disabled} className="grid gap-3 border-t border-border p-3">
          <StepEditor step={step} options={options} workflowId={workflowId} onChange={set} />
        </fieldset>
      ) : null}
    </section>
  );
}

function StepEditor({
  step,
  options,
  workflowId,
  onChange,
}: {
  step: WorkflowStep;
  options: AutomationOptions | null;
  workflowId: string | null;
  onChange: (s: WorkflowStep) => void;
}) {
  const team = options?.team ?? [];
  switch (step.type) {
    case 'send': {
      const s = step;
      const used = new Set(s.content.map((c) => c.channel));
      return (
        <div className="grid gap-2">
          <p className="text-meta text-text-subtle">
            Tried in order: the first channel the contact opted in to is used. Consent, the opt-out
            list and your frequency cap apply, as for broadcasts.
          </p>
          {s.content.map((c, i) => {
            const st = options?.channels.find((x) => x.channel === c.channel);
            return (
              <div key={i} className="grid gap-2 sm:grid-cols-[140px_1fr_auto] sm:items-center">
                <select
                  aria-label="Channel"
                  className={selectCls}
                  value={c.channel}
                  onChange={(e) =>
                    onChange({
                      ...s,
                      content: s.content.map((x, j) =>
                        j === i
                          ? { channel: e.target.value as BroadcastChannel, templateId: '' }
                          : x,
                      ),
                    })
                  }
                >
                  {BROADCAST_CHANNELS.filter((ch) => ch === c.channel || !used.has(ch)).map(
                    (ch) => (
                      <option key={ch} value={ch}>
                        {i ? 'else ' : ''}
                        {CHANNEL_GUIDES[ch].label}
                      </option>
                    ),
                  )}
                </select>
                <select
                  aria-label="Template"
                  className={selectCls}
                  value={c.templateId}
                  onChange={(e) =>
                    onChange({
                      ...s,
                      content: s.content.map((x, j) =>
                        j === i ? { ...x, templateId: e.target.value } : x,
                      ),
                    })
                  }
                >
                  <option value="">Pick a template…</option>
                  {options?.templates
                    .filter((t) => t.channel === c.channel)
                    .map((t) => (
                      <option key={t.id} value={t.id} disabled={!t.ready}>
                        {t.name}
                        {t.ready ? '' : ' (waiting for Meta’s approval)'}
                      </option>
                    ))}
                </select>
                {s.content.length > 1 ? (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Remove channel"
                    onClick={() => onChange({ ...s, content: s.content.filter((_, j) => j !== i) })}
                  >
                    <X />
                  </Button>
                ) : (
                  <span />
                )}
                {st?.problem ? (
                  <p className="text-meta text-warning sm:col-span-3">
                    {CHANNEL_GUIDES[c.channel].label}: {st.problem}
                  </p>
                ) : null}
              </div>
            );
          })}
          {s.content.length < BROADCAST_CHANNELS.length ? (
            <Button
              size="sm"
              variant="ghost"
              className="w-fit"
              onClick={() =>
                onChange({
                  ...s,
                  content: [
                    ...s.content,
                    { channel: BROADCAST_CHANNELS.find((ch) => !used.has(ch))!, templateId: '' },
                  ],
                })
              }
            >
              <Plus /> Fallback channel
            </Button>
          ) : null}
          {options && !options.templates.length ? (
            <p className="text-meta text-text-subtle">Make templates in Broadcasts → Templates.</p>
          ) : null}
        </div>
      );
    }
    case 'wait':
      return (
        <div className="flex flex-wrap items-center gap-2">
          <Duration
            amount={step.amount}
            unit={step.unit}
            onChange={(v) => onChange({ ...step, ...v })}
          />
          <span className="text-meta text-text-subtle">then carry on</span>
        </div>
      );
    case 'if':
      return (
        <div className="grid gap-2">
          <select
            aria-label="Match"
            className={cn(selectCls, 'w-56')}
            value={step.match}
            onChange={(e) => onChange({ ...step, match: e.target.value as 'all' | 'any' })}
          >
            <option value="all">Yes when all of these are true</option>
            <option value="any">Yes when any of these is true</option>
          </select>
          <ConditionsEditor
            conditions={step.conditions}
            options={options}
            allowEvents
            onChange={(conditions) => onChange({ ...step, conditions })}
          />
        </div>
      );
    case 'update_contact':
      return (
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Lifecycle" htmlFor={`lc-${step.id}`}>
            <select
              id={`lc-${step.id}`}
              className={selectCls}
              value={step.lifecycle ?? ''}
              onChange={(e) =>
                onChange({
                  ...step,
                  lifecycle: (e.target.value ||
                    null) as WorkflowStepOf<'update_contact'>['lifecycle'],
                })
              }
            >
              <option value="">No change</option>
              {LIFECYCLE_STAGES.map((s) => (
                <option key={s} value={s}>
                  {LIFECYCLE_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
          <TagsField
            id={`at-${step.id}`}
            label="Add tags"
            value={step.addTags}
            onChange={(addTags) => onChange({ ...step, addTags })}
          />
          <TagsField
            id={`rt-${step.id}`}
            label="Remove tags"
            value={step.removeTags}
            onChange={(removeTags) => onChange({ ...step, removeTags })}
          />
        </div>
      );
    case 'audience':
      return (
        <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
          <select
            aria-label="Action"
            className={selectCls}
            value={step.action}
            onChange={(e) => onChange({ ...step, action: e.target.value as 'add' | 'remove' })}
          >
            <option value="add">Add to list</option>
            <option value="remove">Remove from list</option>
          </select>
          <select
            aria-label="List"
            className={selectCls}
            value={step.audienceId}
            onChange={(e) => onChange({ ...step, audienceId: e.target.value })}
          >
            <option value="">Pick a list…</option>
            {options?.audiences
              .filter((a) => a.kind === 'list')
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </select>
        </div>
      );
    case 'assign_owner':
      return (
        <div className="grid gap-2">
          <p className="text-meta text-text-subtle">Pick one teammate, or several to take turns.</p>
          <div className="flex flex-wrap gap-1.5">
            {team.map((p) => (
              <label
                key={p.userId}
                className="flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-meta text-text"
              >
                <input
                  type="checkbox"
                  checked={step.userIds.includes(p.userId)}
                  onChange={(e) =>
                    onChange({
                      ...step,
                      userIds: e.target.checked
                        ? [...step.userIds, p.userId]
                        : step.userIds.filter((x) => x !== p.userId),
                    })
                  }
                />
                <PersonLink userId={p.userId} name={p.displayName} />
              </label>
            ))}
          </div>
          <label className="flex items-center gap-2 text-label text-text">
            <input
              type="checkbox"
              checked={step.keepExisting}
              onChange={(e) => onChange({ ...step, keepExisting: e.target.checked })}
            />
            Keep an owner they already have
          </label>
        </div>
      );
    case 'follow_up':
      return (
        <div className="grid gap-3 sm:grid-cols-[1fr_120px_200px]">
          <Field label="What to do" htmlFor={`fu-${step.id}`}>
            <Input
              id={`fu-${step.id}`}
              value={step.text}
              maxLength={300}
              onChange={(e) => onChange({ ...step, text: e.target.value })}
            />
          </Field>
          <Field label="Due in days" htmlFor={`fd-${step.id}`}>
            <Input
              id={`fd-${step.id}`}
              type="number"
              min={0}
              max={90}
              value={step.dueInDays}
              onChange={(e) =>
                onChange({ ...step, dueInDays: Math.max(0, Number(e.target.value) || 0) })
              }
            />
          </Field>
          <Field label="For" htmlFor={`fa-${step.id}`}>
            <select
              id={`fa-${step.id}`}
              className={selectCls}
              value={step.assignee}
              onChange={(e) => onChange({ ...step, assignee: e.target.value })}
            >
              <option value="owner">The contact’s owner</option>
              {team.map((p) => (
                <option key={p.userId} value={p.userId}>
                  <PersonLink userId={p.userId} name={p.displayName} />
                </option>
              ))}
            </select>
          </Field>
        </div>
      );
    case 'notify':
      return (
        <div className="grid gap-2">
          <div className="flex flex-wrap gap-1.5">
            {[{ userId: 'owner', displayName: 'The contact’s owner' }, ...team].map((p) => (
              <label
                key={p.userId}
                className="flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-meta text-text"
              >
                <input
                  type="checkbox"
                  checked={step.to.includes(p.userId)}
                  onChange={(e) =>
                    onChange({
                      ...step,
                      to: e.target.checked
                        ? [...step.to, p.userId]
                        : step.to.filter((x) => x !== p.userId),
                    })
                  }
                />
                <PersonLink userId={p.userId} name={p.displayName} />
              </label>
            ))}
          </div>
          <Field
            label="Note"
            htmlFor={`nt-${step.id}`}
            hint="Shown with the contact’s name, with sound and push; opens the contact"
          >
            <Input
              id={`nt-${step.id}`}
              value={step.text}
              maxLength={200}
              onChange={(e) => onChange({ ...step, text: e.target.value })}
            />
          </Field>
        </div>
      );
    default:
      return (
        <MoreStepFields
          step={step}
          options={options}
          workflowId={workflowId}
          tags={(value, set) => (
            <TagsField id={`ct-${step.id}`} label="Tags" value={value} onChange={set} />
          )}
          onChange={onChange}
        />
      );
  }
}

function TagsField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const [text, setText] = React.useState(value.join(', '));
  return (
    <Field label={label} htmlFor={id} hint="Comma separated">
      <Input
        id={id}
        list="wf-tags"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => onChange(tagList(text))}
      />
    </Field>
  );
}

function ConditionsEditor({
  label,
  conditions,
  options,
  allowEvents,
  onChange,
}: {
  label?: string;
  conditions: Condition[];
  options: AutomationOptions | null;
  allowEvents: boolean;
  onChange: (c: Condition[]) => void;
}) {
  const kinds = CONDITION_KINDS.filter((k) => allowEvents || !EVENT_CONDITIONS.includes(k));
  const set = (i: number, p: Partial<Condition>) =>
    onChange(conditions.map((c, j) => (j === i ? { ...c, ...p } : c)));
  return (
    <div className="grid gap-2">
      {label ? <div className="text-label text-text">{label}</div> : null}
      {conditions.map((c, i) => (
        <div key={i} className="grid gap-2 sm:grid-cols-[110px_1fr_1fr_auto] sm:items-center">
          <select
            aria-label="Is or is not"
            className={selectCls}
            value={c.negate ? 'not' : 'is'}
            onChange={(e) => set(i, { negate: e.target.value === 'not' })}
          >
            <option value="is">Is true</option>
            <option value="not">Is not</option>
          </select>
          <select
            aria-label="Condition"
            className={selectCls}
            value={c.kind}
            onChange={(e) => set(i, { kind: e.target.value as Condition['kind'], value: '' })}
          >
            {kinds.map((k) => (
              <option key={k} value={k}>
                {CONDITION_LABELS[k]}
              </option>
            ))}
          </select>
          {!CONDITION_NEEDS_VALUE[c.kind] ? (
            <span className="text-meta text-text-subtle">{conditionText(c)}</span>
          ) : c.kind === 'lifecycle' ||
            c.kind === 'source' ||
            c.kind === 'consent' ||
            c.kind === 'audience' ? (
            <select
              aria-label="Value"
              className={selectCls}
              value={c.value}
              onChange={(e) => set(i, { value: e.target.value })}
            >
              <option value="">Pick…</option>
              {c.kind === 'lifecycle'
                ? LIFECYCLE_STAGES.map((s) => (
                    <option key={s} value={s}>
                      {LIFECYCLE_LABELS[s]}
                    </option>
                  ))
                : c.kind === 'source'
                  ? LEAD_SOURCES.map((s) => (
                      <option key={s} value={s}>
                        {LEAD_SOURCE_LABELS[s]}
                      </option>
                    ))
                  : c.kind === 'consent'
                    ? CHANNELS.map((s) => (
                        <option key={s} value={s}>
                          {CHANNEL_GUIDES[s].label}
                        </option>
                      ))
                    : options?.audiences.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
            </select>
          ) : (
            <Input
              aria-label="Value"
              list={c.kind === 'tag' ? 'wf-tags' : undefined}
              className="h-9"
              value={c.value}
              onChange={(e) => set(i, { value: e.target.value })}
            />
          )}
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Remove condition"
            onClick={() => onChange(conditions.filter((_, j) => j !== i))}
          >
            <X />
          </Button>
        </div>
      ))}
      {conditions.length < 10 ? (
        <Button
          size="sm"
          variant="ghost"
          className="w-fit"
          onClick={() =>
            onChange([
              ...conditions,
              { kind: allowEvents ? 'replied' : 'lifecycle', value: '', negate: false },
            ])
          }
        >
          <Plus /> Condition
        </Button>
      ) : null}
    </div>
  );
}

// ─── test, people, log ─────────────────────────────────────────────────────

function ContactPicker({
  api,
  value,
  onPick,
}: {
  api: AutomationApi;
  value: { id: string; name: string } | null;
  onPick: (c: { id: string; name: string }) => void;
}) {
  const [q, setQ] = React.useState('');
  const { data } = useLoad(() => api.contacts(q), [api, q]);
  return (
    <div className="grid gap-1.5">
      <Input
        aria-label="Find a contact"
        placeholder="Find a contact by name, email or phone"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <div className="max-h-44 overflow-y-auto rounded-lg border border-border">
        {(data ?? []).map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onPick(c)}
            aria-pressed={value?.id === c.id}
            className={cn(
              'flex w-full items-center justify-between gap-2 px-3 py-1.5 text-start text-label hover:bg-surface-2',
              value?.id === c.id && 'bg-accent/10',
            )}
          >
            <span className="truncate text-text">{c.name}</span>
            <span className="truncate text-meta text-text-subtle">{c.detail}</span>
          </button>
        ))}
        {data && !data.length ? (
          <p className="px-3 py-2 text-meta text-text-subtle">No contacts found</p>
        ) : null}
      </div>
    </div>
  );
}

function TestDialog({ api, w, onClose }: { api: AutomationApi; w: Workflow; onClose: () => void }) {
  const [c, setC] = React.useState<{ id: string; name: string } | null>(null);
  const [replied, setReplied] = React.useState(false);
  const [clicked, setClicked] = React.useState(false);
  const [finished, setFinished] = React.useState(false);
  const [answer, setAnswer] = React.useState('');
  const asksAnswer = w.steps.some(
    (s) => s.type === 'if' && s.conditions.some((c) => c.kind === 'answer'),
  );
  const [res, setRes] = React.useState<WorkflowTestResult | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const byId = new Map(w.steps.map((s, i) => [s.id, i + 1]));
  const run = async () => {
    if (!c) return;
    setErr(null);
    try {
      setRes(
        await api.test(w.id, {
          contactId: c.id,
          assumeReplied: replied,
          assumeClicked: clicked,
          assumeFinished: finished,
          assumeAnswer: answer,
        }),
      );
    } catch (e) {
      setErr(errText(e));
    }
  };
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        title="Test run"
        description="See what would happen to one contact. Nothing is sent or changed, and waits are skipped."
        className="w-[min(640px,calc(100vw-2rem))]"
      >
        <div
          className="grid max-h-[70vh] gap-3 overflow-y-auto pe-1"
          data-testid="workflow-test-dialog"
        >
          <ContactPicker api={api} value={c} onPick={setC} />
          <div className="flex flex-wrap gap-4 text-label text-text">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={replied}
                onChange={(e) => setReplied(e.target.checked)}
              />{' '}
              Pretend they replied
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={clicked}
                onChange={(e) => setClicked(e.target.checked)}
              />{' '}
              Pretend they clicked a link
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={finished}
                onChange={(e) => setFinished(e.target.checked)}
              />{' '}
              Pretend they finished
            </label>
            {asksAnswer ? (
              <Input
                aria-label="Pretend they answered"
                placeholder="Pretend they answered…"
                className="h-9 w-56"
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
              />
            ) : null}
          </div>
          <Button size="sm" className="w-fit" disabled={!c} onClick={run}>
            <FlaskConical /> Run the test{c ? ` for ${c.name}` : ''}
          </Button>
          {err ? <p className="text-meta text-danger">{err}</p> : null}
          {res ? (
            <ol className="grid gap-1.5">
              {res.enterNote ? (
                <li className="rounded-lg bg-warning/10 px-3 py-2 text-meta text-text">
                  Would not enter now: {res.enterNote}. The steps below show what it would do.
                </li>
              ) : null}
              {res.lines.map((l, i) => {
                const Icon = l.stepType ? STEP_ICON[l.stepType] : WorkflowIcon;
                return (
                  <li
                    key={i}
                    className="flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-label"
                  >
                    <Icon className="size-4 shrink-0 text-text-muted" />
                    <span className="text-meta text-text-subtle">
                      {l.stepId ? `Step ${byId.get(l.stepId)}` : ''}
                    </span>
                    <span className="min-w-0 flex-1 text-text">{l.detail}</span>
                    {l.outcome === 'skipped' || l.outcome === 'failed' ? (
                      <Badge tone="warning">{l.outcome === 'failed' ? 'Problem' : 'Skipped'}</Badge>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AddPeople({
  api,
  w,
  options,
  onClose,
}: {
  api: AutomationApi;
  w: Workflow;
  options: AutomationOptions | null;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [picked, setPicked] = React.useState<{ id: string; name: string }[]>([]);
  const [list, setList] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const r = await api.enrol(w.id, {
        contactIds: picked.map((p) => p.id),
        audienceId: list || null,
      });
      const no = Object.entries(r.notEntered)
        .map(([why, n]) => `${n}: ${why}`)
        .join('; ');
      toast({ title: `${r.entered} entered`, description: no || undefined, tone: 'success' });
      onClose();
    } catch (e) {
      toast({ title: 'Couldn’t add them', description: errText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        title="Add people"
        description="They start at the first step now. Entry rules and re-entry still apply."
        className="w-[min(560px,calc(100vw-2rem))]"
      >
        <div className="grid gap-3">
          <Field label="A whole audience" htmlFor="ap-list">
            <select
              id="ap-list"
              className={selectCls}
              value={list}
              onChange={(e) => setList(e.target.value)}
            >
              <option value="">None</option>
              {options?.audiences.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="text-label text-text">And/or contacts</div>
          <ContactPicker
            api={api}
            value={null}
            onPick={(c) => setPicked((p) => (p.some((x) => x.id === c.id) ? p : [...p, c]))}
          />
          {picked.length ? (
            <div className="flex flex-wrap gap-1">
              {picked.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPicked((x) => x.filter((y) => y.id !== p.id))}
                  className="flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-meta text-text"
                >
                  {p.name} <X className="size-3" />
                </button>
              ))}
            </div>
          ) : null}
          <Button
            size="sm"
            className="w-fit"
            disabled={busy || (!picked.length && !list)}
            onClick={go}
          >
            <UserPlus /> Add
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function People({
  api,
  w,
  tick,
  onOpenCrmContact,
}: {
  api: AutomationApi;
  w: Workflow;
  tick: number;
  onOpenCrmContact?: (id: string) => void;
}) {
  const { toast } = useToast();
  const [filter, setFilter] = React.useState('');
  const [own, setOwn] = React.useState(0);
  const [openRun, setOpenRun] = React.useState<string | null>(null);
  const { data, error } = useLoad(() => api.runs(w.id, filter), [api, w.id, filter, tick, own]);
  const stepNo = new Map(w.steps.map((s, i) => [s.id, i + 1]));
  return (
    <div className="mx-auto grid w-full max-w-4xl gap-3 p-4 md:p-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {(
          [
            ['In it now', w.counts.inside],
            ['Entered', w.counts.entered],
            ['Finished', w.counts.completed],
            ['Left early', w.counts.exited],
            ['Failed', w.counts.failed],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="rounded-xl border border-border bg-surface p-3">
            <div className="text-meta text-text-subtle">{k}</div>
            <div className="font-display text-h3 tabular-nums text-text">{v}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {[
          ['', 'All'],
          ['inside', 'In it now'],
          ['completed', 'Finished'],
          ['exited', 'Left early'],
          ['failed', 'Failed'],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            onClick={() => setFilter(id!)}
            className={cn(
              'rounded-full border px-3 py-1 text-meta',
              filter === id
                ? 'border-accent bg-accent/10 text-text'
                : 'border-border text-text-muted',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {!data ? (
        error ? (
          <StateView state="error" description={error} />
        ) : (
          <StateView state="loading" title="Loading" />
        )
      ) : data.items.length ? (
        <div className="divide-y divide-border rounded-xl border border-border bg-surface">
          {data.items.map((r: WorkflowRun) => (
            <div key={r.id} className="grid gap-1 p-3">
              <div className="flex flex-wrap items-center gap-2">
                {r.contact?.inCrm && onOpenCrmContact ? (
                  <button
                    type="button"
                    className="text-label font-semibold text-text hover:underline"
                    onClick={() => onOpenCrmContact(r.contact!.id)}
                  >
                    {r.contact.name}
                  </button>
                ) : (
                  <span className="text-label font-semibold text-text">
                    {r.contact?.name ?? 'Deleted contact'}
                  </span>
                )}
                <Badge tone={RUN_TONE[r.status]}>{ENROLLMENT_LABELS[r.status]}</Badge>
                <span className="text-meta text-text-subtle">
                  {r.reason} · {when(r.startedAt)}
                  {r.status === 'waiting' && r.stepId
                    ? ` · step ${stepNo.get(r.stepId)} ${when(r.nextAt)}`
                    : ''}
                  {r.note ? ` · ${r.note}` : ''}
                </span>
                <div className="flex-1" />
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setOpenRun(openRun === r.id ? null : r.id)}
                >
                  Steps
                </Button>
                {['running', 'waiting', 'paused'].includes(r.status) ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      try {
                        await api.stopRun(w.id, r.id);
                        setOwn((x) => x + 1);
                      } catch (e) {
                        toast({
                          title: 'Couldn’t do that',
                          description: errText(e),
                          tone: 'danger',
                        });
                      }
                    }}
                  >
                    Take out
                  </Button>
                ) : null}
              </div>
              {openRun === r.id ? (
                <RunSteps api={api} w={w} runId={r.id} tick={tick + own} />
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <StateView
          state="empty"
          title="Nobody yet"
          description={
            w.status === 'active'
              ? 'People appear here when the trigger brings them in.'
              : 'Turn the workflow on to start.'
          }
        />
      )}
    </div>
  );
}

/** What was turned on before; going back makes it the one being edited. */
function Versions({
  api,
  w,
  tick,
  options,
  onRestore,
}: {
  api: AutomationApi;
  w: Workflow;
  tick: number;
  options: AutomationOptions | null;
  onRestore: (version: number) => void;
}) {
  const { data, error } = useLoad(() => api.versions(w.id), [api, w.id, tick]);
  if (!data)
    return error ? (
      <StateView state="error" description={error} />
    ) : (
      <StateView state="loading" title="Loading" />
    );
  return (
    <div className="mx-auto grid w-full max-w-4xl gap-3 p-4 md:p-6" data-testid="workflow-versions">
      <p className="text-meta text-text-subtle">
        A version is kept each time the workflow is turned on with changes.
        {w.status === 'active' ? ' Pause it to bring an earlier one back.' : ''}
      </p>
      {data.length ? (
        <div className="divide-y divide-border rounded-xl border border-border bg-surface">
          {data.map((v) => (
            <div key={v.version} className="flex flex-wrap items-center gap-3 p-3">
              <Badge
                tone={v.version === w.version && w.status === 'active' ? 'success' : 'neutral'}
              >
                {v.version === w.version && w.status === 'active' ? 'On' : `Version ${v.version}`}
              </Badge>
              <div className="min-w-0 flex-1">
                <div className="truncate text-label font-semibold text-text">{v.name}</div>
                <div className="text-meta text-text-subtle">
                  {triggerText(v.trigger, options)} · {v.steps} step{v.steps === 1 ? '' : 's'} ·{' '}
                  {v.byName}, {when(v.at)}
                </div>
              </div>
              {w.can.edit ? (
                <Button size="sm" variant="secondary" onClick={() => onRestore(v.version)}>
                  <RotateCcw /> Bring back
                </Button>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <StateView
          state="empty"
          title="No versions yet"
          description="The first one is kept when you turn the workflow on."
        />
      )}
    </div>
  );
}

function RunSteps({
  api,
  w,
  runId,
  tick,
}: {
  api: AutomationApi;
  w: Workflow;
  runId: string;
  tick: number;
}) {
  const { data } = useLoad(() => api.log(w.id, { runId }), [api, w.id, runId, tick]);
  return <LogList w={w} items={data ?? []} compact />;
}

function LogList({
  w,
  items,
  compact,
}: {
  w: Workflow;
  items: WorkflowLogEntry[];
  compact?: boolean;
}) {
  const stepNo = new Map(w.steps.map((s, i) => [s.id, i + 1]));
  return (
    <ol className={cn('grid gap-1', compact && 'ms-2 border-s border-border ps-3')}>
      {items.map((l) => {
        const Icon = l.stepType ? STEP_ICON[l.stepType] : WorkflowIcon;
        const bad = l.outcome === 'failed' || l.outcome === 'skipped';
        return (
          <li key={l.id} className="flex flex-wrap items-center gap-2 text-meta">
            <Icon className={cn('size-3.5', bad ? 'text-warning' : 'text-text-muted')} />
            {!compact ? (
              <span className="font-semibold text-text">
                {l.contact?.name ?? 'Deleted contact'}
              </span>
            ) : null}
            <span className="text-text-subtle">
              {l.stepId ? `Step ${stepNo.get(l.stepId) ?? '?'}` : ''}
            </span>
            <span className={cn(bad ? 'text-warning' : 'text-text')}>{l.detail}</span>
            <span className="text-text-subtle">{when(l.at)}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Log({ api, w, tick }: { api: AutomationApi; w: Workflow; tick: number }) {
  const [problems, setProblems] = React.useState(false);
  const { data, error } = useLoad(() => api.log(w.id, { problems }), [api, w.id, tick, problems]);
  return (
    <div className="mx-auto grid w-full max-w-4xl gap-3 p-4 md:p-6">
      <label className="flex items-center gap-2 text-label text-text">
        <input type="checkbox" checked={problems} onChange={(e) => setProblems(e.target.checked)} />{' '}
        Only skipped and failed steps
      </label>
      {!data ? (
        error ? (
          <StateView state="error" description={error} />
        ) : (
          <StateView state="loading" title="Loading" />
        )
      ) : data.length ? (
        <div className="rounded-xl border border-border bg-surface p-3">
          <LogList w={w} items={data} />
        </div>
      ) : (
        <StateView
          state="empty"
          title="Nothing logged yet"
          description="Every step for every contact is written here (kept 180 days)."
        />
      )}
    </div>
  );
}
