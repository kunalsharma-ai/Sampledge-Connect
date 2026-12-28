'use client';
import * as React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  ImagePlus,
  Pencil,
  Play,
  Redo2,
  RotateCw,
  Save,
  Send,
  Share2,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  CARD_AMBIENTS,
  CARD_DECORS,
  CARD_ENTRANCES,
  CARD_FRAMES,
  CARD_H,
  CARD_LAYERS_MAX,
  CARD_OBJECTS,
  CARD_OPENINGS,
  CARD_PATTERNS,
  CARD_SHAPES,
  CARD_TEXT_EFFECTS,
  CARD_TEXT_MAX,
  CARD_TUNES,
  CARD_W,
  CREATIVE_IMAGE_TYPES,
  CardDesignSchema,
  EMOJI_EFFECTS,
  STUDIO_FONTS,
  STUDIO_FONT_CATEGORIES,
  STUDIO_FONT_CATEGORY_LABELS,
  cardPagesFor,
  type CardDesign,
  type CardLayer,
  type CardPage,
} from '@sampledge/contracts';
import { Button, Input, Switch, Textarea, cn, useToast } from '@sampledge/ui';
import type { CardStudioModule } from '@/lib/cards';
import { prepareStickerImage, useEmojiLibrary } from '@/lib/creative';
import { useCardActions } from './card-actions';
import { BrandField } from './brand-field';
import { CardArt, PlayableCard } from './card';
import { Chip } from './card-gallery';
import { EmojiArt } from './emoji-art';

type Panel = 'text' | 'emoji' | 'photo' | 'shapes' | '3d' | 'paper' | 'effects';
const PANELS: { id: Panel; name: string }[] = [
  { id: 'text', name: 'Text' },
  { id: 'emoji', name: 'Emoji' },
  { id: 'photo', name: 'Photo or logo' },
  { id: 'shapes', name: 'Decorations' },
  { id: '3d', name: '3D' },
  { id: 'paper', name: 'Background' },
  { id: 'effects', name: 'Effects and music' },
];
const SWATCHES = [
  '#ffffff',
  '#1f2937',
  '#c2185b',
  '#ff5a3c',
  '#ff9800',
  '#ffd166',
  '#2e9e4f',
  '#0ea5a4',
  '#2f80ed',
  '#6d28d9',
  '#d9b25f',
  '#fff3d6',
];
const DRAG = 'application/x-sampconnect-layer';
const label = 'flex flex-col gap-1.5 text-meta font-semibold text-text-muted';
const field =
  'h-9 min-w-0 rounded-md border border-border bg-surface px-2 text-label font-normal text-text outline-none focus:border-accent';
const HANDLE =
  'absolute size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent bg-white shadow touch-none before:absolute before:-inset-2.5';

/** A layer still to be placed; `y` and `x` come from where it is dropped. */
type NewLayer = Omit<Extract<CardLayer, { k: 'text' }>, 'id' | 'x' | 'y'> | Record<string, unknown>;
const TEXTS: { name: string; css: string; layer: NewLayer }[] = [
  ['Headline', 'playfair-display', 700, 40, 'none', 300],
  ['Bold headline', 'poppins', 900, 38, 'block', 310],
  ['Gold headline', 'cinzel', 700, 34, 'gold', 310],
  ['Script', 'great-vibes', 400, 48, 'none', 300],
  ['Neon', 'righteous', 400, 38, 'neon', 300],
  ['Message', 'dm-sans', 400, 16, 'none', 270],
  ['Signature', 'dancing-script', 700, 26, 'none', 220],
].map(([name, font, weight, size, fx, w]) => ({
  name: name as string,
  css: font as string,
  layer: {
    k: 'text',
    text:
      name === 'Signature'
        ? 'With love,\n{from}'
        : name === 'Message'
          ? 'Write your message here.'
          : 'Your headline',
    font,
    weight,
    size,
    fx,
    w,
    line: name === 'Message' ? 1.45 : 1.15,
  },
}));

/** The card being made, kept while the page is open so closing the studio loses nothing. */
let kept: CardDesign | null = null;
export const unfinished = (): CardDesign | null => kept;

/**
 * The card creator: drag things onto the card, move them with a finger or mouse, size and turn
 * them with the handles. Every change can be undone. The card is drawn by the same code that
 * shows it in chats, so what you see is what they get.
 */
export function CardEditor({
  lib,
  start,
  offline,
  upload,
  onSave,
  onSend,
}: {
  lib: CardStudioModule;
  start: CardDesign;
  offline: boolean;
  upload: (file: Blob, name: string) => Promise<string>;
  /** Both answer whether it worked; an unfinished card is kept until then. */
  onSave: (card: CardDesign) => Promise<boolean>;
  onSend: (card: CardDesign) => Promise<boolean>;
}) {
  const { toast } = useToast();
  const [past, setPast] = React.useState<{ list: CardDesign[]; at: number }>({
    list: [start],
    at: 0,
  });
  const card = past.list[past.at]!;
  const [pageNo, setPage] = React.useState(0);
  const [picked, setPicked] = React.useState<string | null>(null);
  const [panel, setPanel] = React.useState<Panel>('text');
  const [preview, setPreview] = React.useState(false);
  const [busy, setBusy] = React.useState<'save' | 'send' | 'photo' | null>(null);
  const actions = useCardActions();
  const lastKind = React.useRef('');
  const n = Math.min(pageNo, card.pages.length - 1);
  const page = card.pages[n]!;
  const layer = page.layers.find((l) => l.id === picked) ?? null;

  /** `kind` joins quick changes of one sort (typing, a colour slider) into one undo step. */
  const change = React.useCallback((fn: (c: CardDesign) => CardDesign, kind = '') => {
    setPast((p) => {
      const now = p.list[p.at]!;
      const next = fn(now);
      if (next === now) return p;
      const join = kind && kind === lastKind.current && p.at > 0;
      lastKind.current = kind;
      const list = [...p.list.slice(0, join ? p.at : p.at + 1), next].slice(-60);
      return { list, at: list.length - 1 };
    });
  }, []);
  React.useEffect(() => {
    if (past.at) kept = card;
  }, [past.at, card]);
  const step = (by: number) => {
    lastKind.current = '';
    setPast((p) => ({ ...p, at: Math.max(0, Math.min(p.list.length - 1, p.at + by)) }));
  };
  const setPageOf = (fn: (p: CardPage) => CardPage, kind = '') =>
    change((c) => ({ ...c, pages: c.pages.map((p, i) => (i === n ? fn(p) : p)) }), kind);
  const setLayer = (id: string, part: Partial<CardLayer>, kind = '') =>
    setPageOf(
      (p) => ({
        ...p,
        layers: p.layers.map((l) => (l.id === id ? ({ ...l, ...part } as CardLayer) : l)),
      }),
      kind && `${id}.${kind}`,
    );
  const add = (raw: Record<string, unknown>, { x, y } = lib.freeSpot(page)) => {
    if (page.layers.length >= CARD_LAYERS_MAX) {
      toast({ title: `Up to ${CARD_LAYERS_MAX} things on a page`, tone: 'info' });
      return;
    }
    const dark = lib.isDarkColor(page.colors[0]!);
    const id = `n${Date.now().toString(36)}${Math.floor(Math.random() * 36).toString(36)}`.slice(
      -12,
    );
    const made = CardDesignSchema.safeParse({
      ...card,
      pages: [
        {
          ...page,
          layers: [
            {
              id,
              x: Math.round(x),
              y: Math.round(y),
              ...(raw.k === 'text' ? { color: dark ? '#ffffff' : '#2b2140' } : {}),
              ...raw,
            },
          ],
        },
      ],
      opening: 'none',
    });
    if (!made.success) return;
    setPageOf((p) => ({ ...p, layers: [...p.layers, made.data.pages[0]!.layers[0]!] }));
    setPicked(id);
  };
  const remove = (id: string) => {
    setPageOf((p) => ({ ...p, layers: p.layers.filter((l) => l.id !== id) }));
    setPicked(null);
  };
  const duplicate = (l: CardLayer) => add({ ...l, id: undefined }, { x: l.x + 14, y: l.y + 14 });
  const order = (id: string, by: number) =>
    setPageOf((p) => {
      const i = p.layers.findIndex((l) => l.id === id);
      const j = i + by;
      if (j < 0 || j >= p.layers.length) return p;
      const layers = [...p.layers];
      [layers[i], layers[j]] = [layers[j]!, layers[i]!];
      return { ...p, layers };
    });

  const addPhoto = async (file: File, use: 'layer' | 'back', x?: number, y?: number) => {
    setBusy('photo');
    try {
      const ready = await prepareStickerImage(file, false, use === 'back' ? 1280 : 900);
      const size = await createImageBitmap(ready);
      const ratio = Math.min(4, Math.max(0.2, size.height / size.width));
      size.close();
      const img = await upload(ready, file.name || 'photo.webp');
      if (use === 'back') setPageOf((p) => ({ ...p, img }));
      else
        add(
          { k: 'pic', img, ratio, w: ratio > 1.3 ? 150 : 190 },
          x === undefined ? undefined : { x, y: y! },
        );
    } catch (e) {
      toast({ title: 'Can’t use that picture', description: (e as Error).message, tone: 'danger' });
    }
    setBusy(null);
  };
  const finish = async (what: 'save' | 'send') => {
    const ok = CardDesignSchema.safeParse(card);
    if (!ok.success) {
      toast({
        title: 'Something on the card isn’t right',
        description: ok.error.issues[0]?.message,
        tone: 'danger',
      });
      return;
    }
    setBusy(what);
    if (await (what === 'save' ? onSave : onSend)(ok.data)) kept = null;
    setBusy(null);
  };

  const keys = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input,textarea,select')) return;
    const cmd = e.ctrlKey || e.metaKey;
    if (cmd && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      step(e.shiftKey ? 1 : -1);
    } else if (layer && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault();
      remove(layer.id);
    } else if (layer && cmd && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      duplicate(layer);
    } else if (layer && e.key.startsWith('Arrow')) {
      e.preventDefault();
      const d = e.shiftKey ? 10 : 2;
      const dx = e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0;
      const dy = e.key === 'ArrowUp' ? -d : e.key === 'ArrowDown' ? d : 0;
      setLayer(layer.id, { x: layer.x + dx, y: layer.y + dy }, 'nudge');
    }
  };
  const tool =
    'flex size-9 items-center justify-center rounded-md text-text-muted hover:bg-surface hover:text-text disabled:opacity-40';

  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden"
      data-testid="card-editor"
      onKeyDown={keys}
    >
      <div className="flex shrink-0 flex-col items-center gap-2 border-b border-border bg-surface-raised p-3 md:w-[25rem] md:justify-between md:overflow-y-auto md:border-b-0 md:border-r">
        <div className="flex w-full max-w-[22rem] items-center gap-1">
          <button
            type="button"
            className={tool}
            aria-label="Undo"
            title="Undo"
            disabled={!past.at}
            onClick={() => step(-1)}
          >
            <Undo2 className="size-4" />
          </button>
          <button
            type="button"
            className={tool}
            aria-label="Redo"
            title="Redo"
            disabled={past.at >= past.list.length - 1}
            onClick={() => step(1)}
          >
            <Redo2 className="size-4" />
          </button>
          {card.pages.length > 1 && !preview ? (
            <div role="tablist" aria-label="Page" className="mx-auto flex gap-1">
              {['Front', 'Inside'].map((x, i) => (
                <button
                  key={x}
                  type="button"
                  role="tab"
                  aria-selected={n === i}
                  onClick={() => {
                    setPage(i);
                    setPicked(null);
                  }}
                  className={cn(
                    'h-8 rounded-full px-3 text-meta font-semibold',
                    n === i ? 'bg-accent text-accent-fg' : 'text-text-muted hover:text-text',
                  )}
                >
                  {x}
                </button>
              ))}
            </div>
          ) : (
            <span className="mx-auto" />
          )}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setPreview((p) => !p)}
            data-testid="editor-preview"
          >
            {preview ? <Pencil /> : <Play />} {preview ? 'Edit' : 'Preview'}
          </Button>
        </div>
        {preview ? (
          <PlayableCard card={card} className="w-full max-w-[21.5rem]" />
        ) : (
          <Canvas
            card={card}
            pageNo={n}
            picked={picked}
            onPick={setPicked}
            onChange={(id, part) => setLayer(id, part)}
            onDropLayer={(l, x, y) => add(l, { x, y })}
            onDropFile={(f, x, y) => void addPhoto(f, 'layer', x, y)}
          />
        )}
        <div className="flex w-full max-w-[22rem] gap-2">
          <Button
            variant="secondary"
            className="flex-1"
            loading={busy === 'save'}
            disabled={!!busy || offline}
            onClick={() => void finish('save')}
            data-testid="editor-save"
          >
            <Save /> Save
          </Button>
          {actions ? (
            <Button
              variant="outline"
              className="flex-1"
              disabled={!!busy || !CardDesignSchema.safeParse(card).success}
              onClick={() => actions.share({ kind: 'card', card: CardDesignSchema.parse(card) })}
              data-testid="editor-more"
            >
              <Share2 /> More
            </Button>
          ) : null}
          <Button
            className="flex-1"
            loading={busy === 'send'}
            disabled={!!busy}
            onClick={() => void finish('send')}
            data-testid="editor-send"
          >
            <Send /> Send
          </Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        <div
          role="tablist"
          aria-label="Add to the card"
          className="scroll-fade-x flex shrink-0 gap-1 overflow-x-auto border-b border-border p-2"
        >
          {PANELS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={!layer && panel === p.id}
              data-panel={p.id}
              onClick={() => {
                setPanel(p.id);
                setPicked(null);
              }}
              className={cn(
                'h-9 shrink-0 rounded-lg px-3 text-label font-semibold',
                !layer && panel === p.id
                  ? 'bg-accent-soft text-text ring-1 ring-accent'
                  : 'text-text-muted hover:text-text',
              )}
            >
              {p.name}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-4 p-4 md:min-h-0 md:flex-1 md:overflow-y-auto">
          {layer ? (
            <>
              <div className="flex items-center gap-1">
                <p className="mr-auto text-label font-semibold text-text">
                  {
                    {
                      text: 'Text',
                      art: 'Emoji',
                      pic: 'Photo',
                      decor: 'Decoration',
                      obj: '3D object',
                    }[layer.k]
                  }
                </p>
                <button
                  type="button"
                  className={tool}
                  aria-label="Bring forward"
                  title="Bring forward"
                  onClick={() => order(layer.id, 1)}
                >
                  <ArrowUp className="size-4" />
                </button>
                <button
                  type="button"
                  className={tool}
                  aria-label="Send back"
                  title="Send back"
                  onClick={() => order(layer.id, -1)}
                >
                  <ArrowDown className="size-4" />
                </button>
                <button
                  type="button"
                  className={tool}
                  aria-label="Duplicate"
                  title="Duplicate"
                  onClick={() => duplicate(layer)}
                >
                  <Copy className="size-4" />
                </button>
                <button
                  type="button"
                  className={cn(tool, 'hover:text-danger')}
                  aria-label="Delete"
                  title="Delete"
                  onClick={() => remove(layer.id)}
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
              <LayerForm
                key={layer.id}
                layer={layer}
                set={(part, kind) => setLayer(layer.id, part, kind)}
              />
            </>
          ) : panel === 'text' ? (
            <Tiles>
              {TEXTS.map((t) => (
                <Tile
                  key={t.name}
                  layer={t.layer as Record<string, unknown>}
                  onAdd={add}
                  name={`Add ${t.name.toLowerCase()}`}
                >
                  <span
                    className="truncate px-2 text-body text-text"
                    style={{ fontFamily: lib.cardFontFamily(t.css) }}
                  >
                    {t.name}
                  </span>
                </Tile>
              ))}
            </Tiles>
          ) : panel === 'emoji' ? (
            <EmojiPanel onAdd={add} />
          ) : panel === 'photo' ? (
            <PhotoButton
              busy={busy === 'photo'}
              offline={offline}
              note="Photos and logos: PNG, JPG, WebP or GIF. You can also drop a file on the card."
              onFile={(f) => void addPhoto(f, 'layer')}
            >
              Add a photo or logo
            </PhotoButton>
          ) : panel === 'shapes' ? (
            <Tiles>
              {CARD_DECORS.map((d) => {
                const l = {
                  k: 'decor',
                  d: d.id,
                  color: card.accent,
                  w: ['divider', 'flourish', 'ribbon', 'panel'].includes(d.id) ? 200 : 110,
                  ...(d.id === 'panel' ? { h: 90 } : {}),
                } as const;
                return (
                  <Tile
                    key={d.id}
                    layer={{ ...l }}
                    onAdd={add}
                    name={`Add ${d.name.toLowerCase()}`}
                  >
                    <span
                      className="flex h-12 w-20 items-center justify-center [&>svg]:max-h-full"
                      dangerouslySetInnerHTML={{
                        __html: lib.cardDecorSvg({
                          ...l,
                          id: 'x',
                          x: 0,
                          y: 0,
                          rot: 0,
                          move: 'none',
                          enter: 'none',
                          alpha: 1,
                        }),
                      }}
                    />
                    <span className="text-meta text-text-muted">{d.name}</span>
                  </Tile>
                );
              })}
            </Tiles>
          ) : panel === '3d' ? (
            <>
              <p className="text-meta text-text-muted">
                These are built in real 3D and turn slowly.
              </p>
              <Tiles>
                {CARD_OBJECTS.map((o) => (
                  <Tile
                    key={o.id}
                    layer={{
                      k: 'obj',
                      o: o.id,
                      a: card.accent,
                      b: card.accent2,
                      w: 200,
                      e: ['🎉', '💖', '🎁', '🌟'],
                    }}
                    onAdd={add}
                    name={`Add 3D ${o.name.toLowerCase()}`}
                  >
                    <EmojiArt emoji={o.still} style="3d" size={38} />
                    <span className="text-meta text-text-muted">{o.name}</span>
                  </Tile>
                ))}
              </Tiles>
            </>
          ) : panel === 'paper' ? (
            <PaperForm
              page={page}
              set={(part, kind) => setPageOf((p) => ({ ...p, ...part }), kind)}
              photo={
                <PhotoButton
                  busy={busy === 'photo'}
                  offline={offline}
                  onFile={(f) => void addPhoto(f, 'back')}
                >
                  {page.img ? 'Change the photo' : 'Use a photo'}
                </PhotoButton>
              }
            />
          ) : (
            <>
              <EffectsForm
                card={card}
                set={(part, kind) => change((c) => ({ ...c, ...part }), kind)}
                onOpening={(o) => {
                  change((c) => lib.withPages(c, o, cardPagesFor(o)));
                  setPage(0);
                }}
              />
              <BrandField
                value={card.brand}
                onChange={(brand) => change((c) => ({ ...c, brand }), 'brand')}
                upload={upload}
                offline={offline}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── the canvas ─────────────────────────────────────────────────────────────────────────────

function Canvas({
  card,
  pageNo,
  picked,
  onPick,
  onChange,
  onDropLayer,
  onDropFile,
}: {
  card: CardDesign;
  pageNo: number;
  picked: string | null;
  onPick: (id: string | null) => void;
  onChange: (id: string, part: Partial<CardLayer>) => void;
  onDropLayer: (l: Record<string, unknown>, x: number, y: number) => void;
  onDropFile: (f: File, x: number, y: number) => void;
}) {
  const host = React.useRef<HTMLDivElement>(null);
  const frame = React.useRef<HTMLDivElement>(null);
  const page = card.pages[pageNo]!;
  /** Heights of the layers in card units, measured from the drawing (texts grow with words). */
  const [tall, setTall] = React.useState<Record<string, number>>({});
  const [live, setLive] = React.useState<{
    id: string;
    x: number;
    y: number;
    w: number;
    rot: number;
    k: number;
  } | null>(null);
  const [guide, setGuide] = React.useState(false);
  const unit = () => (frame.current?.clientWidth ?? CARD_W) / CARD_W;
  const node = (id: string) =>
    host.current?.shadowRoot?.querySelector<HTMLElement>(`[data-l="${id}"]`) ?? null;

  React.useEffect(() => {
    const measure = () => {
      const next: Record<string, number> = {};
      for (const l of page.layers) next[l.id] = (node(l.id)?.offsetHeight ?? 0) / unit();
      setTall(next);
    };
    measure();
    // Once more when the drawing code or the fonts have arrived.
    const t = [120, 700].map((ms) => setTimeout(measure, ms));
    document.fonts.addEventListener('loadingdone', measure);
    return () => {
      t.forEach(clearTimeout);
      document.fonts.removeEventListener('loadingdone', measure);
    };
  }, [page]);

  const point = (e: { clientX: number; clientY: number }) => {
    const r = frame.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / unit(), y: (e.clientY - r.top) / unit() };
  };
  const drag = (e: React.PointerEvent, l: CardLayer, how: 'move' | 'size' | 'turn' | 'wide') => {
    e.preventDefault();
    e.stopPropagation();
    (document.activeElement as HTMLElement | null)?.blur?.();
    frame.current?.focus({ preventScroll: true });
    onPick(l.id);
    const from = point(e);
    const el = node(l.id);
    const far = Math.max(8, Math.hypot(from.x - l.x, from.y - l.y));
    let now = { id: l.id, x: l.x, y: l.y, w: l.w, rot: l.rot, k: 1 };
    let moved = false;
    const move = (ev: PointerEvent) => {
      const p = point(ev);
      if (!moved && Math.hypot(p.x - from.x, p.y - from.y) < 2) return;
      moved = true;
      if (how === 'move') {
        let x = l.x + p.x - from.x;
        const mid = Math.abs(x - CARD_W / 2) < 5;
        if (mid) x = CARD_W / 2;
        setGuide(mid);
        now = {
          ...now,
          x: Math.max(-60, Math.min(420, x)),
          y: Math.max(-60, Math.min(540, l.y + p.y - from.y)),
        };
      } else if (how === 'size') {
        const k = Math.max(0.15, Math.min(6, Math.hypot(p.x - l.x, p.y - l.y) / far));
        now = { ...now, k };
      } else if (how === 'turn') {
        let rot = (Math.atan2(p.y - l.y, p.x - l.x) * 180) / Math.PI + 90;
        rot = ((((rot + 180) % 360) + 360) % 360) - 180;
        if (Math.abs(rot) < 4) rot = 0;
        now = { ...now, rot: Math.round(rot) };
      } else {
        const a = (l.rot * Math.PI) / 180;
        const reach = (p.x - l.x) * Math.cos(a) + (p.y - l.y) * Math.sin(a);
        now = { ...now, w: Math.max(30, Math.min(700, Math.abs(reach) * 2)) };
      }
      if (el) {
        el.style.left = `calc(var(--u)*${now.x})`;
        el.style.top = `calc(var(--u)*${now.y})`;
        el.style.width = `calc(var(--u)*${now.w})`;
        el.style.transform = `translate(-50%,-50%) rotate(${now.rot}deg) scale(${now.k})`;
      }
      setLive(now);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      setLive(null);
      setGuide(false);
      if (!moved) return;
      const r = (v: number) => Math.round(v * 10) / 10;
      const w = Math.max(10, Math.min(720, r(now.w * now.k)));
      onChange(l.id, {
        x: r(now.x),
        y: r(now.y),
        rot: now.rot,
        w,
        ...(l.k === 'text' && now.k !== 1
          ? { size: Math.max(6, Math.min(140, r(l.size * now.k))) }
          : {}),
        ...(l.k === 'decor' && l.h ? { h: Math.max(4, Math.min(480, r(l.h * now.k))) } : {}),
      } as Partial<CardLayer>);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  return (
    <div
      ref={frame}
      tabIndex={-1}
      data-testid="card-canvas"
      className="relative w-full max-w-[21.5rem] rounded-xl shadow-md outline-none max-md:max-w-[17rem]"
      onPointerDown={() => onPick(null)}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const p = point(e);
        const file = e.dataTransfer.files[0];
        if (file) return onDropFile(file, p.x, p.y);
        const raw = e.dataTransfer.getData(DRAG);
        if (raw) onDropLayer(JSON.parse(raw) as Record<string, unknown>, p.x, p.y);
      }}
    >
      <CardArt ref={host} card={card} page={pageNo} mode="edit" />
      <div className="absolute inset-0 overflow-visible">
        {guide ? <span className="absolute inset-y-0 left-1/2 w-px bg-accent" /> : null}
        {page.layers.map((l, i) => {
          const at = live?.id === l.id ? live : { ...l, k: 1 };
          const on = picked === l.id;
          const h = (tall[l.id] || 24) * at.k;
          return (
            // eslint-disable-next-line jsx-a11y/no-static-element-interactions
            <div
              key={l.id}
              data-layer={l.id}
              onPointerDown={(e) => drag(e, l, 'move')}
              className={cn(
                'absolute cursor-move touch-none rounded-sm',
                on ? 'outline-2 outline-accent' : 'hover:outline-1 hover:outline-accent/60',
              )}
              style={{
                left: `${(at.x / CARD_W) * 100}%`,
                top: `${(at.y / CARD_H) * 100}%`,
                width: `${((at.w * at.k) / CARD_W) * 100}%`,
                height: `${(h / CARD_H) * 100}%`,
                transform: `translate(-50%,-50%) rotate(${at.rot}deg)`,
                zIndex: on ? 50 : i,
              }}
            >
              {on ? (
                <>
                  <span
                    role="presentation"
                    className={cn(HANDLE, 'left-full top-full cursor-nwse-resize')}
                    data-handle="size"
                    onPointerDown={(e) => drag(e, l, 'size')}
                  />
                  {l.k === 'text' ? (
                    <span
                      role="presentation"
                      className={cn(HANDLE, 'left-full top-1/2 cursor-ew-resize')}
                      data-handle="wide"
                      onPointerDown={(e) => drag(e, l, 'wide')}
                    />
                  ) : null}
                  <span
                    role="presentation"
                    className={cn(
                      HANDLE,
                      '-top-6 left-1/2 flex cursor-grab items-center justify-center text-accent',
                    )}
                    data-handle="turn"
                    onPointerDown={(e) => drag(e, l, 'turn')}
                  >
                    <RotateCw className="size-3" />
                  </span>
                </>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── what you can add ───────────────────────────────────────────────────────────────────────

const Tiles = ({ children }: { children: React.ReactNode }) => (
  <div className="grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-2">{children}</div>
);
function Tile({
  layer,
  name,
  onAdd,
  children,
}: {
  layer: Record<string, unknown>;
  name: string;
  onAdd: (l: Record<string, unknown>) => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      draggable
      aria-label={name}
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG, JSON.stringify(layer));
        e.dataTransfer.effectAllowed = 'copy';
      }}
      onClick={() => onAdd(layer)}
      className="flex min-h-14 cursor-grab flex-col items-center justify-center gap-1 rounded-lg border border-border bg-surface-raised p-2 hover:border-accent"
    >
      {children}
    </button>
  );
}

function EmojiPanel({ onAdd }: { onAdd: (l: Record<string, unknown>) => void }) {
  const lib = useEmojiLibrary();
  const [q, setQ] = React.useState('');
  const [moving, setMoving] = React.useState(false);
  const list = React.useMemo(() => {
    if (!lib) return [];
    const kind = moving ? 'anim' : '3d';
    const start = q.trim() || 'celebration';
    return lib
      .searchEmojiLibrary(start, kind, 90)
      .concat(
        q.trim()
          ? []
          : ['heart', 'flower', 'food', 'star'].flatMap((x) => lib.searchEmojiLibrary(x, kind, 30)),
      )
      .filter((x, i, all) => all.findIndex((y) => y.e === x.e) === i);
  }, [lib, q, moving]);
  return (
    <>
      <div className="flex items-center gap-3">
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search: diya, rose, cake…"
          aria-label="Search emoji"
        />
        <label className="flex shrink-0 items-center gap-2 text-label text-text">
          <Switch checked={moving} onChange={setMoving} label="Animated" /> Animated
        </label>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(3.4rem,1fr))] gap-1.5">
        {list.map((x) => {
          const l = { k: 'art', e: x.e, s: moving ? 'anim' : '3d', w: 90 };
          return (
            <button
              key={x.e}
              type="button"
              draggable
              aria-label={`Add ${x.name}`}
              onDragStart={(e) => e.dataTransfer.setData(DRAG, JSON.stringify(l))}
              onClick={() => onAdd(l)}
              className="flex h-14 cursor-grab items-center justify-center rounded-lg hover:bg-surface-raised"
            >
              <EmojiArt emoji={x.e} style={moving ? 'anim' : '3d'} size={40} />
            </button>
          );
        })}
      </div>
    </>
  );
}

function PhotoButton({
  busy,
  offline,
  note,
  onFile,
  children,
}: {
  busy: boolean;
  offline: boolean;
  note?: string;
  onFile: (f: File) => void;
  children: React.ReactNode;
}) {
  const input = React.useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        variant="outline"
        loading={busy}
        disabled={offline || busy}
        onClick={() => input.current?.click()}
      >
        <ImagePlus /> {children}
      </Button>
      <input
        ref={input}
        type="file"
        accept={CREATIVE_IMAGE_TYPES.join(',')}
        className="hidden"
        data-testid="card-photo"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onFile(f);
        }}
      />
      {offline ? (
        <p className="text-meta text-text-muted">Photos need a connection.</p>
      ) : note ? (
        <p className="text-meta text-text-muted">{note}</p>
      ) : null}
    </div>
  );
}

// ─── settings ───────────────────────────────────────────────────────────────────────────────

function ColorField({
  name,
  value,
  onChange,
}: {
  name: string;
  value: string;
  onChange: (c: string) => void;
}) {
  return (
    <div className={label}>
      {name}
      <div className="flex flex-wrap items-center gap-1.5">
        <input
          type="color"
          aria-label={name}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-8 w-11 cursor-pointer rounded-md border border-border bg-surface p-0.5"
        />
        {SWATCHES.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`${name} ${c}`}
            aria-pressed={value === c}
            onClick={() => onChange(c)}
            className={cn(
              'size-6 rounded-full border border-border',
              value === c && 'ring-2 ring-accent ring-offset-1 ring-offset-surface',
            )}
            style={{ background: c }}
          />
        ))}
      </div>
    </div>
  );
}
function Pick<T extends string>({
  name,
  list,
  value,
  onChange,
}: {
  name: string;
  list: readonly { id: T; name: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <label className={label}>
      {name}
      <select className={field} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {list.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
    </label>
  );
}
function Slide({
  name,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  name: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className={label}>
      <span className="flex justify-between">
        {name} <span className="font-normal">{Math.round(value * 100) / 100}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-6 w-full accent-[var(--color-accent)]"
      />
    </label>
  );
}

function LayerForm({
  layer: l,
  set,
}: {
  layer: CardLayer;
  set: (part: Partial<CardLayer>, kind?: string) => void;
}) {
  const two = 'grid grid-cols-2 gap-3';
  return (
    <>
      {l.k === 'text' ? (
        <>
          <label className={label}>
            Words
            <Textarea
              value={l.text}
              rows={3}
              maxLength={CARD_TEXT_MAX}
              data-testid="layer-text"
              onChange={(e) => set({ text: e.target.value }, 'text')}
            />
            <span className="font-normal">
              {'{name}'} becomes the person’s name, {'{from}'} yours.
            </span>
          </label>
          <div className={two}>
            <label className={label}>
              Font
              <select
                className={field}
                value={l.font}
                data-testid="layer-font"
                onChange={(e) => set({ font: e.target.value })}
              >
                {STUDIO_FONT_CATEGORIES.map((c) => (
                  <optgroup key={c} label={STUDIO_FONT_CATEGORY_LABELS[c]}>
                    {STUDIO_FONTS.filter((f) => f.category === c).map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <Pick
              name="Effect"
              list={CARD_TEXT_EFFECTS}
              value={l.fx}
              onChange={(fx) => set({ fx })}
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Chip on={l.weight >= 700} onClick={() => set({ weight: l.weight >= 700 ? 400 : 700 })}>
              Bold
            </Chip>
            <Chip on={l.italic} onClick={() => set({ italic: !l.italic })}>
              Italic
            </Chip>
            {(['left', 'center', 'right'] as const).map((a) => (
              <Chip key={a} on={l.align === a} onClick={() => set({ align: a })}>
                {{ left: 'Left', center: 'Centre', right: 'Right' }[a]}
              </Chip>
            ))}
          </div>
          <ColorField name="Colour" value={l.color} onChange={(color) => set({ color }, 'color')} />
          <div className={two}>
            <Slide
              name="Size"
              value={l.size}
              min={8}
              max={120}
              onChange={(size) => set({ size }, 'size')}
            />
            <Slide
              name="Line spacing"
              value={l.line}
              min={0.8}
              max={2.2}
              step={0.05}
              onChange={(line) => set({ line }, 'line')}
            />
            <Slide
              name="Letter spacing"
              value={l.gap}
              min={-2}
              max={12}
              step={0.5}
              onChange={(gap) => set({ gap }, 'gap')}
            />
          </div>
        </>
      ) : l.k === 'pic' ? (
        <Pick
          name="Shape"
          list={CARD_SHAPES}
          value={l.shape}
          onChange={(shape) => set({ shape })}
        />
      ) : l.k === 'decor' ? (
        <>
          <ColorField name="Colour" value={l.color} onChange={(color) => set({ color }, 'color')} />
          <div className={two}>
            <Slide
              name="Strength"
              value={l.alpha}
              min={0.1}
              max={1}
              step={0.05}
              onChange={(alpha) => set({ alpha }, 'alpha')}
            />
            {l.d === 'panel' ? (
              <Slide
                name="Height"
                value={l.h ?? l.w}
                min={4}
                max={480}
                onChange={(h) => set({ h }, 'h')}
              />
            ) : null}
          </div>
        </>
      ) : l.k === 'obj' ? (
        <>
          <ColorField name="Main colour" value={l.a} onChange={(a) => set({ a }, 'a')} />
          <ColorField name="Second colour" value={l.b} onChange={(b) => set({ b }, 'b')} />
        </>
      ) : null}
      <div className={two}>
        <Slide name="Width" value={l.w} min={10} max={480} onChange={(w) => set({ w }, 'w')} />
        <Slide
          name="Turn"
          value={l.rot}
          min={-180}
          max={180}
          onChange={(rot) => set({ rot }, 'rot')}
        />
        <Pick
          name="Appears"
          list={CARD_ENTRANCES}
          value={l.enter}
          onChange={(enter) => set({ enter })}
        />
        <Pick
          name="Keeps moving"
          list={EMOJI_EFFECTS}
          value={l.move}
          onChange={(move) => set({ move })}
        />
      </div>
    </>
  );
}

function PaperForm({
  page,
  set,
  photo,
}: {
  page: CardPage;
  set: (part: Partial<CardPage>, kind?: string) => void;
  photo: React.ReactNode;
}) {
  const [a, b] = [page.colors[0]!, page.colors[1] ?? page.colors[0]!];
  return (
    <>
      <ColorField
        name="Colour"
        value={a}
        onChange={(c) =>
          set({ colors: page.colors.length > 1 ? [c, ...page.colors.slice(1)] : [c] }, 'c0')
        }
      />
      <ColorField name="Fades into" value={b} onChange={(c) => set({ colors: [a, c] }, 'c1')} />
      <div className="grid grid-cols-2 gap-3">
        <Pick
          name="Direction"
          list={[
            { id: '180', name: 'Top to bottom' },
            { id: '90', name: 'Left to right' },
            { id: '135', name: 'Corner to corner' },
            { id: '-1', name: 'From the middle' },
          ]}
          value={
            (['180', '90', '135', '-1'] as const).find((x) => Number(x) === page.angle) ?? '180'
          }
          onChange={(v) => set({ angle: Number(v) })}
        />
        <Pick
          name="Pattern"
          list={CARD_PATTERNS}
          value={page.pattern}
          onChange={(pattern) => set({ pattern })}
        />
        <Pick
          name="Frame"
          list={CARD_FRAMES}
          value={page.frame}
          onChange={(frame) => set({ frame })}
        />
      </div>
      {page.pattern !== 'none' ? (
        <ColorField
          name="Pattern colour"
          value={page.ink}
          onChange={(ink) => set({ ink }, 'ink')}
        />
      ) : null}
      {page.frame !== 'none' ? (
        <ColorField
          name="Frame colour"
          value={page.frameColor}
          onChange={(frameColor) => set({ frameColor }, 'fc')}
        />
      ) : null}
      <div className="flex flex-wrap items-start gap-2">
        {photo}
        {page.img ? (
          <Button variant="ghost" onClick={() => set({ img: undefined })}>
            Remove the photo
          </Button>
        ) : null}
      </div>
    </>
  );
}

function EffectsForm({
  card,
  set,
  onOpening,
}: {
  card: CardDesign;
  set: (part: Partial<CardDesign>, kind?: string) => void;
  onOpening: (o: CardDesign['opening']) => void;
}) {
  const falling = card.ambient === 'fall' || card.ambient === 'rise';
  return (
    <>
      <label className={label}>
        Card name
        <Input
          value={card.title}
          maxLength={80}
          data-testid="editor-name"
          onChange={(e) => set({ title: e.target.value }, 'title')}
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <Pick name="How it opens" list={CARD_OPENINGS} value={card.opening} onChange={onOpening} />
        <Pick
          name="Over the card"
          list={CARD_AMBIENTS}
          value={card.ambient}
          onChange={(ambient) =>
            set({
              ambient,
              ...(ambient === 'fall' && !card.ambientArt.length
                ? { ambientArt: ['🌸'] }
                : ambient === 'rise' && !card.ambientArt.length
                  ? { ambientArt: ['❤️'] }
                  : {}),
            })
          }
        />
        <Pick name="Music" list={CARD_TUNES} value={card.tune} onChange={(tune) => set({ tune })} />
        <label className={label}>
          To
          <Input
            value={card.to}
            maxLength={60}
            placeholder="Their name"
            onChange={(e) => set({ to: e.target.value }, 'to')}
          />
        </label>
        <label className={label}>
          From
          <Input
            value={card.from}
            maxLength={80}
            placeholder="Your name"
            onChange={(e) => set({ from: e.target.value }, 'from')}
          />
        </label>
      </div>
      {falling ? (
        <fieldset>
          <legend className="mb-1.5 text-meta font-semibold text-text-muted">
            Which emoji (up to 4)
          </legend>
          <div className="flex flex-wrap gap-1">
            {[
              '❤️',
              '💕',
              '🌸',
              '🌼',
              '🍃',
              '🍁',
              '🎈',
              '🦋',
              '⭐',
              '🏮',
              '🪁',
              '🍀',
              '🎉',
              '🪔',
            ].map((e) => {
              const on = card.ambientArt.includes(e);
              return (
                <button
                  key={e}
                  type="button"
                  aria-pressed={on}
                  aria-label={e}
                  onClick={() =>
                    set({
                      ambientArt: on
                        ? card.ambientArt.filter((x) => x !== e)
                        : [...card.ambientArt, e].slice(-4),
                    })
                  }
                  className={cn(
                    'rounded-md p-1.5 hover:bg-surface-raised',
                    on && 'bg-accent-soft ring-1 ring-accent',
                  )}
                >
                  <EmojiArt emoji={e} style="3d" size={28} />
                </button>
              );
            })}
          </div>
        </fieldset>
      ) : null}
      <ColorField
        name="Envelope, box and confetti"
        value={card.accent}
        onChange={(accent) => set({ accent }, 'accent')}
      />
      <ColorField
        name="Second colour"
        value={card.accent2}
        onChange={(accent2) => set({ accent2 }, 'accent2')}
      />
    </>
  );
}
