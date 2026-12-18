'use client';
import * as React from 'react';
import {
  BellRing,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleDot,
  FileText,
  Forward,
  MessageSquare,
  Paperclip,
  Plus,
  RotateCcw,
  Save,
  Stamp,
  Trash2,
  Undo2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import {
  APPROVAL_CATEGORIES,
  TASK_PRIORITIES,
  approvalStages,
  type Approval,
  type ApprovalTemplate,
  type TaskPriority,
} from '@sampledge/contracts';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  Textarea,
  cn,
  useToast,
  PersonLink,
} from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { useWorkApi, useWorkThread } from '@/lib/work';
import { avatarOf, nameOf, relativeShort } from '../workspace/helpers';
import { CATEGORY_LABEL, PeoplePicker, formatMoney } from '../workspace/work-ui';
import { DecideDialog } from '../workspace/work-dialogs';
import { Avatars, DueChip, PRIORITY_META, PriorityIcon } from './hub-ui';
import { ActivityList, Comments, Sheet } from './task-drawer';

export const APPROVAL_META: Record<Approval['status'], { label: string; color: string }> = {
  pending: { label: 'Waiting', color: '#F59E0B' },
  changes_requested: { label: 'Changes requested', color: '#8B5CF6' },
  approved: { label: 'Approved', color: '#10B981' },
  rejected: { label: 'Rejected', color: '#EF4444' },
  cancelled: { label: 'Cancelled', color: '#94A3B8' },
};

export function ApprovalPill({ status }: { status: Approval['status'] }) {
  const m = APPROVAL_META[status];
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold leading-4"
      style={{ background: `${m.color}1f`, color: m.color }}
    >
      <span className="size-1.5 rounded-full" style={{ background: m.color }} />
      {m.label}
    </span>
  );
}

/** Steps of a multi-stage approval, with who decided what. */
export function StageStepper({
  a,
  directory,
  me,
  compact,
}: {
  a: Approval;
  directory: Map<string, DirectoryEntry>;
  me: string;
  compact?: boolean;
}) {
  const stages = approvalStages(a);
  const round = a.round;
  return (
    <ol className={cn('flex min-w-0 items-stretch', compact ? 'gap-1' : 'flex-col gap-2')}>
      {stages.map((s, i) => {
        const decided = a.decisions.filter((d) => d.stage === i && d.round === round);
        const rejected = decided.some((d) => d.decision === 'reject');
        const back = decided.some((d) => d.decision === 'request_changes');
        const done = a.status === 'approved' || i < a.currentStage;
        const current =
          i === a.currentStage && (a.status === 'pending' || a.status === 'changes_requested');
        const color = rejected
          ? '#EF4444'
          : back
            ? '#8B5CF6'
            : done
              ? '#10B981'
              : current
                ? '#F59E0B'
                : '#94A3B8';
        const Icon = rejected ? XCircle : back ? Undo2 : done ? CheckCircle2 : CircleDot;
        if (compact)
          return (
            <li
              key={s.stageId}
              className="flex min-w-0 items-center gap-1"
              title={`${s.name}: ${s.approverIds.map((u) => nameOf(u, directory)).join(', ')}`}
            >
              {i > 0 ? <ChevronRight className="size-3 shrink-0 text-text-subtle" /> : null}
              <Icon className="size-3.5 shrink-0" style={{ color }} />
              <span
                className={cn(
                  'truncate text-[11px] font-medium',
                  current ? 'text-text' : 'text-text-muted',
                )}
              >
                {s.name}
              </span>
            </li>
          );
        return (
          <li
            key={s.stageId}
            className={cn(
              'relative flex gap-3 rounded-xl border p-3',
              current ? 'border-warning/50 bg-warning/5' : 'border-border bg-surface',
            )}
          >
            <span
              className="flex size-8 shrink-0 items-center justify-center rounded-full"
              style={{ background: `${color}1f` }}
            >
              <Icon className="size-4" style={{ color }} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-label font-semibold text-text">
                <span className="text-text-subtle">Step {i + 1}</span>
                <span className="truncate">{s.name}</span>
                {stages.length > 1 || s.approverIds.length > 1 ? (
                  <span className="rounded-full bg-surface-raised px-2 text-[11px] font-medium text-text-muted ring-1 ring-border">
                    {s.policy === 'all' ? 'Everyone approves' : 'Any one approves'}
                  </span>
                ) : null}
              </p>
              <ul className="mt-1.5 space-y-1">
                {s.approverIds.map((u) => {
                  const d = decided.find((x) => x.userId === u);
                  return (
                    <li key={u} className="flex min-w-0 items-center gap-2 text-meta">
                      <Avatar
                        name={nameOf(u, directory)}
                        src={avatarOf(u, directory)}
                        size="xs"
                        userId={u}
                      />
                      <span className="truncate text-text">
                        {u === me ? 'You' : <PersonLink userId={u} name={nameOf(u, directory)} />}
                      </span>
                      {d ? (
                        <span
                          className="shrink-0 font-semibold"
                          style={{
                            color:
                              d.decision === 'approve'
                                ? '#10B981'
                                : d.decision === 'reject'
                                  ? '#EF4444'
                                  : '#8B5CF6',
                          }}
                        >
                          {d.decision === 'approve'
                            ? 'approved'
                            : d.decision === 'reject'
                              ? 'rejected'
                              : 'asked for changes'}
                        </span>
                      ) : current && a.waitingOn.includes(u) ? (
                        <span className="shrink-0 text-warning">waiting</span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              {decided
                .filter((d) => d.comment)
                .map((d) => (
                  <p
                    key={d.userId + d.at}
                    className="mt-1.5 rounded-md bg-surface-raised px-2 py-1 text-meta text-text-muted"
                  >
                    “{d.comment}” ·{' '}
                    <PersonLink userId={d.userId} name={nameOf(d.userId, directory)} />
                  </p>
                ))}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function ApprovalCard({
  a,
  me,
  directory,
  onOpen,
  onDecide,
}: {
  a: Approval;
  me: string;
  directory: Map<string, DirectoryEntry>;
  onOpen: () => void;
  onDecide: (d: 'approve' | 'reject' | 'request_changes') => void;
}) {
  const money = formatMoney(a.amount);
  const myTurn = a.waitingOn.includes(me);
  return (
    <article
      onClick={onOpen}
      onKeyDown={(e) => e.key === 'Enter' && onOpen()}
      tabIndex={0}
      data-testid="approval-card"
      className={cn(
        'group relative cursor-pointer overflow-hidden rounded-2xl border bg-surface p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
        myTurn ? 'border-warning/50' : 'border-border',
      )}
    >
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 w-1"
        style={{ background: APPROVAL_META[a.status].color }}
      />
      <div className="flex min-w-0 items-start gap-3">
        <span
          className="flex size-10 shrink-0 items-center justify-center rounded-xl"
          style={{
            background: `${APPROVAL_META[a.status].color}1f`,
            color: APPROVAL_META[a.status].color,
          }}
        >
          <Stamp className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="min-w-0 truncate text-label font-semibold text-text">{a.title}</h3>
            {myTurn ? (
              <span className="rounded-full bg-warning px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                Your turn
              </span>
            ) : null}
          </div>
          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-meta text-text-muted">
            <ApprovalPill status={a.status} />
            <span className="rounded-full bg-surface-raised px-2 py-0.5 text-[11px] ring-1 ring-border">
              {CATEGORY_LABEL[a.category]}
            </span>
            {a.priority !== 'normal' ? <PriorityIcon priority={a.priority} withLabel /> : null}
            {a.status === 'pending' ? <DueChip iso={a.dueAt} compact /> : null}
          </div>
        </div>
        {money ? (
          <span className="shrink-0 font-display text-h3 tabular-nums text-text">{money}</span>
        ) : null}
      </div>
      <div className="mt-3 flex min-w-0 items-center gap-3">
        <div className="min-w-0 flex-1 overflow-hidden">
          <StageStepper a={a} directory={directory} me={me} compact />
        </div>
        <span className="flex shrink-0 items-center gap-2 text-[11px] text-text-subtle">
          {a.commentCount ? (
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="size-3.5" />
              {a.commentCount}
            </span>
          ) : null}
          {a.attachments.length ? (
            <span className="inline-flex items-center gap-1">
              <Paperclip className="size-3.5" />
              {a.attachments.length}
            </span>
          ) : null}
        </span>
      </div>
      <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2 border-t border-border pt-3">
        <Avatar
          name={nameOf(a.requesterId, directory)}
          src={avatarOf(a.requesterId, directory)}
          size="xs"
          userId={a.requesterId}
        />
        <span className="min-w-0 flex-1 truncate text-meta text-text-muted">
          {a.requesterId === me ? 'You asked' : `${nameOf(a.requesterId, directory)} asked`} ·{' '}
          {relativeShort(a.createdAt)}
        </span>
        {myTurn ? (
          <span className="flex shrink-0 gap-1.5" onClick={(e) => e.stopPropagation()}>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onDecide('request_changes')}
              title="Send back for changes"
            >
              <Undo2 />
              <span className="hidden xl:inline">Changes</span>
            </Button>
            <Button size="sm" variant="secondary" onClick={() => onDecide('reject')}>
              <X /> Reject
            </Button>
            <Button size="sm" onClick={() => onDecide('approve')}>
              <Check /> Approve
            </Button>
          </span>
        ) : null}
      </div>
    </article>
  );
}

export type ApprovalTab = 'waiting' | 'requested' | 'watching' | 'decided';

export function ApprovalsView({
  tab,
  lists,
  me,
  directory,
  onOpen,
  onChanged,
  search,
  onNew,
}: {
  tab: ApprovalTab;
  lists: Record<ApprovalTab, Approval[] | null>;
  me: string;
  directory: Map<string, DirectoryEntry>;
  onOpen: (a: Approval) => void;
  onChanged: (a: Approval) => void;
  search: string;
  onNew: () => void;
}) {
  const [deciding, setDeciding] = React.useState<{
    a: Approval;
    d: 'approve' | 'reject' | 'request_changes';
  } | null>(null);
  const [status, setStatus] = React.useState<'open' | 'all'>('open');
  const raw = lists[tab];
  const q = search.trim().toLowerCase();
  const items = (raw ?? [])
    .filter((a) => (tab === 'waiting' ? a.waitingOn.includes(me) || status === 'all' : true))
    .filter((a) => status === 'all' || a.status === 'pending' || a.status === 'changes_requested')
    .filter(
      (a) =>
        !q || `${a.title} ${a.description} ${CATEGORY_LABEL[a.category]}`.toLowerCase().includes(q),
    )
    .sort(
      (x, y) =>
        Number(y.waitingOn.includes(me)) - Number(x.waitingOn.includes(me)) ||
        y.createdAt.localeCompare(x.createdAt),
    );
  return (
    <div className="px-4 pb-8 pt-3 sm:px-6" data-testid="approvals-view">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-border bg-surface-raised/70 p-0.5">
          {(['open', 'all'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatus(s)}
              aria-pressed={status === s}
              className={cn(
                'h-7 rounded-md px-3 text-meta font-medium',
                status === s
                  ? 'bg-surface text-text shadow-sm ring-1 ring-border'
                  : 'text-text-muted',
              )}
            >
              {s === 'open' ? 'Open' : 'All, including decided'}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <Button size="sm" onClick={onNew}>
          <Plus /> Request approval
        </Button>
      </div>
      {raw === null ? (
        <p className="py-16 text-center text-label text-text-subtle">Loading…</p>
      ) : items.length === 0 ? (
        <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
          <span className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-success/15 text-success">
            <CheckCircle2 className="size-8" />
          </span>
          <p className="font-display text-h3 text-text">
            {tab === 'waiting' ? 'Nothing waiting on you' : 'Nothing here'}
          </p>
          <p className="mt-1 text-label text-text-muted">
            {tab === 'waiting'
              ? 'Requests that need your decision show up here, with the step you’re on.'
              : 'Ask for sign-off on a purchase, budget, leave, contract or anything else, in one or several steps.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-3 xl:grid-cols-2">
          {items.map((a) => (
            <ApprovalCard
              key={a.approvalId}
              a={a}
              me={me}
              directory={directory}
              onOpen={() => onOpen(a)}
              onDecide={(d) => setDeciding({ a, d })}
            />
          ))}
        </div>
      )}
      <DecideDialog
        approval={deciding?.a ?? null}
        decision={deciding?.d ?? 'approve'}
        onOpenChange={(o) => !o && setDeciding(null)}
        onDecided={onChanged}
      />
    </div>
  );
}

export function ApprovalDrawer({
  approvalId,
  initial,
  me,
  directory,
  candidates,
  onClose,
  onChanged,
}: {
  approvalId: string;
  initial: Approval | null;
  me: string;
  directory: Map<string, DirectoryEntry>;
  candidates: string[];
  onClose: () => void;
  onChanged: (a: Approval) => void;
}) {
  const api = useWorkApi();
  const { toast } = useToast();
  const [a, setA] = React.useState<Approval | null>(initial);
  const [tab, setTab] = React.useState<'comments' | 'activity'>('comments');
  const [deciding, setDeciding] = React.useState<'approve' | 'reject' | 'request_changes' | null>(
    null,
  );
  const [delegating, setDelegating] = React.useState(false);
  const [resubmitting, setResubmitting] = React.useState(false);
  const thread = useWorkThread('approval', approvalId);
  const fileRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    void api
      .approval(approvalId)
      .then(setA)
      .catch(() => undefined);
  }, [api, approvalId]);
  React.useEffect(() => {
    if (initial && a && (initial.updatedAt ?? '') > (a.updatedAt ?? '')) setA(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial?.updatedAt, initial?.status]);
  const run = async (fn: () => Promise<Approval>, ok: string) => {
    try {
      const n = await fn();
      setA(n);
      onChanged(n);
      toast({ title: ok, tone: 'success' });
    } catch (e) {
      toast({ title: 'Couldn’t do that', description: (e as Error).message, tone: 'danger' });
    }
  };
  if (!a)
    return (
      <Sheet open onClose={onClose} label="Approval">
        <div className="flex flex-1 items-center justify-center text-label text-text-muted">
          Loading…
        </div>
      </Sheet>
    );
  const money = formatMoney(a.amount);
  const myTurn = a.waitingOn.includes(me);
  const mine = a.requesterId === me;
  const open = a.status === 'pending' || a.status === 'changes_requested';
  return (
    <Sheet open onClose={onClose} label={a.title}>
      <header
        className="shrink-0 border-b border-border px-5 pb-4 pt-4"
        style={{
          background: `linear-gradient(135deg, ${APPROVAL_META[a.status].color}1c, transparent 60%)`,
        }}
      >
        <div className="flex items-center gap-2">
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <ApprovalPill status={a.status} />
            <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] text-text-muted ring-1 ring-border">
              {CATEGORY_LABEL[a.category]}
            </span>
            <PriorityIcon priority={a.priority} withLabel />
          </span>
          <Button size="icon-sm" variant="ghost" aria-label="Close" onClick={onClose}>
            <X />
          </Button>
        </div>
        <h2 className="mt-2 break-words font-display text-h2 leading-tight text-text">{a.title}</h2>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-text-muted">
          {money ? (
            <span className="font-display text-h3 tabular-nums text-text">{money}</span>
          ) : null}
          <span>
            Asked by {mine ? 'you' : nameOf(a.requesterId, directory)} ·{' '}
            {new Date(a.createdAt).toLocaleDateString()}
          </span>
          {a.dueAt ? <span>Decide by {new Date(a.dueAt).toLocaleDateString()}</span> : null}
          {a.round ? <span>Round {a.round + 1}</span> : null}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {myTurn ? (
            <>
              <Button size="sm" onClick={() => setDeciding('approve')}>
                <Check /> Approve
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setDeciding('request_changes')}>
                <Undo2 /> Ask for changes
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setDeciding('reject')}>
                <X /> Reject
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setDelegating(true)}>
                <Forward /> Hand on
              </Button>
            </>
          ) : null}
          {mine && a.status === 'changes_requested' ? (
            <Button size="sm" onClick={() => setResubmitting(true)}>
              <RotateCcw /> Edit and resubmit
            </Button>
          ) : null}
          {mine && a.status === 'pending' ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={!!a.remindedAt && Date.now() - Date.parse(a.remindedAt) < 3_600_000}
              title={a.remindedAt ? `Last reminder ${relativeShort(a.remindedAt)} ago` : undefined}
              onClick={() => void run(() => api.remind(a.approvalId), 'Reminder sent')}
            >
              <BellRing /> Remind approvers
            </Button>
          ) : null}
          {mine && open ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void run(() => api.cancelApproval(a.approvalId), 'Request cancelled')}
            >
              Cancel request
            </Button>
          ) : null}
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {a.description ? (
          <section className="border-b border-border px-5 py-4">
            <h3 className="mb-1 text-overline uppercase text-text-subtle">Details</h3>
            <p className="whitespace-pre-wrap break-words text-label text-text">{a.description}</p>
          </section>
        ) : null}
        <section className="border-b border-border px-5 py-4" aria-label="Approval route">
          <h3 className="mb-2 text-overline uppercase text-text-subtle">Approval route</h3>
          <StageStepper a={a} directory={directory} me={me} />
          {a.delegations.length ? (
            <ul className="mt-2 space-y-1">
              {a.delegations.map((d) => (
                <li key={d.at} className="text-meta text-text-muted">
                  <Forward className="mr-1 inline size-3.5" />
                  <PersonLink userId={d.fromUserId} name={nameOf(d.fromUserId, directory)} /> handed
                  step {d.stage + 1} to{' '}
                  <PersonLink userId={d.toUserId} name={nameOf(d.toUserId, directory)} />
                  {d.note ? `: “${d.note}”` : ''}
                </li>
              ))}
            </ul>
          ) : null}
        </section>
        <section className="border-b border-border px-5 py-4" aria-label="Kept informed">
          <h3 className="mb-2 text-overline uppercase text-text-subtle">Kept informed</h3>
          {a.watcherIds.length ? (
            <div className="flex flex-wrap gap-1.5">
              {a.watcherIds.map((u) => (
                <span
                  key={u}
                  className="inline-flex items-center gap-1.5 rounded-full bg-surface-raised py-0.5 pl-0.5 pr-2 text-meta ring-1 ring-border"
                >
                  <Avatar
                    name={nameOf(u, directory)}
                    src={avatarOf(u, directory)}
                    size="xs"
                    userId={u}
                  />
                  <PersonLink userId={u} name={nameOf(u, directory)} />
                </span>
              ))}
            </div>
          ) : (
            <p className="text-meta text-text-subtle">Nobody else.</p>
          )}
        </section>
        <section className="border-b border-border px-5 py-4" aria-label="Files">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-overline uppercase text-text-subtle">
              <Paperclip className="size-3.5" /> Files ({a.attachments.length})
            </h3>
            <Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()}>
              <Upload /> Add file
            </Button>
            <input
              ref={fileRef}
              type="file"
              className="hidden"
              aria-label="Add a file"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f)
                  await run(
                    () => api.attachFile<Approval>('approval', a.approvalId, f),
                    'File added',
                  );
              }}
            />
          </div>
          {a.attachments.length ? (
            <ul className="space-y-1.5">
              {a.attachments.map((f) => (
                <li
                  key={f.attachmentId}
                  className="flex min-w-0 items-center gap-2 rounded-lg border border-border p-2"
                >
                  <FileText className="size-4 shrink-0 text-accent" />
                  {f.url ? (
                    <a
                      href={f.url}
                      target="_blank"
                      rel="noreferrer"
                      className="min-w-0 flex-1 truncate text-label hover:text-accent"
                    >
                      {f.fileName}
                    </a>
                  ) : (
                    <span className="min-w-0 flex-1 truncate text-label">{f.fileName}</span>
                  )}
                  {f.uploaderId === me || mine ? (
                    <button
                      type="button"
                      aria-label={`Remove ${f.fileName}`}
                      onClick={() =>
                        void run(
                          () => api.removeFile<Approval>('approval', a.approvalId, f.attachmentId),
                          'File removed',
                        )
                      }
                      className="rounded p-1 text-text-subtle hover:text-danger"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-meta text-text-subtle">Quotes, invoices, contracts, receipts.</p>
          )}
        </section>
        <section className="px-5 pb-6 pt-3">
          <div className="mb-3 flex gap-1">
            {(['comments', 'activity'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={cn(
                  'rounded-full px-3 py-1 text-label font-medium',
                  tab === k ? 'bg-accent-soft text-text' : 'text-text-muted hover:text-text',
                )}
              >
                {k === 'comments' ? 'Comments' : 'Activity'}
              </button>
            ))}
          </div>
          {tab === 'comments' ? (
            <Comments
              kind="approval"
              id={a.approvalId}
              me={me}
              directory={directory}
              candidates={candidates}
              thread={thread}
            />
          ) : (
            <ActivityList items={thread.activity} me={me} directory={directory} />
          )}
        </section>
      </div>
      <DecideDialog
        approval={deciding ? a : null}
        decision={deciding ?? 'approve'}
        onOpenChange={(o) => !o && setDeciding(null)}
        onDecided={(n) => {
          setA(n);
          onChanged(n);
        }}
      />
      <DelegateDialog
        open={delegating}
        onOpenChange={setDelegating}
        candidates={candidates.filter((u) => u !== a.requesterId && !a.waitingOn.includes(u))}
        directory={directory}
        onPick={(toUserId, note) =>
          run(() => api.delegate(a.approvalId, { toUserId, note }), 'Handed on')
        }
      />
      <ResubmitDialog
        open={resubmitting}
        onOpenChange={setResubmitting}
        a={a}
        onSubmit={(b) => run(() => api.resubmit(a.approvalId, b), 'Resubmitted')}
      />
    </Sheet>
  );
}

function DelegateDialog({
  open,
  onOpenChange,
  candidates,
  directory,
  onPick,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  candidates: string[];
  directory: Map<string, DirectoryEntry>;
  onPick: (u: string, note: string) => Promise<void>;
}) {
  const [picked, setPicked] = React.useState<string[]>([]);
  const [note, setNote] = React.useState('');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Hand on your decision"
        description="They decide in your place at this step. You stay informed."
        className="w-[min(480px,calc(100vw-2rem))]"
      >
        <PeoplePicker
          candidates={candidates}
          picked={picked}
          onChange={(ids) => setPicked(ids.slice(-1))}
          directory={directory}
          label="Decide instead of me"
        />
        <div className="mt-3">
          <Field label="Note (optional)" htmlFor="delegate-note">
            <Input
              id="delegate-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
            />
          </Field>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={!picked.length}
            onClick={async () => {
              await onPick(picked[0]!, note.trim());
              onOpenChange(false);
            }}
          >
            <Forward /> Hand on
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ResubmitDialog({
  open,
  onOpenChange,
  a,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  a: Approval;
  onSubmit: (b: {
    title: string;
    description: string;
    amount: Approval['amount'];
    note: string;
  }) => Promise<void>;
}) {
  const [title, setTitle] = React.useState(a.title);
  const [desc, setDesc] = React.useState(a.description);
  const [amount, setAmount] = React.useState(a.amount ? String(a.amount.amountMinor / 100) : '');
  const [note, setNote] = React.useState('');
  const asked = [...a.decisions].reverse().find((d) => d.decision === 'request_changes');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Edit and resubmit"
        description="It goes back to the step that asked for changes."
        className="w-[min(560px,calc(100vw-2rem))]"
      >
        {asked?.comment ? (
          <blockquote className="mb-3 rounded-md border-l-2 border-accent2 bg-surface-raised px-3 py-2 text-meta text-text-muted">
            “{asked.comment}”
          </blockquote>
        ) : null}
        <div className="grid gap-3">
          <Field label="Title" htmlFor="rs-title">
            <Input
              id="rs-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
            />
          </Field>
          <Field label="Details" htmlFor="rs-desc">
            <Textarea
              id="rs-desc"
              rows={3}
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              maxLength={4000}
            />
          </Field>
          {a.amount ? (
            <Field label={`Amount (${a.amount.currency})`} htmlFor="rs-amount">
              <Input
                id="rs-amount"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </Field>
          ) : null}
          <Field label="What changed (shown to approvers)" htmlFor="rs-note">
            <Input
              id="rs-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={2000}
            />
          </Field>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={!title.trim()}
            onClick={async () => {
              await onSubmit({
                title: title.trim(),
                description: desc.trim(),
                amount:
                  a.amount && amount
                    ? { amountMinor: Math.round(Number(amount) * 100), currency: a.amount.currency }
                    : a.amount,
                note: note.trim(),
              });
              onOpenChange(false);
            }}
          >
            <RotateCcw /> Resubmit
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface StageDraft {
  key: string;
  name: string;
  approverIds: string[];
  policy: 'any' | 'all';
}

/** Ask for approval: one or several steps, a template, watchers, amount and priority. */
export function NewApprovalDialog({
  open,
  onOpenChange,
  me,
  directory,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  me: string;
  directory: Map<string, DirectoryEntry>;
  onCreated: (a: Approval) => void;
}) {
  const api = useWorkApi();
  const { toast } = useToast();
  const [templates, setTemplates] = React.useState<ApprovalTemplate[]>([]);
  const [title, setTitle] = React.useState('');
  const [desc, setDesc] = React.useState('');
  const [category, setCategory] = React.useState<Approval['category']>('general');
  const [priority, setPriority] = React.useState<TaskPriority>('normal');
  const [amount, setAmount] = React.useState('');
  const [currency, setCurrency] = React.useState('INR');
  const [due, setDue] = React.useState('');
  const [stages, setStages] = React.useState<StageDraft[]>([]);
  const [watchers, setWatchers] = React.useState<string[]>([]);
  const [editing, setEditing] = React.useState<string | null>(null);
  const [saveTpl, setSaveTpl] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const reqId = React.useRef('');
  const everyone = [...directory.keys()].filter((u) => u !== me);

  React.useEffect(() => {
    if (!open) return;
    setTitle('');
    setDesc('');
    setCategory('general');
    setPriority('normal');
    setAmount('');
    setDue('');
    setStages([{ key: 'k1', name: 'Approval', approverIds: [], policy: 'any' }]);
    setWatchers([]);
    setEditing('k1');
    setSaveTpl(false);
    setError(null);
    reqId.current = crypto.randomUUID();
    void api
      .templates()
      .then(setTemplates)
      .catch(() => undefined);
  }, [open, api]);

  const useTemplate = (t: ApprovalTemplate) => {
    setCategory(t.category);
    if (!desc) setDesc(t.description);
    setStages(
      t.stages.map((s, i) => ({
        key: `t${i}`,
        name: s.name,
        approverIds: s.approverIds,
        policy: s.policy,
      })),
    );
    setEditing(null);
  };

  const submit = async () => {
    setPending(true);
    setError(null);
    try {
      const st = stages.map((s) => ({
        name: s.name.trim() || 'Approval',
        approverIds: s.approverIds,
        policy: s.policy,
      }));
      if (st.some((s) => !s.approverIds.length)) throw new Error('Choose who approves each step');
      const a = await api.createApproval({
        title: title.trim(),
        description: desc.trim(),
        category,
        priority,
        amount: amount ? { amountMinor: Math.round(Number(amount) * 100), currency } : null,
        stages: st,
        watcherIds: watchers,
        dueAt: due ? new Date(`${due}T17:00:00`).toISOString() : null,
        clientRequestId: reqId.current,
      });
      if (saveTpl)
        await api
          .createTemplate({
            name: title.trim().slice(0, 60),
            category,
            description: desc.trim(),
            stages: st,
          })
          .catch(() => undefined);
      toast({
        title: 'Approval requested',
        description: `${st[0]!.name} has been asked first.`,
        tone: 'success',
      });
      onCreated(a);
      onOpenChange(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Request approval"
        description="Approvers are asked step by step. Each step needs any one or all of its people."
        className="w-[min(680px,calc(100vw-2rem))]"
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="-mx-1 grid max-h-[min(64dvh,640px)] gap-3 overflow-y-auto px-1 pb-1">
            {templates.length ? (
              <div>
                <p className="mb-1.5 text-meta text-text-muted">Start from a template</p>
                <div className="flex flex-wrap gap-1.5">
                  {templates.map((t) => (
                    <button
                      key={t.templateId}
                      type="button"
                      onClick={() => useTemplate(t)}
                      className="rounded-full border border-border bg-surface px-3 py-1 text-meta font-medium text-text hover:border-accent hover:text-accent"
                    >
                      {t.name} · {t.stages.length} step{t.stages.length === 1 ? '' : 's'}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <Field label="What needs approving?" htmlFor="ap-title">
              <Input
                id="ap-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={200}
                required
                autoFocus
                placeholder="e.g. New laptop for the design team"
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Category" htmlFor="ap-cat">
                <select
                  id="ap-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as Approval['category'])}
                  className="h-10 rounded-md border border-border bg-surface px-3 text-label"
                >
                  {APPROVAL_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABEL[c]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Priority" htmlFor="ap-pri">
                <select
                  id="ap-pri"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TaskPriority)}
                  className="h-10 rounded-md border border-border bg-surface px-3 text-label"
                >
                  {TASK_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {PRIORITY_META[p].label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Decide by" htmlFor="ap-due">
                <Input
                  id="ap-due"
                  type="date"
                  value={due}
                  onChange={(e) => setDue(e.target.value)}
                />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-[1fr_110px]">
              <Field label="Amount (optional)" htmlFor="ap-amount">
                <Input
                  id="ap-amount"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
                  placeholder="0.00"
                />
              </Field>
              <Field label="Currency" htmlFor="ap-cur">
                <select
                  id="ap-cur"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="h-10 rounded-md border border-border bg-surface px-3 text-label"
                >
                  {['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD', 'JPY'].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Details" htmlFor="ap-desc">
              <Textarea
                id="ap-desc"
                rows={3}
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                maxLength={4000}
                placeholder="Why it’s needed, options considered, links…"
              />
            </Field>

            <div>
              <p className="mb-2 text-label text-text">Approval route</p>
              <ol className="space-y-2">
                {stages.map((s, i) => (
                  <li
                    key={s.key}
                    className="rounded-xl border border-border bg-surface-raised/50 p-3"
                  >
                    <div className="flex items-center gap-2">
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-bold text-accent-fg">
                        {i + 1}
                      </span>
                      <input
                        value={s.name}
                        onChange={(e) =>
                          setStages(
                            stages.map((x) =>
                              x.key === s.key ? { ...x, name: e.target.value } : x,
                            ),
                          )
                        }
                        aria-label={`Name of step ${i + 1}`}
                        maxLength={60}
                        className="h-8 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 text-label font-semibold hover:border-border focus:border-accent focus:outline-none"
                      />
                      <select
                        value={s.policy}
                        onChange={(e) =>
                          setStages(
                            stages.map((x) =>
                              x.key === s.key
                                ? { ...x, policy: e.target.value as 'any' | 'all' }
                                : x,
                            ),
                          )
                        }
                        aria-label={`Who must approve step ${i + 1}`}
                        className="h-8 shrink-0 rounded-md border border-border bg-surface px-2 text-meta"
                      >
                        <option value="any">Any one</option>
                        <option value="all">Everyone</option>
                      </select>
                      {stages.length > 1 ? (
                        <button
                          type="button"
                          aria-label={`Remove step ${i + 1}`}
                          onClick={() => setStages(stages.filter((x) => x.key !== s.key))}
                          className="rounded p-1 text-text-subtle hover:text-danger"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditing(editing === s.key ? null : s.key)}
                      className="mt-2 flex w-full min-w-0 items-center gap-2 rounded-md px-1 text-left"
                    >
                      {s.approverIds.length ? (
                        <>
                          <Avatars ids={s.approverIds} directory={directory} max={5} />
                          <span className="truncate text-meta text-text-muted">
                            {s.approverIds.map((u) => nameOf(u, directory)).join(', ')}
                          </span>
                        </>
                      ) : (
                        <span className="text-meta font-medium text-accent">
                          + Choose approvers
                        </span>
                      )}
                    </button>
                    {editing === s.key ? (
                      <div className="mt-2 rounded-lg border border-border bg-surface p-2">
                        <PeoplePicker
                          candidates={everyone}
                          picked={s.approverIds}
                          onChange={(ids) =>
                            setStages(
                              stages.map((x) =>
                                x.key === s.key ? { ...x, approverIds: ids.slice(0, 10) } : x,
                              ),
                            )
                          }
                          directory={directory}
                          label={`Approvers for step ${i + 1}`}
                        />
                      </div>
                    ) : null}
                  </li>
                ))}
              </ol>
              {stages.length < 6 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="mt-2"
                  onClick={() => {
                    const key = crypto.randomUUID();
                    const names = ['Manager', 'Finance', 'Director', 'Legal', 'CEO', 'Final'];
                    setStages([
                      ...stages,
                      {
                        key,
                        name: names[stages.length] ?? 'Next step',
                        approverIds: [],
                        policy: 'any',
                      },
                    ]);
                    setEditing(key);
                  }}
                >
                  <Plus /> Add a step
                </Button>
              ) : null}
            </div>
            <div>
              <p className="mb-2 text-label text-text">Keep informed (optional)</p>
              <PeoplePicker
                candidates={everyone}
                picked={watchers}
                onChange={setWatchers}
                directory={directory}
                label="Keep informed"
              />
            </div>
            <label className="flex items-center gap-2 text-meta text-text-muted">
              <input
                type="checkbox"
                checked={saveTpl}
                onChange={(e) => setSaveTpl(e.target.checked)}
                className="size-4 accent-[var(--sc-color-accent)]"
              />
              <Save className="size-3.5" /> Save this route as a template for next time
            </label>
          </div>
          {error ? (
            <p role="alert" className="text-label text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={pending} disabled={!title.trim() || pending}>
              <Stamp /> Send request
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
