'use client';
import * as React from 'react';
import {
  Building2,
  Clock,
  Copy,
  FilePlus2,
  MoreHorizontal,
  Pencil,
  Search,
  Star,
  Trash2,
  User,
} from 'lucide-react';
import {
  KH_COLORS,
  KH_NOTE_TEMPLATES,
  KH_PRINT_CSS,
  KH_TEMPLATE_CATEGORIES,
  khToHtml,
  type KhDoc,
  type KhMyTemplate,
  type KhTemplateCategory,
  type KhTemplateLibrary,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Input, Switch, cn, useToast } from '@sampledge/ui';
import { useKh, useKhApi } from '@/lib/knowledge';
import { ConfirmDialog } from '../games/confirm-dialog';
import { ColorRow } from './kh-dialogs';
import type { PickedTemplate } from './kh-items';
import { MenuRow, Pop, type KhMenuItem } from './kh-pop';

const PATH = '/v1/knowledge/templates';
const useLibrary = () => useKh<KhTemplateLibrary>(PATH, { scope: 'templates' });

interface Shown extends PickedTemplate {
  description: string;
  icon: string;
  color: string;
  category: KhTemplateCategory;
  words: string;
  own: KhMyTemplate | null;
}
const fromOwn = (t: KhMyTemplate): Shown => ({
  id: t.templateId,
  name: t.name,
  description: t.description,
  icon: t.icon,
  color: t.color,
  category: t.category,
  content: () => t.content,
  words: '',
  own: t,
});
const BUILT_IN: Shown[] = KH_NOTE_TEMPLATES.map((t) => ({
  id: t.id,
  name: t.name,
  description: t.description,
  icon: t.icon,
  color: t.color,
  category: t.category,
  content: t.content,
  words: t.tags ?? '',
  own: null,
}));

/** What a template looks like, as a small sheet of paper. khToHtml escapes everything it writes. */
const Sheet = React.memo(function Sheet({ doc, small }: { doc: () => KhDoc; small?: boolean }) {
  const html = React.useMemo(() => khToHtml(doc()), [doc]);
  return (
    <div
      aria-hidden={small}
      inert={small}
      className={cn('kh-doc', small ? 'kh-thumb' : 'kh-preview')}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
});

type Filter = 'all' | 'favorites' | 'recent' | 'mine' | KhTemplateCategory;

/**
 * The template library: built-in ones and the ones people in the workspace made, with search,
 * categories, favourites, recently used and a preview. Own templates can be changed here.
 */
export function TemplateGallery({
  onUse,
  busyId,
  autoFocus,
}: {
  onUse: (t: PickedTemplate) => void;
  busyId?: string | null;
  autoFocus?: boolean;
}) {
  const api = useKhApi();
  const { toast } = useToast();
  const { data, reload } = useLibrary();
  const [q, setQ] = React.useState('');
  const [filter, setFilter] = React.useState<Filter>('all');
  const [preview, setPreview] = React.useState<Shown | null>(null);
  const [edit, setEdit] = React.useState<KhMyTemplate | null>(null);
  const [remove, setRemove] = React.useState<KhMyTemplate | null>(null);
  // Shown at once; the server's answer follows.
  const [stars, setStars] = React.useState<string[] | null>(null);
  React.useEffect(() => setStars(null), [data]);
  const favorites = stars ?? data?.favorites ?? [];
  const recent = data?.recent ?? [];
  const own = React.useMemo(() => (data?.mine ?? []).map(fromOwn), [data]);
  const all = React.useMemo(() => [...own, ...BUILT_IN], [own]);

  const act = async (fn: () => Promise<unknown>, done?: string) => {
    try {
      await fn();
      await reload();
      if (done) toast({ title: done, tone: 'success' });
    } catch (e) {
      setStars(null);
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
    }
  };
  const star = (t: Shown) => {
    const next = !favorites.includes(t.id);
    setStars(next ? [...favorites, t.id] : favorites.filter((x) => x !== t.id));
    void act(() => api.favoriteTemplate(t.id, next));
  };

  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (t: Shown) => {
    const text = `${t.name} ${t.description} ${t.words} ${
      KH_TEMPLATE_CATEGORIES.find((c) => c.id === t.category)?.name
    }`.toLowerCase();
    return terms.every((w) => text.includes(w));
  };
  let list = all.filter(matches);
  if (filter === 'favorites') list = list.filter((t) => favorites.includes(t.id));
  else if (filter === 'mine') list = list.filter((t) => t.own);
  else if (filter === 'recent') list = recent.flatMap((id) => list.find((t) => t.id === id) ?? []);
  else if (filter !== 'all') list = list.filter((t) => t.category === filter);

  const chips: { id: Filter; name: string; icon?: React.ReactNode; n?: number }[] = [
    { id: 'all', name: 'All' },
    {
      id: 'favorites',
      name: 'Favourites',
      icon: <Star className="size-3.5" />,
      n: favorites.length,
    },
    { id: 'recent', name: 'Recently used', icon: <Clock className="size-3.5" />, n: recent.length },
    { id: 'mine', name: 'Made here', icon: <User className="size-3.5" />, n: own.length },
    ...KH_TEMPLATE_CATEGORIES.map((c) => ({
      id: c.id as Filter,
      name: c.name,
      icon: <span aria-hidden>{c.icon}</span>,
    })),
  ];
  const grouped = filter === 'all' && !terms.length;
  const groups = grouped
    ? [
        ...(own.length ? [{ name: 'Made in your workspace', items: own }] : []),
        ...KH_TEMPLATE_CATEGORIES.map((c) => ({
          name: `${c.icon} ${c.name}`,
          items: BUILT_IN.filter((t) => t.category === c.id),
        })),
      ]
    : [{ name: '', items: list }];

  const card = (t: Shown) => (
    <TemplateCard
      key={t.id}
      t={t}
      star={favorites.includes(t.id)}
      busy={busyId === t.id}
      onUse={() => onUse(t)}
      onPreview={() => setPreview(t)}
      onStar={() => star(t)}
      menu={[
        {
          label: t.own?.mine ? 'Make a copy' : 'Make my own version',
          icon: Copy,
          run: () =>
            void act(
              () =>
                api.saveTemplate({
                  name: `${t.name} (copy)`.slice(0, 120),
                  description: t.description,
                  icon: t.icon,
                  color: t.color,
                  category: t.category,
                  content: t.content(),
                }),
              'Copied to your templates',
            ),
        },
        ...(t.own?.mine
          ? [
              { label: 'Name, look and sharing', icon: Pencil, run: () => setEdit(t.own) },
              { label: 'Delete', icon: Trash2, danger: true, run: () => setRemove(t.own) },
            ]
          : []),
      ]}
    />
  );

  return (
    <div data-testid="kh-templates-gallery">
      <style>{KH_PRINT_CSS}</style>
      <div className="sticky top-0 z-10 -mx-1 mb-3 space-y-2 bg-surface/95 px-1 pb-2 pt-1 backdrop-blur">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
          <Input
            autoFocus={autoFocus}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search templates"
            placeholder="Search templates"
            className="h-9 pl-8"
            data-testid="kh-template-search"
          />
        </div>
        <div
          className="scroll-fade-x flex gap-1.5 overflow-x-auto pb-1"
          role="group"
          aria-label="Show"
        >
          {chips.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={filter === c.id}
              onClick={() => setFilter(c.id)}
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-meta font-semibold transition-colors',
                filter === c.id
                  ? 'border-accent bg-accent text-accent-fg'
                  : 'border-border bg-surface text-text-muted hover:text-text',
              )}
            >
              {c.icon}
              {c.name}
              {c.n ? <span className="tabular-nums opacity-80">{c.n}</span> : null}
            </button>
          ))}
        </div>
      </div>
      {groups.map((g) => (
        <section key={g.name} aria-label={g.name || 'Templates'} className="mb-6">
          {g.name ? <h3 className="mb-2 text-label font-bold text-text">{g.name}</h3> : null}
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,13.5rem),1fr))] gap-3">
            {g.items.map(card)}
          </ul>
        </section>
      ))}
      {!grouped && !list.length ? (
        <p className="py-10 text-center text-label text-text-muted">
          {filter === 'mine'
            ? 'Open a note and choose “Save as a template” to make your own.'
            : filter === 'favorites'
              ? 'Star a template to keep it here.'
              : filter === 'recent'
                ? 'Templates you use show here.'
                : 'No template matches that.'}
        </p>
      ) : null}

      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        {preview ? (
          <DialogContent
            title={`${preview.icon} ${preview.name}`}
            description={preview.description}
            className="w-[min(820px,calc(100vw-2rem))]"
          >
            <div className="max-h-[58vh] overflow-y-auto rounded-xl border border-border bg-white">
              <Sheet doc={preview.content} />
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              <Button variant="ghost" onClick={() => star(preview)}>
                <Star
                  className={cn(favorites.includes(preview.id) && 'fill-current text-warning')}
                />
                {favorites.includes(preview.id) ? 'In favourites' : 'Favourite'}
              </Button>
              <Button
                data-testid="kh-template-use"
                onClick={() => {
                  setPreview(null);
                  onUse(preview);
                }}
              >
                <FilePlus2 /> Use this template
              </Button>
            </div>
          </DialogContent>
        ) : null}
      </Dialog>
      <TemplateForm
        open={!!edit}
        onOpenChange={(o) => !o && setEdit(null)}
        title="Template"
        submit="Save"
        initial={edit}
        onSave={(v) => act(() => api.saveTemplate(v, edit!.templateId), 'Template saved')}
      />
      <ConfirmDialog
        open={!!remove}
        title={`Delete “${remove?.name ?? ''}”?`}
        description={
          remove?.audience === 'workspace'
            ? 'Nobody in the workspace can use it after this. Notes made from it stay.'
            : 'Notes made from it stay.'
        }
        confirm="Delete"
        tone="danger"
        onConfirm={async () => {
          await act(() => api.removeTemplate(remove!.templateId), 'Template deleted');
          setRemove(null);
        }}
        onClose={() => setRemove(null)}
      />
    </div>
  );
}

function TemplateCard({
  t,
  star,
  busy,
  onUse,
  onPreview,
  onStar,
  menu,
}: {
  t: Shown;
  star: boolean;
  busy: boolean;
  onUse: () => void;
  onPreview: () => void;
  onStar: () => void;
  menu: KhMenuItem[];
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLSpanElement>(null);
  return (
    <li
      className="kh-lift group relative flex flex-col overflow-hidden rounded-2xl border border-border bg-surface"
      data-testid="kh-template-card"
    >
      <div
        className="relative h-32 overflow-hidden"
        style={{ background: `linear-gradient(150deg, ${t.color}55, ${t.color}14)` }}
      >
        <div className="absolute inset-x-5 top-4 h-40 overflow-hidden rounded-t-md bg-white shadow-md transition-transform group-hover:-translate-y-1">
          <Sheet doc={t.content} small />
        </div>
        <button
          type="button"
          onClick={onPreview}
          aria-label={`Preview ${t.name}`}
          className="absolute inset-0"
        />
      </div>
      <button
        type="button"
        onClick={onUse}
        disabled={busy}
        data-testid={`kh-template-${t.id}`}
        className="flex flex-1 items-start gap-2 px-3 pb-1 pt-2.5 text-start"
      >
        <span className="text-[20px] leading-none" aria-hidden>
          {t.icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-1 text-label font-semibold text-text">{t.name}</span>
          <span className="line-clamp-2 text-meta text-text-muted">{t.description}</span>
        </span>
      </button>
      <div className="flex items-center gap-1 px-2 pb-2">
        <Button size="sm" variant="ghost" loading={busy} onClick={onUse} className="text-accent">
          Use
        </Button>
        {t.own ? (
          <span className="min-w-0 truncate text-[11px] text-text-subtle">
            {t.own.audience === 'workspace' ? (
              <Building2 className="me-1 inline size-3" aria-label="Whole workspace" />
            ) : null}
            {t.own.mine ? 'Yours' : t.own.ownerName}
          </span>
        ) : null}
        <button
          type="button"
          aria-label={star ? `Remove ${t.name} from favourites` : `Add ${t.name} to favourites`}
          aria-pressed={star}
          onClick={onStar}
          className={cn(
            'ms-auto grid size-8 place-items-center rounded-md hover:bg-surface-raised',
            star ? 'text-warning' : 'text-text-subtle',
          )}
        >
          <Star className={cn('size-4', star && 'fill-current')} />
        </button>
        <span ref={ref}>
          <button
            type="button"
            aria-label={`Options for ${t.name}`}
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className="grid size-8 place-items-center rounded-md text-text-subtle hover:bg-surface-raised hover:text-text"
          >
            <MoreHorizontal className="size-4" />
          </button>
        </span>
        {open ? (
          <Pop
            anchor={ref}
            role="menu"
            label={`Options for ${t.name}`}
            align="end"
            className="w-56 p-1.5"
            onClose={() => setOpen(false)}
          >
            {menu.map((it) => (
              <MenuRow key={it.label} it={it} onDone={() => setOpen(false)} />
            ))}
          </Pop>
        ) : null}
      </div>
    </li>
  );
}

/** The gallery in a window, for "New from a template". */
export function TemplateDialog({
  open,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onPick: (t: PickedTemplate) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Start from a template"
        description="Templates give a page a ready structure. You can change everything."
        className="w-[min(1040px,calc(100vw-2rem))]"
      >
        <TemplateGallery
          onUse={(t) => {
            onPick(t);
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

const ICONS = [
  '📄',
  '📝',
  '📋',
  '📊',
  '📅',
  '✅',
  '🎯',
  '💼',
  '🤝',
  '📈',
  '💡',
  '🎓',
  '📚',
  '🧾',
  '🚀',
  '⭐',
];
interface TemplateValues {
  name: string;
  description: string;
  icon: string;
  color: string;
  category: KhTemplateCategory;
  audience: 'private' | 'workspace';
}

function TemplateForm({
  open,
  onOpenChange,
  title,
  description,
  submit,
  initial,
  replace,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: string;
  submit: string;
  initial: Partial<TemplateValues> | null;
  /** Own templates the text can replace instead of making a new one. */
  replace?: KhMyTemplate[];
  onSave: (v: TemplateValues, replaceId: string | null) => Promise<void>;
}) {
  const [v, setV] = React.useState<TemplateValues>({
    name: '',
    description: '',
    icon: '📄',
    color: KH_COLORS[0],
    category: 'business',
    audience: 'private',
  });
  const [over, setOver] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const begin = React.useRef(initial);
  begin.current = initial;
  React.useEffect(() => {
    if (!open) return;
    const i = begin.current;
    setOver('');
    setV({
      name: i?.name ?? '',
      description: i?.description ?? '',
      icon: i?.icon ?? '📄',
      color: i?.color ?? KH_COLORS[0],
      category: i?.category ?? 'business',
      audience: i?.audience ?? 'private',
    });
  }, [open]);
  const select =
    'mt-1 h-10 w-full rounded-md border border-border bg-surface px-2.5 text-label text-text focus:outline-none focus:ring-2 focus:ring-accent/40';
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title} description={description}>
        <form
          className="space-y-4"
          data-testid="kh-template-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            await onSave({ ...v, name: v.name.trim() || 'My template' }, over || null);
            setBusy(false);
            onOpenChange(false);
          }}
        >
          {replace?.length ? (
            <label className="block text-meta font-semibold text-text-muted">
              Save as
              <select
                value={over}
                className={select}
                onChange={(e) => {
                  setOver(e.target.value);
                  const t = replace.find((x) => x.templateId === e.target.value);
                  if (t) setV({ ...t });
                }}
              >
                <option value="">A new template</option>
                {replace.map((t) => (
                  <option key={t.templateId} value={t.templateId}>
                    Replace “{t.name}”
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="block text-meta font-semibold text-text-muted">
            Name
            <Input
              autoFocus
              value={v.name}
              maxLength={120}
              onChange={(e) => setV({ ...v, name: e.target.value })}
              className="mt-1"
            />
          </label>
          <label className="block text-meta font-semibold text-text-muted">
            What it is for
            <Input
              value={v.description}
              maxLength={300}
              onChange={(e) => setV({ ...v, description: e.target.value })}
              className="mt-1"
            />
          </label>
          <label className="block text-meta font-semibold text-text-muted">
            Category
            <select
              value={v.category}
              className={select}
              onChange={(e) => setV({ ...v, category: e.target.value as KhTemplateCategory })}
            >
              {KH_TEMPLATE_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <div>
            <p className="mb-1.5 text-meta font-semibold text-text-muted">Icon</p>
            <div className="flex flex-wrap gap-1">
              {[...new Set([v.icon, ...ICONS])].map((i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`Icon ${i}`}
                  aria-pressed={v.icon === i}
                  onClick={() => setV({ ...v, icon: i })}
                  className={cn(
                    'grid size-9 place-items-center rounded-lg text-[20px] hover:bg-surface-raised',
                    v.icon === i && 'bg-accent/15 ring-2 ring-accent',
                  )}
                >
                  {i}
                </button>
              ))}
            </div>
          </div>
          <ColorRow value={v.color} onChange={(color) => setV({ ...v, color })} />
          <div className="flex items-center gap-3 rounded-xl border border-border p-3">
            <span className="min-w-0 flex-1">
              <span className="block text-label font-semibold text-text">
                Share with the workspace
              </span>
              <span className="block text-meta text-text-muted">
                Everyone can start notes from it. Only you can change it.
              </span>
            </span>
            <Switch
              checked={v.audience === 'workspace'}
              onChange={(on) => setV({ ...v, audience: on ? 'workspace' : 'private' })}
              label="Share with the workspace"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              {submit}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Makes a template of the open note (pictures and files stay with the note). */
export function SaveTemplateDialog({
  open,
  onOpenChange,
  initial,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial: { name: string; color: string | null; content: () => KhDoc };
}) {
  const api = useKhApi();
  const { toast } = useToast();
  const { data } = useKh<KhTemplateLibrary>(open ? PATH : null, { scope: 'templates' });
  return (
    <TemplateForm
      open={open}
      onOpenChange={onOpenChange}
      title="Save as a template"
      description="The text and formatting are kept. Pictures and files stay with this note."
      submit="Save template"
      initial={{ name: initial.name, color: initial.color ?? undefined }}
      replace={(data?.mine ?? []).filter((t) => t.mine)}
      onSave={async (v, id) => {
        try {
          await api.saveTemplate({ ...v, content: initial.content() }, id ?? undefined);
          toast({
            title: 'Template saved',
            description: 'Find it under Templates → Made here.',
            tone: 'success',
          });
        } catch (e) {
          toast({ title: 'Couldn’t save it', description: (e as Error).message, tone: 'danger' });
        }
      }}
    />
  );
}
