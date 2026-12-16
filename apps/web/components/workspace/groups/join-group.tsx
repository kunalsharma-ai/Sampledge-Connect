'use client';
import * as React from 'react';
import type { GroupInvitePreview } from '@sampledge/contracts';
import { Button, Dialog, DialogContent, StateView, useToast } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useEngine } from '@/lib/engine';
import { groupsApi } from '@/lib/groups';
import { ApiFailure } from '@/lib/api';
import { GroupIconView } from './group-icon';

/**
 * Opening an invite link (/app?join=<code>): shows the group and asks before joining. The
 * code is removed from the address bar either way so a refresh doesn't ask again.
 */
export function JoinGroupHost({ onJoined }: { onJoined: (conversationId: string) => void }) {
  const { getAccessToken } = useAuth();
  const { db, engine } = useEngine();
  const { toast } = useToast();
  const [code, setCode] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<GroupInvitePreview | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    const url = new URL(window.location.href);
    const c = url.searchParams.get('join');
    if (!c) return;
    url.searchParams.delete('join');
    window.history.replaceState(window.history.state, '', url.toString());
    setCode(c);
  }, []);

  React.useEffect(() => {
    if (!code) return;
    groupsApi
      .previewInvite(getAccessToken, code)
      .then(setPreview)
      .catch((e) =>
        setError(
          e instanceof ApiFailure && e.status === 404
            ? 'This invite link is no longer valid. Ask a group admin for a new one.'
            : e instanceof ApiFailure
              ? e.error.message
              : 'Couldn’t open this invite link.',
        ),
      );
  }, [code, getAccessToken]);

  const close = () => {
    setCode(null);
    setPreview(null);
    setError(null);
  };

  const join = async () => {
    if (!code || !preview) return;
    if (preview.alreadyMember) {
      onJoined(preview.conversationId);
      return close();
    }
    setBusy(true);
    try {
      const c = await groupsApi.join(getAccessToken, code);
      await db.conversations.put(c);
      void engine.syncNow();
      toast({ title: `You joined ${c.name ?? 'the group'}`, tone: 'success' });
      onJoined(c.conversationId);
      close();
    } catch (e) {
      setError(e instanceof ApiFailure ? e.error.message : 'Couldn’t join');
    } finally {
      setBusy(false);
    }
  };

  const others = preview ? preview.memberCount - preview.memberNames.length : 0;
  return (
    <Dialog open={!!code} onOpenChange={(o) => !o && close()}>
      <DialogContent title="Join group">
        {error ? (
          <p role="alert" className="mt-4 text-label font-normal text-danger">
            {error}
          </p>
        ) : !preview ? (
          <StateView state="loading" title="Opening invite" className="py-8" />
        ) : (
          <div
            className="mt-4 flex flex-col items-center gap-2 text-center"
            data-testid="join-group"
          >
            <GroupIconView icon={preview.icon ?? undefined} size={88} />
            <p className="font-display text-h2 text-text">{preview.name ?? 'Group'}</p>
            <p className="text-meta text-text-subtle">
              Group · {preview.memberCount} member{preview.memberCount === 1 ? '' : 's'}
            </p>
            {preview.topic ? (
              <p className="max-w-sm text-label font-normal text-text-muted">{preview.topic}</p>
            ) : null}
            <p className="text-meta text-text-subtle">
              {preview.memberNames.join(', ')}
              {others > 0 ? ` and ${others} other${others === 1 ? '' : 's'}` : ''}
            </p>
          </div>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={close}>
            {error ? 'Close' : 'Not now'}
          </Button>
          {preview && !error ? (
            <Button onClick={() => void join()} disabled={busy}>
              {preview.alreadyMember ? 'Open group' : busy ? 'Joining…' : 'Join group'}
            </Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
