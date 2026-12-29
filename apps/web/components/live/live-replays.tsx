'use client';
import * as React from 'react';
import { inConnect } from '@/lib/connect-mode';
import { Download, Pencil, Play, Share2, Trash2 } from 'lucide-react';
import {
  LIVE_REPLAY_AUDIENCES,
  LIVE_REPLAY_DAYS,
  LIVE_TITLE_MAX,
  formatBytes,
  liveCount,
  liveDuration,
  type LiveReplay,
  type LiveReplayAudience,
  type LiveReplayPage,
  type LiveReplayUrl,
} from '@sampledge/contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  Switch,
  useToast,
} from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { liveError, useLiveApi, useLiveData } from '@/lib/live';
import { PersonLine } from '../network/ui';
import { CoverBox, liveDay, type LiveNav } from './live-cards';
import { SELECT } from './go-live';
import { ShareLiveDialog } from './live-share';
import { LiveState } from './live-ui';

const audienceLabel = (a: LiveReplayAudience) =>
  LIVE_REPLAY_AUDIENCES.find((x) => x.id === a)!.label;

function useDownload() {
  const api = useLiveApi();
  const { toast } = useToast();
  return (id: string) =>
    void api
      .req<LiveReplayUrl>('POST', `/replays/${id}/url`, { download: true })
      .then((r) => {
        const a = document.createElement('a');
        a.href = toApiUrl(r.url);
        a.download = '';
        a.click();
      })
      .catch((e) => toast({ title: liveError(e), tone: 'danger' }));
}

export function ReplayPlayer({ id, onClose }: { id: string; onClose: () => void }) {
  const api = useLiveApi();
  const { data: r, error } = useLiveData<LiveReplay>(`/replays/${id}`);
  const [url, setUrl] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState<string | null>(null);
  const [sharing, setSharing] = React.useState(false);
  const download = useDownload();
  const video = React.useRef<HTMLVideoElement>(null);
  const ready = r?.state === 'ready';
  /** The link runs out after a while; a new one continues at the same place. */
  const again = React.useRef(0);
  const link = React.useCallback(async () => {
    try {
      const u = await api.req<LiveReplayUrl>('POST', `/replays/${id}/url`, {});
      setFailed(null);
      setUrl(toApiUrl(u.url));
    } catch (e) {
      setFailed(liveError(e));
    }
  }, [api, id]);
  React.useEffect(() => {
    if (ready) void link();
  }, [ready, link]);
  if (sharing && r)
    return (
      <ShareLiveDialog
        id={r.replayId}
        title={r.title}
        limited={r.audience !== 'public'}
        onClose={() => setSharing(false)}
      />
    );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={r?.title ?? 'Replay'}
        className="w-[min(960px,calc(100vw-2rem))]"
        data-testid="live-replay"
      >
        {r ? (
          <div className="space-y-4">
            {ready ? (
              <video
                ref={video}
                src={url ?? undefined}
                controls
                autoPlay
                playsInline
                controlsList={r.allowDownload || r.isHost ? undefined : 'nodownload'}
                className="max-h-[60vh] w-full rounded-xl bg-black"
                onError={() => {
                  if (!url) return;
                  if (Date.now() - again.current < 10_000)
                    return setFailed('This recording can’t be played here.');
                  again.current = Date.now();
                  const at = video.current?.currentTime ?? 0;
                  void link().then(() => {
                    if (video.current) video.current.currentTime = at;
                  });
                }}
              />
            ) : (
              <LiveState
                kind="empty"
                title={
                  r.state === 'saving' ? 'The recording is being saved' : 'The recording failed'
                }
              />
            )}
            {failed ? (
              <p className="text-label text-danger" role="alert">
                {failed}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <PersonLine person={r.host} />
              <span className="ms-auto text-meta text-text-muted">
                {liveDay(r.recordedAt)}, {liveDuration(r.durationSeconds)}
              </span>
              {r.audience !== 'private' ? (
                <Button variant="secondary" size="sm" onClick={() => setSharing(true)}>
                  <Share2 /> Share
                </Button>
              ) : null}
              {ready && (r.allowDownload || r.isHost) ? (
                <Button variant="secondary" size="sm" onClick={() => download(r.replayId)}>
                  <Download /> Download
                </Button>
              ) : null}
            </div>
          </div>
        ) : error ? (
          <LiveState kind="error" title="This replay can’t be opened" description={error} />
        ) : (
          <p role="status" className="p-10 text-center text-label text-text-muted">
            Opening
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The host's own recordings: who may watch, how long they stay, download, delete. */
export function MyReplays({ nav, on }: { nav: LiveNav; on: boolean }) {
  const { data, error, reload } = useLiveData<LiveReplayPage>('/replays', 30_000);
  const [edit, setEdit] = React.useState<LiveReplay | null>(null);
  const [drop, setDrop] = React.useState<LiveReplay | null>(null);
  const [share, setShare] = React.useState<LiveReplay | null>(null);
  const api = useLiveApi();
  const { toast } = useToast();
  const download = useDownload();
  if (!data)
    return error ? (
      <LiveState
        kind="error"
        title="Couldn’t load your recordings"
        description={error}
        action={{ label: 'Try again', onClick: () => void reload() }}
      />
    ) : (
      <div className="h-64 animate-pulse rounded-2xl bg-surface-raised" role="status" />
    );
  if (!data.items.length)
    return (
      <LiveState
        kind="empty"
        title="No recordings"
        description={
          on
            ? 'Press Record while you are live. Everyone on screen is asked first.'
            : inConnect('Recording is switched off by the SampConnect team.')
        }
      />
    );
  const part = Math.min(100, (data.usedBytes / Math.max(1, data.limitBytes)) * 100);
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="text-meta text-text-muted">
          {formatBytes(data.usedBytes)} of {formatBytes(data.limitBytes)} used
        </p>
        <div className="h-2 overflow-hidden rounded-full bg-surface-sunken" aria-hidden>
          <div className="h-full rounded-full bg-accent" style={{ width: `${part}%` }} />
        </div>
      </div>
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
        {data.items.map((r) => (
          <li
            key={r.replayId}
            className="flex flex-wrap items-center gap-3 p-3"
            data-testid="live-my-replay"
          >
            <CoverBox
              of={{ path: `/replays/${r.replayId}`, hasCover: r.hasCover }}
              category={r.category}
              icon={Play}
              className="w-24 rounded-lg"
            />
            <span className="min-w-40 flex-1">
              <span className="block truncate text-label font-semibold text-text">{r.title}</span>
              <span className="block text-meta text-text-muted">
                {liveDay(r.recordedAt)}, {liveDuration(r.durationSeconds)},{' '}
                {formatBytes(r.sizeBytes)}, {audienceLabel(r.audience)}
              </span>
              <span className="block text-meta text-text-subtle">
                {r.state === 'saving' ? (
                  <Badge tone="neutral">Saving</Badge>
                ) : r.state === 'failed' ? (
                  <Badge tone="danger">Failed</Badge>
                ) : (
                  <>
                    {liveCount(r.views ?? 0)} watched it
                    {r.expiresAt ? `. Deleted on ${liveDay(r.expiresAt)}` : ''}
                  </>
                )}
              </span>
            </span>
            {r.state === 'ready' ? (
              <>
                <Button size="sm" variant="secondary" onClick={() => nav.replay(r.replayId)}>
                  <Play /> Play
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEdit(r)}>
                  <Pencil /> Change
                </Button>
                {r.audience !== 'private' ? (
                  <Button size="sm" variant="ghost" onClick={() => setShare(r)}>
                    <Share2 /> Share
                  </Button>
                ) : null}
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Download ${r.title}`}
                  title="Download"
                  onClick={() => download(r.replayId)}
                >
                  <Download />
                </Button>
              </>
            ) : null}
            {r.state !== 'saving' ? (
              <Button
                size="icon"
                variant="ghost"
                className="text-danger"
                aria-label={`Delete ${r.title}`}
                title="Delete"
                onClick={() => setDrop(r)}
              >
                <Trash2 />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {edit ? (
        <EditReplay
          replay={edit}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null);
            void reload();
          }}
        />
      ) : null}
      {share ? (
        <ShareLiveDialog
          id={share.replayId}
          title={share.title}
          limited={share.audience !== 'public'}
          onClose={() => setShare(null)}
        />
      ) : null}
      {drop ? (
        <Dialog open onOpenChange={(o) => !o && setDrop(null)}>
          <DialogContent
            title="Delete this recording?"
            description={`“${drop.title}” is erased for everyone. This can’t be undone.`}
          >
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setDrop(null)}>
                Keep it
              </Button>
              <Button
                variant="danger"
                onClick={() =>
                  void api
                    .req('DELETE', `/replays/${drop.replayId}`)
                    .then(() => {
                      setDrop(null);
                      return reload();
                    })
                    .catch((e) => toast({ title: liveError(e), tone: 'danger' }))
                }
              >
                Delete
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

function EditReplay({
  replay: r,
  onClose,
  onSaved,
}: {
  replay: LiveReplay;
  onClose: () => void;
  onSaved: () => void;
}) {
  const api = useLiveApi();
  const { toast } = useToast();
  const [title, setTitle] = React.useState(r.title);
  const [audience, setAudience] = React.useState(r.audience);
  const [allowDownload, setAllowDownload] = React.useState(r.allowDownload);
  const [days, setDays] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Change the recording" data-testid="live-replay-edit">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            void api
              .req('PATCH', `/replays/${r.replayId}`, {
                title,
                audience,
                allowDownload,
                ...(days ? { keepDays: Number(days) } : {}),
              })
              .then(onSaved)
              .catch((err) => toast({ title: liveError(err), tone: 'danger' }))
              .finally(() => setBusy(false));
          }}
        >
          <Field label="Title" htmlFor="rep-title">
            <Input
              id="rep-title"
              value={title}
              maxLength={LIVE_TITLE_MAX}
              onChange={(e) => setTitle(e.target.value)}
            />
          </Field>
          <Field label="Who can watch it" htmlFor="rep-who">
            <select
              id="rep-who"
              className={SELECT}
              value={audience}
              onChange={(e) => setAudience(e.target.value as LiveReplayAudience)}
            >
              {LIVE_REPLAY_AUDIENCES.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Delete it"
            htmlFor="rep-days"
            hint={r.expiresAt ? `Now: on ${liveDay(r.expiresAt)}` : undefined}
          >
            <select
              id="rep-days"
              className={SELECT}
              value={days}
              onChange={(e) => setDays(e.target.value)}
            >
              <option value="">As it is</option>
              {LIVE_REPLAY_DAYS.map((d) => (
                <option key={d} value={d}>
                  {d} days from now
                </option>
              ))}
            </select>
          </Field>
          <div className="flex items-center gap-3">
            <span className="flex-1 text-label text-text">Others may download it</span>
            <Switch
              label="Others may download it"
              checked={allowDownload}
              disabled={audience === 'private'}
              onChange={setAllowDownload}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} disabled={!title.trim()}>
              Save
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
