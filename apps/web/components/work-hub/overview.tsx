'use client';
import { AnimatedLogo } from '@/components/brand';
import * as React from 'react';
import {
  AlarmClock,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ListTodo,
  Plus,
  Send,
  Stamp,
  Sun,
} from 'lucide-react';
import type { Approval, Board, Task } from '@sampledge/contracts';
import { Button, cn, PersonLink } from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { isActiveTask } from '@/lib/work';
import { nameOf } from '../workspace/helpers';
import { BoardTile } from './boards-view';
import { ApprovalPill, StageStepper } from './approvals-view';
import {
  Avatars,
  DueChip,
  Kpi,
  LabelChip,
  PriorityIcon,
  ProgressRing,
  StatusPill,
  dayStart,
  progressOf,
} from './hub-ui';
import { DoneTick } from './task-views';
import { HeroLife } from '@/components/section/hero-life';

const PRIORITY_RANK = { urgent: 0, high: 1, normal: 2, low: 3 } as const;

function greeting(d: Date) {
  const h = d.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function Block({
  title,
  icon: Icon,
  color,
  count,
  action,
  children,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  color: string;
  count?: number;
  action?: { label: string; onClick: () => void };
  children: React.ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col rounded-2xl border border-border bg-surface shadow-sm">
      <header className="flex items-center gap-2 border-b border-border px-4 py-3">
        <span
          className="flex size-7 items-center justify-center rounded-lg"
          style={{ background: `${color}1f` }}
        >
          <Icon className="size-4" style={{ color }} />
        </span>
        <h3 className="min-w-0 flex-1 truncate text-label font-semibold text-text">
          {title}
          {count !== undefined ? (
            <span className="ml-1.5 text-text-subtle tabular-nums">{count}</span>
          ) : null}
        </h3>
        {action ? (
          <button
            type="button"
            onClick={action.onClick}
            className="inline-flex shrink-0 items-center gap-1 text-meta font-semibold text-accent hover:underline"
          >
            {action.label} <ArrowRight className="size-3.5" />
          </button>
        ) : null}
      </header>
      <div className="min-h-0 flex-1 p-2">{children}</div>
    </section>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="px-3 py-8 text-center text-meta text-text-subtle">{text}</p>;
}

function MiniTask({
  t,
  me,
  directory,
  onOpen,
  onToggle,
  showPeople,
}: {
  t: Task;
  me: string;
  directory: Map<string, DirectoryEntry>;
  onOpen: () => void;
  onToggle: () => void;
  showPeople?: boolean;
}) {
  const p = progressOf(t);
  return (
    <div className="group flex min-w-0 items-center gap-2.5 rounded-xl px-2 py-2 transition-colors hover:bg-surface-raised">
      <DoneTick task={t} onToggle={onToggle} />
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
        <span
          className={cn(
            'block truncate text-label font-medium text-text',
            t.status === 'done' && 'text-text-subtle line-through',
          )}
        >
          {t.title}
        </span>
        <span className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5">
          <DueChip iso={t.dueAt} done={t.status === 'done'} compact />
          {t.labels.slice(0, 2).map((l) => (
            <LabelChip key={l} name={l} />
          ))}
          {showPeople && t.createdBy !== me ? (
            <span className="truncate text-[11px] text-text-subtle">
              from <PersonLink userId={t.createdBy} name={nameOf(t.createdBy, directory)} />
            </span>
          ) : null}
        </span>
      </button>
      <PriorityIcon priority={t.priority} />
      {p !== null && p > 0 ? <ProgressRing value={p} size={20} /> : null}
    </div>
  );
}

export function Overview({
  me,
  directory,
  mine,
  created,
  waiting,
  requested,
  boards,
  onOpenTask,
  onOpenApproval,
  onToggle,
  onGo,
  onNewTask,
  onNewApproval,
  onOpenBoard,
}: {
  me: string;
  directory: Map<string, DirectoryEntry>;
  mine: Task[] | null;
  created: Task[] | null;
  waiting: Approval[] | null;
  requested: Approval[] | null;
  boards: Board[] | null;
  onOpenTask: (t: Task) => void;
  onOpenApproval: (a: Approval) => void;
  onToggle: (t: Task) => void;
  onGo: (section: 'mine' | 'created' | 'approvals' | 'boards' | 'reports') => void;
  onNewTask: () => void;
  onNewApproval: () => void;
  onOpenBoard: (b: Board) => void;
}) {
  const now = new Date();
  const today = dayStart(now).getTime();
  const tomorrow = today + 86_400_000;
  const weekEnd = today + 7 * 86_400_000;
  const active = (mine ?? []).filter(isActiveTask);
  const overdue = active.filter((t) => t.dueAt && new Date(t.dueAt).getTime() < today);
  const dueToday = active.filter(
    (t) =>
      t.dueAt && new Date(t.dueAt).getTime() >= today && new Date(t.dueAt).getTime() < tomorrow,
  );
  const focus = [...overdue, ...dueToday].sort(
    (a, b) =>
      PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
      (a.dueAt ?? '').localeCompare(b.dueAt ?? ''),
  );
  const upcoming = active
    .filter(
      (t) =>
        t.dueAt && new Date(t.dueAt).getTime() >= tomorrow && new Date(t.dueAt).getTime() < weekEnd,
    )
    .sort((a, b) => (a.dueAt ?? '').localeCompare(b.dueAt ?? ''));
  const noDate = active.filter((t) => !t.dueAt).slice(0, 5);
  const doneWeek = (mine ?? []).filter(
    (t) =>
      t.status === 'done' &&
      t.completedAt &&
      new Date(t.completedAt).getTime() >= today - 6 * 86_400_000,
  ).length;
  const needsMe = (waiting ?? []).filter((a) => a.waitingOn.includes(me));
  const delegated = (created ?? []).filter(
    (t) => isActiveTask(t) && t.assigneeIds.some((u) => u !== me),
  );
  const myOpenRequests = (requested ?? []).filter(
    (a) => a.status === 'pending' || a.status === 'changes_requested',
  );

  const summary = [
    overdue.length ? `${overdue.length} overdue` : null,
    dueToday.length ? `${dueToday.length} due today` : null,
    needsMe.length
      ? `${needsMe.length} approval${needsMe.length === 1 ? '' : 's'} waiting on you`
      : null,
  ].filter(Boolean);

  return (
    // Sized by its own width (container queries), not the window's: with the menus open a wide
    // window can still leave this pane narrow.
    <div className="@container grid gap-4 px-4 pb-10 pt-3 sm:px-6" data-testid="work-overview">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#06583D] via-[#0B7A54] to-[#B45309] p-5 text-white shadow-md sm:p-6">
        <HeroLife />

        <div className="relative flex flex-wrap items-center gap-4">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-b from-[#FFE08A] to-[#F59E0B] text-[#6B3206] shadow-md">
            <Sun className="size-6" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-meta font-medium text-white/85">
              {now.toLocaleDateString(undefined, {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              })}
            </p>
            <h2 className="font-display text-h2 text-white">
              {greeting(now)},{' '}
              <span className="text-[#FFD97A]">{nameOf(me, directory).split(' ')[0]}!</span>
            </h2>
            <p className="mt-2 w-fit max-w-full rounded-2xl rounded-ss-md bg-white px-3.5 py-2 text-label text-[#12352A] shadow-sm">
              {summary.length
                ? `You have ${summary.join(', ')}.`
                : 'You’re all caught up. Great things happen together.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={onNewTask} className="bg-white text-[#06583D] hover:bg-white/90">
              <Plus /> New task
            </Button>
            <Button
              variant="secondary"
              onClick={onNewApproval}
              className="border-white/40 bg-white/15 text-white hover:bg-white/25"
            >
              <Stamp /> Request approval
            </Button>
          </div>
          <AnimatedLogo mode="celebrate" className="sc-sign size-14 shrink-0 max-sm:hidden" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 @4xl:grid-cols-5 [&>*:last-child]:col-span-2 @4xl:[&>*:last-child]:col-span-1">
        <Kpi
          label="My open tasks"
          value={mine ? active.length : '…'}
          color="#63AB89"
          icon={ListTodo}
          onClick={() => onGo('mine')}
        />
        <Kpi
          label="Due today"
          value={mine ? dueToday.length : '…'}
          color="#F59E0B"
          icon={CalendarClock}
          onClick={() => onGo('mine')}
        />
        <Kpi
          label="Overdue"
          value={mine ? overdue.length : '…'}
          color="#F43F5E"
          icon={AlarmClock}
          onClick={() => onGo('mine')}
        />
        <Kpi
          label="Waiting on you"
          value={waiting ? needsMe.length : '…'}
          hint="Approvals"
          color="#BD6236"
          icon={Stamp}
          onClick={() => onGo('approvals')}
        />
        <Kpi
          label="Done in 7 days"
          value={mine ? doneWeek : '…'}
          color="#10B981"
          icon={CheckCircle2}
          onClick={() => onGo('reports')}
        />
      </div>

      <div className="grid gap-4 @3xl:grid-cols-2">
        <Block
          title="Focus: overdue and due today"
          icon={AlarmClock}
          color="#F43F5E"
          count={focus.length}
          action={{ label: 'All my tasks', onClick: () => onGo('mine') }}
        >
          {focus.length ? (
            focus
              .slice(0, 8)
              .map((t) => (
                <MiniTask
                  key={t.taskId}
                  t={t}
                  me={me}
                  directory={directory}
                  onOpen={() => onOpenTask(t)}
                  onToggle={() => onToggle(t)}
                  showPeople
                />
              ))
          ) : (
            <Empty text="Nothing overdue or due today." />
          )}
        </Block>
        <Block
          title="Needs your decision"
          icon={Stamp}
          color="#BD6236"
          count={needsMe.length}
          action={{ label: 'All approvals', onClick: () => onGo('approvals') }}
        >
          {needsMe.length ? (
            needsMe.slice(0, 5).map((a) => (
              <button
                key={a.approvalId}
                type="button"
                onClick={() => onOpenApproval(a)}
                className="flex w-full min-w-0 flex-col gap-1.5 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-surface-raised"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-label font-medium text-text">
                    {a.title}
                  </span>
                  <ApprovalPill status={a.status} />
                </span>
                <span className="truncate text-meta text-text-muted">
                  from <PersonLink userId={a.requesterId} name={nameOf(a.requesterId, directory)} />
                </span>
                {a.stages.length > 1 ? (
                  <StageStepper a={a} directory={directory} me={me} compact />
                ) : null}
              </button>
            ))
          ) : (
            <Empty text="No approvals are waiting on you." />
          )}
        </Block>
        <Block
          title="Coming up this week"
          icon={CalendarClock}
          color="#F59E0B"
          count={upcoming.length}
        >
          {upcoming.length || noDate.length ? (
            <>
              {upcoming.slice(0, 6).map((t) => (
                <MiniTask
                  key={t.taskId}
                  t={t}
                  me={me}
                  directory={directory}
                  onOpen={() => onOpenTask(t)}
                  onToggle={() => onToggle(t)}
                />
              ))}
              {noDate.length ? (
                <>
                  <p className="px-2 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-text-subtle">
                    No date yet
                  </p>
                  {noDate.map((t) => (
                    <MiniTask
                      key={t.taskId}
                      t={t}
                      me={me}
                      directory={directory}
                      onOpen={() => onOpenTask(t)}
                      onToggle={() => onToggle(t)}
                    />
                  ))}
                </>
              ) : null}
            </>
          ) : (
            <Empty text="Nothing planned for the next 7 days." />
          )}
        </Block>
        <Block
          title="Assigned by me"
          icon={Send}
          color="#63AB89"
          count={delegated.length}
          action={{ label: 'Track all', onClick: () => onGo('created') }}
        >
          {delegated.length || myOpenRequests.length ? (
            <>
              {delegated.slice(0, 6).map((t) => (
                <button
                  key={t.taskId}
                  type="button"
                  onClick={() => onOpenTask(t)}
                  className="flex w-full min-w-0 items-center gap-2.5 rounded-xl px-2 py-2 text-left transition-colors hover:bg-surface-raised"
                >
                  <Avatars ids={t.assigneeIds} directory={directory} max={2} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-label font-medium text-text">
                      {t.title}
                    </span>
                    <span className="block truncate text-[11px] text-text-subtle">
                      {t.assigneeIds.map((u) => nameOf(u, directory)).join(', ')}
                    </span>
                  </span>
                  <DueChip iso={t.dueAt} compact />
                  <StatusPill status={t.status} />
                </button>
              ))}
              {myOpenRequests.length ? (
                <>
                  <p className="px-2 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-text-subtle">
                    My approval requests
                  </p>
                  {myOpenRequests.slice(0, 4).map((a) => (
                    <button
                      key={a.approvalId}
                      type="button"
                      onClick={() => onOpenApproval(a)}
                      className="flex w-full min-w-0 items-center gap-2 rounded-xl px-2 py-2 text-left hover:bg-surface-raised"
                    >
                      <span className="min-w-0 flex-1 truncate text-label text-text">
                        {a.title}
                      </span>
                      <span className="hidden truncate text-[11px] text-text-subtle sm:block">
                        {a.waitingOn.length
                          ? `waiting on ${a.waitingOn.map((u) => nameOf(u, directory).split(' ')[0]).join(', ')}`
                          : ''}
                      </span>
                      <ApprovalPill status={a.status} />
                    </button>
                  ))}
                </>
              ) : null}
            </>
          ) : (
            <Empty text="Tasks you give others show up here, so you can track them." />
          )}
        </Block>
      </div>

      {boards && boards.length ? (
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-label font-semibold text-text">Your boards</h3>
            <button
              type="button"
              onClick={() => onGo('boards')}
              className="inline-flex items-center gap-1 text-meta font-semibold text-accent hover:underline"
            >
              All boards <ArrowRight className="size-3.5" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {boards.slice(0, 4).map((b) => (
              <BoardTile
                key={b.boardId}
                b={b}
                directory={directory}
                onOpen={() => onOpenBoard(b)}
              />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
