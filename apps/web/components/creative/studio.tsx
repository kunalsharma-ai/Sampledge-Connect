'use client';
import * as React from 'react';
import { Clock, Search, Send, Star, Trash2, X } from 'lucide-react';
import {
  EMOJI_EFFECTS,
  MAX_EMOJI_ART,
  MAX_MESSAGE_LENGTH,
  emojiArtText,
  stickerArtText,
  cardText,
  htmlCardText,
  type CreativeHtmlItem,
  type HtmlCard,
  type CardDesign,
  type CreativeStickerItem,
  emojiRef,
  type CreativeMessage,
  type EmojiArtItem,
  type EmojiEffect,
  type StickerSpec,
} from '@sampledge/contracts';
import type { EmojiCategoryId, EmojiKind } from '@sampledge/contracts/emoji-library';
import { Button, Dialog, DialogContent, cn, useToast } from '@sampledge/ui';
import {
  canDraw,
  useAddedLibrary,
  useCreativeItems,
  useCreativePrefs,
  useEmojiLibrary,
  useStickerLibrary,
} from '@/lib/creative';
import { FeatureHelp } from '../feature-help';
import { useGreetingPolicy } from '@/lib/greetings';
import { CARD_TABS, CardStudio, type CardTab } from './card-gallery';
import { useCardActions } from './card-actions';
import { HtmlStudio } from './html-studio';
import { EmojiArt, effectClass } from './emoji-art';
import { EmojiGrid, emojiPicks, type EmojiPick } from './emoji-grid';
import { NEW_STICKER, StickerMaker } from './sticker-maker';
import { StickerGrid, StickerNav, stickerTiles, type StickerView } from './sticker-panel';

export type StudioTab = 'emoji' | '3d' | 'anim' | 'stickers' | CardTab | 'html' | 'favourites';
const TABS: { id: StudioTab; name: string }[] = [
  { id: 'emoji', name: 'Emojis' },
  { id: '3d', name: '3D emojis' },
  { id: 'anim', name: 'Animated' },
  { id: 'stickers', name: 'Stickers' },
  { id: 'cards', name: 'Greeting cards' },
  { id: 'cards3d', name: '3D cards' },
  { id: 'mine', name: 'My templates' },
  { id: 'create', name: 'Create a card' },
  { id: 'html', name: 'HTML studio' },
  { id: 'favourites', name: 'Favourites' },
];
const TONE_SWATCHES = ['#ffcc33', '#f7dece', '#f3d2a2', '#d5ab88', '#af7e57', '#7c533e'];
const TONE_NAMES = ['Yellow', 'Light', 'Medium light', 'Medium', 'Medium dark', 'Dark'];

/**
 * The Creative Studio (docs/creative-studio.md). Plain emoji go into the message you are
 * writing; 3D and animated ones collect in the bar at the bottom, where you can add words and
 * movement and send them as one message (queued offline like any other).
 */
export function CreativeStudio({
  open,
  tab: openTab = '3d',
  onOpenChange,
  onInsert,
  onSend,
  stickers = true,
  greetings = true,
  names = {},
  offline,
}: {
  open: boolean;
  tab?: StudioTab;
  onOpenChange: (o: boolean) => void;
  /** Puts a plain emoji into the message box. */
  onInsert: (emoji: string) => void;
  onSend: (text: string, creative: CreativeMessage) => Promise<void> | void;
  /** Off when the plan or the owner switched stickers off. */
  stickers?: boolean;
  /** Off when the plan leaves greeting cards out; the owner's rules are applied on top. */
  greetings?: boolean;
  /** Who the card is for and from, to fill in to start with. */
  names?: { to?: string; from?: string };
  offline: boolean;
}) {
  const lib = useEmojiLibrary();
  const { prefs, update, used } = useCreativePrefs();
  const { toast } = useToast();
  const [tab, setTab] = React.useState<StudioTab>(openTab);
  const [category, setCategory] = React.useState<EmojiCategoryId | 'recent'>('smileys');
  const [collection, setCollection] = React.useState<string>('favourites');
  const [query, setQuery] = React.useState('');
  const [tray, setTray] = React.useState<EmojiArtItem[]>([]);
  const [words, setWords] = React.useState('');
  const [effect, setEffect] = React.useState<EmojiEffect>('none');
  const [added, setAdded] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [pack, setPack] = React.useState<StickerView>('funny');
  const [making, setMaking] = React.useState<{
    spec: StickerSpec;
    mine: CreativeStickerItem | null;
  } | null>(null);
  const onStickers = open && stickers && (tab === 'stickers' || tab === 'favourites');
  const stickerLib = useStickerLibrary(onStickers);
  const { policy } = useGreetingPolicy();
  const cards = greetings && policy.enabled;
  const onCards = CARD_TABS.includes(tab) || tab === 'html';
  const [ownHtml, setOwnHtml] = React.useState<CreativeHtmlItem | null>(null);
  const [copy, setCopy] = React.useState<{ card: CardDesign; key: number } | null>(null);
  useAddedLibrary(open);
  const own = useCreativeItems(onStickers || (open && cards && onCards));
  const scroller = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    setTab(openTab);
    setQuery('');
    setAdded('');
    setMaking(null);
  }, [open, openTab]);
  // A sent card to use again (from a chat, or My templates › Sent).
  const actions = useCardActions();
  const again = actions?.editing;
  React.useEffect(() => {
    if (!open || !again) return;
    setQuery('');
    if (again.kind === 'card') {
      setCopy((c) => ({ card: { ...again.card, to: '' }, key: (c?.key ?? 0) + 1 }));
      setTab('create');
    } else {
      setOwnHtml({
        id: '',
        kind: 'html',
        name: again.card.title,
        data: { ...again.card, to: '' },
        updatedAt: new Date().toISOString(),
      });
      setTab('html');
    }
    actions.edited();
  }, [open, again, actions]);
  const tabs = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    tabs.current
      ?.querySelector('[aria-selected=true]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [tab, open]);
  React.useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [tab, category, collection, query, pack]);

  const kind: EmojiKind = tab === '3d' ? '3d' : tab === 'anim' ? 'anim' : 'all';
  const style = kind === 'all' ? null : kind;
  const typed = React.useDeferredValue(query.trim());

  // Recents of this tab only, in the order they had when the studio opened.
  const recentNow = emojiPicks(prefs.recent).filter((p) => p.s === style);
  const recent = React.useRef(recentNow);
  React.useEffect(() => {
    recent.current = recentNow;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, open]);

  const picks: EmojiPick[] = React.useMemo(() => {
    if (!lib) return [];
    const toned = (list: ReturnType<typeof lib.emojiInCategory>): EmojiPick[] =>
      list
        .filter((x) => style || canDraw(x))
        .map((x) => ({ e: style === 'anim' ? x.e : lib.withTone(x, prefs.tone), s: style }));
    if (tab === 'favourites') {
      const refs =
        collection === 'favourites'
          ? prefs.favourites
          : (prefs.collections.find((c) => c.id === collection)?.refs ?? []);
      const all = emojiPicks(refs);
      if (!typed) return all;
      const hits = new Set(lib.searchEmojiLibrary(typed, 'all', 2000).map((x) => x.e));
      return all.filter((p) => hits.has(lib.libraryEmoji(p.e)?.e ?? ''));
    }
    if (typed) return toned(lib.searchEmojiLibrary(typed, kind));
    if (category === 'recent') return recent.current;
    return toned(lib.emojiInCategory(category, kind));
  }, [lib, tab, style, kind, typed, category, collection, prefs]);

  const pick = (p: EmojiPick) => {
    if (!p.s) {
      onInsert(p.e);
      setAdded((a) => (a + p.e).slice(-80));
    } else if (tray.length >= MAX_EMOJI_ART) {
      toast({ title: `Up to ${MAX_EMOJI_ART} emoji in one message`, tone: 'info' });
      return;
    } else setTray((t) => [...t, { e: p.e, s: p.s! }]);
    used(emojiRef(p.e, p.s));
  };
  const send = async () => {
    if (!tray.length) return;
    setBusy(true);
    try {
      await onSend(emojiArtText(tray, words), { kind: 'emoji', items: tray, effect });
      setTray([]);
      setWords('');
      setEffect('none');
      onOpenChange(false);
    } catch (e) {
      toast({ title: 'Couldn’t send', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  /** Stickers go at once, like in any chat app. */
  const sendSticker = async (ref: string | null, spec: StickerSpec) => {
    if (ref) used(ref);
    onOpenChange(false);
    try {
      await onSend(stickerArtText(spec), { kind: 'sticker', spec });
    } catch (e) {
      toast({ title: 'Couldn’t send', description: (e as Error).message, tone: 'danger' });
    }
  };
  const sendCard = async (card: CardDesign | HtmlCard, ref: string | null) => {
    try {
      if ('html' in card) await onSend(htmlCardText(card), { kind: 'html', card });
      else await onSend(cardText(card), { kind: 'card', card });
      if (ref) used(ref);
      onOpenChange(false);
      return true;
    } catch (e) {
      toast({ title: 'Couldn’t send', description: (e as Error).message, tone: 'danger' });
      return false;
    }
  };
  const sticking = tab === 'stickers';
  const tiles = stickerLib
    ? stickerTiles(sticking ? pack : 'favourites', typed, stickerLib, prefs, own.items).filter(
        (x) => sticking || (collection === 'favourites' && prefs.favourites.includes(x.ref)),
      )
    : [];
  const stickerGrid = (
    <StickerGrid
      tiles={tiles}
      prefs={prefs}
      update={update}
      onSend={(ref, spec) => void sendSticker(ref, spec)}
      onEdit={(spec, mine) => setMaking({ spec, mine })}
      remove={own.remove}
      empty={
        typed
          ? `No stickers match “${typed}”.`
          : pack === 'mine'
            ? 'Stickers you make are kept here. Start with a photo or a 3D emoji.'
            : pack === 'favourites'
              ? 'Tap the star on a sticker to keep it here.'
              : 'Stickers you send show up here.'
      }
    />
  );

  const chip = (on: boolean) =>
    cn(
      'flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-2.5 text-left text-label transition-colors',
      on
        ? 'bg-accent-soft font-semibold text-text ring-1 ring-accent'
        : 'text-text-muted hover:bg-surface-raised hover:text-text',
    );
  const current = prefs.collections.find((c) => c.id === collection);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Creative Studio"
        data-creative-studio
        className="flex h-[min(760px,calc(100dvh-1.5rem))] w-[min(1040px,calc(100vw-1.5rem))] flex-col overflow-hidden p-0"
        titleClassName="px-4 pt-4 sm:px-6 sm:pt-5"
        bodyClassName="mt-3 flex min-h-0 flex-1 flex-col"
      >
        <div className="flex flex-col gap-3 border-b border-border px-4 pb-3 sm:px-6">
          <div
            ref={tabs}
            role="tablist"
            aria-label="Creative Studio"
            className="scroll-fade-x flex gap-1.5 overflow-x-auto"
          >
            {TABS.filter(
              (t) =>
                (stickers || t.id !== 'stickers') &&
                (cards || !(CARD_TABS.includes(t.id) || t.id === 'html')),
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                data-studio-tab={t.id}
                onClick={() => {
                  setTab(t.id);
                  setMaking(null);
                  setOwnHtml(null);
                  setCopy(null);
                  if (category === 'recent') setCategory('smileys');
                }}
                className={cn(
                  'flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-label font-semibold transition-colors',
                  tab === t.id
                    ? 'bg-accent text-accent-fg'
                    : 'bg-surface-raised text-text-muted hover:text-text',
                )}
              >
                {t.name}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-border bg-surface-raised px-3 focus-within:border-accent">
              <Search className="size-4 shrink-0 text-text-subtle" aria-hidden />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  onCards ? 'Search: birthday, Diwali gold…' : 'Search: laughing, chai, Diwali…'
                }
                aria-label="Search the studio"
                data-testid="studio-search"
                className="min-w-0 flex-1 bg-transparent text-label text-text outline-none placeholder:text-text-subtle"
              />
              {query ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setQuery('')}
                  className="text-text-subtle hover:text-text"
                >
                  <X className="size-4" />
                </button>
              ) : null}
            </label>
            <FeatureHelp id="creative-studio" size="sm" inDialog />
          </div>
        </div>

        {making ? (
          <StickerMaker
            start={making.spec}
            editing={making.mine}
            lib={lib}
            items={own}
            offline={offline}
            onDone={(saved) => {
              setMaking(null);
              if (!saved) return;
              setTab('stickers');
              setPack('mine');
            }}
            onSend={sendSticker}
          />
        ) : null}
        {tab === 'html' && cards ? (
          <HtmlStudio
            key={ownHtml ? ownHtml.id + ownHtml.updatedAt : 'new'}
            query={typed}
            policy={policy}
            names={names}
            prefs={prefs}
            update={update}
            items={own}
            offline={offline}
            start={ownHtml}
            onSaved={() => {
              setQuery('');
              setTab('mine');
            }}
            onSend={sendCard}
          />
        ) : null}
        {onCards && tab !== 'html' && cards ? (
          <CardStudio
            tab={tab as CardTab}
            copy={copy}
            query={typed}
            policy={policy}
            names={names}
            prefs={prefs}
            update={update}
            items={own}
            offline={offline}
            onTab={(t) => {
              setQuery('');
              setTab(t);
            }}
            onHtml={(x) => {
              setQuery('');
              setOwnHtml(x);
              setTab('html');
            }}
            onSend={sendCard}
          />
        ) : null}
        <div
          className={cn(
            'flex min-h-0 flex-1 flex-col md:flex-row',
            (making || onCards) && 'hidden',
          )}
        >
          <nav
            aria-label={
              tab === 'favourites' ? 'Collections' : sticking ? 'Sticker packs' : 'Categories'
            }
            className="scroll-fade-x flex shrink-0 gap-1 overflow-x-auto border-b border-border p-2 md:w-56 md:flex-col md:overflow-y-auto md:overflow-x-hidden md:border-b-0 md:border-r md:p-3"
          >
            {sticking ? (
              <StickerNav
                lib={stickerLib}
                view={typed ? null : pack}
                chip={chip}
                recents={prefs.recent.some((r) => /^[sm]:/.test(r))}
                onView={(v) => {
                  setQuery('');
                  setPack(v);
                }}
                onCreate={() => setMaking({ spec: NEW_STICKER, mine: null })}
              />
            ) : tab === 'favourites' ? (
              <>
                <button
                  type="button"
                  aria-pressed={collection === 'favourites'}
                  onClick={() => setCollection('favourites')}
                  className={chip(collection === 'favourites')}
                >
                  <Star className="size-4" /> All favourites
                </button>
                {prefs.collections.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={collection === c.id}
                    onClick={() => setCollection(c.id)}
                    className={chip(collection === c.id)}
                  >
                    <span className="truncate">{c.name}</span>
                    <span className="ml-auto text-meta text-text-subtle">{c.refs.length}</span>
                  </button>
                ))}
              </>
            ) : (
              <>
                {recentNow.length ? (
                  <button
                    type="button"
                    aria-pressed={!typed && category === 'recent'}
                    onClick={() => {
                      recent.current = recentNow;
                      setQuery('');
                      setCategory('recent');
                    }}
                    className={chip(!typed && category === 'recent')}
                  >
                    <Clock className="size-4" /> Recently used
                  </button>
                ) : null}
                {lib?.EMOJI_CATEGORIES.filter((c) => lib.emojiInCategory(c.id, kind).length).map(
                  (c) => (
                    <button
                      key={c.id}
                      type="button"
                      data-category={c.id}
                      aria-pressed={!typed && category === c.id}
                      onClick={() => {
                        setQuery('');
                        setCategory(c.id);
                      }}
                      className={chip(!typed && category === c.id)}
                    >
                      <span aria-hidden className="text-base leading-none">
                        {c.icon}
                      </span>
                      <span className="truncate">{c.name}</span>
                    </button>
                  ),
                )}
              </>
            )}
          </nav>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex items-center justify-between gap-3 px-4 pt-3">
              <p className="truncate text-label font-semibold text-text" aria-live="polite">
                {sticking
                  ? typed
                    ? `${tiles.length} sticker${tiles.length === 1 ? '' : 's'}`
                    : pack === 'mine'
                      ? 'My stickers'
                      : pack === 'recent'
                        ? 'Recently used'
                        : pack === 'favourites'
                          ? 'Favourite stickers'
                          : stickerLib?.STUDIO_STICKER_PACKS.find((p) => p.id === pack)?.name
                  : typed
                    ? `${picks.length} result${picks.length === 1 ? '' : 's'}`
                    : tab === 'favourites'
                      ? (current?.name ?? 'All favourites')
                      : category === 'recent'
                        ? 'Recently used'
                        : lib?.EMOJI_CATEGORIES.find((c) => c.id === category)?.name}
              </p>
              {tab === 'favourites' && current ? (
                <button
                  type="button"
                  onClick={() => {
                    setCollection('favourites');
                    update((p) => ({
                      ...p,
                      collections: p.collections.filter((c) => c.id !== current.id),
                    }));
                  }}
                  className="flex items-center gap-1.5 text-meta text-text-muted hover:text-danger"
                >
                  <Trash2 className="size-3.5" /> Delete collection
                </button>
              ) : tab === 'emoji' || tab === '3d' ? (
                <div role="radiogroup" aria-label="Skin tone" className="flex shrink-0 gap-2">
                  {TONE_SWATCHES.map((c, i) => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={prefs.tone === i}
                      aria-label={`${TONE_NAMES[i]} skin tone`}
                      title={TONE_NAMES[i]}
                      onClick={() => update((p) => ({ ...p, tone: i }))}
                      className={cn(
                        'size-6 rounded-full ring-offset-2 ring-offset-surface',
                        prefs.tone === i && 'ring-2 ring-accent',
                      )}
                      style={{ background: c }}
                    />
                  ))}
                </div>
              ) : null}
            </div>
            <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
              {tab === 'favourites' && tiles.length ? stickerGrid : null}
              {sticking ? (
                stickerLib ? (
                  stickerGrid
                ) : (
                  <p className="py-14 text-center text-label text-text-muted" role="status">
                    Loading stickers…
                  </p>
                )
              ) : tab === 'favourites' && tiles.length && !picks.length ? null : lib ? (
                <EmojiGrid
                  picks={picks}
                  lib={lib}
                  prefs={prefs}
                  update={update}
                  onPick={pick}
                  label="Emoji"
                  empty={
                    typed
                      ? kind === 'all'
                        ? `Nothing matches “${typed}”.`
                        : `No ${kind === '3d' ? '3D' : 'animated'} emoji match “${typed}”. Try the Emojis tab.`
                      : 'Right-click an emoji (or press and hold) to save it here.'
                  }
                />
              ) : (
                <p className="py-14 text-center text-label text-text-muted" role="status">
                  Loading emoji…
                </p>
              )}
            </div>
            {sticking ? (
              <p className="flex h-11 shrink-0 items-center border-t border-border px-4 text-meta text-text-muted">
                Click a sticker to send it. Use the pencil to make it your own.
              </p>
            ) : tab === 'emoji' && !tray.length ? (
              <p className="flex h-11 items-center gap-2 border-t border-border px-4 text-meta text-text-muted">
                {added ? (
                  <>
                    Added to your message: <span className="truncate text-base">{added}</span>
                  </>
                ) : (
                  'Click an emoji to add it to your message.'
                )}
              </p>
            ) : (
              <Tray
                items={tray}
                words={words}
                effect={effect}
                busy={busy}
                offline={offline}
                onWords={setWords}
                onEffect={setEffect}
                onRemove={(i) => setTray((t) => t.filter((_, n) => n !== i))}
                onSend={send}
              />
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Tray({
  items,
  words,
  effect,
  busy,
  offline,
  onWords,
  onEffect,
  onRemove,
  onSend,
}: {
  items: EmojiArtItem[];
  words: string;
  effect: EmojiEffect;
  busy: boolean;
  offline: boolean;
  onWords: (w: string) => void;
  onEffect: (e: EmojiEffect) => void;
  onRemove: (i: number) => void;
  onSend: () => void;
}) {
  if (!items.length)
    return (
      <p className="flex h-11 items-center border-t border-border px-4 text-meta text-text-muted">
        Click emoji to build your message, up to {MAX_EMOJI_ART} at a time.
      </p>
    );
  return (
    <div
      data-testid="studio-tray"
      className="flex flex-col gap-2 border-t border-border bg-surface-raised px-4 py-3"
    >
      <div className="flex items-center gap-3">
        <div className="scroll-fade-x flex min-w-0 flex-1 gap-1 overflow-x-auto py-1">
          {items.map((x, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Remove ${x.e}`}
              title="Remove"
              onClick={() => onRemove(i)}
              className="shrink-0 rounded-md p-0.5 hover:bg-surface"
            >
              <span
                className={cn('sc-emo block', effectClass(effect))}
                style={{ animationDelay: `${i * -0.35}s` }}
              >
                <EmojiArt emoji={x.e} style={x.s} size={40} />
              </span>
            </button>
          ))}
        </div>
        <label className="flex shrink-0 items-center gap-2 text-meta text-text-muted">
          Movement
          <select
            value={effect}
            onChange={(e) => onEffect(e.target.value as EmojiEffect)}
            className="h-9 rounded-md border border-border bg-surface px-2 text-label text-text"
          >
            {EMOJI_EFFECTS.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          onSend();
        }}
      >
        <input
          value={words}
          onChange={(e) => onWords(e.target.value)}
          maxLength={Math.min(500, MAX_MESSAGE_LENGTH)}
          placeholder="Add words (optional)"
          aria-label="Words under the emoji"
          className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 text-label text-text outline-none focus:border-accent"
        />
        <Button type="submit" loading={busy} data-testid="studio-send">
          <Send /> {offline ? 'Send when online' : 'Send'}
        </Button>
      </form>
    </div>
  );
}
