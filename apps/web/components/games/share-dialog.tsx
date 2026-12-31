'use client';
import * as React from 'react';
import { Link2, Share2, Trash2 } from 'lucide-react';
import type { GameShare, GameShareKind } from '@sampledge/contracts';
import { Button, Dialog, DialogContent, useToast, LogoLoader } from '@sampledge/ui';
import { useGamesApi } from '@/lib/games-hub';
import { ShareCard } from './share-card';
import { ShareSheet } from './share-sheet';

/** Shares one of your scores or achievements outside (docs/game-sharing.md). */
export function ShareButton({
  kind,
  refId,
  label,
  what,
  disabled,
}: {
  kind: GameShareKind;
  refId?: string;
  /** No label = an icon button; `what` then says what it shares. */
  label?: string;
  what?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button
        size={label ? 'sm' : 'icon'}
        variant={label ? 'secondary' : 'ghost'}
        disabled={disabled}
        aria-label={label ? undefined : `Share ${what ?? ''}`.trim()}
        onClick={() => setOpen(true)}
        data-testid={`share-${kind}`}
      >
        <Share2 /> {label}
      </Button>
      {open ? <ShareDialog kind={kind} refId={refId} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function ShareDialog({
  kind,
  refId,
  onClose,
}: {
  kind: GameShareKind;
  refId?: string;
  onClose: () => void;
}) {
  const api = useGamesApi();
  const { toast } = useToast();
  const [showName, setShowName] = React.useState(true);
  const [share, setShare] = React.useState<GameShare | null>(null);
  const [busy, setBusy] = React.useState(false);
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await f();
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Share outside SampConnect" className="max-w-lg">
        {share ? (
          <div className="flex flex-col gap-4" data-testid="share-ready">
            <ShareCard card={share.card} />
            <ShareSheet
              url={share.url}
              text={share.text}
              title={share.card.title}
              picture={new URL(share.picture).pathname}
            />
            <Button
              variant="ghost"
              className="self-start"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await api.unshare(share.code);
                  toast({ title: 'The link is closed', tone: 'success' });
                  onClose();
                })
              }
            >
              <Trash2 /> Close this link
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <p className="text-body text-text-muted">
              You get a link and a picture anyone can open. They show this result only: never your
              company, email, photo or who you played with.
            </p>
            <label className="flex items-center gap-2 text-body">
              <input
                type="checkbox"
                checked={showName}
                onChange={(e) => setShowName(e.target.checked)}
              />
              Show my player name
            </label>
            <Button
              loading={busy}
              onClick={() =>
                void run(async () => setShare(await api.share({ kind, ref: refId, showName })))
              }
              data-testid="share-create"
            >
              <Link2 /> Create link
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Every link you have shared, to open again or close. */
export function SharedLinks() {
  const api = useGamesApi();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [list, setList] = React.useState<GameShare[] | null>(null);
  const load = React.useCallback(
    () =>
      api
        .shares()
        .then(setList)
        .catch((e) => toast({ title: (e as Error).message, tone: 'danger' })),
    [api, toast],
  );
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          setOpen(true);
          void load();
        }}
      >
        <Link2 /> Links I’ve shared
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Links I’ve shared" className="max-w-lg">
          {!list ? (
            <LogoLoader label="Loading…" size="sm" row />
          ) : !list.length ? (
            <p className="text-text-muted">Nothing shared yet.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {list.map((s) => (
                <li key={s.code} className="flex items-center gap-3 py-2">
                  <span className="text-2xl">{s.card.emoji}</span>
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-w-0 flex-1 hover:underline"
                  >
                    <span className="block truncate text-label font-semibold">{s.card.title}</span>
                    <span className="block truncate text-meta text-text-muted">
                      {s.card.headline}
                    </span>
                  </a>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Close the link to ${s.card.title}`}
                    onClick={() => void api.unshare(s.code).then(load)}
                  >
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
