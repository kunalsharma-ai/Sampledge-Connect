'use client';
import * as React from 'react';
import {
  ArrowLeft,
  FilePen,
  Pencil,
  Plus,
  Save,
  Send,
  Share2,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import {
  CARD_OPENINGS,
  CARD_STYLES,
  CARD_TUNES,
  CardDesignSchema,
  GREETING_CATEGORIES,
  cardPagesFor,
  greetingAllowed,
  toggleCreativeFavourite,
  upcomingOccasions,
  type CardDesign,
  type CardOpening,
  type CardStyleId,
  type CardTextLayer,
  type CreativeCardItem,
  type CreativeHtmlItem,
  type CreativePrefs,
  type GreetingPolicy,
} from '@sampledge/contracts';
import type { CardTemplate } from '@sampledge/contracts/card-studio';
import { Button, Input, Textarea, cn, useToast } from '@sampledge/ui';
import { useCardStudio, type CardStudioModule } from '@/lib/cards';
import { useLibraryVersion, type useCreativeItems } from '@/lib/creative';
import { BrandField } from './brand-field';
import { CardArt, PlayableCard } from './card';
import { useCardActions } from './card-actions';
import { SentCards, SharedCards } from './shared-cards';
import { HtmlFrame } from './html-card';
import { CardEditor, unfinished } from './card-editor';

export type CardTab = 'cards' | 'cards3d' | 'mine' | 'create';
export const CARD_TABS: readonly string[] = ['cards', 'cards3d', 'mine', 'create'];
type Kept = CreativeCardItem | CreativeHtmlItem;
interface Names {
  to?: string;
  from?: string;
}
/** What is being written: a library card keeps where it came from, so words re-fit its design. */
interface Draft {
  card: CardDesign;
  from: CardTemplate | null;
  mine: CreativeCardItem | null;
}
const PAGE = 60;

const select =
  'h-10 min-w-0 rounded-lg border border-border bg-surface px-2.5 text-label text-text outline-none focus:border-accent';

/** The card tabs of the Creative Studio: the library, 3D cards, your templates, the creator. */
export function CardStudio({
  tab,
  copy,
  query,
  policy,
  names,
  prefs,
  update,
  items,
  offline,
  onTab,
  onHtml,
  onSend,
}: {
  tab: CardTab;
  /** A card to change a copy of; a new `key` each time. */
  copy: { card: CardDesign; key: number } | null;
  query: string;
  policy: GreetingPolicy;
  names: Names;
  prefs: CreativePrefs;
  update: (fn: (p: CreativePrefs) => CreativePrefs) => void;
  items: ReturnType<typeof useCreativeItems>;
  offline: boolean;
  onTab: (t: CardTab) => void;
  /** Opens a saved HTML card in its own studio. */
  onHtml: (x: CreativeHtmlItem) => void;
  onSend: (card: CardDesign, ref: string | null) => Promise<boolean>;
}) {
  const lib = useCardStudio();
  const { toast } = useToast();
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [design, setDesign] = React.useState<{
    card: CardDesign;
    mine: CreativeCardItem | null;
  } | null>(null);
  React.useEffect(() => {
    setDraft(null);
    if (tab !== 'create') setDesign(null);
  }, [tab, query]);

  if (!lib)
    return (
      <p className="flex-1 py-14 text-center text-label text-text-muted" role="status">
        Loading cards…
      </p>
    );
  const save = async (card: CardDesign, mine: CreativeCardItem | null, unready = false) => {
    try {
      await items.save(
        {
          kind: 'card',
          name: card.title.slice(0, 60),
          data: card,
          ...(unready ? { draft: true } : {}),
        },
        mine?.id,
      );
      toast({
        title: unready ? 'Draft saved in My templates' : 'Saved in My templates',
        tone: 'success',
      });
      setDesign(null);
      onTab('mine');
      return true;
    } catch (e) {
      toast({ title: 'Not saved', description: (e as Error).message, tone: 'danger' });
      return false;
    }
  };
  const edit = (card: CardDesign, mine: CreativeCardItem | null) => {
    setDesign({ card, mine });
    onTab('create');
  };
  if (tab === 'create')
    return (
      <CardEditor
        key={design?.mine?.id ?? design?.card.title ?? (copy ? `copy${copy.key}` : 'new')}
        lib={lib}
        start={
          design?.card ??
          copy?.card ??
          unfinished() ?? { ...lib.blankCard(), from: names.from ?? '', to: names.to ?? '' }
        }
        offline={offline}
        upload={items.upload}
        onSave={(card) => save(card, design?.mine ?? null)}
        onSend={(card) => onSend(card, null)}
      />
    );
  if (draft)
    return (
      <CardWriter
        lib={lib}
        draft={draft}
        offline={offline}
        onChange={setDraft}
        onBack={() => setDraft(null)}
        onEdit={() => edit(draft.card, draft.mine)}
        upload={items.upload}
        onSave={() => save(draft.card, draft.mine)}
        onDraft={() => save(draft.card, draft.mine, true)}
        onSend={async () => {
          const ok = await onSend(
            draft.card,
            draft.from ? `t:${draft.from.id}` : draft.mine ? `c:${draft.mine.id}` : null,
          );
          if (ok && draft.mine?.draft) items.remove(draft.mine.id).catch(() => undefined);
          return ok;
        }}
      />
    );
  return (
    <CardLibrary
      lib={lib}
      tab={tab}
      query={query}
      policy={policy}
      prefs={prefs}
      update={update}
      own={(items.items ?? []).filter((x): x is Kept => x.kind !== 'sticker')}
      onHtml={onHtml}
      remove={items.remove}
      onCreate={() => onTab('create')}
      onEdit={edit}
      onPick={(from, mine) =>
        setDraft({
          from,
          mine,
          card: from
            ? lib.templateCard(from, names)
            : mine!.draft
              ? mine!.data
              : { ...mine!.data, to: names.to ?? '', from: mine!.data.from || (names.from ?? '') },
        })
      }
    />
  );
}

type View = 'all' | 'soon' | 'favourites' | (string & {});

function CardLibrary({
  lib,
  tab,
  query,
  policy,
  prefs,
  update,
  own,
  remove,
  onPick,
  onCreate,
  onEdit,
  onHtml,
}: {
  lib: CardStudioModule;
  tab: CardTab;
  query: string;
  policy: GreetingPolicy;
  prefs: CreativePrefs;
  update: (fn: (p: CreativePrefs) => CreativePrefs) => void;
  own: Kept[];
  onHtml: (x: CreativeHtmlItem) => void;
  remove: (id: string) => Promise<void>;
  onPick: (t: CardTemplate | null, mine: CreativeCardItem | null) => void;
  onCreate: () => void;
  onEdit: (card: CardDesign, mine: CreativeCardItem | null) => void;
}) {
  const { toast } = useToast();
  const [view, setView] = React.useState<View>('soon');
  const [occasion, setOccasion] = React.useState('');
  const [style, setStyle] = React.useState<CardStyleId | ''>('');
  const [shown, setShown] = React.useState(PAGE);
  const [asking, setAsking] = React.useState<string | null>(null);
  const scroller = React.useRef<HTMLDivElement>(null);
  const added = useLibraryVersion();
  const offered = React.useMemo(
    () => lib.CARD_TEMPLATES.filter((t) => greetingAllowed(policy, t.occasion.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new list with every `added`
    [lib, policy, added],
  );
  const occasions = React.useMemo(() => [...new Set(offered.map((t) => t.occasion))], [offered]);
  const soon = React.useMemo(() => upcomingOccasions(occasions).map((o) => o.id), [occasions]);
  const list = React.useMemo(() => {
    let l = offered.filter((t) => tab !== 'cards3d' || t.animated);
    if (query) l = lib.searchCardTemplates(l, query);
    else if (view === 'favourites') l = l.filter((t) => prefs.favourites.includes(`t:${t.id}`));
    else if (view === 'soon')
      l = l
        .filter((t) => soon.includes(t.occasion.id))
        .sort((a, b) => soon.indexOf(a.occasion.id) - soon.indexOf(b.occasion.id));
    else if (view !== 'all') l = l.filter((t) => t.occasion.category === view);
    if (occasion && !query) l = l.filter((t) => t.occasion.id === occasion);
    if (style) l = l.filter((t) => t.style === style);
    return l;
  }, [lib, offered, tab, query, view, occasion, style, soon, prefs.favourites]);
  React.useEffect(() => {
    setShown(PAGE);
    scroller.current?.scrollTo({ top: 0 });
  }, [tab, query, view, occasion, style]);

  const [shelf, setShelf] = React.useState<'saved' | 'drafts' | 'sent' | 'shared'>('saved');
  const drafts = own.filter((x) => x.draft).length;
  const mine = own
    .filter((x) => !!x.draft === (shelf === 'drafts'))
    .filter((x) => !query || x.name.toLowerCase().includes(query.toLowerCase()));
  const chip = (on: boolean) =>
    cn(
      'flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-2.5 text-left text-label transition-colors',
      on
        ? 'bg-accent-soft font-semibold text-text ring-1 ring-accent'
        : 'text-text-muted hover:bg-surface-raised hover:text-text',
    );
  const nav: { id: View; name: string }[] = [
    { id: 'soon', name: 'Coming up' },
    { id: 'favourites', name: 'Favourites' },
    { id: 'all', name: 'All cards' },
    ...GREETING_CATEGORIES.filter((c) => !policy.hiddenCategories.includes(c.id)),
  ];
  const round =
    'flex size-8 items-center justify-center rounded-full bg-surface/95 text-text-muted shadow transition hover:text-text focus-visible:opacity-100 pointer-coarse:opacity-100';

  if (tab === 'mine')
    return (
      <div className="min-h-0 flex-1 overflow-y-auto p-4" data-testid="my-templates">
        <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="My templates">
          {(
            [
              ['saved', 'Saved'],
              ['drafts', drafts ? `Drafts (${drafts})` : 'Drafts'],
              ['sent', 'Sent'],
              ['shared', 'Shared'],
            ] as const
          ).map(([id, name]) => (
            <Chip key={id} on={shelf === id} onClick={() => setShelf(id)}>
              {name}
            </Chip>
          ))}
        </div>
        {shelf === 'sent' ? <SentCards /> : null}
        {shelf === 'shared' ? <SharedCards /> : null}
        <ul
          hidden={shelf === 'sent' || shelf === 'shared'}
          className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-4"
        >
          <li>
            <button
              type="button"
              onClick={onCreate}
              className="flex aspect-[3/4] w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border text-label font-semibold text-text-muted hover:border-accent hover:text-text"
            >
              <Plus className="size-6" /> New card
            </button>
          </li>
          {mine.map((x) => (
            <li key={x.id} className="group relative">
              <button
                type="button"
                aria-label={`Use ${x.name}`}
                onClick={() => (x.kind === 'html' ? onHtml(x) : onPick(null, x))}
                className="block w-full rounded-xl focus-visible:outline-2 focus-visible:outline-accent"
              >
                {x.kind === 'html' ? (
                  <HtmlFrame
                    card={{ ...x.data, shape: 'card' }}
                    still
                    className="border border-border"
                  />
                ) : (
                  <CardArt card={x.data} mode="still" />
                )}
              </button>
              <p className="mt-1.5 truncate text-label font-semibold text-text">{x.name}</p>
              {x.kind === 'html' ? <p className="text-meta text-text-muted">HTML card</p> : null}
              <div className="absolute right-2 top-2 flex flex-col gap-1.5">
                <button
                  type="button"
                  aria-label={`Edit ${x.name}`}
                  title="Edit the design"
                  onClick={() => (x.kind === 'html' ? onHtml(x) : onEdit(x.data, x))}
                  className={cn(round, 'opacity-0 group-hover:opacity-100')}
                >
                  <Pencil className="size-4" />
                </button>
                {x.kind === 'card' ? (
                  <button
                    type="button"
                    aria-label={`Duplicate ${x.name}`}
                    title="Duplicate"
                    onClick={() =>
                      onEdit({ ...x.data, title: `${x.data.title} copy`.slice(0, 80) }, null)
                    }
                    className={cn(round, 'opacity-0 group-hover:opacity-100')}
                  >
                    <Plus className="size-4" />
                  </button>
                ) : null}
                <button
                  type="button"
                  aria-label={`Delete ${x.name}`}
                  title="Delete"
                  onClick={() => setAsking(x.id)}
                  className={cn(round, 'opacity-0 hover:text-danger group-hover:opacity-100')}
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
              {asking === x.id ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-xl bg-surface/95 p-3 text-center">
                  <p className="text-label text-text">Delete this template?</p>
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="secondary" onClick={() => setAsking(null)}>
                      Keep
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        setAsking(null);
                        remove(x.id).catch((e: Error) =>
                          toast({ title: 'Not deleted', description: e.message, tone: 'danger' }),
                        );
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
        {!mine.length && (shelf === 'saved' || shelf === 'drafts') ? (
          <p className="py-8 text-center text-label text-text-muted">
            {query
              ? `None of your templates match “${query}”.`
              : shelf === 'drafts'
                ? 'Cards you started and kept for later. A draft goes away once you send it.'
                : 'Cards you design or save are kept here, on all your devices.'}
          </p>
        ) : null}
      </div>
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <nav
        aria-label="Card categories"
        className="scroll-fade-x flex shrink-0 gap-1 overflow-x-auto border-b border-border p-2 md:w-56 md:flex-col md:overflow-y-auto md:overflow-x-hidden md:border-b-0 md:border-r md:p-3"
      >
        {nav.map((c) => (
          <button
            key={c.id}
            type="button"
            data-card-view={c.id}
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
          <p className="mr-auto text-label font-semibold text-text" aria-live="polite">
            {list.length} card{list.length === 1 ? '' : 's'}
          </p>
          {query ? null : (
            <select
              aria-label="Occasion"
              value={occasion}
              onChange={(e) => setOccasion(e.target.value)}
              className={cn(select, 'max-w-44')}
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
            aria-label="Style"
            data-testid="card-style"
            value={style}
            onChange={(e) => setStyle(e.target.value as CardStyleId | '')}
            className={cn(select, 'max-w-44')}
          >
            <option value="">Every style</option>
            {CARD_STYLES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto p-4">
          <ul
            aria-label="Cards"
            data-testid="card-grid"
            className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-4 max-sm:grid-cols-2 max-sm:gap-3"
          >
            {list.slice(0, shown).map((t) => (
              <CardTile
                key={t.id}
                lib={lib}
                template={t}
                fav={prefs.favourites.includes(`t:${t.id}`)}
                onFav={() => update((p) => toggleCreativeFavourite(p, `t:${t.id}`))}
                onPick={() => onPick(t, null)}
              />
            ))}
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
                ? `No cards match “${query}”. Try an occasion like Diwali, birthday or thank you.`
                : view === 'favourites'
                  ? 'Tap the star on a card to keep it here.'
                  : 'No cards in this style here. Choose another style.'}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

const CardTile = React.memo(function CardTile({
  lib,
  template,
  fav,
  onFav,
  onPick,
}: {
  lib: CardStudioModule;
  template: CardTemplate;
  fav: boolean;
  onFav: () => void;
  onPick: () => void;
}) {
  const card = React.useMemo(() => lib.templateCard(template), [lib, template]);
  const opening = CARD_OPENINGS.find((o) => o.id === template.opening)!;
  return (
    <li className="group relative">
      <button
        type="button"
        aria-label={template.name}
        data-card={template.id}
        onClick={onPick}
        className="relative block w-full rounded-xl transition hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-accent"
      >
        <CardArt card={card} mode="still" />
        {template.animated ? (
          <span className="absolute bottom-2 left-2 flex h-6 items-center gap-1 rounded-full bg-surface/95 px-2 text-meta font-semibold text-text shadow">
            <Sparkles className="size-3" /> {opening.name}
          </span>
        ) : null}
      </button>
      <p className="mt-1.5 truncate text-label font-semibold text-text">{template.occasion.name}</p>
      <p className="truncate text-meta text-text-muted">
        {template.design ? template.name : CARD_STYLES.find((s) => s.id === template.style)!.name}
      </p>
      <button
        type="button"
        aria-label={
          fav ? `Remove ${template.name} from favourites` : `Add ${template.name} to favourites`
        }
        aria-pressed={fav}
        onClick={onFav}
        className={cn(
          'absolute right-2 top-2 flex size-8 items-center justify-center rounded-full bg-surface/95 shadow transition focus-visible:opacity-100 pointer-coarse:opacity-100',
          fav ? 'text-warning' : 'text-text-muted opacity-0 group-hover:opacity-100',
        )}
      >
        <Star className={cn('size-4', fav && 'fill-current')} />
      </button>
    </li>
  );
});

/** Fill in the names and words, choose how it opens and its music, then send. */
function CardWriter({
  lib,
  draft,
  offline,
  onChange,
  onBack,
  onEdit,
  onSave,
  onDraft,
  onSend,
  upload,
}: {
  lib: CardStudioModule;
  upload: (file: Blob, name: string) => Promise<string>;
  onDraft: () => Promise<boolean>;
  draft: Draft;
  offline: boolean;
  onChange: (d: Draft) => void;
  onBack: () => void;
  onEdit: () => void;
  onSave: () => Promise<boolean>;
  onSend: () => Promise<boolean>;
}) {
  const { card, from } = draft;
  const actions = useCardActions();
  const [busy, setBusy] = React.useState<'send' | 'save' | 'draft' | null>(null);
  // As typed: the card itself trims it, and falls back to the usual headline when empty.
  const [headline, setHeadline] = React.useState(card.title);
  const occasion = from && !from.design ? from.occasion : null;
  const texts = card.pages
    .flatMap((p) => p.layers)
    .filter((l): l is CardTextLayer => l.k === 'text');
  const msg = texts.find((l) => l.id === 'msg')?.text ?? '';
  const set = (part: Partial<CardDesign>) => onChange({ ...draft, card: { ...card, ...part } });
  /** Library cards are laid out again, so longer words still fit. */
  const words = (part: { title?: string; msg?: string }, style = from!.style) =>
    onChange({
      ...draft,
      from: lib.cardTemplate(`${occasion!.id}.${style}`) ?? from,
      card: {
        ...lib.buildCard(occasion!.id, style, {
          title: part.title ?? card.title,
          msg: part.msg ?? msg,
          to: card.to,
          from: card.from,
        }),
        ...(style === from!.style ? { opening: card.opening, tune: card.tune } : {}),
        ...(card.brand ? { brand: card.brand } : {}),
      },
    });
  const open = (opening: CardOpening) => set(lib.withPages(card, opening, cardPagesFor(opening)));
  const ready = CardDesignSchema.safeParse(card).success;
  const run = async (what: 'send' | 'save' | 'draft', fn: () => Promise<boolean>) => {
    setBusy(what);
    await fn();
    setBusy(null);
  };
  const label = 'flex flex-col gap-1.5 text-meta font-semibold text-text-muted';
  return (
    <div
      className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden"
      data-testid="card-writer"
    >
      <div className="flex shrink-0 flex-col border-b border-border bg-surface-raised p-4 md:w-[23rem] md:overflow-y-auto md:border-b-0 md:border-r">
        <button
          type="button"
          onClick={onBack}
          className="mb-3 flex items-center gap-1.5 self-start text-label text-text-muted hover:text-text"
        >
          <ArrowLeft className="size-4" /> Back to cards
        </button>
        <PlayableCard card={card} className="mx-auto w-full max-w-72 md:max-w-none" />
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex flex-col gap-4 p-4 sm:p-5 md:min-h-0 md:flex-1 md:overflow-y-auto">
          <div className="grid grid-cols-2 gap-3">
            <label className={label}>
              To
              <Input
                value={card.to}
                maxLength={60}
                placeholder="Their name"
                data-testid="card-to"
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
          </div>
          {occasion ? (
            <>
              <label className={label}>
                Headline
                <Input
                  value={headline}
                  maxLength={80}
                  data-testid="card-title"
                  onChange={(e) => {
                    setHeadline(e.target.value);
                    words({ title: e.target.value });
                  }}
                />
              </label>
              <div className="flex flex-wrap gap-1.5">
                {occasion.titles.map((t) => (
                  <Chip
                    key={t}
                    on={card.title === t}
                    onClick={() => {
                      setHeadline(t);
                      words({ title: t });
                    }}
                  >
                    {t}
                  </Chip>
                ))}
              </div>
              <label className={label}>
                Message
                <Textarea
                  value={msg}
                  rows={4}
                  maxLength={400}
                  data-testid="card-message"
                  onChange={(e) => words({ msg: e.target.value })}
                />
              </label>
              <div className="flex flex-wrap gap-1.5">
                {occasion.messages.map((m) => (
                  <Chip key={m.tone} on={msg === m.text} onClick={() => words({ msg: m.text })}>
                    {
                      { warm: 'Warm', formal: 'Formal', playful: 'Playful', poetic: 'Poetic' }[
                        m.tone
                      ]
                    }
                  </Chip>
                ))}
              </div>
              <fieldset>
                <legend className="mb-1.5 text-meta font-semibold text-text-muted">Style</legend>
                <div className="flex flex-wrap gap-1.5">
                  {CARD_STYLES.filter((s) => lib.cardTemplate(`${occasion.id}.${s.id}`)).map(
                    (s) => (
                      <Chip key={s.id} on={from!.style === s.id} onClick={() => words({}, s.id)}>
                        {s.name}
                      </Chip>
                    ),
                  )}
                </div>
              </fieldset>
            </>
          ) : (
            texts.map((l, i) => (
              <label key={l.id} className={label}>
                Text {i + 1}
                <Textarea
                  value={l.text}
                  rows={l.text.length > 60 ? 3 : 1}
                  maxLength={600}
                  onChange={(e) =>
                    set({
                      pages: card.pages.map((p) => ({
                        ...p,
                        layers: p.layers.map((x) =>
                          x.id === l.id && x.k === 'text' ? { ...x, text: e.target.value } : x,
                        ),
                      })),
                    })
                  }
                />
              </label>
            ))
          )}
          <div className="grid grid-cols-2 gap-3">
            <label className={label}>
              How it opens
              <select
                className={select}
                value={card.opening}
                data-testid="card-opening"
                onChange={(e) => open(e.target.value as CardOpening)}
              >
                {CARD_OPENINGS.filter((o) => !occasion || o.pages === card.pages.length).map(
                  (o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ),
                )}
              </select>
            </label>
            <label className={label}>
              Music
              <select
                className={select}
                value={card.tune}
                onChange={(e) => set({ tune: e.target.value as CardDesign['tune'] })}
              >
                {CARD_TUNES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <BrandField
            value={card.brand}
            onChange={(brand) => set({ brand })}
            upload={upload}
            offline={offline}
          />
        </div>
        <div className="sticky bottom-0 flex flex-wrap gap-2 border-t border-border bg-surface p-3 sm:px-5">
          <Button variant="outline" onClick={onEdit} disabled={!ready} data-testid="card-design">
            <Pencil /> Design
          </Button>
          <Button
            variant="secondary"
            loading={busy === 'draft'}
            disabled={!!busy || offline || !ready}
            onClick={() => void run('draft', onDraft)}
            data-testid="card-draft"
          >
            <FilePen /> Draft
          </Button>
          <Button
            variant="secondary"
            loading={busy === 'save'}
            disabled={!!busy || offline || !ready}
            onClick={() => void run('save', onSave)}
          >
            <Save /> Save
          </Button>
          {actions ? (
            <Button
              variant="outline"
              className="ml-auto"
              disabled={!!busy || !ready}
              onClick={() => actions.share({ kind: 'card', card: CardDesignSchema.parse(card) })}
              data-testid="card-more"
            >
              <Share2 /> More ways
            </Button>
          ) : null}
          <Button
            className={actions ? undefined : 'ml-auto'}
            loading={busy === 'send'}
            disabled={!!busy || !ready}
            onClick={() => void run('send', onSend)}
            data-testid="card-send"
          >
            <Send /> {offline ? 'Send when online' : 'Send card'}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function Chip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'h-8 rounded-full border px-3 text-meta font-semibold transition-colors',
        on
          ? 'border-accent bg-accent text-accent-fg'
          : 'border-border bg-surface-raised text-text-muted hover:text-text',
      )}
    >
      {children}
    </button>
  );
}
