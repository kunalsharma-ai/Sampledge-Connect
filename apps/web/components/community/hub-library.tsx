'use client';
import * as React from 'react';
import {
  BookOpen,
  Clapperboard,
  File as FileIcon,
  FileText,
  Link2,
  Lock,
  Mic,
  MoreHorizontal,
  PencilLine,
  Pin,
  PinOff,
  Plus,
  Presentation,
  ScrollText,
  Trash2,
  Upload,
  type LucideIcon,
} from 'lucide-react';
import {
  HUB_LIBRARY_KINDS,
  hubLibraryKindOf,
  uuidv7,
  type HubLibraryItem,
  type HubLibraryKind,
  type HubLibraryRecording,
  type HubPost,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Input, StateView, Textarea, cn } from '@sampledge/ui';
import { useHubActions, useHubFiles, useHubLibrary, useHubRead } from '@/lib/community-hub';
import { toApiUrl } from '@/lib/config';
import { formatBytes } from '@/lib/uploads';
import { shortAgo } from '@/lib/posts';
import { ConfirmDialog } from '../games/confirm-dialog';
import { errorText } from '../network/ui';
import { MenuItem, PopMenu } from '../posts/bits';
import { selectClass } from '../workspace/work-ui';
import { Field } from './hub-channel-form';
import type { HubFrame } from './hub-feed';
import { CARD, HubEmpty, HubInfo, useRun } from './hub-ui';

export const LIBRARY_ICON: Record<HubLibraryKind, LucideIcon> = {
  document: FileText,
  policy: ScrollText,
  presentation: Presentation,
  video: Clapperboard,
  recording: Mic,
  link: Link2,
  other: FileIcon,
};
const one = (k: HubLibraryKind) => HUB_LIBRARY_KINDS.find((x) => x.id === k)!.one;

/** What is worth finding again: of one channel, or of every channel you can open. */
export function HubLibrary({
  frame,
  title,
  channelId,
}: {
  frame: HubFrame;
  title?: string;
  channelId?: string;
}) {
  const [typed, setTyped] = React.useState('');
  const q = React.useDeferredValue(typed.trim());
  const [kind, setKind] = React.useState<HubLibraryKind | null>(null);
  const [tag, setTag] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [edit, setEdit] = React.useState<HubLibraryItem | null>(null);
  const [remove, setRemove] = React.useState<HubLibraryItem | null>(null);
  const act = useHubActions();
  const run = useRun();
  const list = useHubLibrary({ channelId, q, kind, tag });
  const places = frame.home.channels.filter(
    (c) => c.can.post && (!channelId || c.channelId === channelId),
  );
  const add = places.length ? (
    <Button onClick={() => setAdding(true)}>
      <Plus /> Add
    </Button>
  ) : null;
  const all = Object.values(list.kinds).reduce((n, x) => n + (x ?? 0), 0);
  return (
    <section className="space-y-4" data-testid="hub-library">
      {title ? (
        <div>
          <h2 className="text-h2 text-text">{title}</h2>
          <p className="text-label font-normal text-text-muted">
            Documents, policies, videos and recordings of your channels, in one place.
          </p>
        </div>
      ) : null}
      <div className="flex gap-2">
        <Input
          type="search"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          aria-label="Search the library"
          placeholder="Search the library"
        />
        {add}
      </div>
      {all ? (
        <div
          role="group"
          aria-label="Kind"
          className="scroll-fade-x flex gap-1.5 overflow-x-auto pb-1"
        >
          {[null, ...HUB_LIBRARY_KINDS.filter((k) => list.kinds[k.id])].map((k) => (
            <button
              key={k?.id ?? 'all'}
              type="button"
              aria-pressed={kind === (k?.id ?? null)}
              onClick={() => setKind(k?.id ?? null)}
              className={cn(
                'h-8 shrink-0 rounded-full border px-3 text-meta',
                kind === (k?.id ?? null)
                  ? 'border-accent bg-accent text-accent-fg'
                  : 'border-border bg-surface text-text-muted hover:text-text',
              )}
            >
              {k ? `${k.label} ${list.kinds[k.id]}` : `All ${all}`}
            </button>
          ))}
        </div>
      ) : null}
      {tag ? (
        <Button size="sm" variant="secondary" onClick={() => setTag(null)}>
          #{tag} · show all
        </Button>
      ) : null}
      {!list.items ? (
        <StateView
          state={list.error ? 'error' : 'loading'}
          title={list.error ? 'Couldn’t open the library' : 'Opening the library'}
          description={list.error?.message}
          action={
            list.error ? <Button onClick={() => void list.refresh()}>Try again</Button> : undefined
          }
        />
      ) : list.items.length ? (
        <ul className={cn(CARD, 'divide-y divide-border')}>
          {list.items.map((x) => (
            <LibraryRow
              key={x.itemId}
              item={x}
              frame={frame}
              placed={!channelId}
              onTag={setTag}
              menu={
                x.can.edit || x.can.pin ? (
                  <PopMenu
                    trigger={({ open, toggle }) => (
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`More about ${x.title}`}
                        aria-haspopup="menu"
                        aria-expanded={open}
                        onClick={toggle}
                      >
                        <MoreHorizontal />
                      </Button>
                    )}
                  >
                    {(close) => (
                      <>
                        {x.can.pin ? (
                          <MenuItem
                            icon={x.pinned ? PinOff : Pin}
                            onClick={() => {
                              close();
                              void run(
                                act
                                  .updateLibrary(x.itemId, { pinned: !x.pinned })
                                  .then(() => list.refresh()),
                                'Couldn’t pin it',
                                x.pinned ? 'Unpinned' : 'Pinned to the top',
                              );
                            }}
                          >
                            {x.pinned ? 'Unpin' : 'Pin to the top'}
                          </MenuItem>
                        ) : null}
                        {x.can.edit ? (
                          <>
                            <MenuItem
                              icon={PencilLine}
                              onClick={() => {
                                close();
                                setEdit(x);
                              }}
                            >
                              Edit
                            </MenuItem>
                            <MenuItem
                              icon={Trash2}
                              danger
                              onClick={() => {
                                close();
                                setRemove(x);
                              }}
                            >
                              Remove
                            </MenuItem>
                          </>
                        ) : null}
                      </>
                    )}
                  </PopMenu>
                ) : null
              }
            />
          ))}
        </ul>
      ) : q || kind || tag ? (
        <HubEmpty icon={BookOpen} title="Nothing found" text="Try other words or another kind." />
      ) : (
        <HubEmpty
          icon={BookOpen}
          title="The library is empty"
          text="Keep documents, policies, videos, recordings and links here, so nobody has to search the feed."
          action={add}
        />
      )}
      {list.next ? (
        <Button
          variant="ghost"
          className="w-full"
          loading={list.loadingMore}
          onClick={() => void list.loadMore()}
        >
          Show more
        </Button>
      ) : null}
      {adding || edit ? (
        <LibraryForm
          channelId={channelId}
          edit={edit}
          onClose={() => {
            setAdding(false);
            setEdit(null);
          }}
          onDone={() => void list.refresh()}
        />
      ) : null}
      <ConfirmDialog
        open={!!remove}
        title={`Remove “${remove?.title ?? ''}”?`}
        description={
          remove?.source.type === 'file' && !remove.source.postId
            ? 'It leaves the library and its file is deleted.'
            : 'It leaves the library. The original stays where it is.'
        }
        confirm="Remove"
        tone="danger"
        onClose={() => setRemove(null)}
        onConfirm={async () => {
          const ok = await run(
            act.removeLibrary(remove!.itemId).then(() => list.refresh()),
            'Couldn’t remove it',
            'Removed',
          );
          if (ok) setRemove(null);
        }}
      />
    </section>
  );
}

/** One thing in the library; also what search shows. */
export function LibraryRow({
  item: x,
  frame,
  placed,
  menu,
  onTag,
}: {
  item: HubLibraryItem;
  frame: Pick<HubFrame, 'go' | 'openRecording'>;
  placed?: boolean;
  menu?: React.ReactNode;
  onTag?: (tag: string) => void;
}) {
  const Icon = LIBRARY_ICON[x.kind];
  const s = x.source;
  const name = 'block max-w-full truncate text-left text-label text-text hover:underline';
  const watch = s.type === 'file' && /^(video|audio)\//.test(s.file.mimeType);
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          {s.type === 'link' ? (
            <a href={s.url} target="_blank" rel="noopener noreferrer" className={name}>
              {x.title}
            </a>
          ) : s.type === 'file' && s.file.url ? (
            <a
              href={toApiUrl(s.file.url) + (watch ? '' : '&download=1')}
              target={watch ? '_blank' : undefined}
              rel="noreferrer"
              className={name}
            >
              {x.title}
            </a>
          ) : s.type === 'recording' && s.open && frame.openRecording ? (
            <button type="button" onClick={() => frame.openRecording!(s.recordId)} className={name}>
              {x.title}
            </button>
          ) : (
            <span className="truncate text-label text-text">{x.title}</span>
          )}
          {x.pinned ? <Pin className="size-3.5 shrink-0 text-accent" aria-label="Pinned" /> : null}
        </div>
        {x.note ? (
          <p className="line-clamp-2 text-label font-normal text-text-muted">{x.note}</p>
        ) : null}
        <p className="text-meta text-text-subtle">
          {one(x.kind)}
          {s.type === 'file'
            ? ` · ${s.file.url ? formatBytes(s.file.sizeBytes) : 'file is gone'}`
            : ''}
          {' · '}
          {x.addedBy.name}, {shortAgo(x.at)}
          {placed ? ` · ${x.channel.name}` : ''}
        </p>
        {s.type === 'recording' && !s.open ? (
          <p className="flex items-center gap-1.5 text-meta text-text-muted">
            <Lock className="size-3.5" aria-hidden /> Only people who may open this recording in
            Calls can play it
          </p>
        ) : null}
        {x.tags.length && onTag ? (
          <div className="mt-1 flex flex-wrap gap-1.5">
            {x.tags.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => onTag(t)}
                className="min-h-6 rounded-full bg-accent-soft px-2 text-meta text-text"
              >
                #{t}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {menu}
    </li>
  );
}

/** A file's name without its ending. */
const nameOf = (file: string) => file.replace(/\.[^.]+$/, '').slice(0, 140);

type From = 'file' | 'link' | 'recording';
const FROM: [From, string, LucideIcon][] = [
  ['file', 'File', Upload],
  ['link', 'Link', Link2],
  ['recording', 'Recording', Mic],
];

/** Add something, change what is there, or keep a file of a post. */
export function LibraryForm({
  channelId,
  edit = null,
  post,
  onClose,
  onDone,
}: {
  channelId?: string;
  edit?: HubLibraryItem | null;
  post?: HubPost;
  onClose: () => void;
  onDone?: () => void;
}) {
  const act = useHubActions();
  const clientId = React.useRef(uuidv7());
  const places = React.useContext(HubInfo).channels.filter((c) => c.can.post);
  const [fileId, setFileId] = React.useState(post?.media[0]?.attachmentId ?? '');
  const [place, setPlace] = React.useState(
    edit?.channel.channelId ?? channelId ?? (places.length === 1 ? places[0]!.channelId : ''),
  );
  const [from, setFrom] = React.useState<From>('file');
  const [kind, setKind] = React.useState<HubLibraryKind>(
    edit?.kind ?? (post?.media[0] ? hubLibraryKindOf(post.media[0]) : 'document'),
  );
  const [title, setTitle] = React.useState(
    edit?.title ?? (post?.title || nameOf(post?.media[0]?.fileName ?? '')),
  );
  const [note, setNote] = React.useState(edit?.note ?? '');
  const [tags, setTags] = React.useState(edit?.tags.join(', ') ?? '');
  const [url, setUrl] = React.useState('');
  const [recordId, setRecord] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);
  const files = useHubFiles();
  const file = files.items.at(-1);
  const pick = React.useRef<HTMLInputElement>(null);
  const { data: recordings } = useHubRead<HubLibraryRecording[]>(
    from === 'recording' && place ? `/library/recordings?channelId=${place}` : null,
    ['library'],
  );
  const save = async () => {
    setProblem(null);
    const words = {
      kind,
      title: title.trim(),
      note: note.trim(),
      tags: tags
        .split(/[,\s]+/)
        .map((t) => t.replace(/^#+/, ''))
        .filter(Boolean)
        .slice(0, 10),
    };
    if (!edit && !post) {
      if (!place) return setProblem('Choose a channel first.');
      if (from === 'file' && !file) return setProblem('Choose a file first.');
      if (from === 'file' && file?.error) return setProblem(file.error);
      if (from === 'file' && !file?.attachmentId)
        return setProblem('Wait until the file is uploaded.');
      if (from === 'link' && !/^https?:\/\/\S+$/i.test(url.trim()))
        return setProblem('Write the whole link, starting with https://');
      if (from === 'recording' && !recordId) return setProblem('Choose a recording first.');
    }
    if (!words.title) return setProblem('Give it a name.');
    setBusy(true);
    try {
      if (edit) await act.updateLibrary(edit.itemId, words);
      else
        await act.addLibrary({
          ...words,
          clientId: clientId.current,
          channelId: place,
          source: post
            ? { type: 'file', attachmentId: fileId, postId: post.postId }
            : from === 'file'
              ? { type: 'file', attachmentId: file!.attachmentId! }
              : from === 'link'
                ? { type: 'link', url: url.trim() }
                : { type: 'recording', recordId },
        });
      onDone?.();
      onClose();
    } catch (e) {
      setProblem(errorText(e));
    }
    setBusy(false);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent
        title={edit ? 'Edit' : 'Add to the library'}
        className="w-[min(560px,calc(100vw-1rem))]"
        onInteractOutside={(e) => (title || file) && e.preventDefault()}
        data-testid="hub-library-form"
      >
        <div className="space-y-4">
          {post && post.media.length > 1 ? (
            <Field label="File">
              <select
                className={selectClass}
                value={fileId}
                onChange={(e) => {
                  const f = post.media.find((x) => x.attachmentId === e.target.value)!;
                  setFileId(f.attachmentId);
                  setKind(hubLibraryKindOf(f));
                  if (!post.title) setTitle(nameOf(f.fileName));
                }}
              >
                {post.media.map((f) => (
                  <option key={f.attachmentId} value={f.attachmentId}>
                    {f.fileName}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          {edit || post ? null : (
            <>
              {channelId ? null : (
                <Field label="Channel">
                  <select
                    className={selectClass}
                    value={place}
                    onChange={(e) => {
                      setPlace(e.target.value);
                      setRecord('');
                    }}
                  >
                    <option value="">Choose a channel</option>
                    {places.map((c) => (
                      <option key={c.channelId} value={c.channelId}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              <div role="radiogroup" aria-label="What to add" className="grid grid-cols-3 gap-2">
                {FROM.map(([id, label, Icon]) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={from === id}
                    onClick={() => {
                      setFrom(id);
                      setKind(
                        id === 'link' ? 'link' : id === 'recording' ? 'recording' : 'document',
                      );
                    }}
                    className={cn(
                      'flex flex-col items-center gap-1 rounded-xl border p-3 text-label text-text',
                      from === id ? 'border-accent bg-accent-soft' : 'border-border',
                    )}
                  >
                    <Icon className="size-5 text-accent" aria-hidden /> {label}
                  </button>
                ))}
              </div>
              {from === 'file' ? (
                <div>
                  <input
                    ref={pick}
                    type="file"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      files.items.forEach((i) => files.remove(i.key));
                      void files.add(f);
                      setKind(hubLibraryKindOf({ fileName: f.name, mimeType: f.type }));
                      if (!title) setTitle(nameOf(f.name));
                    }}
                  />
                  <Button variant="outline" onClick={() => pick.current?.click()}>
                    <Upload /> {file ? 'Choose another file' : 'Choose a file'}
                  </Button>
                  {file ? (
                    <p className="mt-2 text-label font-normal text-text-muted" aria-live="polite">
                      {file.name}, {formatBytes(file.size)}
                      {file.error
                        ? `: ${file.error}`
                        : file.attachmentId
                          ? ', uploaded'
                          : `, ${Math.round(file.progress * 100)}%`}
                    </p>
                  ) : null}
                </div>
              ) : from === 'link' ? (
                <Field label="Link">
                  <Input
                    type="url"
                    value={url}
                    placeholder="https://"
                    onChange={(e) => setUrl(e.target.value)}
                  />
                </Field>
              ) : !place ? (
                <p className="text-label font-normal text-text-muted">Choose a channel first.</p>
              ) : recordings && !recordings.length ? (
                <p className="text-label font-normal text-text-muted">
                  No recorded calls of this channel that you can open. Calls you record in the
                  channel’s chat show here.
                </p>
              ) : (
                <Field label="Recording" hint="Who may play it is still decided in Calls.">
                  <select
                    className={selectClass}
                    value={recordId}
                    onChange={(e) => {
                      setRecord(e.target.value);
                      const r = recordings?.find((x) => x.recordId === e.target.value);
                      if (r && !title) setTitle(r.title.slice(0, 140));
                    }}
                  >
                    <option value="">Choose a recording</option>
                    {recordings?.map((r) => (
                      <option key={r.recordId} value={r.recordId}>
                        {r.title}, {new Date(r.at).toLocaleDateString()}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
            </>
          )}
          <Field label="Name">
            <Input value={title} maxLength={140} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Kind">
            <select
              className={selectClass}
              value={kind}
              onChange={(e) => setKind(e.target.value as HubLibraryKind)}
            >
              {HUB_LIBRARY_KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.one}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Note (optional)">
            <Textarea
              rows={2}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
          <Field label="Tags (optional)" hint="With commas between them.">
            <Input
              value={tags}
              placeholder="travel, onboarding"
              onChange={(e) => setTags(e.target.value)}
            />
          </Field>
          {problem ? (
            <p role="alert" className="text-label font-normal text-danger">
              {problem}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button loading={busy} onClick={() => void save()}>
              {edit ? 'Save' : 'Add'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
