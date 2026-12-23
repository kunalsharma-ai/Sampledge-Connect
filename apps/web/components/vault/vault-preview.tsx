'use client';
import * as React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FolderInput,
  MessageSquare,
  Pencil,
  RotateCcw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  VAULT_MAX_TAGS,
  vaultPath,
  type UpdateVaultFileRequest,
  type VaultAction,
  type VaultFile,
  type VaultFileDetails,
  type VaultFolder,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Input, StateView } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { attachmentUrl, formatBytesLong } from '@/lib/uploads';
import type { VaultApi } from '@/lib/vault';
import { ExpiryBadge, FileThumb, StarButton, type FileActions } from './vault-parts';

const ACTION: Record<VaultAction, string> = {
  uploaded: 'Uploaded',
  renamed: 'Renamed',
  moved: 'Moved',
  copied: 'Copied',
  trashed: 'Moved to Trash',
  restored: 'Restored',
  deleted: 'Deleted',
  shared: 'Shared in a chat',
  expiry: 'End date changed',
};
const TEXT_MAX = 200_000;
const isText = (f: VaultFile) =>
  /^(text\/|application\/(json|xml|javascript))/.test(f.mimeType) ||
  /\.(txt|md|csv|log|json|xml|ya?ml)$/i.test(f.fileName);

function Body({ f }: { f: VaultFile }) {
  const { getAccessToken } = useAuth();
  const pdf = f.mimeType === 'application/pdf';
  const text = !pdf && isText(f);
  const [state, setState] = React.useState<{
    url?: string;
    text?: string;
    cut?: boolean;
    error?: string;
  }>({});
  const id = f.attachmentId;
  React.useEffect(() => {
    let live = true;
    let blobUrl: string | null = null;
    const ctrl = new AbortController();
    setState({});
    void (async () => {
      const url = await attachmentUrl(id, getAccessToken);
      if (pdf) {
        const res = await fetch(url, { signal: ctrl.signal });
        if (!res.ok) throw new Error('This file couldn’t be opened.');
        // The type is set here, so the browser's PDF viewer is all that can open it.
        blobUrl = URL.createObjectURL(new Blob([await res.blob()], { type: 'application/pdf' }));
        if (live) setState({ url: blobUrl });
        else URL.revokeObjectURL(blobUrl);
      } else if (text) {
        const res = await fetch(url, {
          signal: ctrl.signal,
          headers: { range: `bytes=0-${TEXT_MAX - 1}` },
        });
        if (!res.ok) throw new Error('This file couldn’t be opened.');
        const body = await res.text();
        if (live) setState({ text: body.slice(0, TEXT_MAX), cut: f.sizeBytes > TEXT_MAX });
      } else if (live) setState({ url });
    })().catch((e: Error) => live && setState({ error: e.message }));
    return () => {
      live = false;
      ctrl.abort();
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [id, pdf, text, f.sizeBytes, getAccessToken]);

  if (state.error)
    return <StateView state="error" title="Couldn’t open this file" description={state.error} />;
  if (f.mimeType.startsWith('image/'))
    return state.url ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={state.url} alt={f.fileName} className="max-h-full max-w-full object-contain" />
    ) : (
      <StateView state="loading" />
    );
  if (pdf)
    return state.url ? (
      <iframe src={state.url} title={f.fileName} className="size-full rounded-lg bg-white" />
    ) : (
      <StateView state="loading" />
    );
  if (text)
    return state.text !== undefined ? (
      <pre
        tabIndex={0}
        className="size-full overflow-auto whitespace-pre-wrap break-words rounded-lg bg-surface p-4 text-start font-mono text-meta text-text"
      >
        {state.text}
        {state.cut ? '\n\n… Download the file to see the rest.' : ''}
      </pre>
    ) : (
      <StateView state="loading" />
    );
  if (f.mimeType.startsWith('video/'))
    return <video src={state.url} controls className="max-h-full max-w-full rounded-lg" />;
  if (f.mimeType.startsWith('audio/'))
    return (
      <div className="flex w-full max-w-md flex-col items-center gap-5 px-4">
        <FileThumb f={f} className="size-24 rounded-2xl" />
        <audio src={state.url} controls className="w-full" />
      </div>
    );
  return (
    <div className="flex flex-col items-center gap-3 px-6 text-center">
      <FileThumb f={f} className="size-24 rounded-2xl" />
      <p className="text-label font-normal text-text-muted">
        This type can’t be shown here. Download it to open it in its own app.
      </p>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 py-1.5">
      <dt className="w-20 shrink-0 text-meta text-text-muted">{label}</dt>
      <dd className="min-w-0 flex-1 break-words text-label font-normal text-text">{children}</dd>
    </div>
  );
}

/** Preview on one side, everything about the file on the other. */
export function VaultPreview({
  file,
  siblings,
  folders,
  api,
  actions,
  canEdit,
  onGo,
  onClose,
  onError,
}: {
  file: VaultFile;
  siblings: VaultFile[];
  folders: VaultFolder[];
  api: VaultApi;
  actions: FileActions;
  canEdit: boolean;
  onGo: (f: VaultFile) => void;
  onClose: () => void;
  onError: (e: unknown) => void;
}) {
  const id = file.attachmentId;
  const [details, setDetails] = React.useState<VaultFileDetails | null>(null);
  const [renaming, setRenaming] = React.useState<string | null>(null);
  const [tag, setTag] = React.useState('');
  React.useEffect(() => {
    let live = true;
    setRenaming(null);
    setTag('');
    void api.opened(id).catch(() => undefined);
    api
      .details(id)
      .then((d) => live && setDetails(d))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, id, file.folderId, file.trashedAt]);
  const mine = details?.attachmentId === id ? details : null;
  const d: VaultFile = mine ? { ...mine, favourite: file.favourite } : file;
  const save = (body: UpdateVaultFileRequest) =>
    api
      .update(id, body)
      .then(() => api.details(id))
      .then(setDetails)
      .catch(onError);

  const at = siblings.findIndex((f) => f.attachmentId === id);
  const prev = at > 0 ? siblings[at - 1] : undefined;
  const next = at >= 0 ? siblings[at + 1] : undefined;
  const edit = canEdit && !d.trashedAt;
  const path = vaultPath(d.folderId, folders);
  const ext = /\.([a-z0-9]{1,8})$/i.exec(d.fileName)?.[1]?.toUpperCase();

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={d.fileName}
        className="flex h-[min(860px,calc(100dvh-2rem))] w-[min(1160px,calc(100vw-1.5rem))] flex-col overflow-hidden p-0"
        titleClassName="truncate px-5 pt-4"
        bodyClassName="mt-3 flex min-h-0 flex-1 flex-col overflow-y-auto border-t border-border md:flex-row md:overflow-hidden"
        onKeyDown={(e) => {
          if (/INPUT|TEXTAREA|VIDEO|AUDIO|PRE/.test((e.target as HTMLElement).tagName)) return;
          if (e.key === 'ArrowLeft' && prev) onGo(prev);
          if (e.key === 'ArrowRight' && next) onGo(next);
        }}
      >
        <div className="relative flex h-[46vh] shrink-0 items-center justify-center overflow-hidden bg-surface-sunken p-3 md:h-auto md:min-w-0 md:flex-1">
          <Body key={id} f={d} />
          {prev ? (
            <button
              type="button"
              aria-label="Previous file"
              onClick={() => onGo(prev)}
              className="absolute start-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-surface text-text shadow-md hover:bg-surface-raised"
            >
              <ChevronLeft className="size-5" />
            </button>
          ) : null}
          {next ? (
            <button
              type="button"
              aria-label="Next file"
              onClick={() => onGo(next)}
              className="absolute end-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-surface text-text shadow-md hover:bg-surface-raised"
            >
              <ChevronRight className="size-5" />
            </button>
          ) : null}
        </div>
        <aside
          aria-label="File details"
          data-testid="vault-details"
          className="flex w-full shrink-0 flex-col gap-4 border-border p-5 md:w-[340px] md:overflow-y-auto md:border-s"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="sm" onClick={() => actions.download([d])}>
              <Download className="size-4" /> Download
            </Button>
            {d.trashedAt ? (
              <>
                <Button size="sm" variant="secondary" onClick={() => actions.restore([d])}>
                  <RotateCcw className="size-4" /> Restore
                </Button>
                <Button size="sm" variant="ghost" onClick={() => actions.erase([d])}>
                  <Trash2 className="size-4" /> Delete for good
                </Button>
              </>
            ) : (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!canEdit}
                  onClick={() => actions.share([d])}
                >
                  <Send className="size-4" /> Share
                </Button>
                <StarButton f={d} onToggle={() => actions.favourite([d], !d.favourite)} />
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Move to Trash"
                  onClick={() => actions.trash([d])}
                >
                  <Trash2 className="size-4" />
                </Button>
              </>
            )}
          </div>

          {renaming !== null ? (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (renaming.trim() && renaming.trim() !== d.fileName)
                  void save({ fileName: renaming.trim() });
                setRenaming(null);
              }}
            >
              <Input
                aria-label="File name"
                value={renaming}
                onChange={(e) => setRenaming(e.target.value)}
                autoFocus
              />
              <Button type="submit">Save</Button>
            </form>
          ) : edit && d.source === 'vault' ? (
            <button
              type="button"
              onClick={() => setRenaming(d.fileName)}
              className="flex items-center gap-2 self-start text-label text-accent hover:underline"
            >
              <Pencil className="size-3.5" /> Rename
            </button>
          ) : null}

          <dl>
            {d.source === 'vault' ? (
              <Row label="Added">Uploaded by you</Row>
            ) : (
              <>
                <Row label={d.source === 'sent' ? 'Sent by' : 'From'}>
                  {d.source === 'sent' ? 'You' : d.senderName}
                </Row>
                <Row label="Chat">
                  {d.chatTitle}
                  <button
                    type="button"
                    onClick={() => actions.openChat(d)}
                    className="mt-0.5 flex items-center gap-1.5 text-label text-accent hover:underline"
                  >
                    <MessageSquare className="size-3.5" /> Show in chat
                  </button>
                </Row>
              </>
            )}
            <Row label="Date">
              {new Date(d.createdAt).toLocaleString(undefined, {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </Row>
            <Row label="Type">{ext ? `${ext} file` : d.mimeType}</Row>
            <Row label="Size">
              {formatBytesLong(d.sizeBytes)}
              {d.width && d.height ? ` · ${d.width} × ${d.height}` : ''}
            </Row>
            <Row label="Folder">
              {path.length ? path.join(' / ') : 'None'}
              {edit ? (
                <button
                  type="button"
                  onClick={() => actions.place([d], 'move')}
                  className="mt-0.5 flex items-center gap-1.5 text-label text-accent hover:underline"
                >
                  <FolderInput className="size-3.5" /> Move
                </button>
              ) : null}
            </Row>
          </dl>

          <div>
            <p className="mb-1.5 text-label text-text">Tags</p>
            <div className="flex flex-wrap gap-1.5">
              {d.tags.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 rounded-full bg-surface-raised px-2.5 py-1 text-meta text-text"
                >
                  {t}
                  {edit ? (
                    <button
                      type="button"
                      aria-label={`Remove tag ${t}`}
                      onClick={() => void save({ tags: d.tags.filter((x) => x !== t) })}
                      className="text-text-subtle hover:text-text"
                    >
                      <X className="size-3" />
                    </button>
                  ) : null}
                </span>
              ))}
              {!d.tags.length && !edit ? (
                <span className="text-meta text-text-muted">None</span>
              ) : null}
            </div>
            {edit && d.tags.length < VAULT_MAX_TAGS ? (
              <form
                className="mt-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const t = tag.trim();
                  setTag('');
                  if (t && !d.tags.some((x) => x.toLowerCase() === t.toLowerCase()))
                    void save({ tags: [...d.tags, t] });
                }}
              >
                <Input
                  aria-label="Add a tag"
                  placeholder="Add a tag and press Enter"
                  value={tag}
                  maxLength={30}
                  onChange={(e) => setTag(e.target.value)}
                />
              </form>
            ) : null}
          </div>

          <div>
            <label htmlFor="vault-expiry" className="mb-1.5 flex items-center gap-2 text-label">
              <span className="text-text">Ends on</span> <ExpiryBadge day={d.expiresOn} />
            </label>
            <Input
              id="vault-expiry"
              type="date"
              disabled={!edit}
              value={d.expiresOn ?? ''}
              onChange={(e) => void save({ expiresOn: e.target.value || null })}
            />
            <p className="mt-1 text-meta text-text-muted">
              For contracts, IDs and licences. You’re reminded a week before and on the day. The
              file is never removed.
            </p>
          </div>

          {mine?.duplicates.length ? (
            <div className="rounded-lg bg-surface-sunken p-3">
              <p className="text-label text-text">Same file again</p>
              <ul className="mt-1 text-meta text-text-muted">
                {mine.duplicates.map((x) => (
                  <li key={x.attachmentId} className="truncate">
                    {x.fileName}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {mine?.activity.length ? (
            <div>
              <p className="mb-1.5 text-label text-text">History</p>
              <ol className="space-y-1.5 border-s border-border ps-3">
                {mine.activity.map((a, i) => (
                  <li key={i} className="text-meta text-text-muted">
                    <span className="text-text">{ACTION[a.action]}</span>
                    {a.detail ? ` · ${a.detail}` : ''} · {new Date(a.at).toLocaleString()}
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
        </aside>
      </DialogContent>
    </Dialog>
  );
}
