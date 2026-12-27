'use client';
import * as React from 'react';
import { ArrowRight, Globe } from 'lucide-react';
import {
  LEARN_MISSING,
  dayThere,
  learnDistance,
  learnNumber,
  learnPaletteOf,
  learnThe,
  nextClockChange,
  sunAt,
  zoneClock,
  zoneDifference,
  type LearnCity,
  type LearnCountry,
} from '@sampledge/contracts';
import { Button } from '@sampledge/ui';
import { calendarFormat, hoursShown, useNow } from '@/lib/calendy';
import { loadCities, loadPictures, useLoaded, usePlace } from '@/lib/learning';
import { AnalogFace } from '../calendy/clock';
import { Flag } from '../brain/geo/geo-visuals';
import { BigFacts, Card, HERO_BUTTON, LanguageList, Money, PlaceHero, Shape } from './country-page';
import { Count, Press, Reveal, Section, Shelf, Tint } from './kit';
import { SaveButton, ThingCard } from './library';
import { nearThings } from './peek';

/** Is the sun up at a place? Its height comes from the point it stands above right now. */
export function sunIsUp(at: [number, number], now: Date): boolean {
  const [lat, lon] = sunAt(now);
  const r = Math.PI / 180;
  return (
    Math.sin(at[0] * r) * Math.sin(lat * r) +
      Math.cos(at[0] * r) * Math.cos(lat * r) * Math.cos((at[1] - lon) * r) >
    -0.0145
  );
}
export const cityId = (c: Pick<LearnCity, 'name' | 'country' | 'at'>) =>
  `${c.country}:${c.name}:${c.at[0].toFixed(1)}`;

/** One city (docs/learning-hub.md → City pages): the same parts for every city on the map. */
export function CityPage({
  city: c,
  country,
  countries,
  back,
  onCity,
  onCountry,
  onFood,
  onMap,
}: {
  city: LearnCity;
  country: LearnCountry;
  countries: LearnCountry[];
  back: React.ReactNode;
  onCity: (c: LearnCity) => void;
  onCountry: () => void;
  onFood: () => void;
  onMap: () => void;
}) {
  const now = useNow(1000);
  const place = usePlace(c.country).data;
  const all = useLoaded(loadCities).data;
  const capital = useLoaded(loadPictures).data?.capitals[c.country];
  const sights = React.useMemo(
    () => nearThings(c.at, place?.shelves, 120).slice(0, 18),
    [c, place],
  );
  const near = React.useMemo(
    () =>
      (all ?? [])
        .filter((x) => cityId(x) !== cityId(c))
        .map((x) => ({ x, km: learnDistance(c.at, x.at) }))
        .sort((a, b) => a.km - b.km)
        .slice(0, 10),
    [all, c],
  );
  const mine = calendarFormat.zone;
  const clock = c.zone ? zoneClock(now, c.zone, hoursShown()) : null;
  const change = c.zone ? nextClockChange(now, c.zone) : null;
  const up = sunIsUp(c.at, now);
  const [lat, lon] = c.at;
  const food = (place?.shelves.food ?? []).slice(0, 12);
  const theCountry = learnThe(country.name);
  return (
    <Tint
      palette={learnPaletteOf(c.name)}
      data-testid="learn-city"
      className="lh-page mx-auto w-full max-w-7xl space-y-6 p-4 md:p-6"
    >
      <PlaceHero
        q={c.capital === 2 ? capital : sights.find((s) => s.km < 25)?.t.q}
        flag={c.country}
        title={c.name}
        text={[c.region !== c.name && c.region, country.name].filter(Boolean).join(', ')}
        badge={
          c.capital === 2 ? 'National capital' : c.capital === 1 ? 'Capital of its region' : 'City'
        }
        intro={`${c.name} is ${c.capital === 2 ? 'the capital of' : 'a city in'} ${theCountry}${c.capital === 2 && country.capitals.length > 1 ? ', one of several' : ''}.${c.pop ? ` About ${learnNumber(c.pop)} people live in its urban area.` : ''}`}
        art={<Shape code={c.country} mark={c.at} className="max-h-64 w-full text-white" />}
        back={back}
      >
        <Button
          size="sm"
          onClick={onMap}
          className="bg-white text-[var(--lh-deep)] hover:bg-white/90"
        >
          <Globe aria-hidden /> See it on the globe
        </Button>
        <SaveButton onDark item={{ kind: 'city', id: cityId(c), name: c.name, cc: c.country }} />
        <Button size="sm" variant="ghost" onClick={onCountry} className={HERO_BUTTON}>
          About {theCountry} <ArrowRight aria-hidden />
        </Button>
      </PlaceHero>

      <div className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <div className="lh-hero flex flex-col items-center justify-center rounded-3xl p-5 text-center">
          <span aria-hidden className="lh-hero-light" />
          {clock ? (
            <>
              <AnalogFace clock={clock} numerals className="size-44" />
              <p className="mt-3 text-h1 tabular-nums text-white">
                {clock.hour}:{clock.minute} {clock.period}
              </p>
              <p className="text-label font-normal text-white/90">
                {new Intl.DateTimeFormat('en', {
                  timeZone: c.zone!,
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                }).format(now)}
              </p>
              <p className="mt-1 text-label font-normal text-white/90">
                {[
                  up ? 'The sun is up' : 'The sun is down',
                  dayThere(now, c.zone!, mine),
                  zoneDifference(now, c.zone!, mine),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {change ? (
                <p className="mt-1 text-meta font-normal text-white/80">
                  Clocks change on{' '}
                  {new Intl.DateTimeFormat('en', {
                    day: 'numeric',
                    month: 'long',
                    timeZone: c.zone!,
                  }).format(change.at)}
                  .
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-body text-white">Local time: {LEARN_MISSING.toLowerCase()}</p>
          )}
        </div>
        <div className="space-y-4">
          <BigFacts
            rows={[
              [
                'People, estimate',
                c.pop ? <Count value={c.pop} show={learnNumber} /> : '',
                c.pop ? 'Urban area. The source states no year.' : '',
              ],
              ['Region', c.region ?? ''],
              ['Time zone', c.zone?.split('/').pop()?.replaceAll('_', ' ') ?? '', c.zone ?? ''],
              [
                'Coordinates',
                `${Math.abs(lat).toFixed(1)}° ${lat < 0 ? 'S' : 'N'}`,
                `${Math.abs(lon).toFixed(1)}° ${lon < 0 ? 'W' : 'E'}`,
              ],
            ]}
          />
          <div className="grid gap-4 md:grid-cols-2">
            <Card title={`Money in ${theCountry}`} source={['cldr', 'sampconnect']}>
              <Money c={country} countries={countries} />
            </Card>
            <Card title={`Languages of ${theCountry}`} source={['cldr', 'constitution']}>
              <LanguageList title="Official" items={country.langs.official.slice(0, 8)} />
              <LanguageList title="Widely spoken" items={country.langs.spoken.slice(0, 6)} />
            </Card>
          </div>
        </div>
      </div>

      <Section
        title={`Sights near ${c.name}`}
        text={`In ${theCountry}, within 120 km, nearest first`}
      >
        {sights.length ? (
          <Shelf label={`Sights near ${c.name}`}>
            {sights.map(({ t, s, km }) => (
              <li key={t.q} className="flex w-56 flex-col">
                <ThingCard t={t} shelf={s} className="flex-1" />
                <p className="mt-1.5 text-meta font-normal text-text-muted">
                  {km < 1 ? 'In the centre' : `${learnNumber(km)} km away`}
                </p>
              </li>
            ))}
          </Shelf>
        ) : (
          <p className="text-label font-normal text-text-subtle">
            {place ? LEARN_MISSING : 'Loading…'}
          </p>
        )}
      </Section>

      {near.length ? (
        <Section title="Cities nearby">
          <ul className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-5">
            {near.map(({ x, km }, i) => (
              <Reveal as="li" key={cityId(x)} i={i % 5}>
                <Press onClick={() => onCity(x)} className="h-full p-3">
                  <span className="flex items-center gap-2 text-label text-text">
                    <Flag code={x.country} className="w-6 shrink-0 rounded-[2px]" alt="" />
                    <span className="min-w-0 truncate">{x.name}</span>
                  </span>
                  <span className="lh-text mt-1 block text-label">{learnNumber(km)} km</span>
                  {x.pop ? (
                    <span className="block text-meta font-normal text-text-muted">
                      {learnNumber(x.pop)} people
                    </span>
                  ) : null}
                </Press>
              </Reveal>
            ))}
          </ul>
        </Section>
      ) : null}

      {food.length ? (
        <Section
          title={`Dishes of ${theCountry}`}
          text="From the whole country, not only this city"
          action={
            <Button size="sm" variant="secondary" onClick={onFood}>
              All dishes <ArrowRight aria-hidden />
            </Button>
          }
        >
          <Shelf label={`Dishes of ${country.name}`}>
            {food.map((t) => (
              <li key={t.q} className="flex w-52">
                <ThingCard t={t} shelf="food" />
              </li>
            ))}
          </Shelf>
        </Section>
      ) : null}
      <p className="text-meta font-normal text-text-subtle">
        Sources: Natural Earth (cities), IANA Time Zone Database, Wikidata, Unicode CLDR. Checked 27
        December 2026.
      </p>
    </Tint>
  );
}
