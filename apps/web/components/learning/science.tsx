'use client';
import * as React from 'react';
import { inConnect } from '@/lib/connect-mode';
import {
  Atom, Cpu, Dna, FlaskConical, HeartPulse, Mountain, Sigma, Sun, Wrench, type LucideIcon,
} from 'lucide-react'; // prettier-ignore
import {
  LEARN_FIELDS,
  learnNorm,
  learnList,
  type LearnThing,
  type LearnTopic,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Input, StateView, cn } from '@sampledge/ui';
import { loadShelf, loadTopics, useLoaded } from '@/lib/learning';
import { LearnPage, Press, Reveal, Section, Tabs, Tint, Waiting, useCategory } from './kit';
import { SaveButton, useLibrary } from './library';
import { useMine } from './me';
import { Sources } from './shelves';

/** Science & Technology (docs/learning-hub.md → Science): ideas in plain words, and the elements. */
export const FIELD_ICON: Record<LearnTopic['field'], LucideIcon> = {
  physics: Atom, chemistry: FlaskConical, biology: Dna, maths: Sigma, earth: Mountain,
  body: HeartPulse, engineering: Wrench, computing: Cpu, energy: Sun,
}; // prettier-ignore

export function TopicWindow({
  topic: t,
  all,
  onOpen,
  onClose,
}: {
  topic: LearnTopic | null;
  all: LearnTopic[];
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const c = useCategory('science');
  const { visit } = useMine();
  const seen = React.useRef(visit);
  seen.current = visit;
  React.useEffect(() => {
    if (t) seen.current({ kind: 'topic', id: t.id, name: t.name, shelf: 'science' });
  }, [t]);
  const Icon = t ? FIELD_ICON[t.field] : Atom;
  return (
    <Dialog open={!!t} onOpenChange={(o) => !o && onClose()}>
      {t ? (
        <DialogContent
          title={t.name}
          description={LEARN_FIELDS[t.field]}
          className="w-[min(640px,calc(100vw-2rem))]"
          data-testid="learn-topic"
        >
          <Tint key={t.id} palette={c.palette} className="space-y-4">
            <div className="lh-hero flex items-center gap-4 rounded-2xl p-5">
              <span aria-hidden className="lh-hero-light" />
              <Icon aria-hidden className="lh-pop size-12 shrink-0" strokeWidth={1.5} />
              <p className="text-body text-white">{t.simple}</p>
            </div>
            <div>
              <h3 className="text-h3 text-text">A little deeper</h3>
              <p className="mt-1 text-body text-text">{t.more}</p>
            </div>
            <div>
              <h3 className="text-h3 text-text">Where it is used</h3>
              <ul className="mt-1.5 grid gap-2 sm:grid-cols-3">
                {t.uses.map((u, i) => (
                  <li
                    key={u}
                    style={{ animationDelay: `${i * 90}ms` }}
                    className="lh-soft lh-pop rounded-xl p-3 text-label text-text"
                  >
                    {u}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-h3 text-text">How we found out</h3>
              <p className="mt-1 text-body text-text">{t.history}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SaveButton item={{ kind: 'topic', id: t.id, name: t.name, shelf: 'science' }} />
              {t.see.map((id) => {
                const x = all.find((o) => o.id === id);
                return x ? (
                  <Button key={id} size="sm" variant="secondary" onClick={() => onOpen(id)}>
                    {x.name}
                  </Button>
                ) : null;
              })}
            </div>
            <p className="border-t border-border pt-3 text-meta font-normal text-text-subtle">
              {inConnect('Written for SampConnect in plain words. Last changed 27 December 2026.')}
            </p>
          </Tint>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

// ─── periodic table ─────────────────────────────────────────────────────────

/** Row and column of the usual 18-column table, worked out from the atomic number. */
function cell(n: number): { row: number; col: number; block: 's' | 'p' | 'd' | 'f' } {
  if (n === 1) return { row: 1, col: 1, block: 's' };
  if (n === 2) return { row: 1, col: 18, block: 's' };
  const starts = [3, 11, 19, 37, 55, 87, 119];
  const i = starts.findIndex((s, k) => n >= s && n < starts[k + 1]!);
  const at = n - starts[i]!;
  const row = i + 2;
  if (at < 2) return { row, col: at + 1, block: 's' };
  if (row <= 3) return { row, col: at + 11, block: 'p' };
  if (row <= 5) return { row, col: at + 1, block: at < 12 ? 'd' : 'p' };
  // Lanthanum to ytterbium and actinium to nobelium stand below the table.
  if (at < 16) return { row: row + 3, col: at + 2, block: 'f' };
  return { row, col: at - 13, block: at < 26 ? 'd' : 'p' };
}
const BLOCK = {
  s: { label: 's-block', tone: 'bg-[#9f1239] text-white' },
  p: { label: 'p-block', tone: 'bg-[#0f5f8a] text-white' },
  d: { label: 'd-block', tone: 'bg-[#5b2fc4] text-white' },
  f: { label: 'f-block', tone: 'bg-[#0b6b4b] text-white' },
} as const;
function Elements({ list }: { list: LearnThing[] }) {
  const { open } = useLibrary();
  const [near, setNear] = React.useState<LearnThing | null>(null);
  const on = near ?? list[0]!;
  return (
    <div>
      <div className="lh-card mb-3 flex min-h-20 items-center gap-4 p-3" aria-live="off">
        <span
          className={cn(
            'flex size-14 shrink-0 items-center justify-center rounded-xl text-h2',
            BLOCK[cell(on.no!).block].tone,
          )}
        >
          {on.sym}
        </span>
        <span className="min-w-0">
          <span className="block text-h3 text-text">
            {on.no}. {on.name}
          </span>
          <span className="block text-label font-normal text-text-muted">
            {on.by
              ? `Credited to ${learnList(on.by)}${on.from ? `, ${on.from}` : ''}`
              : 'No single discoverer on record'}
          </span>
        </span>
      </div>
      <div className="overflow-x-auto pb-3" tabIndex={0} role="group" aria-label="Periodic table">
        <div
          className="grid min-w-[58rem] gap-1"
          style={{
            gridTemplateColumns: 'repeat(18, minmax(0, 1fr))',
            gridTemplateRows: 'repeat(7, 3.25rem) 0.75rem repeat(2, 3.25rem)',
          }}
        >
          {list.map((t) => {
            const { row, col, block } = cell(t.no!);
            return (
              <button
                key={t.q}
                type="button"
                onClick={() => open(t, 'science')}
                onPointerEnter={() => setNear(t)}
                onFocus={() => setNear(t)}
                aria-label={`${t.name}, number ${t.no}`}
                className={cn(
                  'flex flex-col items-center justify-center rounded-md leading-tight transition-transform hover:z-10 hover:scale-110 focus-visible:z-10 focus-visible:scale-110',
                  BLOCK[block].tone,
                )}
                style={{ gridRow: row, gridColumn: col }}
              >
                <span className="text-meta font-normal tabular-nums">{t.no}</span>
                <span className="text-label">{t.sym}</span>
              </button>
            );
          })}
        </div>
      </div>
      <ul className="flex flex-wrap gap-2">
        {Object.values(BLOCK).map((b) => (
          <li key={b.label} className={cn('rounded-full px-3 py-1 text-meta', b.tone)}>
            {b.label}
          </li>
        ))}
        <li className="py-1 text-meta font-normal text-text-muted">
          Named after where an atom’s outer electrons are.
        </li>
      </ul>
    </div>
  );
}

export function SciencePage({ start, onBack }: { start?: string; onBack: () => void }) {
  const topics = useLoaded(loadTopics);
  const elements = useLoaded(loadShelf('science')).data;
  const [field, setField] = React.useState<'' | LearnTopic['field']>('');
  const [q, setQ] = React.useState('');
  const [open, setOpen] = React.useState(start ?? null);
  const word = learnNorm(q);
  const list = (topics.data ?? []).filter(
    (t) =>
      (!field || t.field === field) &&
      (!word || learnNorm(`${t.name} ${t.simple} ${t.more} ${t.uses.join(' ')}`).includes(word)),
  );
  return (
    <LearnPage
      category="science"
      onBack={onBack}
      tools={
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search an idea"
          aria-label="Search Science & Technology"
          className="h-11 max-w-xs rounded-xl"
        />
      }
    >
      <Tabs
        label="Subjects"
        value={field}
        onChange={setField}
        tabs={[
          { id: '', label: 'All' },
          ...(Object.keys(LEARN_FIELDS) as LearnTopic['field'][]).map((id) => {
            const Icon = FIELD_ICON[id];
            return { id, label: LEARN_FIELDS[id], icon: <Icon aria-hidden /> };
          }),
        ]}
      />
      {topics.data ? (
        list.length ? (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {list.map((t, i) => {
              const Icon = FIELD_ICON[t.field];
              const wide = !field && !word && i % 9 === 0;
              return (
                <Reveal
                  as="li"
                  key={t.id}
                  i={i % 4}
                  className={cn('flex', wide && 'sm:col-span-2')}
                >
                  <Press
                    tilt
                    onClick={() => setOpen(t.id)}
                    data-testid="learn-topic-card"
                    className={cn('p-5', wide && 'lh-fill !border-transparent')}
                  >
                    <span
                      className={cn(
                        'flex size-12 items-center justify-center rounded-2xl',
                        wide ? 'bg-white/15' : 'lh-soft lh-text',
                      )}
                    >
                      <Icon aria-hidden className="lh-wag size-6" />
                    </span>
                    <span className={cn('mt-4 block text-h3', wide ? 'text-white' : 'text-text')}>
                      {t.name}
                    </span>
                    <span
                      className={cn(
                        'mt-1 line-clamp-3 text-label font-normal',
                        wide ? 'text-white/90' : 'text-text-muted',
                      )}
                    >
                      {t.simple}
                    </span>
                  </Press>
                </Reveal>
              );
            })}
          </ul>
        ) : (
          <StateView state="empty" title="Nothing matches" description="Try another word." />
        )
      ) : topics.error ? (
        <StateView
          state="error"
          title="This part could not be loaded"
          description="Check your connection and try again."
          action={<Button onClick={topics.retry}>Try again</Button>}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Waiting n={8} className="h-48" />
        </div>
      )}
      {!word && (!field || field === 'chemistry') ? (
        <Section title="The periodic table" text="All 118 elements. Press one to read about it.">
          {elements ? <Elements list={elements} /> : <Waiting className="h-[34rem]" />}
        </Section>
      ) : null}
      <Sources ids={['wikidata', 'commons']} />
      <TopicWindow
        topic={topics.data?.find((t) => t.id === open) ?? null}
        all={topics.data ?? []}
        onOpen={setOpen}
        onClose={() => setOpen(null)}
      />
    </LearnPage>
  );
}
