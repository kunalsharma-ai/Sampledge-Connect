'use client';
import * as React from 'react';
import {
  AlertTriangle,
  CircleCheck,
  Clock,
  CloudOff,
  Copy,
  History,
  List as ListIcon,
  Lock,
  Maximize2,
  RotateCcw,
  Settings2,
  Users,
} from 'lucide-react';
import {
  LOOP_BULLETS,
  LOOP_BULLET_GLYPHS,
  LOOP_COMPONENTS,
  LOOP_PERMISSION_LABELS,
  canEditLoop,
  loopPlainText,
  type LoopView,
} from '@sampledge/contracts';
import type { LocalMessage } from '@sampledge/offline';
import { Avatar, Dialog, DialogContent, LogoLoader } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import type { DirectoryEntry } from '@/lib/engine';
import { loopApi, useLiveLoop, type LoopRevision } from '@/lib/loop';
import { avatarOf, nameOf } from '../workspace/helpers';
import { LoopEditor, type LoopPerson } from './loop-editor';
import { LoopMark, LoopMenu, LoopText, LoopTypeIcon, MenuItem } from './loop-parts';
import { LoopSettings } from './loop-settings';

const ago = (iso: string) => {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

/** One steady width per kind of component, so cards line up whatever they hold. */
const LOOP_WIDTH: Record<string, string> = {
  table: 'w-[min(720px,100%)]',
  cards: 'w-[min(560px,100%)]',
};

/**
 * A sent Loop component in the chat: everyone with access edits it right here, changes appear
 * live on every device, and edits made offline are sent on reconnect.
 */
export function LoopCard({
  message,
  view: serverView,
  me,
  directory,
  people,
  offline,
}: {
  message: LocalMessage;
  view: LoopView;
  me: string;
  directory: Map<string, DirectoryEntry>;
  people: LoopPerson[];
  offline: boolean;
}) {
  const id = message.messageId!;
  const live = useLiveLoop(id, message.conversationId, serverView, me);
  const view = live.view;
  const [expanded, setExpanded] = React.useState(false);
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const [settings, setSettings] = React.useState(false);
  const { getAccessToken } = useAuth();
  const [mine, setMine] = React.useState<{
    vote: string[];
    answers: Record<string, string> | null;
  } | null>(null);
  const [answers, setAnswers] = React.useState<
    { userId: string; answers: Record<string, string> }[] | null
  >(null);
  const creator = view.createdBy === me;
  const anonymous = !!view.voting?.anonymous;
  const needsMine = anonymous || !!view.form;

  React.useEffect(() => {
    if (!needsMine || offline) return;
    let on = true;
    void loopApi
      .mine(getAccessToken, id)
      .then((r) => on && setMine(r))
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, [needsMine, offline, id, getAccessToken, serverView.version]);
  React.useEffect(() => {
    if (!view.form || view.form.responses || !creator || offline) return;
    let on = true;
    void loopApi
      .responses(getAccessToken, id)
      .then((r) => on && setAnswers(r.responses))
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, [view.form, creator, offline, id, getAccessToken, serverView.version]);

  const avatarSrc = React.useCallback(
    (u: string) => avatarOf(u, directory) ?? undefined,
    [directory],
  );
  const info = LOOP_COMPONENTS[view.type];
  const editable = canEditLoop(view, me);
  const closed = view.voting?.closedAt ?? view.form?.closedAt ?? null;
  const myVote = anonymous ? (live.pendingVote ?? mine?.vote ?? []) : undefined;

  const body = (
    <LoopEditor
      view={view}
      me={me}
      people={people}
      onOps={(ops) => live.send(ops)}
      mode="live"
      myVote={myVote}
      myAnswers={mine?.answers ?? null}
      answers={answers}
      avatarSrc={avatarSrc}
    />
  );

  const header = (
    <div className="flex items-start gap-2">
      <LoopMark size="sm" />
      <div className="min-w-0 flex-1">
        <LoopText
          label="Title"
          value={view.title}
          version={view.titleV}
          readOnly={!editable}
          placeholder={view.type === 'voting' ? 'Ask a question' : info.title}
          className="text-title font-semibold"
          onCommit={(v, base) => live.send([{ op: 'title', value: v, base }])}
          testId="loop-card-title"
        />
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-meta text-text-subtle">
          <span className="inline-flex items-center gap-1">
            <LoopTypeIcon icon={info.icon} className="size-3.5" /> {info.title}
          </span>
          <span>
            Edited by{' '}
            {view.updatedBy === me ? 'you' : nameOf(view.updatedBy, directory).split(' ')[0]} ·{' '}
            {ago(view.updatedAt)}
          </span>
          {view.permissions.mode !== 'everyone' ? (
            <span className="inline-flex items-center gap-1" data-testid="loop-perm">
              <Lock className="size-3" /> {LOOP_PERMISSION_LABELS[view.permissions.mode].label}
            </span>
          ) : null}
          {closed ? (
            <span className="inline-flex items-center gap-1 text-text-muted">
              <CircleCheck className="size-3" /> Closed
            </span>
          ) : (view.voting?.deadline ?? view.form?.deadline) ? (
            <span className="inline-flex items-center gap-1">
              <Clock className="size-3" /> Closes{' '}
              {new Date((view.voting?.deadline ?? view.form?.deadline)!).toLocaleString(undefined, {
                weekday: 'short',
                hour: 'numeric',
                minute: '2-digit',
              })}
            </span>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 items-center">
        {view.contributors.length > 1 ? (
          <span
            className="mr-1 hidden -space-x-1.5 sm:flex"
            aria-label={`${view.contributors.length} people worked on this`}
          >
            {view.contributors.slice(-4).map((u) => (
              <Avatar key={u} name={nameOf(u, directory)} who={u} src={avatarSrc(u)} size="xs" />
            ))}
          </span>
        ) : null}
        <LoopMenu label="Component options" testId="loop-card-menu">
          {(close) => (
            <>
              {creator ? (
                <MenuItem icon={Settings2} onClick={() => (setSettings((x) => !x), close())}>
                  {settings ? 'Hide settings' : 'Who can edit and rules'}
                </MenuItem>
              ) : null}
              {view.type === 'bulleted' && editable ? (
                <MenuItem
                  icon={ListIcon}
                  onClick={() => {
                    const i = LOOP_BULLETS.indexOf(view.bullet);
                    live.send([
                      { op: 'bullet', value: LOOP_BULLETS[(i + 1) % LOOP_BULLETS.length]! },
                    ]);
                    close();
                  }}
                >
                  Change bullet style ({LOOP_BULLET_GLYPHS[view.bullet]})
                </MenuItem>
              ) : null}
              <MenuItem icon={History} onClick={() => (setHistoryOpen(true), close())}>
                Version history
              </MenuItem>
              <MenuItem icon={Maximize2} onClick={() => (setExpanded(true), close())}>
                Open larger
              </MenuItem>
              <MenuItem
                icon={Copy}
                onClick={() => {
                  void navigator.clipboard?.writeText(loopPlainText(view, 20000));
                  close();
                }}
              >
                Copy as text
              </MenuItem>
              {creator && (view.voting || view.form) ? (
                closed ? (
                  <MenuItem
                    icon={RotateCcw}
                    disabled={offline}
                    onClick={() => (live.send([{ op: 'reopen' }]), close())}
                  >
                    {view.voting ? 'Reopen voting' : 'Reopen the form'}
                  </MenuItem>
                ) : (
                  <MenuItem
                    icon={CircleCheck}
                    disabled={offline}
                    onClick={() => (live.send([{ op: 'close' }]), close())}
                  >
                    {view.voting ? 'Close voting now' : 'Close the form'}
                  </MenuItem>
                )
              ) : null}
            </>
          )}
        </LoopMenu>
      </div>
    </div>
  );

  const extras = (
    <>
      {live.failures.map((f) => (
        <div
          key={f.key}
          role="alert"
          className="flex flex-wrap items-center gap-2 rounded-lg border border-warning/50 bg-warning/10 px-2.5 py-2 text-label"
        >
          <AlertTriangle className="size-4 shrink-0 text-warning" />
          <span className="min-w-0 flex-1">
            {f.conflict ? (
              <>
                {nameOf(f.conflict.by, directory).split(' ')[0]} changed this while you were
                editing. It now says “{String(f.conflict.value ?? '')}”.
              </>
            ) : (
              <>Couldn’t save a change: {f.message}</>
            )}
          </span>
          {f.conflict ? (
            <button
              type="button"
              onClick={() => live.overwrite(f)}
              className="min-h-8 rounded-md bg-accent px-2.5 text-meta text-accent-fg"
            >
              Use mine
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => live.dismiss(f)}
            className="min-h-8 rounded-md border border-border px-2.5 text-meta"
          >
            {f.conflict ? 'Keep theirs' : 'Dismiss'}
          </button>
        </div>
      ))}
      {settings && creator ? (
        <LoopSettings
          view={view}
          me={me}
          people={people}
          onOps={(ops) => live.send(ops)}
          avatarSrc={avatarSrc}
        />
      ) : null}
    </>
  );

  const footer =
    live.pending > 0 ? (
      <div
        className="flex items-center gap-1.5 text-meta text-text-subtle"
        data-testid="loop-pending"
      >
        {offline ? (
          <CloudOff className="size-3.5" />
        ) : (
          <span className="size-1.5 animate-pulse rounded-full bg-accent" />
        )}
        {offline ? 'Your changes are saved here and sync when you’re back online' : 'Saving…'}
      </div>
    ) : null;

  return (
    <div
      className={`sc-loop-card @container ${LOOP_WIDTH[info.layout] ?? 'w-[min(480px,100%)]'} min-w-0 rounded-xl border border-border bg-surface p-3 shadow-sm ring-1 ring-accent/10 transition-shadow hover:shadow-md`}
      data-testid="loop-card"
      data-loop-type={view.type}
    >
      {header}
      <div className="mt-2 flex flex-col gap-2">
        {extras}
        {body}
        {footer}
      </div>
      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogContent
          title={view.title || info.title}
          className="w-[min(1100px,calc(100vw-2rem))]"
        >
          <div className="flex flex-col gap-2">
            {extras}
            {body}
            {footer}
          </div>
        </DialogContent>
      </Dialog>
      <LoopHistoryDialog
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        messageId={id}
        view={view}
        directory={directory}
        me={me}
        onRestore={(item) => live.send([{ op: 'restore', item }])}
        onRevert={(ops) => live.send(ops)}
        canEdit={editable}
      />
    </div>
  );
}

function LoopHistoryDialog({
  open,
  onOpenChange,
  messageId,
  view,
  directory,
  me,
  onRestore,
  onRevert,
  canEdit,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  messageId: string;
  view: LoopView;
  directory: Map<string, DirectoryEntry>;
  me: string;
  onRestore: (item: string) => void;
  onRevert: (
    ops: { op: 'set'; item: string; key: string; value: string | number | boolean | null }[],
  ) => void;
  canEdit: boolean;
}) {
  const { getAccessToken } = useAuth();
  const [rows, setRows] = React.useState<LoopRevision[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!open) return;
    setError(null);
    void loopApi
      .history(getAccessToken, messageId)
      .then((r) => setRows(r.revisions))
      .catch((e) => setError((e as Error).message));
  }, [open, messageId, getAccessToken, view.version]);
  const who = (u: string) => (u === me ? 'You' : nameOf(u, directory).split(' ')[0]);
  const fmt = (v: unknown) => {
    if (v == null || v === '') return 'empty';
    if (typeof v === 'boolean') return v ? 'done' : 'not done';
    const s = String(v);
    const person = directory.get(s);
    return person ? person.displayName : `“${s.length > 60 ? `${s.slice(0, 59)}…` : s}”`;
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Version history"
        description="Every change, newest first. Put back anything removed."
        className="w-[min(620px,calc(100vw-2rem))]"
      >
        {view.deleted.length && canEdit ? (
          <div className="mb-4">
            <div className="mb-1 text-meta font-semibold uppercase tracking-wide text-text-subtle">
              Recently removed
            </div>
            <ul className="flex flex-col gap-1">
              {view.deleted.slice(0, 10).map((d) => (
                <li
                  key={d.id}
                  className="flex items-center gap-2 rounded-md border border-border px-2.5 py-1.5 text-label"
                >
                  <span className="min-w-0 flex-1 truncate">{d.label}</span>
                  <span className="text-meta text-text-subtle">
                    {who(d.deletedBy)} · {ago(d.deletedAt)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRestore(d.id)}
                    className="min-h-8 rounded-md px-2 text-meta text-accent hover:bg-accent-soft"
                  >
                    Restore
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {error ? <p className="text-label text-danger">{error}</p> : null}
        {!rows && !error ? <LogoLoader label="Loading…" size="sm" row /> : null}
        <ol className="flex flex-col gap-2" data-testid="loop-history">
          {rows?.map((r) => (
            <li key={r.version} className="flex gap-2.5">
              <Avatar
                name={nameOf(r.userId, directory)}
                src={avatarOf(r.userId, directory) ?? undefined}
                size="sm"
              />
              <div className="min-w-0 flex-1">
                <div className="text-label text-text">
                  <span className="font-semibold">{who(r.userId)}</span>{' '}
                  <span className="text-meta text-text-subtle">
                    {new Date(r.at).toLocaleString(undefined, {
                      day: 'numeric',
                      month: 'short',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <ul className="text-label text-text-muted">
                  {r.changes.map((c, i) => (
                    <li key={i} className="flex flex-wrap items-baseline gap-x-1.5">
                      <span>
                        {c.label}
                        {c.subject ? ` · ${c.subject}` : ''}
                        {c.op === 'set' || c.op === 'title'
                          ? ` (${fmt(c.before)} → ${fmt(c.after)})`
                          : ''}
                      </span>
                      {c.op === 'set' &&
                      canEdit &&
                      c.item &&
                      view.items.some((it) => it.id === c.item) ? (
                        <button
                          type="button"
                          onClick={() =>
                            onRevert([
                              {
                                op: 'set',
                                item: c.item!,
                                key: c.key!,
                                value: (c.before ?? '') as string,
                              },
                            ])
                          }
                          className="text-meta text-accent hover:underline"
                        >
                          Put back
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
          <li className="flex items-center gap-2.5 text-label text-text-muted">
            <Users className="size-4" /> {who(view.createdBy)} created it · {ago(view.createdAt)}
          </li>
        </ol>
      </DialogContent>
    </Dialog>
  );
}
