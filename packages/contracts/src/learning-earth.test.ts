import { describe, expect, it } from 'vitest';
import { EARTH_LAYERS, EARTH_MOST, earthDays, earthPictureUrl, quakeWord, readEonet, readQuakes } from './learning-earth.js'; // prettier-ignore

const quake = (id: string, mag: number | null, more: object = {}, at: unknown = [142.5, 38.2, 31.4]) => ({
  type: 'Feature', id, geometry: { type: 'Point', coordinates: at },
  properties: { mag, place: '80 km E of Sendai, Japan', time: 1798700000000, url: `https://earthquake.usgs.gov/earthquakes/eventpage/${id}`, type: 'earthquake', ...more },
}); // prettier-ignore
const point = (date: string, at: [number, number]) => ({ date, type: 'Point', coordinates: at });
const event = (id: string, cat: string, geometry: unknown[], more: object = {}) => ({
  id, title: `Event ${id}`, closed: null, categories: [{ id: cat, title: cat }], sources: [{ id: 'X', url: 'https://example.org/report' }], geometry, ...more,
}); // prettier-ignore

describe('earthquakes', () => {
  it('reads strength, depth, place and time, strongest first', () => {
    const [a, b] = readQuakes({ features: [quake('a', 3.1), quake('b', 6.2)] });
    expect(a).toMatchObject({ id: 'usgs:b', mag: 6.2, depth: 31.4, at: [38.2, 142.5], when: new Date(1798700000000).toISOString() }); // prettier-ignore
    expect(b!.mag).toBe(3.1);
  });
  it('leaves out blasts, broken rows and links to other sites', () => {
    const rows = [quake('a', 3, { type: 'quarry blast' }), quake('b', null), quake('c', 3, {}, [10, 95]), quake('d', 3, { url: 'https://usgs.gov.evil.example/' }), quake('e', 3, { url: 'javascript:alert(1)' }), null]; // prettier-ignore
    expect(readQuakes({ features: rows })).toEqual([]);
    expect(() => readQuakes('<html>')).toThrow();
  });
  it('names the classes', () =>
    expect([2.5, 4, 5.9, 6, 7.1, 8.8].map(quakeWord)).toEqual(['minor', 'light', 'moderate', 'strong', 'major', 'great'])); // prettier-ignore
});

describe('natural events', () => {
  it('puts a storm where it was last seen, with its way there', () => {
    const [s] = readEonet({ events: [event('s', 'severeStorms', [point('2026-12-30T00:00:00Z', [181, 12]), point('2026-12-29T00:00:00Z', [179, 10])])] }); // prettier-ignore
    expect(s).toMatchObject({ kind: 'storm', at: [12, -179], path: [[10, 179], [12, -179]] }); // prettier-ignore
  });
  it('leaves out what is over, earthquakes, areas and tags in names', () => {
    const p = [point('2026-12-30T00:00:00Z', [1, 2])];
    const all = readEonet({ events: [event('a', 'wildfires', p, { closed: '2026-12-30' }), event('b', 'earthquakes', p), event('c', 'floods', [{ type: 'Polygon', date: '2026-12-30', coordinates: [[[1, 2]]] }]), event('d', 'volcanoes', p, { title: '<b>Etna</b>' })] }); // prettier-ignore
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({
      kind: 'volcano',
      name: 'Etna',
      url: 'https://example.org/report',
    });
  });
  it('says of a fire that is lit on purpose that it is one', () => {
    const p = [point('2026-12-30T00:00:00Z', [1, 2])];
    const names = ['Prescribed Fire Rx Newton 0510, Newton, Texas', 'Prescribed Fire TPR Point, Texas', 'Creek Wildfire, Kern, California']; // prettier-ignore
    const all = readEonet({ events: names.map((title, i) => event(`${i}`, 'wildfires', p, { title })) }); // prettier-ignore
    expect(all.map((e) => e.name)).toEqual(['Planned burn: Newton 0510, Newton, Texas', 'Planned burn: TPR Point, Texas', 'Creek Wildfire, Kern, California']); // prettier-ignore
  });
  it('keeps the newest of each kind when there are very many', () => {
    const p = (i: number) => [point(new Date(1798700000000 + i * 1000).toISOString(), [1, 2])];
    const all = readEonet({ events: Array.from({ length: EARTH_MOST + 20 }, (_, i) => event(`${i}`, 'wildfires', p(i))) }); // prettier-ignore
    expect(all).toHaveLength(EARTH_MOST);
    expect(all[0]!.id).toBe(`eonet:${EARTH_MOST + 19}`);
  });
});

it('asks for whole days only, newest first', () => {
  expect(earthDays(Date.parse('2026-12-31T00:10:00Z'))[0]).toBe('2026-12-30');
  const u = new URL(earthPictureUrl(EARTH_LAYERS.rain.layers[0], '2026-12-30', 2048));
  expect(Object.fromEntries(u.searchParams)).toMatchObject({ WIDTH: '2048', HEIGHT: '1024', TIME: '2026-12-30', FORMAT: 'image/png' }); // prettier-ignore
});
