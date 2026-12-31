'use client';
import * as React from 'react';
import { ArrowRight, Atom, Bookmark, Flag as FlagIcon, Globe2, LayoutGrid, MapPin, Orbit, Search, Sparkles } from 'lucide-react'; // prettier-ignore
import { learnNorm, learnOfDay, type LearnItem, type LearnThing } from '@sampledge/contracts';
import { Button } from '@sampledge/ui';
import { localDay } from '@/lib/games-hub';
import { loadHighlights, loadPictures, useLoaded } from '@/lib/learning';
import type { Focus } from './explorer';
import { FINDS, type FindId } from './finds';
import { Reveal, Section, Tabs, useKit } from './kit';
import { Pic, itemOf, useLibrary } from './library';
import { LivePreview, type PreviewKind } from './live-preview';
import { useMine } from './me';
import { ItemRow } from './my-learning';

/**
 * Every explorer in one place (docs/learning-hub.md → Explorers): cards that move, a search and
 * filters over them, one discovery a day and what was saved.
 */
export interface ExplorersProps {
  onSolar: (start?: string) => void;
  onOcean: (start?: string) => void;
  onMountains: (start?: string) => void;
  onGalaxy: (start?: string) => void;
  onClimate: (start?: string) => void;
  /** The globe with something to find on it. */
  onFind: (id: FindId, earth: boolean) => void;
  onEarth: () => void;
  onGlobe: (focus: Focus) => void;
  onWorld: () => void;
  onCategory: (id: string) => void;
  onInteractive: () => void;
  onItem: (i: LearnItem) => void;
  onMine: () => void;
}
const GROUPS = {
  all: ['All', LayoutGrid],
  space: ['Space', Orbit],
  planet: ['Our planet', Globe2],
  world: ['Countries and culture', FlagIcon],
  think: ['Facts and activities', Atom],
} as const;
type Group = keyof typeof GROUPS;
interface Card {
  id: string;
  title: string;
  text: string;
  /** More words it is found by. */
  words: string;
  group: Exclude<Group, 'all'>;
  art: PreviewKind;
  colour?: string;
  go: () => void;
  on: boolean;
}

export function Explorers(p: ExplorersProps) {
  const { categories } = useKit();
  const [q, setQ] = React.useState('');
  const [group, setGroup] = React.useState<Group>('all');
  const on = (id: string) => categories.some((c) => c.id === id && c.on);
  const earth = on('earth');
  const globe = on('globe');
  const find = (id: FindId, inEarth: boolean) => ({ colour: FINDS[id].colour, go: () => p.onFind(id, inEarth), on: inEarth ? earth : globe }); // prettier-ignore
  const cards: Card[] = [
    { id: 'solar', title: 'Solar System Explorer', text: 'Fly from the Sun past every planet and moon', words: 'planet moon sun mars saturn comet asteroid orbit', group: 'space', art: 'solar', go: () => p.onSolar(), on: on('solar') },
    { id: 'eclipses', title: 'Eclipses', text: 'The coming ones in 3D, with the shadow on the ground', words: 'solar lunar sun moon shadow grahan', group: 'space', art: 'solar', go: () => p.onSolar('section:eclipses'), on: on('solar') },
    { id: 'earth', title: 'Earth Explorer', text: 'The living planet: day and night, clouds, rivers and mountains', words: 'globe satellite weather rain temperature sun season', group: 'planet', art: 'earth', go: p.onEarth, on: earth },
    { id: 'globe', title: 'World Explorer', text: 'Turn the globe, open any country, region or city', words: 'map country city compare flag capital', group: 'world', art: 'world', go: () => p.onGlobe(null), on: globe },
    { id: 'ocean', title: 'Ocean Explorer', text: 'Let out the sea and see its real floor, trenches and mountains', words: 'sea floor trench depth reef water mariana island volcano', group: 'planet', art: 'ocean', go: () => p.onOcean(), on: on('ocean') },
    { id: 'dive', title: 'Dive to the deepest point', text: 'From a coral reef down to 10,935 metres, past whales and glowing fish', words: 'ocean animal whale squid octopus fish deep sea zone', group: 'planet', art: 'dive', go: () => p.onOcean('dive'), on: on('ocean') },
    { id: 'peaks', title: 'Mountain Explorer', text: 'Everest, K2, Fuji and more from real heights and satellite pictures', words: 'mountain himalaya k2 kangchenjunga nanda devi volcano canyon peak 3d geography', group: 'planet', art: 'peaks', go: () => p.onMountains(), on: on('mountains') },
    { id: 'climb', title: 'Climb to 8,849 metres', text: 'Past the last trees, the highest town and into the death zone', words: 'mountain everest climb air altitude how mountains form', group: 'planet', art: 'climb', go: () => p.onMountains('climb'), on: on('mountains') },
    { id: 'climate', title: 'Climate Explorer', text: 'Watch Earth warm since 1980, ice melt and the seasons change, from NASA data', words: 'climate change global warming weather temperature arctic ice snow season monsoon greenhouse water cycle cyclone', group: 'planet', art: 'warming', go: () => p.onClimate(), on: on('climate') },
    { id: 'sea', title: 'Raise the sea', text: 'Mumbai, Kolkata, Venice and more: see what lies low when the sea rises', words: 'sea level rise flood coast city climate bangkok shanghai new york miami netherlands nile', group: 'planet', art: 'flood', go: () => p.onClimate('mumbai'), on: on('climate') },
    { id: 'galaxies', title: 'Galaxy Explorer', text: 'Andromeda, the Pillars of Creation and more, turned into 3D from Hubble and Webb pictures', words: 'galaxy nebula star space hubble webb orion crab whirlpool constellation', group: 'space', art: 'island', go: () => p.onGalaxy(), on: on('galaxy') },
    { id: 'hole', title: 'Fly to a black hole', text: 'See how it bends light, from the nearest one to the giant M87*', words: 'black hole sagittarius cygnus gravity space', group: 'space', art: 'hole', go: () => p.onGalaxy('sgra'), on: on('galaxy') },
    { id: 'galaxy', title: 'Milky Way and the universe', text: 'Find our place in the galaxy, then zoom out to the edge of what we can see', words: 'milky way star nebula universe black hole deep space', group: 'space', art: 'galaxy', go: () => p.onSolar('section:galaxy'), on: on('solar') },
    { id: 'now', title: 'Earth right now', text: 'Earthquakes, storms, fires and active volcanoes, from the USGS and NASA', words: 'live earthquake disaster hurricane cyclone wildfire', group: 'planet', art: 'spots', ...find('now', true) },
    { id: 'mountains', title: 'Mountains and volcanoes', text: 'Fly from peak to peak with a guided tour', words: 'everest peak range volcano geography', group: 'planet', art: 'spots', ...find('mountains', true) },
    { id: 'rivers', title: 'Rivers, lakes and deserts', text: 'Follow the water, then cross the sand', words: 'nile amazon sahara lake forest island geography', group: 'planet', art: 'spots', ...find('rivers', true) },
    { id: 'landmarks', title: 'Famous landmarks', text: 'Towers, temples and bridges where they stand', words: 'monument taj mahal eiffel building tourism', group: 'world', art: 'spots', ...find('landmarks', false) },
    { id: 'hidden', title: 'Hidden places', text: 'World Heritage few people look up, others every day', words: 'secret unesco heritage discover travel', group: 'world', art: 'spots', ...find('hidden', false) },
    { id: 'world', title: 'Explore World', text: 'Every country, flag, food, clock and tradition', words: 'culture festival language currency flags history', group: 'world', art: 'world', go: p.onWorld, on: globe || on('countries') },
    { id: 'facts', title: 'Amazing Facts', text: 'Discoveries with their sources', words: 'science knowledge', group: 'think', art: 'facts', go: () => p.onCategory('facts'), on: on('facts') },
    { id: 'interactive', title: 'Interactive Exploration', text: 'Things to move, quizzes and journeys', words: 'lab quiz course science experiment', group: 'think', art: 'labs', go: p.onInteractive, on: true },
  ]; // prettier-ignore
  const words = learnNorm(q).split(' ').filter(Boolean);
  const shown = cards.filter(
    (c) =>
      c.on &&
      (group === 'all' || c.group === group) &&
      words.every((w) => learnNorm(`${c.title} ${c.text} ${c.words}`).includes(w)),
  );
  return (
    <Section title="Explorers" text="Choose where to go. Every one of them moves.">
      <div className="flex flex-wrap items-center gap-3">
        <Tabs
          label="Kind of explorer"
          value={group}
          onChange={setGroup}
          className="min-w-0 max-w-full"
          tabs={(Object.keys(GROUPS) as Group[]).map((id) => {
            const [label, Icon] = GROUPS[id];
            return { id, label, icon: <Icon aria-hidden /> };
          })}
        />
        <label className="relative min-w-56 flex-1 sm:max-w-xs">
          <span className="sr-only">Find an explorer</span>
          <Search aria-hidden className="pointer-events-none absolute left-3 top-3 size-4 text-text-muted" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Find an explorer"
            data-testid="explorers-search"
            className="h-10 w-full rounded-full border border-border bg-surface pl-9 pr-3 text-label font-normal text-text"
          />
        </label>
      </div>
      {shown.length ? (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="discovery-doors">
          {shown.map((c, i) => (
            <Reveal as="li" key={c.id} i={Math.min(i, 5)} className="flex">
              <button type="button" onClick={c.go} data-testid={`door-${c.id}`} className="cv-tilt group relative isolate flex h-56 w-full flex-col justify-end overflow-hidden rounded-3xl p-5 text-left text-white outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 lg:h-72">
                <LivePreview kind={c.art} colour={c.colour} view={i} />
                <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/90 via-black/60 via-35% to-transparent to-65%" />
                <span className="text-h3 text-white">{c.title}</span>
                <span className="text-label font-normal text-white/90">{c.text}</span>
                <span className="mt-2 flex items-center gap-1.5 text-label text-[#9fdcff]">
                  Explore now <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-1 motion-reduce:transition-none" />
                </span>
              </button>
            </Reveal>
          ))}
        </ul>
      ) : (
        <p className="mt-4 rounded-2xl border border-dashed border-border-strong p-5 text-label font-normal text-text-muted">
          No explorer fits “{q}”.{' '}
          <button type="button" className="text-text underline underline-offset-2" onClick={() => { setQ(''); setGroup('all'); }}>
            Show all of them
          </button>
        </p>
      )}
      <Discovery {...p} canFly={globe} />
    </Section>
  );
} // prettier-ignore

/** One place a day, the same for everybody, and the last things this person saved. */
function Discovery({ onGlobe, onItem, onMine, canFly }: ExplorersProps & { canFly: boolean }) {
  const { data } = useLoaded(loadHighlights);
  const pictures = useLoaded(loadPictures).data;
  const { open } = useLibrary();
  const { me } = useMine();
  const pick = React.useMemo(() => {
    const all = (['nature', 'heritage'] as const).flatMap((shelf) =>
      (data?.[shelf] ?? [])
        .filter((t) => t.at && t.text && pictures?.credits[t.q])
        .map((t) => ({ t, shelf })),
    );
    return learnOfDay(all, localDay(), 11) as { t: LearnThing; shelf: 'nature' | 'heritage' } | undefined; // prettier-ignore
  }, [data, pictures]);
  const saved = me.saved.slice(0, 3);
  if (!pick && !saved.length) return null;
  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-2">
      {pick ? (
        <article
          data-testid="explorers-today"
          className="relative isolate flex min-h-64 flex-col justify-end overflow-hidden rounded-3xl p-5 text-white"
        >
          <Pic q={pick.t.q} kind={pick.t.kind} credit className="!absolute inset-0 -z-20" />
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-t from-black/90 via-black/55 to-black/5"
          />
          <p className="flex items-center gap-1.5 text-label text-[#ffe08a]">
            <Sparkles aria-hidden className="size-4" /> Today’s discovery
          </p>
          <h3 className="text-h2 text-white">{pick.t.name}</h3>
          <p className="line-clamp-2 text-body text-white/95">{pick.t.text}</p>
          <div className="mt-3 flex flex-wrap gap-2 pb-5">
            {canFly ? (
              <Button
                className="bg-white text-[#10194a] hover:bg-white/90"
                onClick={() => onGlobe({ kind: 'spot', at: pick.t.at!, name: pick.t.name })}
              >
                <MapPin aria-hidden /> Fly there
              </Button>
            ) : null}
            <Button
              variant="ghost"
              className="border border-white/35 text-white hover:bg-white/15 hover:text-white"
              onClick={() => open(pick.t, pick.shelf)}
            >
              Read more
            </Button>
          </div>
        </article>
      ) : null}
      <div className="lh-card flex flex-col p-5" data-testid="explorers-saved">
        <h3 className="flex items-center gap-2 text-h3 text-text">
          <Bookmark aria-hidden className="size-5" /> Saved discoveries
        </h3>
        {saved.length ? (
          <>
            <ul className="mt-3 space-y-2">
              {saved.map((s) => (
                <li key={`${s.kind}${s.id}`}>
                  <ItemRow item={s} onOpen={onItem} />
                </li>
              ))}
            </ul>
            <Button variant="secondary" className="mt-3 w-fit" onClick={onMine}>
              See all {me.saved.length}
            </Button>
          </>
        ) : (
          <>
            <p className="mt-2 text-body text-text-muted">
              Press Save on a mountain, a landmark or a planet, and it waits for you here.
            </p>
            {pick ? <SaveToday item={itemOf(pick.t, pick.shelf)} /> : null}
          </>
        )}
      </div>
    </div>
  );
}
function SaveToday({ item }: { item: LearnItem }) {
  const { toggle } = useMine();
  return (
    <Button variant="secondary" className="mt-3 w-fit" onClick={() => toggle(item)}>
      <Bookmark aria-hidden /> Save today’s discovery
    </Button>
  );
}
