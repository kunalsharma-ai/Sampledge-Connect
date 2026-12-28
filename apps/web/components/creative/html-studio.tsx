'use client';
import * as React from 'react';
import {
  ArrowLeft,
  Code,
  Download,
  ImageUp,
  Laptop,
  Save,
  Send,
  Share2,
  Smartphone,
  Star,
  Upload,
} from 'lucide-react';
import {
  GREETING_CATEGORIES,
  HTML_CARD_MAX,
  HTML_SHAPES,
  HtmlCardSchema,
  greetingAllowed,
  htmlCardEmail,
  toggleCreativeFavourite,
  upcomingOccasions,
  type CreativeHtmlItem,
  type CreativePrefs,
  type GreetingPolicy,
  type HtmlCard,
  type HtmlShape,
} from '@sampledge/contracts';
import type * as Html from '@sampledge/contracts/html-studio';
import { Button, Input, Textarea, cn, useToast } from '@sampledge/ui';
import { cardPicture } from '@/lib/cards';
import { prepareStickerImage, useLibraryVersion, type useCreativeItems } from '@/lib/creative';
import { useCardActions } from './card-actions';
import { BrandField } from './brand-field';
import { HtmlFrame, htmlSite } from './html-card';

type HtmlLib = typeof Html;
let loaded: HtmlLib | null = null;
/** The templates and the HTML cleaner, fetched the first time the tab opens. */
export function useHtmlLib(): HtmlLib | null {
  const [lib, setLib] = React.useState(loaded);
  React.useEffect(() => {
    if (lib) return;
    let on = true;
    import('@sampledge/contracts/html-studio').then(
      (m) => {
        loaded = m;
        if (on) setLib(m);
      },
      () => undefined,
    );
    return () => {
      on = false;
    };
  }, [lib]);
  return lib;
}

interface Draft {
  card: HtmlCard;
  mine: CreativeHtmlItem | null;
  /** The library card it came from, for Recently used. */
  ref: string | null;
  removed: string[];
}
const PAGE = 24;
const select =
  'h-10 min-w-0 rounded-lg border border-border bg-surface px-2.5 text-label text-text outline-none focus:border-accent';

/**
 * HTML Greeting Studio (docs/creative-studio.md → HTML cards): ready-made HTML cards, your own
 * uploaded or written HTML, and changing either without touching the code.
 */
export function HtmlStudio({
  query,
  policy,
  names,
  prefs,
  update,
  items,
  offline,
  start,
  onSaved,
  onSend,
}: {
  query: string;
  policy: GreetingPolicy;
  names: { to?: string; from?: string };
  prefs: CreativePrefs;
  update: (fn: (p: CreativePrefs) => CreativePrefs) => void;
  items: ReturnType<typeof useCreativeItems>;
  offline: boolean;
  /** A saved card to open with. */
  start: CreativeHtmlItem | null;
  onSaved: () => void;
  onSend: (card: HtmlCard, ref: string | null) => Promise<boolean>;
}) {
  const lib = useHtmlLib();
  const { toast } = useToast();
  const [draft, setDraft] = React.useState<Draft | null>(
    start
      ? {
          card: {
            ...start.data,
            to: names.to ?? '',
            from: start.data.from || (names.from ?? ''),
          },
          mine: start,
          ref: start.id ? `c:${start.id}` : null,
          removed: [],
        }
      : null,
  );
  const [view, setView] = React.useState('soon');
  const [occasion, setOccasion] = React.useState('');
  const [layout, setLayout] = React.useState('');
  const [shown, setShown] = React.useState(PAGE);
  const [busy, setBusy] = React.useState(false);
  const file = React.useRef<HTMLInputElement>(null);
  const scroller = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    setShown(PAGE);
    scroller.current?.scrollTo({ top: 0 });
  }, [view, occasion, layout, query]);

  const added = useLibraryVersion();
  const offered = React.useMemo(
    () => lib?.HTML_TEMPLATES.filter((t) => greetingAllowed(policy, t.occasion.id)) ?? [],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new list with every `added`
    [lib, policy, added],
  );
  const occasions = React.useMemo(() => [...new Set(offered.map((t) => t.occasion))], [offered]);
  const soon = React.useMemo(() => upcomingOccasions(occasions).map((o) => o.id), [occasions]);
  const list = React.useMemo(() => {
    if (!lib) return [];
    let l = offered;
    if (query) l = lib.searchHtmlTemplates(l, query);
    else if (view === 'favourites') l = l.filter((t) => prefs.favourites.includes(`h:${t.id}`));
    else if (view === 'soon')
      l = l
        .filter((t) => soon.includes(t.occasion.id))
        .sort((a, b) => soon.indexOf(a.occasion.id) - soon.indexOf(b.occasion.id));
    else if (view !== 'all') l = l.filter((t) => t.occasion.category === view);
    if (occasion && !query) l = l.filter((t) => t.occasion.id === occasion);
    if (layout === 'email') l = l.filter((t) => t.email);
    else if (layout) l = l.filter((t) => t.layout === layout);
    return l;
  }, [lib, offered, query, view, occasion, layout, soon, prefs.favourites]);

  if (!lib)
    return (
      <p className="flex-1 py-14 text-center text-label text-text-muted" role="status">
        Loading the HTML studio…
      </p>
    );

  const open = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    try {
      if (files.reduce((n, f) => n + f.size, 0) > lib.HTML_UPLOAD_MAX_BYTES)
        throw new Error('These files are more than 20 MB together.');
      const r = await lib.importHtml(
        await Promise.all(
          files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })),
        ),
        async (p) => {
          const picture = new File([p.bytes as BlobPart], p.name, { type: p.type });
          return items.upload(await prepareStickerImage(picture, false, 1280), 'picture.webp');
        },
      );
      if (!r.html) throw new Error('There is nothing to show in this file.');
      if (r.html.length > HTML_CARD_MAX)
        throw new Error('This page is too long for a card. Keep it under 60,000 characters.');
      setDraft({
        card: {
          title: r.title || files[0]!.name.replace(/\.\w+$/, '').slice(0, 80) || 'My HTML card',
          html: r.html,
          shape: 'card',
          to: names.to ?? '',
          from: names.from ?? '',
        },
        mine: null,
        ref: null,
        removed: r.removed,
      });
    } catch (e) {
      toast({ title: 'Can’t use that file', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  if (draft)
    return (
      <HtmlEditor
        lib={lib}
        draft={draft}
        offline={offline}
        upload={items.upload}
        onChange={(card) => setDraft((d) => d && { ...d, card })}
        onBack={() => setDraft(null)}
        onSave={async (card) => {
          const { mine } = draft;
          try {
            await items.save(
              { kind: 'html', name: card.title.slice(0, 60), data: card },
              mine?.id || undefined,
            );
            toast({ title: 'Saved in My templates', tone: 'success' });
            onSaved();
          } catch (e) {
            toast({ title: 'Not saved', description: (e as Error).message, tone: 'danger' });
          }
        }}
        onSend={(card) => onSend(card, draft.ref)}
      />
    );

  const chip = (on: boolean) =>
    cn(
      'flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-2.5 text-left text-label transition-colors',
      on
        ? 'bg-accent-soft font-semibold text-text ring-1 ring-accent'
        : 'text-text-muted hover:bg-surface-raised hover:text-text',
    );
  return (
    <div
      className="flex min-h-0 flex-1 flex-col md:flex-row"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void open([...e.dataTransfer.files]);
      }}
    >
      <nav
        aria-label="Card categories"
        className="scroll-fade-x flex shrink-0 gap-1 overflow-x-auto border-b border-border p-2 md:w-56 md:flex-col md:overflow-y-auto md:overflow-x-hidden md:border-b-0 md:border-r md:p-3"
      >
        {[
          { id: 'soon', name: 'Coming up' },
          { id: 'favourites', name: 'Favourites' },
          { id: 'all', name: 'All HTML cards' },
          ...GREETING_CATEGORIES.filter((c) => !policy.hiddenCategories.includes(c.id)),
        ].map((c) => (
          <button
            key={c.id}
            type="button"
            data-html-view={c.id}
            aria-pressed={!query && view === c.id}
            onClick={() => {
              setView(c.id);
              setOccasion('');
            }}
            className={chip(!query && view === c.id)}
          >
            {c.name}
          </button>
        ))}
      </nav>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
          <input
            ref={file}
            type="file"
            multiple
            hidden
            data-testid="html-file"
            accept=".html,.htm,.zip,.css,image/png,image/jpeg,image/webp,image/gif"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = '';
              void open(files);
            }}
          />
          <Button
            size="sm"
            onClick={() => file.current?.click()}
            loading={busy}
            disabled={offline}
            title={
              offline ? 'Uploading needs a connection' : 'HTML with its CSS and pictures, or a ZIP'
            }
          >
            <Upload className="size-4" /> Upload HTML
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              setDraft({
                card: {
                  title: 'My HTML card',
                  html: lib.HTML_START,
                  shape: 'card',
                  to: names.to ?? '',
                  from: names.from ?? '',
                },
                mine: null,
                ref: null,
                removed: [],
              })
            }
          >
            <Code className="size-4" /> Write HTML
          </Button>
          <span className="mr-auto" />
          {query ? null : (
            <select
              aria-label="Occasion"
              value={occasion}
              onChange={(e) => setOccasion(e.target.value)}
              className={cn(select, 'max-w-40')}
            >
              <option value="">Every occasion</option>
              {occasions
                .filter((o) =>
                  view === 'soon'
                    ? soon.includes(o.id)
                    : view === 'all' || view === 'favourites' || o.category === view,
                )
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
            </select>
          )}
          <select
            aria-label="Layout"
            value={layout}
            onChange={(e) => setLayout(e.target.value)}
            className={cn(select, 'max-w-40')}
          >
            <option value="">Every layout</option>
            <option value="email">Good for email</option>
            {lib.HTML_LAYOUTS.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto p-4">
          <ul
            aria-label="HTML cards"
            className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-4 max-sm:grid-cols-2 max-sm:gap-3"
          >
            {list.slice(0, shown).map((t) => {
              const fav = prefs.favourites.includes(`h:${t.id}`);
              return (
                <li key={t.id} className="group relative">
                  <button
                    type="button"
                    aria-label={t.name}
                    data-html-card={t.id}
                    onClick={() =>
                      setDraft({
                        card: lib.templateHtml(t, names),
                        mine: null,
                        ref: `h:${t.id}`,
                        removed: [],
                      })
                    }
                    className="block w-full rounded-xl transition hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <TemplateArt lib={lib} template={t} />
                  </button>
                  <p className="mt-1.5 truncate text-label font-semibold text-text">
                    {t.occasion.name}
                  </p>
                  <p className="truncate text-meta text-text-muted">
                    {lib.HTML_LAYOUTS.find((l) => l.id === t.layout)?.name ?? t.name}
                    {t.design ? '' : t.email ? ' · good for email' : ' · moves'}
                  </p>
                  <button
                    type="button"
                    aria-label={
                      fav ? `Remove ${t.name} from favourites` : `Add ${t.name} to favourites`
                    }
                    aria-pressed={fav}
                    onClick={() => update((p) => toggleCreativeFavourite(p, `h:${t.id}`))}
                    className={cn(
                      'absolute right-2 top-2 flex size-8 items-center justify-center rounded-full bg-surface/95 shadow transition focus-visible:opacity-100 pointer-coarse:opacity-100',
                      fav ? 'text-warning' : 'text-text-muted opacity-0 group-hover:opacity-100',
                    )}
                  >
                    <Star className={cn('size-4', fav && 'fill-current')} />
                  </button>
                </li>
              );
            })}
          </ul>
          {list.length > shown ? (
            <div className="flex justify-center py-5">
              <Button variant="secondary" onClick={() => setShown((n) => n + PAGE)}>
                Show more cards
              </Button>
            </div>
          ) : null}
          {!list.length ? (
            <p className="py-14 text-center text-label text-text-muted">
              {query
                ? `No HTML cards match “${query}”.`
                : view === 'favourites'
                  ? 'Tap the star on a card to keep it here.'
                  : 'No cards in this layout here. Choose another one.'}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

const TemplateArt = React.memo(function TemplateArt({
  lib,
  template,
}: {
  lib: HtmlLib;
  template: Html.HtmlTemplate;
}) {
  const card = React.useMemo(
    () => lib.templateHtml(template, { to: 'Asha', from: 'Kabir' }),
    [lib, template],
  );
  return <HtmlFrame card={card} still className="border border-border" />;
});

type Panel = 'words' | 'pictures' | 'colours' | 'code';
const PANELS: { id: Panel; name: string }[] = [
  { id: 'words', name: 'Words' },
  { id: 'pictures', name: 'Pictures' },
  { id: 'colours', name: 'Colours' },
  { id: 'code', name: 'HTML code' },
];

function HtmlEditor({
  lib,
  draft,
  offline,
  upload,
  onChange,
  onBack,
  onSave,
  onSend,
}: {
  lib: HtmlLib;
  draft: Draft;
  offline: boolean;
  upload: (file: Blob, name: string) => Promise<string>;
  onChange: (card: HtmlCard) => void;
  onBack: () => void;
  onSave: (card: HtmlCard) => Promise<void>;
  onSend: (card: HtmlCard) => Promise<boolean>;
}) {
  const { card } = draft;
  const { toast } = useToast();
  const actions = useCardActions();
  const [panel, setPanel] = React.useState<Panel>(card.html === lib.HTML_START ? 'code' : 'words');
  const [wide, setWide] = React.useState(false);
  const [busy, setBusy] = React.useState<'send' | 'save' | number | null>(null);
  // The code as typed; the card holds its clean version.
  const [code, setCode] = React.useState(card.html);
  const [removed, setRemoved] = React.useState<string[]>(draft.removed);
  const picking = React.useRef(0);
  const file = React.useRef<HTMLInputElement>(null);
  const clean = React.useMemo(() => lib.cleanHtml(card.html), [lib, card.html]);
  const shownCard = React.useMemo(() => ({ ...card, html: clean.html }), [card, clean.html]);
  const parts = React.useMemo(() => lib.htmlParts(clean.html), [lib, clean.html]);
  const set = (part: Partial<HtmlCard>) => onChange({ ...card, ...part });
  const setHtml = (html: string) => {
    set({ html });
    setCode(html);
  };
  const checked = HtmlCardSchema.safeParse(shownCard);
  /** What leaves the editor is always the clean version. */
  const run = async (what: 'send' | 'save') => {
    setBusy(what);
    if (what === 'send') await onSend(shownCard);
    else await onSave(shownCard);
    setBusy(null);
  };
  const download = () => {
    const page = htmlCardEmail(shownCard, htmlSite());
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([page], { type: 'text/html' }));
    a.download = `${card.title.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'card'}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };
  const swap = async (f: File) => {
    setBusy(picking.current);
    try {
      const url = await upload(await prepareStickerImage(f, false, 1280), 'picture.webp');
      setHtml(lib.setHtmlImage(clean.html, picking.current, url));
    } catch (e) {
      toast({ title: 'Can’t use that picture', description: (e as Error).message, tone: 'danger' });
    }
    setBusy(null);
  };
  const label = 'flex flex-col gap-1.5 text-meta font-semibold text-text-muted';
  const size = (on: boolean) =>
    cn(
      'flex size-8 items-center justify-center rounded-lg',
      on ? 'bg-accent-soft text-text ring-1 ring-accent' : 'text-text-muted hover:text-text',
    );
  return (
    <div
      className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden"
      data-testid="html-editor"
    >
      <div className="flex shrink-0 flex-col gap-3 border-b border-border bg-surface-raised p-4 md:w-[23rem] md:overflow-y-auto md:border-b-0 md:border-r">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onBack}
            className="mr-auto flex items-center gap-1.5 text-label text-text-muted hover:text-text"
          >
            <ArrowLeft className="size-4" /> Back
          </button>
          <button
            type="button"
            aria-label="As on a phone"
            title="As on a phone"
            aria-pressed={!wide}
            onClick={() => setWide(false)}
            className={size(!wide)}
          >
            <Smartphone className="size-4" />
          </button>
          <button
            type="button"
            aria-label="As on a computer"
            title="As on a computer"
            aria-pressed={wide}
            onClick={() => setWide(true)}
            className={size(wide)}
          >
            <Laptop className="size-4" />
          </button>
        </div>
        <HtmlFrame
          card={shownCard}
          wide={wide}
          className="mx-auto max-w-72 shadow-md md:max-w-none"
        />
        {removed.length || clean.removed.length ? (
          <p className="text-meta text-text-muted" role="status" data-testid="html-removed">
            Left out to keep everyone safe:{' '}
            {[...new Set([...removed, ...clean.removed])].join(', ')}.
          </p>
        ) : null}
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        <div
          role="tablist"
          aria-label="Change the card"
          className="scroll-fade-x flex shrink-0 gap-1 overflow-x-auto border-b border-border px-3 py-2"
        >
          {PANELS.map((x) => (
            <button
              key={x.id}
              type="button"
              role="tab"
              aria-selected={panel === x.id}
              data-html-panel={x.id}
              onClick={() => {
                if (x.id === 'code') setCode(card.html);
                setPanel(x.id);
              }}
              className={cn(
                'h-9 shrink-0 rounded-lg px-3 text-label font-semibold',
                panel === x.id
                  ? 'bg-accent-soft text-text ring-1 ring-accent'
                  : 'text-text-muted hover:text-text',
              )}
            >
              {x.name}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-4 p-4 sm:p-5 md:min-h-0 md:flex-1 md:overflow-y-auto">
          {panel === 'words' ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <label className={label}>
                  To
                  <Input
                    value={card.to}
                    maxLength={60}
                    placeholder="Their name"
                    data-testid="html-to"
                    onChange={(e) => set({ to: e.target.value })}
                  />
                </label>
                <label className={label}>
                  From
                  <Input
                    value={card.from}
                    maxLength={80}
                    placeholder="Your name"
                    onChange={(e) => set({ from: e.target.value })}
                  />
                </label>
                <label className={label}>
                  Card name
                  <Input
                    value={card.title}
                    maxLength={80}
                    data-testid="html-name"
                    onChange={(e) => set({ title: e.target.value })}
                  />
                </label>
                <label className={label}>
                  Shape
                  <select
                    value={card.shape}
                    onChange={(e) => set({ shape: e.target.value as HtmlShape })}
                    className={cn(select, 'font-normal')}
                  >
                    {HTML_SHAPES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {parts.texts.map((t, i) => (
                <label key={i} className={label}>
                  Text {i + 1}
                  <Textarea
                    value={t.replaceAll('\u200b', '')}
                    rows={t.length > 70 ? 3 : 1}
                    data-testid={`html-text-${i}`}
                    onChange={(e) => setHtml(lib.setHtmlText(clean.html, i, e.target.value))}
                  />
                </label>
              ))}
              <p className="text-meta text-text-subtle">
                {'{name}'} becomes the person’s name, {'{from}'} yours.
              </p>
              <BrandField
                value={card.brand}
                onChange={(brand) => set({ brand })}
                upload={upload}
                offline={offline}
              />
            </>
          ) : panel === 'pictures' ? (
            <>
              <input
                ref={file}
                type="file"
                hidden
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void swap(f);
                }}
              />
              {parts.images.length ? (
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-3">
                  {parts.images.map((x, i) => (
                    <li
                      key={i}
                      className="flex flex-col items-center gap-2 rounded-xl border border-border p-3"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={x.src.startsWith('/creative/') ? x.src : cardPicture(x.src)}
                        alt={x.alt || `Picture ${i + 1}`}
                        className="h-20 w-full object-contain"
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={busy === i}
                        disabled={offline || busy !== null}
                        onClick={() => {
                          picking.current = i;
                          file.current?.click();
                        }}
                      >
                        <ImageUp className="size-4" /> Replace
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-8 text-center text-label text-text-muted">
                  This card has no pictures to swap.
                </p>
              )}
              <p className="text-meta text-text-subtle">
                Use a photo, or your company logo. Up to 5 MB.
              </p>
            </>
          ) : panel === 'colours' ? (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-3">
              {parts.colors.map((c, i) => (
                <li key={i}>
                  <label className="flex items-center gap-2.5 rounded-xl border border-border p-2.5 text-label text-text">
                    <input
                      type="color"
                      value={c}
                      aria-label={`Colour ${i + 1}`}
                      onChange={(e) => setHtml(lib.setHtmlColor(clean.html, c, e.target.value))}
                      className="size-9 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                    {c}
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <>
              <textarea
                value={code}
                spellCheck={false}
                aria-label="HTML code"
                data-testid="html-code"
                onChange={(e) => {
                  setCode(e.target.value);
                  setRemoved([]);
                  set({ html: e.target.value });
                }}
                className="min-h-72 flex-1 resize-none rounded-lg border border-border bg-surface-raised p-3 font-mono text-meta leading-relaxed text-text outline-none focus:border-accent"
              />
              <p className="text-meta text-text-subtle">
                HTML and CSS, with animations. Scripts, links and pictures from other sites don’t
                work in cards. {code.length.toLocaleString()} of {HTML_CARD_MAX.toLocaleString()}{' '}
                characters.
              </p>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3">
          <Button
            variant="secondary"
            onClick={download}
            disabled={!checked.success}
            title="A page you can open in a browser or use in an email"
          >
            <Download className="size-4" /> Download
          </Button>
          <Button
            variant="secondary"
            data-testid="html-save"
            loading={busy === 'save'}
            disabled={offline || !checked.success || busy !== null}
            onClick={() => void run('save')}
          >
            <Save className="size-4" /> Save
          </Button>
          <p className="min-w-0 flex-1 text-right text-meta text-danger" role="status">
            {checked.success ? '' : checked.error.issues[0]?.message}
          </p>
          {actions ? (
            <Button
              variant="outline"
              data-testid="html-more"
              disabled={!checked.success || busy !== null}
              onClick={() => checked.success && actions.share({ kind: 'html', card: checked.data })}
            >
              <Share2 className="size-4" /> More ways
            </Button>
          ) : null}
          <Button
            data-testid="html-send"
            loading={busy === 'send'}
            disabled={!checked.success || busy !== null}
            onClick={() => void run('send')}
          >
            <Send className="size-4" /> Send card
          </Button>
        </div>
      </div>
    </div>
  );
}
