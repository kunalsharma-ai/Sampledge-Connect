'use client';
import * as React from 'react';
import { CheckCircle2, ImagePlay, Plug, Trash2, Upload } from 'lucide-react';
import {
  DEFAULT_GIF_POLICY,
  GIF_CATEGORIES,
  GIF_MAX_UPLOAD_MB,
  GIF_RATINGS,
  GIF_RATING_LABEL,
  type GifLibraryEntry,
  type GifPolicy,
  type UploadTicket,
} from '@sampledge/contracts';
import { Button, Switch, cn, useToast } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { gifSrc, useGifAdmin, useGifConfig } from '@/lib/gifs';
import { useEngineChange } from '@/lib/engine';
import { readGifFile } from './gif-picker';

const field =
  'h-9 rounded-lg border border-border bg-surface-raised px-3 text-label text-text outline-none focus:border-accent';

/**
 * Administration → GIFs (docs/gifs.md): on/off, which catalogue, content rating, GIF files
 * from devices and their size, and the workspace's own GIF library. The provider's API key
 * lives in Settings → Integrations (stored encrypted, never in the apps).
 */
export function GifsAdmin() {
  const { call, getAccessToken } = useGifAdmin();
  const config = useGifConfig();
  const { toast } = useToast();
  const [policy, setPolicy] = React.useState<GifPolicy | null>(null);
  const [draft, setDraft] = React.useState<GifPolicy>(DEFAULT_GIF_POLICY);
  const [items, setItems] = React.useState<GifLibraryEntry[]>([]);
  const [busy, setBusy] = React.useState(false);
  const load = React.useCallback(async () => {
    try {
      const r = await call<{ policy: GifPolicy; items: GifLibraryEntry[] }>(
        'GET',
        '/v1/admin/gifs',
      );
      setPolicy(r.policy);
      setDraft(r.policy);
      setItems(r.items);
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
  const dirty = !!policy && JSON.stringify(policy) !== JSON.stringify(draft);

  // Library upload form.
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [file, setFile] = React.useState<File | null>(null);
  const [title, setTitle] = React.useState('');
  const [tags, setTags] = React.useState('');
  const [category, setCategory] = React.useState('');
  const [uploading, setUploading] = React.useState(false);
  const preview = React.useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  React.useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const add = async () => {
    if (!file || !title.trim()) return;
    setUploading(true);
    try {
      const check = await readGifFile(file, draft.maxUploadMb * 1024 * 1024);
      if (!check.ok) throw new Error(check.reason);
      const t = await call<UploadTicket>('POST', '/v1/admin/gifs/library/uploads', {
        fileName: file.name,
        mimeType: 'image/gif',
        sizeBytes: file.size,
      });
      const put = await fetch(toApiUrl(t.uploadUrl), {
        method: 'PUT',
        headers: { authorization: `Bearer ${await getAccessToken()}`, 'content-type': 'image/gif' },
        body: file,
      });
      if (!put.ok) throw new Error('The upload didn’t finish. Try again.');
      await call('POST', '/v1/admin/gifs/library', {
        uploadId: t.uploadId,
        title: title.trim(),
        tags: tags
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
        category: category || null,
      });
      setFile(null);
      setTitle('');
      setTags('');
      setCategory('');
      toast({ title: 'GIF added to the library', tone: 'success' });
      void load();
    } catch (e) {
      toast({ title: 'Couldn’t add the GIF', description: (e as Error).message, tone: 'danger' });
    } finally {
      setUploading(false);
    }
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

        <div
          className={cn(
            'mt-4 flex items-start gap-3 rounded-lg border px-3 py-2.5 text-label',
            config?.provider ? 'border-success/40 bg-success/5' : 'border-warning/40 bg-warning/5',
          )}
        >
          {config?.provider ? (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
          ) : (
            <Plug className="mt-0.5 size-4 shrink-0 text-warning" />
          )}
          <span className="text-text">
            {config?.provider
              ? `${config.provider.name} is connected. ${config.provider.privacy}`
              : 'No GIF catalogue connected. Add a GIPHY or KLIPY API key in Settings → Integrations → GIFs & media. Until then people can send the library below and their own GIF files.'}
          </span>
        </div>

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
          <label className="flex items-start gap-3 sm:col-span-2">
            <Switch
              checked={draft.allowUploads}
              label="Allow GIF files from devices"
              onChange={() => setDraft((d) => ({ ...d, allowUploads: !d.allowUploads }))}
            />
            <span>
              <span className="block text-label text-text">Allow GIF files from devices</span>
              <span className="block text-meta text-text-subtle">
                Each file is checked to be a real GIF (not a renamed file) and counts toward
                storage.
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
                const r = await call<{ policy: GifPolicy }>('PUT', '/v1/admin/gifs', draft);
                setPolicy(r.policy);
                setDraft(r.policy);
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
          The team’s own GIFs (logos, mascots, inside jokes). They show first in search and work
          even with no catalogue connected.
        </p>
        <div className="mt-4 grid gap-3 rounded-lg border border-dashed border-border p-3 sm:grid-cols-[96px_minmax(0,1fr)]">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex size-24 items-center justify-center overflow-hidden rounded-lg bg-surface-raised text-text-subtle hover:text-accent"
            aria-label="Choose a GIF file"
          >
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="" className="size-full object-cover" />
            ) : (
              <Upload className="size-5" />
            )}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/gif,.gif"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              e.target.value = '';
              setFile(f);
              if (f && !title) setTitle(f.name.replace(/\.gif$/i, '').replace(/[-_]+/g, ' '));
            }}
          />
          <div className="flex flex-col gap-2">
            <input
              className={field}
              placeholder="Title (e.g. Team high five)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={80}
            />
            <input
              className={field}
              placeholder="Search words, comma separated"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
            />
            <div className="flex gap-2">
              <select
                className={cn(field, 'min-w-0 flex-1')}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="">No category</option>
                {GIF_CATEGORIES.filter((c) => c.id !== 'trending').map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.emoji} {c.label}
                  </option>
                ))}
              </select>
              <Button
                disabled={!file || !title.trim()}
                loading={uploading}
                onClick={() => void add()}
              >
                Add
              </Button>
            </div>
          </div>
        </div>
        {items.length ? (
          <ul className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4" data-testid="gif-library">
            {items.map((e) => (
              <li
                key={e.item.id}
                className="group relative overflow-hidden rounded-lg bg-surface-raised"
                style={{ aspectRatio: '1' }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={gifSrc(e.item.url) ?? ''}
                  alt={e.item.title}
                  loading="lazy"
                  className="size-full object-cover"
                />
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
    </div>
  );
}
