'use client';
import * as React from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ExternalLink,
  Flag,
  ImagePlay,
  Loader2,
  Plug,
  RotateCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DEFAULT_GIF_POLICY,
  GIF_DEFAULT_BLOCKED_TERMS,
  GIF_FORMAT_MIME,
  GIF_MAX_UPLOAD_MB,
  GIF_PICKER_CATEGORIES,
  GIF_RATINGS,
  GIF_RATING_LABEL,
  GIF_REPORT_REASON_LABEL,
  GIF_UPLOAD_ACCEPT,
  type GifBlockView,
  type GifItem,
  type GifLibraryEntry,
  type GifPolicy,
  type GifProviderTest,
  type GifReportReason,
  type GifReportView,
  type UploadTicket,
} from '@sampledge/contracts';
import { Button, Switch, cn, useToast } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { gifSrc, useGifAdmin, useGifConfig } from '@/lib/gifs';
import { useEngineChange } from '@/lib/engine';
import { readGifFile } from './gif-picker';

const field =
  'h-9 rounded-lg border border-border bg-surface-raised px-3 text-label text-text outline-none focus:border-accent';

interface AdminView {
  policy: GifPolicy;
  items: GifLibraryEntry[];
  active: 'giphy' | 'klipy' | null;
  providers: {
    id: 'giphy' | 'klipy';
    name: string;
    connected: boolean;
    source: 'tenant' | 'platform' | 'env' | null;
  }[];
  reports: GifReportView[];
  blocks: GifBlockView[];
}

/** One file in a bulk library upload. */
interface QueuedGif {
  key: string;
  file: File;
  title: string;
  state: 'waiting' | 'uploading' | 'done' | 'failed';
  progress: number;
  error?: string;
  xhr?: XMLHttpRequest;
}

/**
 * Administration → GIFs (docs/gifs.md): the connection (with a one-click test), on/off, which
 * catalogue, content rating and blocked words, GIF files from devices, reported and blocked
 * GIFs, and the workspace's own GIF library (bulk upload of licensed GIFs). The provider's
 * API key lives in Settings → Integrations (stored encrypted, never in the apps).
 */
export function GifsAdmin() {
  const { call, getAccessToken } = useGifAdmin();
  const config = useGifConfig();
  const { toast } = useToast();
  const [policy, setPolicy] = React.useState<GifPolicy | null>(null);
  const [draft, setDraft] = React.useState<GifPolicy>(DEFAULT_GIF_POLICY);
  const [items, setItems] = React.useState<GifLibraryEntry[]>([]);
  const [view, setView] = React.useState<AdminView | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [terms, setTerms] = React.useState('');
  const load = React.useCallback(async () => {
    try {
      const r = await call<AdminView>('GET', '/v1/admin/gifs');
      setPolicy(r.policy);
      setDraft(r.policy);
      setTerms(r.policy.blockedTerms.join(', '));
      setItems(r.items);
      setView(r);
    } catch (e) {
      toast({
        title: 'Couldn’t load GIF settings',
        description: (e as Error).message,
        tone: 'danger',
      });
    }
  }, [call, toast]);
  React.useEffect(() => void load(), [load]);
  useEngineChange(['tenant'], (e) => {
    if (e.type === 'reconnected' || (e.type === 'tenant' && e.area === 'gifs')) void load();
  });
  const termList = terms
    .split(/[,\n]/)
    .map((x) => x.trim().toLowerCase())
    .filter((x) => x.length >= 2)
    .slice(0, 200);
  const next = { ...draft, blockedTerms: [...new Set(termList)] };
  const dirty = !!policy && JSON.stringify(policy) !== JSON.stringify(next);

  // Bulk library upload: many licensed GIFs at once, each with its own progress and retry.
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [queue, setQueue] = React.useState<QueuedGif[]>([]);
  const [tags, setTags] = React.useState('');
  const [category, setCategory] = React.useState('');
  const [dragging, setDragging] = React.useState(false);
  const patch = (key: string, p: Partial<QueuedGif>) =>
    setQueue((q) => q.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const addFiles = (files: Iterable<File>) => {
    const added: QueuedGif[] = [];
    for (const f of files)
      added.push({
        key: crypto.randomUUID(),
        file: f,
        title: f.name
          .replace(/\.(gif|webp|mp4)$/i, '')
          .replace(/[-_]+/g, ' ')
          .trim()
          .slice(0, 80),
        state: 'waiting',
        progress: 0,
      });
    if (added.length) setQueue((q) => [...q, ...added].slice(0, 100));
  };
  const uploadOne = async (g: QueuedGif) => {
    patch(g.key, { state: 'uploading', progress: 0, error: undefined });
    try {
      const check = await readGifFile(g.file, draft.maxUploadMb * 1024 * 1024);
      if (!check.ok) throw new Error(check.reason);
      const mimeType = GIF_FORMAT_MIME[check.format];
      const t = await call<UploadTicket>('POST', '/v1/admin/gifs/library/uploads', {
        fileName: g.file.name,
        mimeType,
        sizeBytes: g.file.size,
      });
      const token = await getAccessToken();
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        patch(g.key, { xhr });
        xhr.open('PUT', toApiUrl(t.uploadUrl));
        xhr.setRequestHeader('authorization', `Bearer ${token}`);
        xhr.setRequestHeader('content-type', mimeType);
        xhr.upload.onprogress = (e) =>
          e.lengthComputable && patch(g.key, { progress: e.loaded / e.total });
        xhr.onload = () =>
          xhr.status < 300 ? resolve() : reject(new Error('The upload didn’t finish.'));
        xhr.onerror = () => reject(new Error('The connection dropped.'));
        xhr.onabort = () => reject(new Error('Cancelled'));
        xhr.send(g.file);
      });
      await call('POST', '/v1/admin/gifs/library', {
        uploadId: t.uploadId,
        title: g.title.trim() || 'GIF',
        tags: tags
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
        category: category || null,
        ...(check.format === 'mp4' ? { width: check.width, height: check.height } : {}),
      });
      patch(g.key, { state: 'done', progress: 1, xhr: undefined });
    } catch (e) {
      patch(g.key, { state: 'failed', error: (e as Error).message, xhr: undefined });
    }
  };
  const [uploading, setUploading] = React.useState(false);
  const uploadAll = async () => {
    setUploading(true);
    const todo = queue.filter((g) => g.state === 'waiting' || g.state === 'failed');
    // Three at a time.
    const list = [...todo];
    await Promise.all(
      Array.from({ length: 3 }, async () => {
        for (let g = list.shift(); g; g = list.shift()) await uploadOne(g);
      }),
    );
    setUploading(false);
    void load();
    setQueue((q) => q.filter((g) => g.state !== 'done'));
    toast({ title: 'Library updated', tone: 'success' });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" data-testid="gifs-admin">
      <section className="rounded-xl border border-border bg-surface p-5">
        <h2 className="flex items-center gap-2 text-h3 text-text">
          <ImagePlay className="size-5 text-accent" /> GIFs
        </h2>
        <p className="mt-1 text-label text-text-muted">
          Search, trending and categories in every chat, plus GIF files people upload. GIFs are
          ordinary messages: they sync to every device and follow each chat’s access rules.
        </p>

        <ConnectionCard view={view} call={call} hasProvider={!!config?.provider} />

        <label className="mt-5 flex items-start gap-3">
          <Switch
            checked={draft.enabled}
            label="Offer GIFs"
            onChange={() => setDraft((d) => ({ ...d, enabled: !d.enabled }))}
          />
          <span>
            <span className="block text-label text-text">Offer GIFs</span>
            <span className="block text-meta text-text-subtle">
              When off, the GIF button disappears for everyone. GIFs already sent stay in chats.
            </span>
          </span>
        </label>

        <fieldset
          disabled={!draft.enabled}
          className={cn('mt-4 grid gap-4 sm:grid-cols-2', !draft.enabled && 'opacity-50')}
        >
          <label className="flex flex-col gap-1.5 text-label text-text">
            Where GIFs come from
            <select
              className={field}
              value={draft.provider}
              onChange={(e) =>
                setDraft((d) => ({ ...d, provider: e.target.value as GifPolicy['provider'] }))
              }
            >
              <option value="auto">The connected catalogue</option>
              <option value="giphy">GIPHY only</option>
              <option value="klipy">KLIPY only</option>
              <option value="library">Only our own GIF library</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-label text-text">
            Content rating
            <select
              className={field}
              value={draft.rating}
              onChange={(e) =>
                setDraft((d) => ({ ...d, rating: e.target.value as GifPolicy['rating'] }))
              }
            >
              {GIF_RATINGS.map((r) => (
                <option key={r} value={r}>
                  {GIF_RATING_LABEL[r]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-label text-text sm:col-span-2">
            Blocked words
            <textarea
              className={cn(field, 'h-20 py-2')}
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
              placeholder="e.g. drunk, hangover, competitor name"
              aria-describedby="gif-terms-help"
            />
            <span id="gif-terms-help" className="text-meta text-text-subtle">
              Searches with these words show nothing, and GIFs whose title has them are hidden.
              Comma separated, up to 200.{' '}
              {draft.rating === 'r'
                ? 'The built-in list of explicit words is off at R.'
                : `A built-in list of ${GIF_DEFAULT_BLOCKED_TERMS.length} explicit words always applies on top.`}
            </span>
          </label>
          <label className="flex items-start gap-3 sm:col-span-2">
            <Switch
              checked={draft.allowUploads}
              label="Allow GIF files from devices"
              onChange={() => setDraft((d) => ({ ...d, allowUploads: !d.allowUploads }))}
            />
            <span>
              <span className="block text-label text-text">Allow GIF files from devices</span>
              <span className="block text-meta text-text-subtle">
                GIF, animated WebP or short MP4 (up to 30 s, plays muted on a loop). Each file is
                checked by its content, not its name, and counts toward storage.
              </span>
            </span>
          </label>
          <label className="flex flex-col gap-1.5 text-label text-text">
            Largest GIF file (MB)
            <input
              type="number"
              min={1}
              max={GIF_MAX_UPLOAD_MB}
              className={field}
              value={draft.maxUploadMb}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  maxUploadMb: Math.min(
                    GIF_MAX_UPLOAD_MB,
                    Math.max(1, Number(e.target.value) || 1),
                  ),
                }))
              }
            />
          </label>
        </fieldset>
        <div className="mt-5 flex justify-end">
          <Button
            disabled={!dirty}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const r = await call<{ policy: GifPolicy }>('PUT', '/v1/admin/gifs', next);
                setPolicy(r.policy);
                setDraft(r.policy);
                setTerms(r.policy.blockedTerms.join(', '));
                toast({ title: 'GIF rules saved', tone: 'success' });
              } catch (e) {
                toast({
                  title: 'Couldn’t save',
                  description: (e as Error).message,
                  tone: 'danger',
                });
              } finally {
                setBusy(false);
              }
            }}
          >
            Save
          </Button>
        </div>
      </section>

      <section className="rounded-xl border border-border bg-surface p-5">
        <h2 className="text-h3 text-text">Our GIF library</h2>
        <p className="mt-1 text-label text-text-muted">
          Your team’s own GIFs: logos, mascots, event clips, or packs you have a licence for. They
          show first in search and work even with no catalogue connected. Only upload GIFs you made
          or are allowed to share.
        </p>
        <div
          className={cn(
            'mt-4 flex flex-col gap-3 rounded-lg border border-dashed p-3 transition-colors',
            dragging ? 'border-accent bg-accent/5' : 'border-border',
          )}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            addFiles(e.dataTransfer.files);
          }}
          data-testid="gif-library-drop"
        >
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex flex-col items-center gap-1 rounded-lg bg-surface-raised px-3 py-4 text-label text-text-muted hover:text-accent"
          >
            <Upload className="size-5" />
            Drop GIFs here or choose files
            <span className="text-meta text-text-subtle">
              GIF, animated WebP or MP4, up to {draft.maxUploadMb} MB each, 100 at a time
            </span>
          </button>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept={GIF_UPLOAD_ACCEPT}
            hidden
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = '';
            }}
          />
          {queue.length ? (
            <>
              <ul
                className="flex max-h-64 flex-col gap-1.5 overflow-y-auto sc-scroll"
                data-testid="gif-upload-queue"
              >
                {queue.map((g) => (
                  <li
                    key={g.key}
                    className="flex items-center gap-2 rounded-md bg-surface-raised px-2 py-1.5"
                  >
                    <input
                      value={g.title}
                      onChange={(e) => patch(g.key, { title: e.target.value.slice(0, 80) })}
                      disabled={g.state === 'uploading' || g.state === 'done'}
                      aria-label={`Title for ${g.file.name}`}
                      className="h-7 min-w-0 flex-1 rounded border border-transparent bg-transparent px-1.5 text-meta text-text focus:border-accent focus:outline-none"
                    />
                    <span className="w-14 shrink-0 text-right text-meta text-text-subtle">
                      {(g.file.size / 1024 / 1024).toFixed(1)} MB
                    </span>
                    {g.state === 'uploading' ? (
                      <span className="flex w-20 shrink-0 items-center gap-1.5">
                        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-border">
                          <span
                            className="block h-full bg-accent transition-[width]"
                            style={{ width: `${Math.round(g.progress * 100)}%` }}
                          />
                        </span>
                        <button
                          type="button"
                          aria-label="Cancel upload"
                          onClick={() => g.xhr?.abort()}
                          className="text-text-subtle hover:text-danger"
                        >
                          <X className="size-3.5" />
                        </button>
                      </span>
                    ) : g.state === 'failed' ? (
                      <span
                        className="flex shrink-0 items-center gap-1 text-meta text-danger"
                        title={g.error}
                      >
                        <AlertTriangle className="size-3.5" />
                        <button
                          type="button"
                          onClick={() => void uploadOne(g)}
                          className="inline-flex items-center gap-0.5 text-accent hover:underline"
                        >
                          <RotateCw className="size-3" /> Retry
                        </button>
                      </span>
                    ) : g.state === 'done' ? (
                      <CheckCircle2 className="size-4 shrink-0 text-success" aria-label="Added" />
                    ) : (
                      <button
                        type="button"
                        aria-label={`Remove ${g.file.name}`}
                        onClick={() => setQueue((q) => q.filter((x) => x.key !== g.key))}
                        className="shrink-0 text-text-subtle hover:text-danger"
                      >
                        <X className="size-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {queue.some((g) => g.state === 'failed') ? (
                <p className="text-meta text-danger">
                  {queue.find((g) => g.state === 'failed')?.error}
                </p>
              ) : null}
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  className={field}
                  placeholder="Search words for all, comma separated"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                />
                <select
                  className={field}
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  aria-label="Category for all"
                >
                  <option value="">No category</option>
                  {GIF_PICKER_CATEGORIES.filter(
                    (c) => c.id !== 'trending' && c.id !== 'popular',
                  ).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.emoji} {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" disabled={uploading} onClick={() => setQueue([])}>
                  Clear
                </Button>
                <Button
                  loading={uploading}
                  disabled={!queue.some((g) => g.state === 'waiting' || g.state === 'failed')}
                  onClick={() => void uploadAll()}
                >
                  Add {queue.filter((g) => g.state !== 'done').length} to library
                </Button>
              </div>
            </>
          ) : null}
        </div>
        {items.length ? (
          <ul className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4" data-testid="gif-library">
            {items.map((e) => (
              <li
                key={e.item.id}
                className="group relative overflow-hidden rounded-lg bg-surface-raised"
                style={{ aspectRatio: '1' }}
              >
                <GifThumb item={e.item} />
                <span className="absolute inset-x-0 bottom-0 truncate bg-black/55 px-1.5 py-0.5 text-[10px] text-white">
                  {e.item.title}
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${e.item.title}`}
                  onClick={async () => {
                    try {
                      await call('DELETE', `/v1/admin/gifs/library/${e.item.providerId}`);
                      setItems((xs) => xs.filter((x) => x.item.id !== e.item.id));
                    } catch (err) {
                      toast({
                        title: 'Couldn’t remove',
                        description: (err as Error).message,
                        tone: 'danger',
                      });
                    }
                  }}
                  className="absolute right-1 top-1 flex size-7 items-center justify-center rounded-full bg-black/55 text-white opacity-0 transition-opacity group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-center text-meta text-text-subtle">No GIFs in the library yet.</p>
        )}
      </section>
      <SafetySection view={view} call={call} onChanged={() => void load()} />
    </div>
  );
}

/** A small GIF (image or looping MP4) for the admin lists. */
function GifThumb({ item }: { item: GifItem }) {
  const src = gifSrc(item.preview || item.url);
  if (!src)
    return (
      <span className="flex size-full items-center justify-center p-2 text-center text-[10px] text-text-subtle">
        {item.source === 'upload' ? 'Personal upload' : 'GIF'}
      </span>
    );
  return item.format === 'mp4' ? (
    <video src={src} muted loop autoPlay playsInline className="size-full object-cover" />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={item.title} loading="lazy" className="size-full object-cover" />
  );
}

type Call = <T>(method: string, path: string, body?: unknown) => Promise<T>;

/**
 * Where GIFs come from, in plain words: which provider is connected, a Test button that runs
 * a real search, and how to get a free key when none is connected.
 */
function ConnectionCard({
  view,
  call,
  hasProvider,
}: {
  view: AdminView | null;
  call: Call;
  hasProvider: boolean;
}) {
  const [test, setTest] = React.useState<GifProviderTest | null>(null);
  const [testing, setTesting] = React.useState(false);
  const active = view?.providers.find((p) => p.id === view.active) ?? null;
  const connected = !!active || hasProvider;
  return (
    <div
      className={cn(
        'mt-4 rounded-lg border px-3 py-3 text-label',
        connected ? 'border-success/40 bg-success/5' : 'border-warning/40 bg-warning/5',
      )}
      data-testid="gif-connection"
    >
      <div className="flex items-start gap-3">
        {connected ? (
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
        ) : (
          <Plug className="mt-0.5 size-4 shrink-0 text-warning" />
        )}
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-text">
            {connected
              ? `${active?.name ?? 'A GIF catalogue'} is connected`
              : 'No GIF catalogue connected yet'}
          </p>
          {connected ? (
            <p className="text-meta text-text-muted">
              Search, trending and every category come from {active?.name ?? 'the catalogue'}
              {active?.source === 'platform' ? ' (key set by SampConnect for all workspaces)' : ''}.
              Real reaction GIFs (people, pets, films, memes), licensed by the provider.
            </p>
          ) : (
            <div className="text-meta text-text-muted">
              <p>
                Real WhatsApp, Instagram and X style reaction GIFs come from a licensed catalogue.
                SampConnect can’t copy GIFs from other apps. Both options below are free:
              </p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4">
                <li>
                  <b>GIPHY</b>: sign in at developers.giphy.com → Create an App → API → copy the
                  key. Beta keys allow 100 searches an hour (cached, so enough for a team); ask
                  GIPHY for a free production key before launch.
                </li>
                <li>
                  <b>KLIPY</b>: sign up at partner.klipy.com → API keys → copy the key. Free, high
                  limits, a common Tenor replacement.
                </li>
              </ul>
              <p className="mt-1.5">
                Paste the key in <b>Settings → Integrations → GIFs &amp; media</b>, switch it on,
                then press Test here.
              </p>
            </div>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={connected ? 'secondary' : 'primary'}
              loading={testing}
              onClick={async () => {
                setTesting(true);
                try {
                  setTest(await call<GifProviderTest>('POST', '/v1/admin/gifs/test'));
                } catch (e) {
                  setTest({
                    ok: false,
                    provider: null,
                    message: (e as Error).message,
                    hint: null,
                    items: [],
                  });
                } finally {
                  setTesting(false);
                }
              }}
              data-testid="gif-test"
            >
              Test connection
            </Button>
            <a
              href="/app?s=integrations"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-3 text-meta font-medium text-text hover:bg-surface-raised"
            >
              Open Integrations <ExternalLink className="size-3.5" />
            </a>
          </div>
        </div>
      </div>
      {test ? (
        <div
          role="status"
          data-testid="gif-test-result"
          className={cn(
            'mt-3 rounded-md border px-3 py-2 text-meta',
            test.ok
              ? 'border-success/40 bg-surface text-text'
              : 'border-danger/40 bg-danger/5 text-text',
          )}
        >
          <p className="font-semibold">{test.message}</p>
          {test.hint ? <p className="mt-0.5 text-text-muted">{test.hint}</p> : null}
          {test.items.length ? (
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {test.items.slice(0, 8).map((i) => (
                <span
                  key={i.id}
                  className="aspect-square overflow-hidden rounded bg-surface-raised"
                >
                  <GifThumb item={i} />
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Reported GIFs (block or dismiss) and blocked GIFs (unblock). */
function SafetySection({
  view,
  call,
  onChanged,
}: {
  view: AdminView | null;
  call: Call;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [busy, setBusy] = React.useState<string | null>(null);
  const run = async (key: string, method: string, path: string) => {
    setBusy(key);
    try {
      await call(method, path);
      onChanged();
    } catch (e) {
      toast({ title: 'Couldn’t update', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  const open = view?.reports.filter((r) => r.status === 'open') ?? [];
  return (
    <section
      className="rounded-xl border border-border bg-surface p-5 lg:col-span-2"
      data-testid="gif-safety"
    >
      <h2 className="flex items-center gap-2 text-h3 text-text">
        <Flag className="size-5 text-danger" /> Reported and blocked GIFs
      </h2>
      <p className="mt-1 text-label text-text-muted">
        Anyone can report a GIF from the picker or a chat. Blocking hides it everywhere in this
        workspace (search, favourites and chats, including GIFs already sent) and stops it being
        sent again.
      </p>
      <div className="mt-4 grid gap-5 md:grid-cols-2">
        <div>
          <h3 className="mb-2 text-label font-semibold text-text">
            Waiting for review {open.length ? `(${open.length})` : ''}
          </h3>
          {open.length ? (
            <ul className="flex flex-col gap-2" data-testid="gif-reports">
              {open.map((r) => (
                <li key={r.gifId} className="flex gap-3 rounded-lg border border-border p-2">
                  <span className="size-16 shrink-0 overflow-hidden rounded bg-surface-raised">
                    <GifThumb item={r.item} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-label text-text">
                      {r.item.title || 'Untitled GIF'}
                    </p>
                    <p className="text-meta text-text-muted">
                      {r.reporters} {r.reporters === 1 ? 'report' : 'reports'}:{' '}
                      {Object.entries(r.reasons)
                        .map(
                          ([k, n]) =>
                            `${GIF_REPORT_REASON_LABEL[k as GifReportReason]}${n! > 1 ? ` ×${n}` : ''}`,
                        )
                        .join(', ')}
                    </p>
                    {r.notes[0] ? (
                      <p className="truncate text-meta italic text-text-subtle">“{r.notes[0]}”</p>
                    ) : null}
                    <div className="mt-1.5 flex gap-2">
                      <Button
                        size="sm"
                        variant="danger"
                        loading={busy === `b:${r.gifId}`}
                        onClick={() =>
                          void run(
                            `b:${r.gifId}`,
                            'POST',
                            `/v1/admin/gifs/reports/${encodeURIComponent(r.gifId)}/block`,
                          )
                        }
                      >
                        <Ban className="size-3.5" /> Block
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={busy === `d:${r.gifId}`}
                        onClick={() =>
                          void run(
                            `d:${r.gifId}`,
                            'POST',
                            `/v1/admin/gifs/reports/${encodeURIComponent(r.gifId)}/dismiss`,
                          )
                        }
                      >
                        Dismiss
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-lg bg-surface-raised px-3 py-4 text-center text-meta text-text-subtle">
              {view ? (
                'No reports. All clear.'
              ) : (
                <Loader2 className="mx-auto size-4 animate-spin" />
              )}
            </p>
          )}
        </div>
        <div>
          <h3 className="mb-2 text-label font-semibold text-text">
            Blocked {view?.blocks.length ? `(${view.blocks.length})` : ''}
          </h3>
          {view?.blocks.length ? (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4" data-testid="gif-blocks">
              {view.blocks.map((b) => (
                <li
                  key={b.gifId}
                  className="group relative aspect-square overflow-hidden rounded-lg bg-surface-raised"
                >
                  <span className="block size-full opacity-60 grayscale">
                    <GifThumb item={b.item} />
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void run(
                        `u:${b.gifId}`,
                        'DELETE',
                        `/v1/admin/gifs/blocks/${encodeURIComponent(b.gifId)}`,
                      )
                    }
                    className="absolute inset-x-1 bottom-1 rounded bg-black/65 py-0.5 text-[10px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                  >
                    Unblock
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-lg bg-surface-raised px-3 py-4 text-center text-meta text-text-subtle">
              Nothing blocked.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
