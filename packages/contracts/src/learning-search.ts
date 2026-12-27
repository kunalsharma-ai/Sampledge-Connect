/**
 * Learning Hub search (docs/learning-hub.md → Search): finds places by any name or spelling and
 * answers common questions straight from the records. Rules only, no AI service; it runs on the
 * person's device, so what they look up is never sent anywhere.
 */
import {
  LEARN_CONTINENTS,
  learnList,
  learnNumber,
  learnKinds,
  learnShort,
  learnThe,
  type LearnCity,
  type LearnContinent,
  type LearnCountry,
  type LearnRegionRow,
} from './learning.js';
import { zoneClock, zoneDifference } from './world-clock.js';

export const learnNorm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’'`.]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}+]+/gu, ' ')
    .trim();

export type LearnHit =
  | { kind: 'country'; country: LearnCountry; matched?: string }
  | { kind: 'city'; city: LearnCity; country: LearnCountry }
  | { kind: 'region'; id: string; name: string; type: string; country: LearnCountry }
  | { kind: 'continent'; id: LearnContinent; name: string };
export interface LearnAnswer {
  title: string;
  text: string;
  /** Places to open, most relevant first. */
  countries: string[];
}
export interface LearnResults {
  answer: LearnAnswer | null;
  hits: LearnHit[];
}

interface Entry {
  keys: string[];
  hit: LearnHit;
  /** Breaks ties: bigger places first. */
  weight: number;
}
export interface LearnIndex {
  entries: Entry[];
  countries: LearnCountry[];
  byCode: Map<string, LearnCountry>;
  cities: LearnCity[];
  regions: LearnRegionRow[];
}

export function learnIndex(
  countries: LearnCountry[],
  cities: LearnCity[] = [],
  regions: LearnRegionRow[] = [],
): LearnIndex {
  const byCode = new Map(countries.map((c) => [c.code, c]));
  const keys = (...names: (string | undefined)[]) => [
    ...new Set(names.filter((n): n is string => !!n).map(learnNorm)),
  ];
  const entries: Entry[] = [
    ...(Object.keys(LEARN_CONTINENTS) as LearnContinent[]).map((id) => ({
      keys: keys(LEARN_CONTINENTS[id].name),
      hit: { kind: 'continent' as const, id, name: LEARN_CONTINENTS[id].name },
      weight: 3,
    })),
    ...countries.map((country) => ({
      keys: keys(
        country.name,
        country.official,
        country.a3,
        ...country.aka,
        ...country.names,
        ...country.native.flatMap((n) => [n.name, n.official]),
      ),
      hit: { kind: 'country' as const, country },
      weight: 2 + Math.min(0.9, (country.pop?.v ?? 0) / 2e9),
    })),
    ...cities.flatMap((city) => {
      const country = byCode.get(city.country);
      return country
        ? [
            {
              keys: keys(city.name, ...city.aka),
              hit: { kind: 'city' as const, city, country },
              weight: city.capital / 4 + Math.min(1, (city.pop ?? 0) / 2e7),
            },
          ]
        : [];
    }),
  ];
  for (const [id, name, code, type, local] of regions) {
    const country = byCode.get(code);
    if (!country) continue;
    entries.push({
      // "Bavaria", "Bavaria state", "Bayern"
      keys: keys(name, local || undefined, name.includes(type) ? undefined : `${name} ${type}`),
      hit: { kind: 'region', id, name, type, country },
      // A region comes after a country or a big city of the same name.
      weight: 0.2 + Math.min(0.2, (country.pop?.v ?? 0) / 5e9),
    });
  }
  return { entries, countries, byCode, cities, regions };
}

/** Letters to change, add, drop or swap, stopping once it passes `max`. */
function typos(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let two: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      let v = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        v = Math.min(v, two[j - 2]! + 1);
      row.push(v);
    }
    if (Math.min(...row) > max) return max + 1;
    two = prev;
    prev = row;
  }
  return prev[b.length]!;
}

function find(index: LearnIndex, text: string, limit: number): LearnHit[] {
  const q = learnNorm(text);
  if (!q) return [];
  const scored: { e: Entry; s: number }[] = [];
  for (const e of index.entries) {
    let s = 0;
    for (const k of e.keys) {
      if (k === q) s = Math.max(s, 100);
      else if (k.startsWith(q)) s = Math.max(s, 60 + (20 * q.length) / k.length);
      else if (q.length > 2 && k.includes(` ${q}`)) s = Math.max(s, 40);
      if (s === 100) break;
    }
    if (s) scored.push({ e, s });
  }
  if (!scored.length && q.length >= 4) {
    const max = q.length >= 8 ? 2 : 1;
    for (const e of index.entries)
      for (const k of e.keys) {
        const d = typos(q, k, max);
        if (d <= max) {
          scored.push({ e, s: 30 - d * 5 });
          break;
        }
      }
  }
  return scored
    .sort((a, b) => b.s + b.e.weight * 8 - (a.s + a.e.weight * 8))
    .slice(0, limit)
    .map((x) => x.e.hit);
}

const FILLER =
  /^(please )?(show|list|see|explore|discover|compare|open|find|go to|tell me|teach me|where is|where are|what is|what are|whats|who is|learn|about|history of|the|all|me|map of)\s+/;
const strip = (s: string) => {
  let out = s;
  for (let i = 0; i < 8; i++) {
    const next = out.replace(FILLER, '');
    if (next === out) break;
    out = next;
  }
  return out.trim();
};

/** The country meant; `only` = the words must name a country, not a city in it. */
const countryOf = (index: LearnIndex, text: string, only = false): LearnCountry | null => {
  const hit = find(index, strip(text), 1)[0];
  return hit?.kind === 'country' || (!only && hit?.kind === 'city') ? hit.country : null;
};
const REGIONS_OF =
  /^(?:all )?(?:states?|provinces?|regions?|prefectures?|counties|cantons?|districts?|departments?|governorates?|territories|municipalities|oblasts?|emirates?|parishes|divisions?|administrative regions?|union territories)(?: and (?:union )?territories)? (?:of|in) (.+)$/;
const some = (list: string[]) =>
  list.length > 12
    ? `${list.slice(0, 12).join(', ')} and ${list.length - 12} more`
    : learnList(list);
/** A place with a clock: a city first ("Delhi"), or a country with one time zone. */
const zoneOf = (
  index: LearnIndex,
  text: string,
): { name: string; zone: string; code: string } | null => {
  const hits = find(index, strip(text), 5);
  const city = hits.find((h) => h.kind === 'city' && h.city.zone);
  const first = hits[0];
  if (first?.kind === 'country') {
    const c = first.country;
    if (c.zones.length === 1) return { name: c.name, zone: c.zones[0]!, code: c.code };
    // More than one zone: the capital's clock, said by name.
    const cap = index.cities.find((x) => x.country === c.code && x.capital === 2 && x.zone);
    return cap ? { name: cap.name, zone: cap.zone!, code: c.code } : null;
  }
  return city?.kind === 'city'
    ? { name: city.city.name, zone: city.city.zone!, code: city.country.code }
    : null;
};
const names = (cs: LearnCountry[]) => some(cs.map((c) => c.name));
const byPeople = (a: LearnCountry, b: LearnCountry) => (b.pop?.v ?? 0) - (a.pop?.v ?? 0);

const clock = (at: Date, zone: string) => {
  const c = zoneClock(at, zone, '24');
  const day = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone: zone }).format(at);
  return { time: `${c.hour}:${c.minute}`, day };
};

/** A direct answer when the words are a question we can answer from the records. */
export function learnAnswer(
  index: LearnIndex,
  query: string,
  now = new Date(),
): LearnAnswer | null {
  const q = learnNorm(query);
  let m: RegExpExecArray | null;

  if ((m = /time (?:difference|gap)(?: between| from)? (.+?) (?:and|to|vs|with) (.+)/.exec(q))) {
    const a = zoneOf(index, m[1]!);
    const b = zoneOf(index, m[2]!);
    if (!a || !b) return null;
    const d = zoneDifference(now, b.zone, a.zone);
    const t = (z: string) => clock(now, z).time;
    return {
      title: `${a.name} and ${b.name}`,
      text: `It is ${t(a.zone)} in ${a.name} and ${t(b.zone)} in ${b.name}. ${b.name} is ${d === 'Same time' ? 'on the same time' : d}.`,
      countries: [...new Set([a.code, b.code])],
    };
  }
  if (
    (m = /^(?:what (?:is the )?)?(?:current )?time (?:is it )?(?:now )?in (.+?)(?: now)?$/.exec(q))
  ) {
    const a = zoneOf(index, m[1]!);
    if (!a) return null;
    const c = clock(now, a.zone);
    return { title: `Time in ${a.name}`, text: `${c.time}, ${c.day}`, countries: [a.code] };
  }
  if (
    (m =
      /(?:which|what) (?:countries|country|places) (?:use|uses|have|has|accept) (?:the )?(.+)/.exec(
        q,
      ))
  ) {
    const word = m[1]!.replace(/ (?:as (?:its|their) )?(?:currency|money)$/, '');
    const plain = word.replace(/s$/, '');
    const hits = index.countries
      .filter((c) =>
        c.cur.some((x) => {
          const n = learnNorm(x.name);
          return n === word || n === plain || learnNorm(x.code) === word || n.endsWith(` ${plain}`);
        }),
      )
      .sort(byPeople);
    if (hits.length)
      return {
        title: `${hits.length} ${hits.length === 1 ? 'place uses' : 'places use'} it`,
        text: names(hits),
        countries: hits.map((c) => c.code),
      };
  }
  if (
    (m =
      /(?:which|what) (?:countries|country|places) speak(?:s)? (.+)|where (?:do people speak|is) (.+?) spoken/.exec(
        q,
      ))
  ) {
    const word = (m[1] ?? m[2])!;
    const hits = index.countries
      .filter((c) =>
        [...c.langs.official, ...c.langs.regional].some((l) => learnNorm(l.name) === word),
      )
      .sort(byPeople);
    if (hits.length)
      return {
        title: `Recognized officially in ${hits.length} ${hits.length === 1 ? 'place' : 'places'}`,
        text: names(hits),
        countries: hits.map((c) => c.code),
      };
  }
  if (
    (m =
      /^(?:which country (?:has|uses) (?:the )?(?:calling |dialing |phone )?(?:code )?)?\+ ?(\d{1,4})$/.exec(
        q,
      ))
  ) {
    const code = `+${m[1]}`;
    const hits = index.countries.filter((c) => c.call.includes(code)).sort(byPeople);
    if (hits.length)
      return {
        title: `Calling code ${code}`,
        text: names(hits),
        countries: hits.map((c) => c.code),
      };
  }
  if (
    (m =
      /^(?:show |list |which are )?(?:the |all |all the )*(?:countries|places) (?:in|of) (.+)$/.exec(
        q,
      ))
  ) {
    const id = (Object.keys(LEARN_CONTINENTS) as LearnContinent[]).find(
      (k) => learnNorm(LEARN_CONTINENTS[k].name) === strip(m![1]!),
    );
    if (id) {
      const hits = index.countries
        .filter((c) => c.continents.includes(id) && (c.status === 'un' || c.status === 'observer'))
        .sort(byPeople);
      return {
        title: `${hits.length} countries in ${LEARN_CONTINENTS[id].name}`,
        text: names(hits),
        countries: hits.map((c) => c.code),
      };
    }
  }

  // "states of India", "all prefectures of Japan", "explore provinces of China"
  const asked = strip(q);
  if ((m = REGIONS_OF.exec(asked))) {
    const c = countryOf(index, m[1]!);
    const list = c ? index.regions.filter((r) => r[2] === c.code) : [];
    if (c && list.length)
      return {
        title: `${c.name} has ${learnKinds(list.map((r) => ({ type: r[3] })))}`,
        text: some(list.map((r) => r[1])),
        countries: [c.code],
      };
  }
  // "cities in Japan", "compare cities in Australia and Germany"
  if ((m = /^(?:(?:big|biggest|largest|major|main) )?cities (?:in|of) (.+)$/.exec(asked))) {
    const whole = countryOf(index, m[1]!, true);
    const found = whole
      ? [whole]
      : m[1]!.split(/ and | with | vs /).map((x) => countryOf(index, x, true));
    const list = found.filter((c): c is LearnCountry => !!c?.cities.length);
    if (list.length && list.length === found.length)
      return {
        title: `Largest cities of ${learnList(list.map((c) => learnThe(c.name)))}`,
        text: list
          .map(
            (c) =>
              `${list.length > 1 ? `${c.name}: ` : ''}${c.cities
                .slice(0, list.length > 1 ? 4 : 8)
                .map((x) => `${x.name} (${learnShort(x.pop)})`)
                .join(', ')}`,
          )
          .join('. '),
        countries: list.map((c) => c.code),
      };
  }
  // "capital cities of Canada": the country's and its regions'
  if ((m = /^(?:capitals|capital cities)(?: cities)? (?:of|in) (.+)$/.exec(asked))) {
    const c = countryOf(index, m[1]!);
    const list = c ? index.regions.filter((r) => r[2] === c.code && r[5]) : [];
    if (c?.capitals.length && list.length)
      return {
        title: `${learnList(c.capitals.map((x) => x.name))}, ${c.capitals.length > 1 ? 'capitals' : 'capital'} of ${learnThe(c.name)}`,
        text: `Regions: ${some(list.map((r) => (r[5] === r[1] ? r[1] : `${r[5]} (${r[1]})`)))}`,
        countries: [c.code],
      };
  }
  // "capital of Bavaria", "capital of Punjab" (there are two)
  if ((m = /^capital(?: city)? of (.+)$/.exec(asked)) && !countryOf(index, m[1]!)) {
    const word = strip(m[1]!);
    const list = index.regions.filter(
      (r) => r[5] && (learnNorm(r[1]) === word || learnNorm(r[4]) === word),
    );
    if (list.length)
      return {
        title: learnList([...new Set(list.map((r) => r[5]))]),
        text: `Capital or administrative centre of ${learnList(
          list.map((r) => `${r[1]}, ${index.byCode.get(r[2])?.name}`),
        )}`,
        countries: [...new Set(list.map((r) => r[2]))],
      };
  }

  // "<fact> of <country>", or "<country> <fact>".
  const FACTS: [RegExp, (c: LearnCountry) => [string, string] | null][] = [
    [
      /capital(?: city)?/,
      (c) =>
        c.capitals.length
          ? [
              learnList(c.capitals.map((x) => x.name)),
              c.capitals.find((x) => x.note)?.note ?? `Capital of ${learnThe(c.name)}`,
            ]
          : null,
    ],
    [
      /currency|money/,
      (c) =>
        c.cur.length
          ? [
              learnList(c.cur.map((x) => x.name)),
              `Currency of ${learnThe(c.name)}: ${c.cur.map((x) => (x.symbol && x.symbol !== x.code ? `${x.code} (${x.symbol})` : x.code)).join(', ')}`,
            ]
          : null,
    ],
    [
      /population|people/,
      (c) =>
        c.pop
          ? [
              learnShort(c.pop.v),
              `People in ${learnThe(c.name)}, ${c.pop.y}: ${learnNumber(c.pop.v)}`,
            ]
          : null,
    ],
    [
      /area|size/,
      (c) => (c.area ? [`${learnNumber(c.area)} km²`, `Area of ${learnThe(c.name)}`] : null),
    ],
    [
      /(?:official )?languages?/,
      (c) =>
        c.langs.official.length
          ? [
              learnList(c.langs.official.map((x) => x.name)),
              `Official ${c.langs.official.length > 1 ? 'languages' : 'language'} of ${learnThe(c.name)}`,
            ]
          : null,
    ],
    [
      /(?:calling|dialing|dial|phone|country) code/,
      (c) => (c.call.length ? [c.call.join(', '), `Calling code of ${learnThe(c.name)}`] : null),
    ],
    [
      /neighbou?rs|borders/,
      (c) => {
        const near = c.borders
          .map((b) => index.byCode.get(b)?.name)
          .filter((x): x is string => !!x);
        return near.length
          ? [learnList(near), `Land neighbours of ${learnThe(c.name)}`]
          : [`No land borders`, `${c.name} has no land neighbours`];
      },
    ],
  ];
  for (const [word, fact] of FACTS) {
    const of = new RegExp(`(?:^| )(?:${word.source}) (?:of|in|for|does) (.+)$`).exec(q);
    const after = new RegExp(`^(.+?) (?:${word.source})$`).exec(q);
    const place = of?.[1] ?? after?.[1];
    if (!place) continue;
    const c = countryOf(index, place);
    const f = c && fact(c);
    if (c && f) return { title: f[0], text: f[1], countries: [c.code] };
  }
  return null;
}

export function learnSearch(
  index: LearnIndex,
  query: string,
  opts: { limit?: number; now?: Date } = {},
): LearnResults {
  const limit = opts.limit ?? 12;
  const answer = learnAnswer(index, query, opts.now);
  let hits = find(index, query, limit);
  if (!hits.length) hits = find(index, strip(learnNorm(query)), limit);
  if (answer) {
    const seen = new Set(answer.countries.slice(0, 6));
    const first = [...seen]
      .map((c) => index.byCode.get(c))
      .filter((c): c is LearnCountry => !!c)
      .map((country) => ({ kind: 'country' as const, country }));
    hits = [
      ...first,
      ...hits.filter((h) => !(h.kind === 'country' && seen.has(h.country.code))),
    ].slice(0, limit);
  }
  return { answer, hits };
}
