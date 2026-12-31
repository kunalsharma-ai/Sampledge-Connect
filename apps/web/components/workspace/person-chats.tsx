'use client';
import * as React from 'react';
import { ShieldAlert } from 'lucide-react';
import type { DeletePersonChatsResult, PersonChatList } from '@sampledge/contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  StateView,
  LogoLoader,
} from '@sampledge/ui';
import { DeleteConfirm } from './delete-confirm';
import { relativeShort } from './helpers';

export interface PersonChatsApi {
  personChats: (userId: string) => Promise<PersonChatList>;
  deletePersonChats: (
    userId: string,
    body: { conversationIds: string[]; reason: string },
  ) => Promise<DeletePersonChatsResult>;
}

/**
 * Settings → Members → Manage → Delete chats (docs/account-management.md → Delete chats).
 * Deletes some or all of a person's one-to-one chats for both people. Their account, role,
 * groups and seat are not touched. Restore from Administration → Deleted items.
 */
export function PersonChatsDialog({
  person,
  api,
  onOpenChange,
  onDone,
}: {
  person: { userId: string; displayName: string } | null;
  api: PersonChatsApi;
  onOpenChange: (open: boolean) => void;
  onDone: (message: string) => void;
}) {
  const [data, setData] = React.useState<PersonChatList | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [reason, setReason] = React.useState('');
  const [confirming, setConfirming] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const userId = person?.userId ?? null;
  React.useEffect(() => {
    setData(null);
    setError(null);
    setPicked(new Set());
    setReason('');
    if (!userId) return;
    let live = true;
    api
      .personChats(userId)
      .then((d) => live && setData(d))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [userId, api]);

  if (!person) return null;
  const name = person.displayName;
  const chats = data?.chats ?? [];
  const all = chats.length > 0 && picked.size === chats.length;
  const heldPicked = chats.filter((c) => c.held && picked.has(c.conversationId)).length;
  const messages = chats
    .filter((c) => picked.has(c.conversationId))
    .reduce((n, c) => n + c.messages, 0);
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const run = async () => {
    setBusy(true);
    try {
      const r = await api.deletePersonChats(person.userId, {
        conversationIds: [...picked],
        reason,
      });
      setConfirming(false);
      onOpenChange(false);
      const n = r.deleted.length;
      onDone(
        `${n} chat${n === 1 ? '' : 's'} deleted. ${name}’s account is unchanged.` +
          (r.failed.length ? ` ${r.failed.length} couldn’t be deleted.` : ''),
      );
    } catch (e) {
      setConfirming(false);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Dialog open={!confirming} onOpenChange={(o) => !o && onOpenChange(false)}>
        <DialogContent
          title={`Delete ${name}’s chats`}
          description={`Deletes the one-to-one chats you pick, with their messages and files, for both people. ${name} stays in the workspace: their account, role, groups and seat don’t change, and they can start new chats.`}
          className="w-[min(560px,calc(100vw-2rem))]"
        >
          <div className="flex flex-col gap-3" data-testid="person-chats">
            {error ? (
              <p role="alert" className="text-meta text-danger">
                {error}
              </p>
            ) : null}
            {!data && !error ? <LogoLoader label="Loading chats…" size="sm" row /> : null}
            {data && chats.length === 0 ? (
              <StateView
                state="empty"
                title="No one-to-one chats"
                description={`${name} has no direct chats in this workspace. Groups and channels are deleted from their own info.`}
              />
            ) : null}
            {chats.length ? (
              <>
                <label className="flex items-center gap-2 text-label text-text">
                  <input
                    type="checkbox"
                    checked={all}
                    onChange={() =>
                      setPicked(all ? new Set() : new Set(chats.map((c) => c.conversationId)))
                    }
                    data-testid="person-chats-all"
                  />
                  Select all ({chats.length})
                </label>
                <ul className="max-h-[45vh] divide-y divide-border overflow-y-auto rounded-md border border-border">
                  {chats.map((c) => (
                    <li key={c.conversationId}>
                      <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-surface-raised">
                        <input
                          type="checkbox"
                          checked={picked.has(c.conversationId)}
                          onChange={() => toggle(c.conversationId)}
                          aria-label={`Chat with ${c.otherName}`}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-label text-text">
                            {name} &amp; {c.otherName}
                          </span>
                          <span className="block text-meta text-text-subtle">
                            {c.messages} message{c.messages === 1 ? '' : 's'}
                            {c.files ? ` · ${c.files} file${c.files === 1 ? '' : 's'}` : ''}
                            {c.lastMessageAt ? ` · last ${relativeShort(c.lastMessageAt)}` : ''}
                          </span>
                        </span>
                        {c.held ? (
                          <Badge tone="warning" title="A legal hold keeps this chat">
                            <ShieldAlert className="size-3" /> Legal hold
                          </Badge>
                        ) : null}
                      </label>
                    </li>
                  ))}
                </ul>
                <Field label="Reason (kept in the audit log)" htmlFor="person-chats-reason">
                  <Input
                    id="person-chats-reason"
                    value={reason}
                    maxLength={300}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </Field>
              </>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={!picked.size}
                onClick={() => setConfirming(true)}
                data-testid="person-chats-delete"
              >
                Delete {picked.size || ''} chat{picked.size === 1 ? '' : 's'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <DeleteConfirm
        open={confirming}
        count={picked.size}
        singular="chat"
        busy={busy}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void run()}
        testId="person-chats-confirm"
        details={[
          `${messages} message${messages === 1 ? '' : 's'} and their files leave the app for both people in each chat.`,
          `${name}’s account is not deleted, deactivated or removed.`,
          `Restore within ${data?.restoreDays ?? 30} days from Administration → Deleted items. After that they are erased.`,
          ...(heldPicked
            ? [
                `${heldPicked} chat${heldPicked === 1 ? ' is' : 's are'} under a legal hold: deleted from the app, but kept and never erased until the hold is released.`,
              ]
            : []),
        ]}
      />
    </>
  );
}
