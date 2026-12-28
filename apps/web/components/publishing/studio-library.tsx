'use client';
import * as React from 'react';
import { Hash, ImagePlus, Images, Loader2, Pencil, Plus, Quote, Trash2 } from 'lucide-react';
import {
  SOCIAL_CATEGORIES,
  SOCIAL_CATEGORY_MAX,
  SOCIAL_LIBRARY_INFO,
  SOCIAL_LIBRARY_KINDS,
  socialTags,
  type SocialLibraryItem,
  type SocialLibraryKind,
} from '@sampledge/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  Input,
  StateView,
  Textarea,
  cn,
  useToast,
} from '@sampledge/ui';
import { useSocialApi, useSocialLibrary } from '@/lib/social-publishing';
import { ConfirmDialog } from '../games/confirm-dialog';

const ICON = { media: Images, caption: Quote, hashtags: Hash } as const;

/** Suggested words, and room for your own. */
export function CategoryInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const id = React.useId();
  return (
    <>
      <Input
        list={id}
        value={value}
        maxLength={SOCIAL_CATEGORY_MAX}
        aria-label="Category"
        placeholder="Category (optional)"
        onChange={(e) => onChange(e.target.value)}
      />
      <datalist id={id}>
        {SOCIAL_CATEGORIES.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
    </>
  );
}

function KindTabs({
  kind,
  onKind,
  items,
}: {
  kind: SocialLibraryKind;
  onKind: (k: SocialLibraryKind) => void;
  items: SocialLibraryItem[] | null;
}) {
  return (
    <div role="tablist" aria-label="Library" className="flex flex-wrap gap-2">
      {SOCIAL_LIBRARY_KINDS.map((k) => {
        const Icon = ICON[k];
        return (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={k === kind}
            onClick={() => onKind(k)}
            className={cn(
              'inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-label',
              k === kind
                ? 'border-accent bg-accent-soft font-semibold text-text'
                : 'border-border bg-surface text-text-muted hover:text-text',
            )}
          >
            <Icon className="size-4" aria-hidden />
            {SOCIAL_LIBRARY_INFO[k].label}
            <span className="text-meta text-text-subtle">
              {items?.filter((i) => i.kind === k).length ?? ''}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Thumb({ item, className }: { item: SocialLibraryItem; className?: string }) {
  const m = item.media;
  if (!m?.url)
    return (
      <span
        className={cn(
          'flex items-center justify-center bg-surface-raised text-text-subtle',
          className,
        )}
      >
        <Images className="size-6" aria-hidden />
      </span>
    );
  return m.mimeType.startsWith('video/') ? (
    <video src={m.url} muted preload="metadata" className={cn('object-cover', className)} />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={m.url} alt="" loading="lazy" className={cn('object-cover', className)} />
  );
}

/** Files, caption templates and hashtag collections to use again. */
export function LibraryTab({ onUse }: { onUse: (item: SocialLibraryItem) => void }) {
  const api = useSocialApi();
  const { toast } = useToast();
  const { items, error, reload } = useSocialLibrary();
  const [kind, setKind] = React.useState<SocialLibraryKind>('media');
  const [q, setQ] = React.useState('');
  const [category, setCategory] = React.useState('');
  const [editing, setEditing] = React.useState<SocialLibraryItem | 'new' | null>(null);
  const [dropping, setDropping] = React.useState<SocialLibraryItem | null>(null);
  const [up, setUp] = React.useState<number | null>(null);
  const pick = React.useRef<HTMLInputElement>(null);
  const info = SOCIAL_LIBRARY_INFO[kind];
  const all = items?.filter((i) => i.kind === kind) ?? [];
  const categories = [...new Set(all.map((i) => i.category).filter((c) => c !== null))];
  const words = q.trim().toLowerCase();
  const shown = all.filter(
    (i) =>
      (!category || i.category === category) &&
      (!words || `${i.name} ${i.text} ${i.hashtags.join(' ')}`.toLowerCase().includes(words)),
  );
  const addFiles = async (list: FileList) => {
    for (const f of list) {
      if (!/^(image|video)\//.test(f.type)) {
        toast({ title: `${f.name}: only photos and videos`, tone: 'danger' });
        continue;
      }
      setUp(0);
      try {
        const media = await api.upload(f, f.name, setUp, new AbortController().signal);
        await api.keep({
          kind: 'media',
          name: f.name.replace(/\.[^.]+$/, '').slice(0, 80) || 'File',
          media,
        });
      } catch (e) {
        toast({
          title: `${f.name} wasn’t added`,
          description: (e as Error).message,
          tone: 'danger',
        });
      }
    }
    setUp(null);
    void reload();
  };
  const start = () => (kind === 'media' ? pick.current?.click() : setEditing('new'));
  return (
    <div className="space-y-4" data-testid="social-library">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <KindTabs
          kind={kind}
          items={items}
          onKind={(k) => {
            setKind(k);
            setCategory('');
          }}
        />
        <Button onClick={start} disabled={up !== null}>
          {up !== null ? (
            <>
              <Loader2 className="animate-spin" /> {Math.round(up * 100)}%
            </>
          ) : (
            <>
              <Plus /> {kind === 'media' ? 'Add files' : `New ${info.one.toLowerCase()}`}
            </>
          )}
        </Button>
        <input
          ref={pick}
          type="file"
          accept="image/*,video/*"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) void addFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>
      {all.length ? (
        <div className="flex flex-wrap gap-2">
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search the library"
            placeholder="Search the library"
            className="max-w-xs"
          />
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={category === c}
              onClick={() => setCategory(category === c ? '' : c)}
              className={cn(
                'rounded-full border px-3 text-label',
                category === c
                  ? 'border-accent bg-accent-soft text-text'
                  : 'border-border text-text-muted hover:text-text',
              )}
            >
              {c}
            </button>
          ))}
        </div>
      ) : null}
      {!items ? (
        <StateView
          state={error ? 'error' : 'loading'}
          title={error ? 'Couldn’t open the library' : 'Loading'}
          description={error ?? undefined}
          action={error ? <Button onClick={() => void reload()}>Try again</Button> : undefined}
        />
      ) : !shown.length ? (
        <StateView
          state="empty"
          title={all.length ? 'Nothing found' : info.label}
          description={all.length ? 'Try other words.' : `${info.hint}.`}
          action={
            all.length ? undefined : (
              <Button variant="secondary" onClick={start}>
                <Plus /> Add the first one
              </Button>
            )
          }
        />
      ) : (
        <ul
          className={cn(
            'grid gap-3',
            kind === 'media'
              ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'
              : 'sm:grid-cols-2 lg:grid-cols-3',
          )}
        >
          {shown.map((i) => (
            <li
              key={i.id}
              className="sc-studio-in flex flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-sm"
            >
              {kind === 'media' ? <Thumb item={i} className="aspect-[4/3] w-full" /> : null}
              <div className="flex flex-1 flex-col gap-2 p-3">
                <div className="flex items-center gap-2">
                  <p className="min-w-0 flex-1 truncate text-label font-semibold text-text">
                    {i.name}
                  </p>
                  {i.can.edit ? (
                    <>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Edit ${i.name}`}
                        onClick={() => setEditing(i)}
                      >
                        <Pencil />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Delete ${i.name}`}
                        onClick={() => setDropping(i)}
                      >
                        <Trash2 />
                      </Button>
                    </>
                  ) : null}
                </div>
                {i.text ? (
                  <p className="line-clamp-4 whitespace-pre-wrap break-words text-label font-normal text-text-muted">
                    {i.text}
                  </p>
                ) : null}
                {i.hashtags.length ? (
                  <p className="line-clamp-3 break-words text-label text-accent">
                    {i.hashtags.map((t) => `#${t}`).join(' ')}
                  </p>
                ) : null}
                <p className="text-meta text-text-subtle">
                  {[
                    i.category,
                    i.uses ? `Used ${i.uses} ${i.uses === 1 ? 'time' : 'times'}` : 'Not used yet',
                    i.byName && `Added by ${i.byName}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <Button
                  size="sm"
                  variant="secondary"
                  className="mt-auto self-start"
                  onClick={() => onUse(i)}
                >
                  Use in a post
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing ? (
        <KeepDialog
          kind={kind}
          item={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            void reload();
          }}
        />
      ) : null}
      <ConfirmDialog
        open={!!dropping}
        title={`Delete ${dropping?.name ?? ''}?`}
        description="It leaves the library. Posts that already use it keep it."
        confirm="Delete"
        tone="danger"
        onClose={() => setDropping(null)}
        onConfirm={async () => {
          try {
            await api.dropKept(dropping!.id);
            void reload();
          } catch (e) {
            toast({
              title: 'Couldn’t delete it',
              description: (e as Error).message,
              tone: 'danger',
            });
          }
          setDropping(null);
        }}
      />
    </div>
  );
}

/** Writes or changes one thing in the library. */
export function KeepDialog({
  kind,
  item,
  text: startText = '',
  hashtags: startTags = [],
  onClose,
  onDone,
}: {
  kind: SocialLibraryKind;
  item: SocialLibraryItem | null;
  /** Words to start from, such as the post being written. */
  text?: string;
  hashtags?: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  const api = useSocialApi();
  const { toast } = useToast();
  const [name, setName] = React.useState(item?.name ?? '');
  const [text, setText] = React.useState(item?.text ?? startText);
  const [tags, setTags] = React.useState((item?.hashtags ?? startTags).join(' '));
  const [category, setCategory] = React.useState(item?.category ?? '');
  const [busy, setBusy] = React.useState(false);
  const hashtags = socialTags(tags.split(/[\s,]+/));
  const ready =
    !!name.trim() &&
    (kind === 'caption' ? !!text.trim() : kind === 'hashtags' ? hashtags.length > 0 : true);
  const save = async () => {
    setBusy(true);
    const b = { name, text, hashtags, category: category.trim() || null };
    try {
      if (item) await api.changeKept(item.id, b);
      else await api.keep({ kind, ...b });
      toast({ title: 'Saved in the library', tone: 'success' });
      onDone();
    } catch (e) {
      toast({ title: 'Couldn’t save it', description: (e as Error).message, tone: 'danger' });
    }
    setBusy(false);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={`${item ? 'Edit' : 'New'} ${SOCIAL_LIBRARY_INFO[kind].one.toLowerCase()}`}
      >
        <div className="mt-4 space-y-3">
          <Input
            autoFocus
            value={name}
            maxLength={80}
            aria-label="Name"
            placeholder="Name"
            onChange={(e) => setName(e.target.value)}
          />
          {kind === 'caption' ? (
            <Textarea
              rows={6}
              value={text}
              maxLength={10_000}
              aria-label="Caption"
              placeholder="The words to start from"
              onChange={(e) => setText(e.target.value)}
            />
          ) : null}
          {kind === 'media' ? null : (
            <Textarea
              rows={kind === 'hashtags' ? 3 : 2}
              value={tags}
              aria-label="Hashtags"
              placeholder={
                kind === 'hashtags' ? '#one #two #three' : 'Hashtags to add with it (optional)'
              }
              onChange={(e) => setTags(e.target.value)}
            />
          )}
          <CategoryInput value={category} onChange={setCategory} />
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={!ready} loading={busy} onClick={() => void save()}>
              Save
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** From the composer: pick something kept, or keep what is written. */
export function LibraryPicker({
  start,
  text,
  hashtags,
  onPick,
  onClose,
}: {
  start: SocialLibraryKind;
  text: string;
  hashtags: string[];
  onPick: (item: SocialLibraryItem) => void;
  onClose: () => void;
}) {
  const { items, error, reload } = useSocialLibrary();
  const [kind, setKind] = React.useState(start);
  const [keep, setKeep] = React.useState(false);
  const shown = items?.filter((i) => i.kind === kind) ?? [];
  const canKeep = kind === 'caption' ? !!text.trim() : kind === 'hashtags' && hashtags.length > 0;
  if (keep)
    return (
      <KeepDialog
        kind={kind}
        item={null}
        text={kind === 'caption' ? text : ''}
        hashtags={hashtags}
        onClose={() => setKeep(false)}
        onDone={() => {
          setKeep(false);
          void reload();
        }}
      />
    );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="From your library" className="max-w-2xl">
        <div className="mt-4 space-y-4">
          <KindTabs kind={kind} onKind={setKind} items={items} />
          {!items ? (
            <StateView
              state={error ? 'error' : 'loading'}
              title={error ? 'Couldn’t open the library' : 'Loading'}
              description={error ?? undefined}
            />
          ) : shown.length ? (
            <ul
              className={cn(
                'grid gap-2',
                kind === 'media' ? 'grid-cols-3 sm:grid-cols-4' : 'grid-cols-1',
              )}
            >
              {shown.map((i) => (
                <li key={i.id}>
                  <button
                    type="button"
                    onClick={() => onPick(i)}
                    className="block w-full overflow-hidden rounded-xl border border-border text-left hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    {kind === 'media' ? (
                      <>
                        <Thumb item={i} className="aspect-square w-full" />
                        <span className="block truncate px-2 py-1 text-meta text-text">
                          {i.name}
                        </span>
                      </>
                    ) : (
                      <span className="block space-y-0.5 px-3 py-2">
                        <span className="block text-label text-text">{i.name}</span>
                        <span className="line-clamp-2 text-meta text-text-muted">
                          {i.text || i.hashtags.map((t) => `#${t}`).join(' ')}
                        </span>
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex items-center justify-center gap-2 py-6 text-center text-label font-normal text-text-muted">
              {kind === 'media' ? <ImagePlus className="size-4" aria-hidden /> : null}
              {SOCIAL_LIBRARY_INFO[kind].hint}. Nothing is kept yet.
            </p>
          )}
          {canKeep ? (
            <Button variant="secondary" onClick={() => setKeep(true)}>
              <Plus />{' '}
              {kind === 'caption' ? 'Keep this caption as a template' : 'Keep these hashtags'}
            </Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
