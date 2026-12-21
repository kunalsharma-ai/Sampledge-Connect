'use client';
import * as React from 'react';
import {
  CheckSquare,
  Hash,
  Lock,
  MessageSquare,
  RotateCcw,
  ShieldAlert,
  Square,
  Trash2,
  Users,
} from 'lucide-react';
import type { DeletedConversation } from '@sampledge/contracts';
import { Badge, Button, Dialog, DialogContent, StateView, cn, useToast } from '@sampledge/ui';
import { useDeleteControlsApi } from '@/lib/delete-controls';
import { ApiFailure } from '@/lib/api';
import { DeleteConfirm, useSelection } from './delete-confirm';

const errText = (e: unknown) =>
  e instanceof ApiFailure ? e.error.message : 'Something went wrong. Try again.';

const daysLeft = (iso: string) =>
  Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));

/**
 * Deleted groups and channels (docs/delete-controls.md). Workspace owners and admins see every
 * one; others see the ones they deleted. Restore brings everyone back with the history intact;
 * Permanently delete erases it now (legal holds keep theirs).
 */
export function DeletedConversationsDialog({
  open,
  onOpenChange,
  onChanged,
  embedded = false,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onChanged?: (count: number) => void;
  /** Shown inside a page (Administration → Deleted items) instead of a dialog. */
  embedded?: boolean;
}) {
  const api = useDeleteControlsApi();
  const { toast } = useToast();
  const [items, setItems] = React.useState<DeletedConversation[] | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [confirm, setConfirm] = React.useState<string[] | null>(null);
  const sel = useSelection<string>();

  const load = React.useCallback(async () => {
    try {
      const r = await api.listDeleted();
      setItems(r.items);
      setFailed(false);
      onChanged?.(r.items.length);
    } catch {
      setFailed(true);
    }
  }, [api, onChanged]);

  React.useEffect(() => {
    if (open) void load();
    else sel.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, load]);

  const restore = async (ids: string[]) => {
    setBusy('restore');
    let ok = 0;
    for (const id of ids) {
      try {
        await api.restore(id);
        ok += 1;
      } catch (e) {
        toast({ title: 'Couldn’t restore', description: errText(e), tone: 'danger' });
      }
    }
    if (ok)
      toast({ title: ok === 1 ? 'Restored for everyone' : `${ok} restored`, tone: 'success' });
    setBusy(null);
    sel.stop();
    await load();
  };

  const purge = async () => {
    if (!confirm) return;
    setBusy('purge');
    try {
      const r = await api.purge(confirm);
      if (r.purged.length)
        toast({
          title:
            r.purged.length === 1
              ? 'Permanently deleted'
              : `${r.purged.length} permanently deleted`,
          tone: 'success',
        });
      if (r.kept.length)
        toast({
          title: `${r.kept.length} kept`,
          description: r.kept[0]!.reason,
          tone: 'info',
        });
    } catch (e) {
      toast({ title: 'Couldn’t delete', description: errText(e), tone: 'danger' });
    } finally {
      setBusy(null);
      setConfirm(null);
      sel.stop();
      await load();
    }
  };

  const purgeable = (items ?? []).filter((i) => i.canPurge).map((i) => i.conversationId);

  const body = (
    <>
      {items?.length ? (
        <div className="flex flex-wrap items-center gap-2" data-testid="deleted-conv-bar">
          <Button
            variant={sel.on ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => (sel.on ? sel.stop() : sel.start())}
          >
            {sel.on ? 'Done' : 'Select'}
          </Button>
          {sel.on ? (
            <>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => sel.setAll(items.map((i) => i.conversationId))}
              >
                <CheckSquare /> Select all
              </Button>
              <span className="text-meta text-text-muted">{sel.count} selected</span>
              <div className="ms-auto flex gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!sel.count}
                  loading={busy === 'restore'}
                  onClick={() => void restore([...sel.ids])}
                >
                  <RotateCcw /> Restore {sel.count || ''}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={!sel.count}
                  onClick={() => setConfirm([...sel.ids].filter((id) => purgeable.includes(id)))}
                >
                  <Trash2 /> Permanently delete
                </Button>
              </div>
            </>
          ) : null}
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-border">
        {items === null ? (
          <StateView state={failed ? 'error' : 'loading'} />
        ) : items.length === 0 ? (
          <StateView
            state="empty"
            title="Nothing deleted"
            description="Groups, channels and one-to-one chats deleted for everyone wait here so you can restore them."
          />
        ) : (
          <ul className="divide-y divide-border" data-testid="deleted-conv-list">
            {items.map((i) => {
              const Icon =
                i.kind === 'group'
                  ? Users
                  : i.kind === 'dm'
                    ? MessageSquare
                    : i.kind === 'channel_private'
                      ? Lock
                      : Hash;
              const picked = sel.has(i.conversationId);
              return (
                <li
                  key={i.conversationId}
                  className={cn('flex items-center gap-3 px-3 py-2.5', picked && 'bg-accent-soft')}
                >
                  {sel.on ? (
                    <button
                      type="button"
                      aria-label={picked ? 'Unselect' : 'Select'}
                      aria-pressed={picked}
                      onClick={() => sel.toggle(i.conversationId)}
                      className="grid size-8 shrink-0 place-items-center text-accent"
                    >
                      {picked ? (
                        <CheckSquare className="size-4" />
                      ) : (
                        <Square className="size-4 text-text-muted" />
                      )}
                    </button>
                  ) : null}
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface-sunken text-text-muted">
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-label font-semibold text-text">
                      {i.kind === 'group' || i.kind === 'dm' ? i.name : `#${i.name ?? ''}`}
                    </span>
                    <span className="block truncate text-meta text-text-muted">
                      {i.members} {i.members === 1 ? 'member' : 'members'} · {i.messages}{' '}
                      {i.messages === 1 ? 'message' : 'messages'} · deleted by {i.deletedByName}
                    </span>
                    <span className="mt-1 flex flex-wrap gap-1">
                      {i.held ? (
                        <Badge tone="warning">
                          <ShieldAlert className="me-1 inline size-3" aria-hidden />
                          Legal hold: kept
                        </Badge>
                      ) : (
                        <Badge tone="neutral">Erased in {daysLeft(i.purgeAfter)} days</Badge>
                      )}
                    </span>
                  </span>
                  {!sel.on ? (
                    <span className="flex shrink-0 gap-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={!i.canRestore || !!busy}
                        onClick={() => void restore([i.conversationId])}
                        data-testid="deleted-conv-restore"
                      >
                        <RotateCcw /> <span className="hidden sm:inline">Restore</span>
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        className="text-danger"
                        disabled={!i.canPurge || !!busy}
                        aria-label="Permanently delete"
                        title={i.canPurge ? 'Permanently delete' : 'A legal hold keeps this one'}
                        onClick={() => setConfirm([i.conversationId])}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <DeleteConfirm
        open={!!confirm}
        action="permanent"
        count={confirm?.length ?? 0}
        singular="group or channel"
        plural="groups and channels"
        details={[
          'Every message and file in them is erased now, for everyone.',
          'This can’t be undone.',
        ]}
        busy={busy === 'purge'}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void purge()}
        testId="deleted-conv-purge"
      />
    </>
  );
  if (embedded)
    return (
      <div
        className="flex max-h-[520px] min-h-[160px] flex-col gap-3"
        data-testid="deleted-conv-panel"
      >
        {body}
      </div>
    );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Deleted groups and channels"
        description="Deleted for everyone. Restore puts every member back with the full history. After the restore period they are erased for good."
        className="flex h-[min(680px,calc(100dvh-2rem))] w-[min(680px,calc(100vw-2rem))] flex-col"
        bodyClassName="mt-3 flex min-h-0 flex-1 flex-col gap-3"
      >
        {body}
      </DialogContent>
    </Dialog>
  );
}
