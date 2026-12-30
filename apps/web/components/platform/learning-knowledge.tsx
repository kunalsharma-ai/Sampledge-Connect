'use client';
import * as React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  LEARN_ART,
  LEARN_GENRES,
  LEARN_GENRE_IDS,
  LearnCollectionSchema,
  learnGenreName,
  LEARN_LANDING,
  LEARN_NEWS_CATS,
  LEARN_NEWS_CAT_IDS,
  isLearnArt,
  learnLanding,
  type LearnBookRow,
  type LearnCollection,
  type LearnGenre,
  type LearnHubBanner,
  type LearnKnowledgePolicy,
  type LearnNewsDeskItem,
} from '@sampledge/contracts';
import { Button, Field, Input, Switch } from '@sampledge/ui';
import { query, useSettled } from '../learning/ask';
import { artUrl } from '../learning/cover';
import { Choose, Text, useDraft } from './learning-online';
import { NotYet, Order, Tag, card, move, select, useDesk, type Call } from './learning-parts';

/** Console → Learning Hub → Knowledge Hub: its banners, landing page and collections. */
type Desk = { policy: LearnKnowledgePolicy };
const TO: readonly (readonly [LearnHubBanner['to'], string])[] = [
  ['news', 'Daily News'],
  ['books', 'E-Books'],
  ['cat', 'A news category'],
  ['genre', 'A genre'],
  ['collection', 'A collection'],
  ['book', 'One book'],
  ['article', 'One article'],
  ['none', 'Nothing, only a message'],
];
const newId = (has: readonly { id: string }[], base: string) => {
  let n = has.length + 1;
  while (has.some((x) => x.id === `${base}-${n}`)) n++;
  return `${base}-${n}`;
};

export function KnowledgeDesk({ call, online }: { call: Call; online: boolean }) {
  // This address answers with the policy itself.
  const ask = React.useCallback<Call>(
    async <T,>(m: string, p: string, b?: unknown) =>
      ({ policy: await call<LearnKnowledgePolicy>(m, p, b) }) as T,
    [call],
  );
  const { data: desk, setData, error, load } = useDesk<Desk>(ask, 'knowledge');
  const { draft, set, bar } = useDraft<LearnKnowledgePolicy, Desk>('knowledge', ask, desk, setData);
  if (!desk || !draft) return <NotYet error={error} retry={load} />;
  const rows = learnLanding(draft);
  const banner = (id: string, p: Partial<LearnHubBanner>) =>
    set({ banners: draft.banners.map((b) => (b.id === id ? { ...b, ...p } : b)) });
  const col = (id: string, p: Partial<LearnCollection>) =>
    set({ collections: draft.collections.map((c) => (c.id === id ? { ...c, ...p } : c)) });
  return (
    <div className="space-y-5" data-testid="knowledge-desk">
      <section className={card}>
        <h2 className="text-h3 text-text">Landing page of the Knowledge Hub</h2>
        <Text>
          Rows without content stay hidden on their own. Featured stories and books are chosen with
          the star under News and E-books.
        </Text>
        <ul className="mt-2 divide-y divide-border">
          {rows.map((r, i) => (
            <li key={r.id} className="flex items-center gap-2 py-1.5">
              <Order
                i={i}
                n={rows.length}
                name={LEARN_LANDING[r.id]}
                onMove={(d) => set({ rows: move(rows, i, d) })}
              />
              <span className="flex-1 text-label text-text">{LEARN_LANDING[r.id]}</span>
              <Switch
                label={`Show ${LEARN_LANDING[r.id]}`}
                checked={r.on}
                onChange={(on) => set({ rows: rows.map((x) => (x.id === r.id ? { ...x, on } : x)) })}
              />
            </li>
          ))}
        </ul>
      </section>

      <section className={card}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-h3 text-text">Banners</h2>
            <Text>They stand at the top of the landing page, between two dates if you set them.</Text>
          </div>
          <Button
            variant="secondary"
            disabled={draft.banners.length >= 12}
            data-testid="banner-add"
            onClick={() =>
              set({
                banners: [
                  ...draft.banners,
                  {
                    id: newId(draft.banners, 'banner'),
                    title: 'New banner',
                    text: '',
                    art: 'books',
                    to: 'books',
                    target: '',
                    from: null,
                    until: null,
                    on: false,
                  },
                ],
              })
            }
          >
            <Plus aria-hidden /> Add a banner
          </Button>
        </div>
        <ul className="mt-3 divide-y divide-border">
          {draft.banners.map((b, i) => (
            <li key={b.id} className="space-y-3 py-4" data-testid="banner-row">
              <Head
                name={b.title}
                i={i}
                n={draft.banners.length}
                on={b.on}
                onMove={(d) => set({ banners: move(draft.banners, i, d) })}
                onOn={(on) => banner(b.id, { on })}
                onDelete={() => set({ banners: draft.banners.filter((x) => x.id !== b.id) })}
              />
              <div className="grid gap-3 md:grid-cols-2">
                <Line label="Title" value={b.title} most={80} onPut={(title) => banner(b.id, { title })} />
                <Line label="Text" value={b.text} most={200} onPut={(text) => banner(b.id, { text })} />
                <ArtPick value={b.art} onChange={(art) => banner(b.id, { art })} />
                <Choose
                  label="Its button opens"
                  value={b.to}
                  list={TO}
                  onChange={(to) => banner(b.id, { to, target: to === 'cat' ? 'world' : to === 'genre' ? 'classics' : to === 'collection' ? (draft.collections[0]?.id ?? '') : '' })}
                />
                {b.to === 'cat' ? (
                  <Choose label="Category" value={b.target} list={LEARN_NEWS_CAT_IDS.map((c) => [c as string, LEARN_NEWS_CATS[c]] as const)} onChange={(target) => banner(b.id, { target })} />
                ) : b.to === 'genre' ? (
                  <Choose label="Genre" value={b.target} list={LEARN_GENRE_IDS.map((g) => [g as string, LEARN_GENRES[g]] as const)} onChange={(target) => banner(b.id, { target })} />
                ) : b.to === 'collection' ? (
                  <Choose label="Collection" value={b.target} list={draft.collections.map((c) => [c.id, c.name] as const)} onChange={(target) => banner(b.id, { target })} />
                ) : b.to === 'book' || b.to === 'article' ? (
                  <Find call={call} what={b.to} chosen={b.target} onPick={(target) => banner(b.id, { target })} />
                ) : null}
                <Day label="First day (optional)" value={b.from} onChange={(from) => banner(b.id, { from })} />
                <Day label="Last day (optional)" value={b.until} onChange={(until) => banner(b.id, { until })} />
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className={card}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-h3 text-text">Book collections</h2>
            <Text>
              By genre and words, and new books join on their own; or chosen one by one, in your
              order. An empty collection is not shown.
            </Text>
          </div>
          <Button
            variant="secondary"
            disabled={draft.collections.length >= 40}
            data-testid="collection-add"
            onClick={() =>
              set({
                collections: [
                  LearnCollectionSchema.parse({
                    id: newId(draft.collections, 'collection'),
                    name: 'New collection',
                    art: 'books',
                    on: false,
                  }),
                  ...draft.collections,
                ],
              })
            }
          >
            <Plus aria-hidden /> Add a collection
          </Button>
        </div>
        <ul className="mt-3 divide-y divide-border">
          {draft.collections.map((c, i) => (
            <li key={c.id} className="space-y-3 py-4" data-testid="collection-row">
              <Head
                name={c.name}
                i={i}
                n={draft.collections.length}
                on={c.on}
                onMove={(d) => set({ collections: move(draft.collections, i, d) })}
                onOn={(on) => col(c.id, { on })}
                onDelete={() => set({ collections: draft.collections.filter((x) => x.id !== c.id) })}
              />
              <details>
                <summary className="cursor-pointer text-label font-normal text-text-muted">
                  {c.books.length
                    ? `${c.books.length} chosen ${c.books.length === 1 ? 'book' : 'books'}`
                    : [c.genre && learnGenreName(c.genre), c.words && `“${c.words}”`].filter(Boolean).join(', ') || (c.home ? 'A row of the E-Books home page, set in MADP' : 'Not filled yet')}
                </summary>
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <Line label="Name" value={c.name} most={60} onPut={(name) => col(c.id, { name })} />
                  <Line label="Text" value={c.text} most={160} onPut={(text) => col(c.id, { text })} />
                  <Choose
                    label="Genre"
                    none="Any genre"
                    value={c.genre ?? ''}
                    list={LEARN_GENRE_IDS.map((g) => [g, LEARN_GENRES[g]] as const)}
                    onChange={(g: LearnGenre) => col(c.id, { genre: g || null })}
                  />
                  <Line label="Words in the title, author or subject" value={c.words} most={80} onPut={(words) => col(c.id, { words })} />
                  <ArtPick value={c.art} onChange={(art) => col(c.id, { art })} />
                  <Find
                    call={call}
                    what="book"
                    label="Or choose the books"
                    onPick={(id) => !c.books.includes(id) && c.books.length < 60 && col(c.id, { books: [...c.books, id] })}
                  />
                </div>
                {c.books.length ? (
                  <ol className="mt-3 flex flex-wrap gap-2" aria-label={`Books of ${c.name}`}>
                    {c.books.map((id) => (
                      <Chosen key={id} call={call} id={id} onRemove={() => col(c.id, { books: c.books.filter((x) => x !== id) })} />
                    ))}
                  </ol>
                ) : null}
              </details>
            </li>
          ))}
        </ul>
      </section>
      {bar(online)}
    </div>
  ); // prettier-ignore
}

function Head({
  name,
  i,
  n,
  on,
  onMove,
  onOn,
  onDelete,
}: {
  name: string;
  i: number;
  n: number;
  on: boolean;
  onMove: (d: -1 | 1) => void;
  onOn: (on: boolean) => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Order i={i} n={n} name={name} onMove={onMove} />
      <h3 className="min-w-0 flex-1 truncate text-label text-text">{name}</h3>
      <Switch label={`Show ${name}`} checked={on} onChange={onOn} />
      <Button size="icon" variant="ghost" aria-label={`Delete ${name}`} onClick={onDelete}>
        <Trash2 aria-hidden />
      </Button>
    </div>
  );
}
function Line({
  label,
  value,
  most,
  onPut,
}: {
  label: string;
  value: string;
  most: number;
  onPut: (v: string) => void;
}) {
  const id = React.useId();
  return (
    <Field label={label} htmlFor={id}>
      <Input id={id} value={value} maxLength={most} onChange={(e) => onPut(e.target.value)} />
    </Field>
  );
}
function Day({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | null;
  onChange: (d: string | null) => void;
}) {
  const id = React.useId();
  return (
    <Field label={label} htmlFor={id}>
      <Input
        id={id}
        type="date"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value || null)}
      />
    </Field>
  );
}
const ART_NAMES = [...LEARN_ART].sort();
function ArtPick({ value, onChange }: { value: string; onChange: (a: string) => void }) {
  const id = React.useId();
  return (
    <Field label="3D picture" htmlFor={id}>
      <span className="flex items-center gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-surface-raised">
          {isLearnArt(value) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={artUrl(value)} alt="" className="size-10 object-contain" />
          ) : null}
        </span>
        <select
          id={id}
          className={`${select} min-w-0 flex-1`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          {ART_NAMES.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </span>
    </Field>
  );
}

/** Finds a published book or an article by its words. */
function Find({
  call,
  what,
  chosen,
  label,
  onPick,
}: {
  call: Call;
  what: 'book' | 'article';
  chosen?: string;
  label?: string;
  onPick: (id: string) => void;
}) {
  const id = React.useId();
  const [q, setQ] = React.useState('');
  const [name, setName] = React.useState('');
  const word = useSettled(q.trim());
  return (
    <Field
      label={label ?? (what === 'book' ? 'Book' : 'Article')}
      htmlFor={id}
      hint={chosen ? `Chosen: ${name || chosen}` : undefined}
    >
      <Input
        id={id}
        type="search"
        value={q}
        placeholder={what === 'book' ? 'Find a book' : 'Find an article'}
        onChange={(e) => setQ(e.target.value)}
      />
      {word.length > 1 ? (
        <Found
          call={call}
          what={what}
          q={word}
          onPick={(x, title) => {
            onPick(x);
            setName(title);
            setQ('');
          }}
        />
      ) : null}
    </Field>
  );
}
function Found({
  call,
  what,
  q,
  onPick,
}: {
  call: Call;
  what: 'book' | 'article';
  q: string;
  onPick: (id: string, title: string) => void;
}) {
  const { data, error, load } = useDesk<{ items: LearnBookRow[] } | LearnNewsDeskItem[]>(
    call,
    what === 'book'
      ? `books/rows${query({ state: 'published', q, page: 0 })}`
      : `news/items${query({ q, page: 0 })}`,
  );
  if (!data) return <NotYet error={error} retry={load} />;
  const list = (Array.isArray(data) ? data : data.items).slice(0, 6);
  return (
    <ul className="mt-2 rounded-xl border border-border bg-surface" data-testid="desk-found">
      {list.length ? (
        list.map((x) => (
          <li key={x.id}>
            <button
              type="button"
              onClick={() => onPick(x.id, x.title)}
              className="w-full break-words px-3 py-2 text-left text-label font-normal text-text hover:bg-surface-raised"
            >
              {x.title}
              {'authors' in x && x.authors.length ? `, ${x.authors.join(', ')}` : ''}
            </button>
          </li>
        ))
      ) : (
        <li className="px-3 py-2 text-label font-normal text-text-muted">Nothing found</li>
      )}
    </ul>
  );
}
function Chosen({ call, id, onRemove }: { call: Call; id: string; onRemove: () => void }) {
  const { data } = useDesk<LearnBookRow>(call, `books/rows/${encodeURIComponent(id)}`);
  return <Tag name={data?.title ?? id} onRemove={onRemove} />;
}
