'use client';
import * as React from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import {
  LEARN_FACT_KINDS,
  LEARN_SOURCES,
  learnDice,
  type LearnFact,
  type LearnFactKind,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { loadFacts, useLoaded } from '@/lib/learning';
import { localDay } from '@/lib/games-hub';
import { Flag } from '../brain/geo/geo-visuals';
import { LearnPage, Reveal, Tabs, Tint, Waiting, useCategory } from './kit';
import { SaveButton, ShareButton, useLibrary } from './library';
import { More } from './shelves';

/** Amazing Facts (docs/learning-hub.md → Facts): press a card to turn it. */
const LOOK: Record<LearnFactKind, string> = {
  countries: 'countries',
  money: 'money',
  languages: 'languages',
  heritage: 'heritage',
  history: 'history',
  nature: 'nature',
  space: 'space',
  inventions: 'inventions',
  science: 'science',
  people: 'people',
};
export function FactCard({
  fact: f,
  onCountry,
  className,
}: {
  fact: LearnFact;
  onCountry: (code: string) => void;
  className?: string;
}) {
  const [turned, setTurned] = React.useState(false);
  const c = useCategory(LOOK[f.kind]);
  const { byCode } = useLibrary();
  const place = f.cc ? byCode.get(f.cc) : undefined;
  return (
    <Tint palette={c.palette} className={cn('h-64 [perspective:1100px]', className)}>
      <div
        className="lh-turn relative size-full"
        data-turned={turned ? 'yes' : 'no'}
        data-testid="learn-fact"
      >
        <button
          type="button"
          aria-expanded={turned}
          tabIndex={turned ? -1 : 0}
          onClick={() => setTurned(true)}
          className="lh-face lh-hero absolute inset-0 flex flex-col justify-between rounded-2xl p-5 text-left"
        >
          <span aria-hidden className="lh-hero-light" />
          <span className="flex items-center justify-between text-label text-white/90">
            {LEARN_FACT_KINDS[f.kind]}
            {place ? <Flag code={place.code} className="w-9 rounded-sm" alt="" /> : null}
          </span>
          <span className="text-h2 text-white">{f.title}</span>
          <span className="flex items-center gap-1.5 text-label text-white/90">
            Turn the card <RefreshCw aria-hidden className="size-4" />
          </span>
        </button>
        <div className="lh-face lh-back lh-card absolute inset-0 flex flex-col p-5" inert={!turned}>
          <button
            type="button"
            onClick={() => setTurned(false)}
            className="min-h-0 flex-1 overflow-y-auto text-left text-body text-text"
          >
            {f.text}
          </button>
          <p className="mt-2 text-meta font-normal text-text-subtle">
            Source: {LEARN_SOURCES[f.source].name}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <SaveButton
              item={{
                kind: 'fact',
                id: f.id,
                name: f.title,
                shelf: 'facts',
                ...(f.cc ? { cc: f.cc } : {}),
              }}
            />
            {place ? (
              <Button size="sm" variant="secondary" onClick={() => onCountry(place.code)}>
                {place.name} <ArrowRight aria-hidden />
              </Button>
            ) : (
              <ShareButton title={f.title} text={f.text} url={window.location.origin} />
            )}
          </div>
        </div>
      </div>
    </Tint>
  );
}

/** Another order for every seed, the same for everybody who has it. */
export const mixFacts = (list: LearnFact[], seed: string) => {
  const dice = learnDice(seed);
  return list
    .map((f) => ({ f, n: dice() }))
    .sort((a, b) => a.n - b.n)
    .map((x) => x.f);
};
export function FactsPage({
  start,
  onBack,
  onCountry,
}: {
  /** A saved fact stands first. */
  start?: string;
  onBack: () => void;
  onCountry: (code: string) => void;
}) {
  const { data, error, retry } = useLoaded(loadFacts);
  const [kind, setKind] = React.useState<'' | LearnFactKind>('');
  const [turn, setTurn] = React.useState(0);
  const list = React.useMemo(() => {
    const all = mixFacts(data ?? [], `${localDay()}${turn}`);
    return all
      .filter((f) => !kind || f.kind === kind)
      .sort((a, b) => (turn ? 0 : +(b.id === start) - +(a.id === start)));
  }, [data, kind, turn, start]);
  return (
    <LearnPage
      category="facts"
      onBack={onBack}
      tools={
        <Button
          onClick={() => setTurn((n) => n + 1)}
          className="bg-white text-[var(--lh-deep)] hover:bg-white/90"
        >
          <RefreshCw aria-hidden /> Deal new cards
        </Button>
      }
    >
      <Tabs
        label="Subjects"
        value={kind}
        onChange={setKind}
        tabs={[
          { id: '', label: 'All' },
          ...(Object.keys(LEARN_FACT_KINDS) as LearnFactKind[]).map((id) => ({
            id,
            label: LEARN_FACT_KINDS[id],
          })),
        ]}
      />
      {data ? (
        <More list={list} step={12}>
          {(shown) => (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {shown.map((f, i) => (
                <Reveal as="li" key={`${f.id}${turn}`} i={i % 6} from="flip">
                  <FactCard fact={f} onCountry={onCountry} />
                </Reveal>
              ))}
            </ul>
          )}
        </More>
      ) : error ? (
        <StateView
          state="error"
          title="This part could not be loaded"
          description="Check your connection and try again."
          action={<Button onClick={retry}>Try again</Button>}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Waiting n={6} className="h-64" />
        </div>
      )}
      <p className="text-meta font-normal text-text-subtle">
        Every fact is worked out from the hub’s own records, so it is as true as the source named on
        it.
      </p>
    </LearnPage>
  );
}
