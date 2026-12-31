'use client';
import * as React from 'react';
import { ArrowLeft, Pencil, Plus, Save, Sparkles, Trash2 } from 'lucide-react';
import {
  CARD_AMBIENTS,
  CARD_TUNES,
  CreativeMessageSchema,
  GREETING_CATEGORIES,
  GREETING_OCCASIONS,
  GREETING_TONES,
  GreetingOccasionIdSchema,
  LibraryOccasionSchema,
  OCCASION_OBJECTS,
  greetingOccasion,
  type CardDesign,
  type CreativeMessage,
  type HtmlCard,
  type LibraryDesign,
  type LibraryEntry,
  type LibraryEntryList,
  type LibraryFromLink,
  type LibraryKind,
  type LibraryOccasion,
  type LibrarySticker,
} from '@sampledge/contracts';
import {
  Button,
  Input,
  StateView,
  Switch,
  Textarea,
  cn,
  useToast,
  LogoLoader,
} from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useCardStudio } from '@/lib/cards';
import { useCreativeUpload, useEmojiLibrary, useStickerLibrary } from '@/lib/creative';
import { CardArt, PlayableCard } from '../creative/card';
import { EmojiArt } from '../creative/emoji-art';
import { HtmlFrame } from '../creative/html-card';
import { StickerArt } from '../creative/sticker';
import { NEW_STICKER, StickerMaker } from '../creative/sticker-maker';
import { errorText, usePlatformChange } from './api';
import { ConfirmDialog } from './confirm-dialog';

const KINDS: { id: LibraryKind; name: string; one: string; about: string }[] = [
  {
    id: 'occasion',
    name: 'Occasions',
    one: 'occasion',
    about:
      'A festival or special day with its words, colours and emoji. Its greeting cards, 3D cards and HTML cards are made from that by themselves.',
  },
  {
    id: 'design',
    name: 'Designs',
    one: 'design',
    about:
      'A finished card. Make it in the Creative Studio of any chat, share it as a link, and paste that link here.',
  },
  {
    id: 'sticker',
    name: 'Stickers',
    one: 'sticker',
    about: 'A sticker made from a 3D emoji, a photo or a GIF, in a pack that exists or a new one.',
  },
];
const field = 'flex min-w-0 flex-col gap-1.5 text-meta font-semibold text-text-muted';
const control =
  'h-10 w-full min-w-0 rounded-lg border border-border bg-surface px-2.5 text-label font-normal text-text outline-none focus:border-accent';

const NEW_OCCASION: LibraryOccasion = {
  id: '',
  name: '',
  category: 'india',
  emoji: '🎉',
  months: [],
  titles: [''],
  messages: [{ tone: 'warm', text: '' }],
  keywords: [],
  quiet: false,
  look: {
    a: '#5b1a6e',
    b: '#f0568c',
    c: '#ffe3c2',
    art: ['🎉', '🎁', '✨', '🎈', '🌸'],
    ambient: 'confetti',
    fall: [],
    obj: 'gift',
    tune: 'none',
  },
};

/** "Kite Day" becomes kite-day, or kite-day-2 when that is taken. */
function idFor(name: string, taken: (id: string) => boolean): string {
  const base =
    name
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 34)
      .replace(/-+$/, '') || 'item';
  const start = base.length < 2 ? `${base}-1` : base;
  let id = start;
  for (let n = 2; taken(id); n++) id = `${start}-${n}`;
  return id;
}

type Editing =
  | { kind: 'occasion'; data: LibraryOccasion; live: boolean }
  | { kind: 'design'; data: LibraryDesign | null; live: boolean }
  | { kind: 'sticker'; data: LibrarySticker | null; live: boolean };

/**
 * Console → Platform configuration → Creative library (docs/creative-studio.md → Adding to the
 * library): new occasions, designs and stickers for everyone, live at once in every open app.
 */
export function CreativeLibraryTab({ online }: { online: boolean }) {
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const [entries, setEntries] = React.useState<LibraryEntry[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [kind, setKind] = React.useState<LibraryKind>('occasion');
  const [editing, setEditing] = React.useState<Editing | null>(null);
  const [removing, setRemoving] = React.useState<LibraryEntry | null>(null);
  const call = React.useCallback(
    async <T,>(method: string, path = '', body?: unknown) =>
      apiRequest<T>(method, `/v1/platform/creative-library${path}`, {
        token: await getAccessToken(),
        ...(body === undefined ? {} : { body }),
      }),
    [getAccessToken],
  );
  const load = React.useCallback(async () => {
    try {
      setEntries((await call<LibraryEntryList>('GET')).entries);
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }, [call]);
  React.useEffect(() => void load(), [load]);
  usePlatformChange(['content'], () => void load());

  if (error)
    return (
      <StateView
        state="error"
        title="Couldn’t load the library"
        description={error}
        action={
          <Button size="sm" variant="secondary" onClick={() => void load()}>
            Try again
          </Button>
        }
      />
    );
  if (!entries) return <LogoLoader label="Loading…" />;

  const put = async (entry: Pick<LibraryEntry, 'kind' | 'data' | 'live'>) => {
    const r = await call<LibraryEntryList>('PUT', `/${entry.kind}/${entry.data.id}`, {
      live: entry.live,
      data: entry.data,
    });
    setEntries(r.entries);
    setEditing(null);
    toast({
      title: entry.live
        ? 'Published. It is in every open app now.'
        : 'Saved as a draft. Nobody else sees it.',
      tone: 'success',
    });
  };
  const save = (entry: Parameters<typeof put>[0]) =>
    put(entry).catch((e) =>
      toast({ title: 'Not saved', description: errorText(e), tone: 'danger' }),
    );
  const newId = (name: string) =>
    idFor(
      name,
      (id) =>
        GreetingOccasionIdSchema.safeParse(id).success ||
        entries.some((x) => x.kind === kind && x.data.id === id),
    );
  const occasions = [
    ...entries.flatMap((x) => (x.kind === 'occasion' ? [x.data] : [])),
    ...GREETING_OCCASIONS,
  ].map((o) => ({ id: o.id as string, name: o.name }));
  const about = KINDS.find((k) => k.id === kind)!;
  const shown = entries.filter((x) => x.kind === kind);

  if (editing?.kind === 'occasion')
    return (
      <OccasionEditor
        start={editing.data}
        live={editing.live}
        online={online}
        onBack={() => setEditing(null)}
        onSave={(o, live) =>
          save({ kind: 'occasion', live, data: { ...o, id: o.id || newId(o.name) } })
        }
      />
    );
  if (editing?.kind === 'design')
    return (
      <DesignEditor
        start={editing.data}
        live={editing.live}
        online={online}
        occasions={occasions}
        fromLink={async (link) =>
          (await call<LibraryFromLink>('GET', `/from-link?link=${encodeURIComponent(link)}`))
            .creative
        }
        onBack={() => setEditing(null)}
        onSave={(d, live) =>
          save({ kind: 'design', live, data: { ...d, id: d.id || newId(d.name) } })
        }
      />
    );
  if (editing?.kind === 'sticker')
    return (
      <StickerEditor
        start={editing.data}
        online={online}
        packs={[...new Set(entries.flatMap((x) => (x.kind === 'sticker' ? [x.data.pack] : [])))]}
        onBack={() => setEditing(null)}
        onSave={(s) =>
          put({
            kind: 'sticker',
            live: editing.data ? editing.live : true,
            data: { ...s, id: s.id || newId(s.name) },
          })
        }
      />
    );

  return (
    <div className="flex flex-col gap-5" data-testid="creative-library">
      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Sparkles className="size-5 text-accent" />
          <h2 className="flex-1 text-title font-semibold text-text">Creative library</h2>
          <Button
            disabled={!online}
            data-testid="library-add"
            onClick={() =>
              setEditing(
                kind === 'occasion'
                  ? { kind, data: NEW_OCCASION, live: false }
                  : { kind, data: null, live: false },
              )
            }
          >
            <Plus /> Add {about.one === 'occasion' ? 'an' : 'a'} {about.one}
          </Button>
        </div>
        <p className="mt-1 text-body text-text-muted">
          What everyone finds in the Creative Studio beside what SampConnect brings along. Published
          items appear at once in every open app, on the web and on phones, without an update.
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Kind">
          {KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              aria-pressed={kind === k.id}
              data-kind={k.id}
              onClick={() => setKind(k.id)}
              className={cn(
                'h-9 rounded-full border px-4 text-label font-semibold transition-colors',
                kind === k.id
                  ? 'border-accent bg-accent text-accent-fg'
                  : 'border-border text-text-muted hover:text-text',
              )}
            >
              {k.name} ({entries.filter((x) => x.kind === k.id).length})
            </button>
          ))}
        </div>
        <p className="mt-2 text-label text-text-muted">{about.about}</p>
      </div>
      {shown.length ? (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-4">
          {shown.map((x) => (
            <li
              key={x.data.id}
              data-testid={`library-${x.kind}-${x.data.id}`}
              className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-3"
            >
              <Preview entry={x} />
              <div className="min-w-0">
                <p className="truncate text-label font-semibold text-text">{x.data.name}</p>
                <p className="truncate text-meta text-text-muted">
                  {x.kind === 'occasion'
                    ? GREETING_CATEGORIES.find((c) => c.id === x.data.category)!.name
                    : x.kind === 'design'
                      ? (occasions.find((o) => o.id === x.data.occasionId)?.name ??
                        'Its occasion was removed')
                      : x.data.pack}
                </p>
              </div>
              <div className="mt-auto flex items-center gap-1">
                <label className="flex flex-1 items-center gap-2 text-meta text-text-muted">
                  <Switch
                    size="sm"
                    label={`Publish ${x.data.name}`}
                    checked={x.live}
                    disabled={!online}
                    onChange={(live) => void save({ ...x, live })}
                  />
                  {x.live ? 'Published' : 'Draft'}
                </label>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Edit ${x.data.name}`}
                  onClick={() => setEditing(x)}
                >
                  <Pencil />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Remove ${x.data.name}`}
                  disabled={!online}
                  onClick={() => setRemoving(x)}
                >
                  <Trash2 />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-2xl border border-dashed border-border py-12 text-center text-label text-text-muted">
          Nothing added yet.
        </p>
      )}
      {removing ? (
        <ConfirmDialog
          title={`Remove ${removing.data.name}?`}
          what={
            removing.kind === 'occasion'
              ? 'Its cards leave the library, and so do the designs added for it. Cards people already sent or saved stay.'
              : 'It leaves the library. What people already sent or saved stays.'
          }
          action="Remove"
          needsReason={false}
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            const r = await call<LibraryEntryList>(
              'DELETE',
              `/${removing.kind}/${removing.data.id}`,
            );
            setEntries(r.entries);
            setRemoving(null);
          }}
        />
      ) : null}
    </div>
  );
}

const Preview = React.memo(function Preview({ entry }: { entry: LibraryEntry }) {
  const lib = useCardStudio(entry.kind === 'occasion');
  const card = React.useMemo(
    () =>
      entry.kind === 'occasion' && lib
        ? lib.drawCard(entry.data, entry.data.look, lib.stylesFor(entry.data)[0]!)
        : null,
    [entry, lib],
  );
  if (entry.kind === 'sticker')
    return (
      <div className="flex justify-center rounded-xl bg-surface-sunken py-4">
        <StickerArt spec={entry.data.spec} size={132} />
      </div>
    );
  if (entry.kind === 'design') return <DesignArt creative={entry.data.creative} />;
  return card ? <CardArt card={card} mode="still" /> : <div className="aspect-[3/4]" />;
});

function DesignArt({ creative }: { creative: LibraryDesign['creative'] }) {
  return creative.kind === 'card' ? (
    <CardArt card={creative.card} mode="still" />
  ) : (
    <HtmlFrame card={creative.card} still className="border border-border" />
  );
}

/** The frame every editor sits in: what it looks like on one side, what to fill in on the other. */
function Editor({
  title,
  onBack,
  preview,
  wide,
  children,
}: {
  title: string;
  onBack: () => void;
  preview: React.ReactNode;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeft /> Creative library
        </Button>
        <h2 className="min-w-0 truncate text-title font-semibold text-text">{title}</h2>
      </div>
      <div
        className={cn(
          'grid items-start gap-5',
          wide ? 'xl:grid-cols-[1fr_1.2fr]' : 'lg:grid-cols-[20rem_1fr]',
        )}
      >
        <div className="rounded-2xl border border-border bg-surface-raised p-4 lg:sticky lg:top-0">
          {preview}
        </div>
        <div className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4">
          {children}
        </div>
      </div>
    </div>
  );
}

function SaveButtons({
  live,
  problem,
  online,
  onSave,
}: {
  live: boolean;
  /** What is still missing, or null. */
  problem: string | null;
  online: boolean;
  onSave: (live: boolean) => Promise<unknown>;
}) {
  const [busy, setBusy] = React.useState<'draft' | 'live' | null>(null);
  const go = async (to: boolean) => {
    setBusy(to ? 'live' : 'draft');
    await onSave(to);
    setBusy(null);
  };
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
      <p className="mr-auto text-meta text-text-muted" role="status">
        {online ? problem : 'Saving needs a connection.'}
      </p>
      <Button
        variant="secondary"
        disabled={!online || !!problem || !!busy}
        loading={busy === 'draft'}
        onClick={() => void go(false)}
        data-testid="library-draft"
      >
        {live ? 'Unpublish' : 'Save as a draft'}
      </Button>
      <Button
        disabled={!online || !!problem || !!busy}
        loading={busy === 'live'}
        onClick={() => void go(true)}
        data-testid="library-publish"
      >
        <Save /> {live ? 'Save' : 'Publish'}
      </Button>
    </div>
  );
}

function OccasionEditor({
  start,
  live,
  online,
  onBack,
  onSave,
}: {
  start: LibraryOccasion;
  live: boolean;
  online: boolean;
  onBack: () => void;
  onSave: (o: LibraryOccasion, live: boolean) => Promise<unknown>;
}) {
  const [o, setO] = React.useState(start);
  const [titles, setTitles] = React.useState(start.titles.join('\n'));
  const [keywords, setKeywords] = React.useState((start.keywords ?? []).join(', '));
  const lib = useCardStudio();
  const set = (part: Partial<LibraryOccasion>) => setO((x) => ({ ...x, ...part }));
  const look = (part: Partial<LibraryOccasion['look']>) =>
    setO((x) => ({ ...x, look: { ...x.look, ...part } }));
  const lines = (s: string, by: RegExp) =>
    s
      .split(by)
      .map((x) => x.trim())
      .filter(Boolean);
  const falls = o.look.ambient === 'fall' || o.look.ambient === 'rise';
  const ready: LibraryOccasion = {
    ...o,
    emoji: o.look.art[0]!,
    titles: lines(titles, /\n/),
    keywords: lines(keywords, /,/),
    messages: o.messages.filter((m) => m.text.trim()),
    look: { ...o.look, fall: falls ? (o.look.fall.length ? o.look.fall : [o.look.art[0]!]) : [] },
  };
  const checked = LibraryOccasionSchema.safeParse({ ...ready, id: o.id || 'new' });
  const drawn = JSON.stringify(ready);
  const cards = React.useMemo((): CardDesign[] => {
    if (!lib) return [];
    const x = JSON.parse(drawn) as LibraryOccasion;
    const full = {
      ...x,
      id: x.id || 'new',
      name: x.name.trim() || 'New occasion',
      titles: x.titles.length
        ? x.titles.map((t) => t.slice(0, 80))
        : [x.name.trim() || 'Your headline'],
      messages: x.messages.length
        ? x.messages
        : [{ tone: 'warm' as const, text: 'Your message stands here.' }],
    };
    return lib
      .stylesFor(full)
      .map((style) => lib.drawCard(full, full.look, style, { to: 'Asha', from: 'Kabir' }));
  }, [lib, drawn]);
  return (
    <Editor
      wide
      title={start.id ? start.name : 'New occasion'}
      onBack={onBack}
      preview={
        <>
          <p className="mb-3 text-label text-text-muted">
            {cards.length} cards made from this, and every HTML layout. The preview follows as you
            type.
          </p>
          <div
            className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3"
            data-testid="occasion-preview"
          >
            {cards.map((c) => (
              <CardArt key={c.style} card={c} mode="still" />
            ))}
          </div>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={field}>
          Name
          <Input
            value={o.name}
            maxLength={60}
            placeholder="Kite Day"
            data-testid="occasion-name"
            onChange={(e) => set({ name: e.target.value })}
          />
        </label>
        <label className={field}>
          Where it is listed
          <select
            className={control}
            value={o.category}
            onChange={(e) => set({ category: e.target.value as LibraryOccasion['category'] })}
          >
            {GREETING_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <fieldset>
        <legend className="mb-1.5 text-meta font-semibold text-text-muted">
          Months it falls in, for “Coming up”. None means all year.
        </legend>
        <div className="flex flex-wrap gap-1.5">
          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
            const on = o.months.includes(m);
            return (
              <button
                key={m}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  set({
                    months: on
                      ? o.months.filter((x) => x !== m)
                      : [...o.months, m].sort((a, b) => a - b),
                  })
                }
                className={cn(
                  'h-8 w-12 rounded-full border text-meta font-semibold',
                  on
                    ? 'border-accent bg-accent text-accent-fg'
                    : 'border-border text-text-muted hover:text-text',
                )}
              >
                {new Date(2024, m - 1, 1).toLocaleDateString(undefined, { month: 'short' })}
              </button>
            );
          })}
        </div>
      </fieldset>
      <label className={field}>
        Headlines, one on each line. Different cards use different ones.
        <Textarea
          rows={2}
          value={titles}
          placeholder={'Happy Kite Day\nFly high'}
          data-testid="occasion-titles"
          onChange={(e) => setTitles(e.target.value)}
        />
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-meta font-semibold text-text-muted">Messages</legend>
        {o.messages.map((m, i) => {
          const put = (part: Partial<typeof m>) =>
            set({ messages: o.messages.map((x, n) => (n === i ? { ...x, ...part } : x)) });
          return (
            <div key={i} className="flex flex-wrap items-start gap-2 sm:flex-nowrap">
              <select
                aria-label={`Tone of message ${i + 1}`}
                className={cn(control, 'sm:w-40')}
                value={m.tone}
                onChange={(e) => put({ tone: e.target.value as typeof m.tone })}
              >
                {GREETING_TONES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <Textarea
                aria-label={`Message ${i + 1}`}
                rows={2}
                maxLength={400}
                value={m.text}
                placeholder="May your year fly as high as your kite."
                className="min-w-0 flex-1"
                onChange={(e) => put({ text: e.target.value })}
              />
              {o.messages.length > 1 ? (
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Remove message ${i + 1}`}
                  onClick={() => set({ messages: o.messages.filter((_, n) => n !== i) })}
                >
                  <Trash2 />
                </Button>
              ) : null}
            </div>
          );
        })}
        {o.messages.length < 6 ? (
          <Button
            size="sm"
            variant="outline"
            className="self-start"
            onClick={() =>
              set({
                messages: [
                  ...o.messages,
                  {
                    tone:
                      GREETING_TONES.find((t) => !o.messages.some((m) => m.tone === t.id))?.id ??
                      'warm',
                    text: '',
                  },
                ],
              })
            }
          >
            <Plus /> Another message
          </Button>
        ) : null}
      </fieldset>
      <EmojiFive value={o.look.art} onChange={(art) => look({ art })} />
      <div className="grid grid-cols-3 gap-4">
        {(
          [
            ['a', 'Deep colour'],
            ['b', 'Bright colour'],
            ['c', 'Light colour'],
          ] as const
        ).map(([k, name]) => (
          <label key={k} className={field}>
            {name}
            <input
              type="color"
              value={o.look[k]}
              onChange={(e) => look({ [k]: e.target.value })}
              className="h-10 w-full cursor-pointer rounded-lg border border-border bg-surface p-1"
            />
          </label>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Choose
          name="Movement"
          list={CARD_AMBIENTS}
          value={o.look.ambient}
          onChange={(ambient) => look({ ambient })}
        />
        <Choose
          name="3D object"
          list={OCCASION_OBJECTS}
          value={o.look.obj}
          onChange={(obj) => look({ obj })}
        />
        <Choose
          name="Music"
          list={CARD_TUNES}
          value={o.look.tune}
          onChange={(tune) => look({ tune })}
        />
      </div>
      <label className={field}>
        Other words people may search for, with commas between
        <Input
          value={keywords}
          placeholder="wind, sky, uttarayan"
          onChange={(e) => setKeywords(e.target.value)}
        />
      </label>
      <label className="flex items-center gap-2 text-label text-text">
        <Switch label="A quiet occasion" checked={!!o.quiet} onChange={(quiet) => set({ quiet })} />
        A quiet occasion, such as condolences: no movement, music or openings
      </label>
      <SaveButtons
        live={live}
        online={online}
        problem={
          checked.success
            ? null
            : !o.name.trim()
              ? 'Give the occasion a name.'
              : !ready.titles.length
                ? 'Write at least one headline.'
                : !ready.messages.length
                  ? 'Write at least one message.'
                  : (checked.error.issues[0]?.message ?? 'Check the form.')
        }
        onSave={(to) => onSave({ ...ready, name: o.name.trim() }, to)}
      />
    </Editor>
  );
}

function Choose<T extends string>({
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
    <label className={field}>
      {name}
      <select className={control} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {list.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Five 3D emoji; tap one, then what should stand there instead. */
function EmojiFive({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const lib = useEmojiLibrary();
  const [at, setAt] = React.useState(0);
  const [query, setQuery] = React.useState('');
  const found = React.useMemo(
    () => lib?.searchEmojiLibrary(query.trim() || 'celebration', '3d', 40) ?? [],
    [lib, query],
  );
  return (
    <fieldset className="rounded-xl border border-border p-3">
      <legend className="px-1 text-meta font-semibold text-text-muted">
        Emoji on the cards, the main one first
      </legend>
      <div className="flex flex-wrap items-center gap-2">
        {value.map((e, i) => (
          <button
            key={i}
            type="button"
            aria-label={`Picture ${i + 1}: ${lib?.libraryEmoji(e)?.name ?? e}`}
            aria-pressed={at === i}
            data-testid={`emoji-slot-${i}`}
            onClick={() => setAt(i)}
            className={cn(
              'flex size-12 items-center justify-center rounded-xl border',
              at === i ? 'border-accent bg-accent-soft' : 'border-border',
            )}
          >
            <EmojiArt emoji={e} style="3d" size={34} />
          </button>
        ))}
        <Input
          value={query}
          aria-label="Search 3D emoji"
          placeholder="Search 3D emoji"
          data-testid="emoji-search"
          className="min-w-40 flex-1"
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="mt-2 grid max-h-24 grid-cols-[repeat(auto-fill,minmax(2.5rem,1fr))] gap-1 overflow-y-auto">
        {found.map((x) => (
          <button
            key={x.e}
            type="button"
            aria-label={x.name}
            title={x.name}
            data-emoji={x.e}
            onClick={() => {
              onChange(value.map((e, i) => (i === at ? x.e : e)));
              setAt((at + 1) % value.length);
            }}
            className="flex h-10 items-center justify-center rounded-md hover:bg-surface-raised"
          >
            <EmojiArt emoji={x.e} style="3d" size={28} />
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function DesignEditor({
  start,
  live,
  online,
  occasions,
  fromLink,
  onBack,
  onSave,
}: {
  start: LibraryDesign | null;
  live: boolean;
  online: boolean;
  occasions: { id: string; name: string }[];
  fromLink: (link: string) => Promise<CreativeMessage>;
  onBack: () => void;
  onSave: (d: LibraryDesign, live: boolean) => Promise<unknown>;
}) {
  const [creative, setCreative] = React.useState(start?.creative ?? null);
  const [name, setName] = React.useState(start?.name ?? '');
  const [occasionId, setOccasionId] = React.useState(start?.occasionId ?? '');
  const [link, setLink] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const open = async () => {
    setBusy(true);
    setError('');
    try {
      const c = CreativeMessageSchema.parse(await fromLink(link));
      if (c.kind !== 'card' && c.kind !== 'html') throw new Error('That link is not a card.');
      // A design is for everybody: whose names were on it stays behind.
      const card = { ...c.card, to: '', from: '' };
      delete card.brand;
      setCreative({ kind: c.kind, card } as LibraryDesign['creative']);
      setName((n) => n || c.card.title.slice(0, 60));
      const on = c.card.occasion;
      if (on && (greetingOccasion(on) || occasions.some((o) => o.id === on)))
        setOccasionId((x) => x || on);
      setLink('');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const shown = creative && {
    ...creative.card,
    to: 'Asha',
    from: 'Kabir',
  };
  return (
    <Editor
      title={start?.name ?? 'New design'}
      onBack={onBack}
      preview={
        !shown ? (
          <p className="py-16 text-center text-label text-text-muted">
            The design shows here once you open its link.
          </p>
        ) : creative.kind === 'card' ? (
          <PlayableCard card={shown as CardDesign} />
        ) : (
          <HtmlFrame card={shown as HtmlCard} className="border border-border" />
        )
      }
    >
      <form
        className={field}
        onSubmit={(e) => {
          e.preventDefault();
          void open();
        }}
      >
        <label htmlFor="library-link">
          {creative ? 'Use another card instead' : 'Card link'} (in the studio: More ways to send ›
          Link)
        </label>
        <div className="flex gap-2">
          <Input
            id="library-link"
            value={link}
            placeholder="https://…/card/…"
            data-testid="design-link"
            className="min-w-0 flex-1"
            onChange={(e) => setLink(e.target.value)}
          />
          <Button
            type="submit"
            variant="secondary"
            loading={busy}
            disabled={!online || !link.trim() || busy}
          >
            Open
          </Button>
        </div>
        {error ? (
          <p role="alert" className="font-normal text-danger">
            {error}
          </p>
        ) : null}
      </form>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={field}>
          Name
          <Input
            value={name}
            maxLength={60}
            data-testid="design-name"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className={field}>
          Occasion
          <select
            className={control}
            value={occasionId}
            data-testid="design-occasion"
            onChange={(e) => setOccasionId(e.target.value)}
          >
            <option value="">Choose an occasion</option>
            {occasions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-label text-text-muted">
        Names and a company strip are taken off, and pictures are copied, so the design stays even
        when its maker leaves.
      </p>
      <SaveButtons
        live={live}
        online={online}
        problem={
          !creative
            ? 'Open a card link first.'
            : name.trim().length < 2
              ? 'Give the design a name.'
              : !occasionId
                ? 'Choose an occasion.'
                : null
        }
        onSave={(to) =>
          onSave({ id: start?.id ?? '', name: name.trim(), occasionId, creative: creative! }, to)
        }
      />
    </Editor>
  );
}

function StickerEditor({
  start,
  online,
  packs,
  onBack,
  onSave,
}: {
  start: LibrarySticker | null;
  online: boolean;
  packs: string[];
  onBack: () => void;
  onSave: (s: LibrarySticker) => Promise<void>;
}) {
  const emoji = useEmojiLibrary();
  const stickers = useStickerLibrary(true);
  const upload = useCreativeUpload();
  const [name, setName] = React.useState(start?.name ?? '');
  const [pack, setPack] = React.useState(start?.pack ?? '');
  const names = [
    ...new Set([...packs, ...(stickers?.STUDIO_STICKER_PACKS.map((p) => p.name) ?? [])]),
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 rounded-2xl border border-border bg-surface p-4 sm:grid-cols-2">
        <label className={field}>
          Name, also used by the search
          <Input
            value={name}
            maxLength={60}
            placeholder="Flying kite"
            data-testid="sticker-name"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className={field}>
          Pack (choose one, or type a new name)
          <Input
            value={pack}
            maxLength={30}
            list="sticker-packs"
            placeholder="Kites"
            data-testid="sticker-pack"
            onChange={(e) => setPack(e.target.value)}
          />
          <datalist id="sticker-packs">
            {names.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </label>
      </div>
      <div className="flex min-h-[34rem] flex-col overflow-hidden rounded-2xl border border-border bg-surface">
        <StickerMaker
          start={start?.spec ?? NEW_STICKER}
          editing={null}
          lib={emoji}
          offline={!online}
          items={{
            upload,
            save: async (x) => {
              if (name.trim().length < 2) throw new Error('Give the sticker a name first.');
              if (pack.trim().length < 2) throw new Error('Choose a pack first.');
              if (x.kind === 'sticker')
                await onSave({
                  id: start?.id ?? '',
                  name: name.trim(),
                  pack: pack.trim(),
                  spec: x.data as LibrarySticker['spec'],
                });
              return undefined as never;
            },
          }}
          onDone={(saved) => {
            if (!saved) onBack();
          }}
        />
      </div>
    </div>
  );
}
