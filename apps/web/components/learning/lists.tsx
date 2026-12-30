'use client';
import * as React from 'react';
import { ArrowLeft, Check, NotebookText, Pencil, Plus, Rows3, Trash2 } from 'lucide-react';
import type { LearnList, LearnListPage, LearnReadKind } from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { useAsk } from './ask';
import { BookCard, GRID } from './books';
import { Waiting } from './kit';
import { INK_LIST } from './marking';
import { useMine } from './me';
import { StoryTile } from './story';

/** Reading lists and notebooks of one's own (docs/learning-hub.md → Highlights and notes). */
const FIELD = 'h-10 min-w-0 rounded-xl border border-input-border bg-input px-3 text-label font-normal text-text placeholder:text-text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'; // prettier-ignore

/** Puts an article or a book on reading lists. */
export function ListPicker({
  kind,
  item,
  onSaid,
  quiet,
}: {
  kind: LearnReadKind;
  item: string;
  onSaid: (s: string) => void;
  quiet?: boolean;
}) {
  const { call } = useMine();
  const { data, error, again, set } = useAsk<LearnList[]>('lists');
  const [name, setName] = React.useState('');
  const lists = (data ?? []).filter((l) => l.kind === 'list');
  const has = (l: LearnList) => l.items.some((x) => x.kind === kind && x.item === item);
  const put = (l: LearnList, on: boolean) => {
    set((all) => all.map((x) => (x.id === l.id ? { ...x, items: on ? [...x.items, { kind, item }] : x.items.filter((y) => y.kind !== kind || y.item !== item) } : x))); // prettier-ignore
    return call!('PUT', `/v1/learning/lists/${l.id}/items`, { kind, item, on }).then(
      () => (quiet ? undefined : onSaid(on ? `Added to ${l.name}` : `Removed from ${l.name}`)),
      (e: Error) => {
        onSaid(e.message);
        again();
      },
    );
  };
  return (
    <div data-testid="list-picker">
      <p className="text-label text-text">Reading lists</p>
      {error ? <p role="alert" className="text-label text-danger">{error}</p> : null}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {lists.map((l) => (
          <button key={l.id} type="button" aria-pressed={has(l)} onClick={() => void put(l, !has(l))} className={cn('flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-label', has(l) ? 'border-transparent bg-button text-button-fg' : 'border-border text-text hover:border-border-strong')}>
            {has(l) ? <Check aria-hidden className="size-4" /> : null} {l.name}
          </button>
        ))}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            call!<LearnList>('POST', '/v1/learning/lists', { kind: 'list', name: name.trim() }).then((l) => { setName(''); return put(l, true).then(again); }, (x: Error) => onSaid(x.message));
          }}
        >
          <input aria-label="Name of a new list" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="New list" className={cn(FIELD, 'w-40')} />
          <Button type="submit" variant="secondary" aria-label="Make this list" disabled={!name.trim()}><Plus aria-hidden /></Button>
        </form>
      </div>
    </div>
  ); // prettier-ignore
}

/** All lists or all notebooks, to open, rename and remove. */
export function ListShelf({
  kind,
  onNotebook,
}: {
  kind: LearnList['kind'];
  onNotebook: (l: LearnList) => void;
}) {
  const { call } = useMine();
  const { data, error, again } = useAsk<LearnList[]>('lists');
  const [open, setOpen] = React.useState<string | null>(null);
  const [name, setName] = React.useState('');
  const [edit, setEdit] = React.useState<{ id: string; name: string } | null>(null);
  const [gone, setGone] = React.useState('');
  const [oops, setOops] = React.useState('');
  const notebook = kind === 'notebook';
  const run = (p: Promise<unknown>) => p.then(() => { setOops(''); again(); }, (e: Error) => setOops(e.message)); // prettier-ignore
  if (open) return <OneList id={open} onBack={() => { setOpen(null); again(); }} />; // prettier-ignore
  if (error) return <StateView state="error" title="Your lists could not be loaded" description={error} action={<Button onClick={again}>Try again</Button>} />; // prettier-ignore
  const lists = (data ?? []).filter((l) => l.kind === kind);
  return (
    <div className="space-y-5">
      <form
        className="flex max-w-md gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          void run(call!('POST', '/v1/learning/lists', { kind, name: name.trim(), ink: INK_LIST[lists.length % INK_LIST.length] }));
          setName('');
        }}
      >
        <input aria-label={notebook ? 'Name of a new notebook' : 'Name of a new reading list'} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={notebook ? 'New notebook' : 'New reading list'} className={cn(FIELD, 'flex-1')} />
        <Button type="submit" disabled={!name.trim()}><Plus aria-hidden /> Make</Button>
      </form>
      {oops ? <p role="alert" className="text-label text-danger">{oops}</p> : null}
      {!data ? <Waiting className="h-32" /> : lists.length ? (
        <ul className="grid gap-x-8 sm:grid-cols-2" data-testid={`my-${kind}s`}>
          {lists.map((l) => (
            <li key={l.id} className="flex items-center gap-2 border-b border-border py-2">
              {edit?.id === l.id ? (
                <form className="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); if (edit.name.trim()) void run(call!('PATCH', `/v1/learning/lists/${l.id}`, { name: edit.name.trim() })); setEdit(null); }}>
                  <input autoFocus aria-label="New name" value={edit.name} maxLength={60} onChange={(e) => setEdit({ id: l.id, name: e.target.value })} className={cn(FIELD, 'flex-1')} />
                  <Button type="submit" variant="secondary">Save</Button>
                </form>
              ) : gone === l.id ? (
                <p className="flex flex-1 flex-wrap items-center gap-2 text-label text-text">Remove “{l.name}”?{notebook ? ' Its notes stay.' : ''}
                  <Button size="sm" variant="danger" onClick={() => { setGone(''); void run(call!('DELETE', `/v1/learning/lists/${l.id}`)); }}>Remove</Button>
                  <Button size="sm" variant="ghost" onClick={() => setGone('')}>Keep</Button>
                </p>
              ) : (
                <>
                  <button type="button" onClick={() => (notebook ? onNotebook(l) : setOpen(l.id))} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-lg text-left hover:bg-surface-raised">
                    <span aria-hidden data-ink={l.ink} className="flex size-9 shrink-0 items-center justify-center rounded-lg" style={{ background: 'rgb(var(--ink) / .2)' }}>{notebook ? <NotebookText className="size-4" /> : <Rows3 className="size-4" />}</span>
                    <span className="min-w-0"><span className="block truncate text-label text-text">{l.name}</span><span className="block text-meta font-normal text-text-muted">{l.n} {notebook ? (l.n === 1 ? 'note' : 'notes') : l.n === 1 ? 'thing to read' : 'things to read'}</span></span>
                  </button>
                  <Button size="icon" variant="ghost" aria-label={`Rename ${l.name}`} onClick={() => setEdit({ id: l.id, name: l.name })}><Pencil aria-hidden /></Button>
                  <Button size="icon" variant="ghost" aria-label={`Remove ${l.name}`} onClick={() => setGone(l.id)}><Trash2 aria-hidden /></Button>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-body text-text-muted">{notebook ? 'No notebook yet. Make one here, or while you write a note.' : 'No reading list yet. Make one here, or with the folder button on a story or a book.'}</p>
      )}
    </div>
  ); // prettier-ignore
}
function OneList({ id, onBack }: { id: string; onBack: () => void }) {
  const { data: l, error } = useAsk<LearnListPage>(`lists/${id}`);
  return (
    <div className="space-y-7">
      <div className="flex items-center gap-2"><Button size="sm" variant="ghost" onClick={onBack}><ArrowLeft aria-hidden /> All lists</Button><h2 className="text-h3 text-text">{l?.name}</h2></div>
      {error ? <p role="alert" className="text-label text-danger">{error}</p> : null}
      {!l ? <Waiting className="h-60" /> : l.news.length + l.books.length ? (
        <>
          {l.news.length ? <ul className="grid gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-4">{l.news.map((x) => <li key={x.id} className="flex"><StoryTile item={x} /></li>)}</ul> : null}
          {l.books.length ? <ul className={GRID}>{l.books.map((b) => <li key={b.id} className="min-w-0"><BookCard book={b} /></li>)}</ul> : null}
        </>
      ) : <p className="text-body text-text-muted">Nothing on this list yet.</p>}
    </div>
  ); // prettier-ignore
}
