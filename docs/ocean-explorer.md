# Ocean Explorer

Part of the Learning Hub's Discovery Hub (module `ocean`, on for every organisation like the others, switched in
Console → Features & modules → My Library). The same page runs in the full app and inside the panels. Two cards
under Explorers open it: **Ocean Explorer** (the sea floor) and **Dive to the deepest point**.

## What it shows

- **Sea floor.** The Earth with its real floor under the water. _Let out the sea_ lowers the water by up to 11,000 m;
  ridges come out first, trenches last. A tap says about how deep the sea is there. Names open a place.
- **Places** (`OCEAN_PLACES`, 12). A piece of the real floor, cut out like a cake, with its own water level, a line
  every 1,000 m of depth, a marked point, the measured figure, facts and sources.
- **Dive** (`OCEAN_LIFE`, 12 stops). From a coral reef to Challenger Deep, with the depth, the zone and the pressure.
  Drag, scroll, the gauge, the row of stops or the tour move it.

Saved and recent things have kind `ocean` and the id `place:<id>` or `life:<id>`. The search box finds all of them.

## Data

`scripts/learning/build-ocean.mjs` builds `apps/web/public/learn/ocean/` (about 3 MB, each place is loaded when it is
opened). Heights in metres come from Terrain Tiles, Registry of Open Data on AWS. Their sea floor is NOAA's ETOPO1
(public domain; not for navigation). Nothing is fetched from there while the app runs.

- `floor-*.webp`: the coloured floor with shading. `depth-2048.webp`: depth as brightness, `255 × √(depth / 11,000)`,
  black on land.
- `<place>.bin`: 257 × 257 heights, 16 bit, whole metres, north first. `scripts/learning/ocean-places.json` says where
  each is cut, and must agree with `OCEAN_PLACES` (tested).
- North of 85° there are no numbers: one even depth is drawn. Round Antarctica ice counts as land.

The relief is smoothed, so the deepest cut is less deep than what ships measured (Challenger Deep: about 10,800 m here,
10,935 m measured). The card shows the measured figure and its source. Raise `LEARN_DATA_VERSION` after changing a file
that is already out.

## The engine

`components/learning/ocean/`: `engine.ts` (one stage for the three pictures, camera, names, hands), `globe.ts` (floor and
water as two balls; the floor is drawn 28 times too deep), `block.ts` (a place; how many times too high is on the screen),
`dive.ts` (light, colour of the water, flakes, sunbeams), `animals.ts` and `shapes.ts` (the animals).

Stops stand equally far apart in the picture; the gauge shows the real metres between them.

## Animals

Shaped by hand in code, because free models of these animals that look real and may be used were not found. They are
drawings in 3D: not scans, not one scale. The page says so under _What is real_.

## Facts

`packages/contracts/src/learning-ocean.ts`. Every fact names its source; `OCEAN_CHECKED` is the day they were checked.
Where sources disagree (the size of giant squids, the base of Mauna Kea) the words say so. Pressure is worked out.

## Without 3D

If the device can't draw 3D or `learning.globe` is off, the same map lies flat with every place on it, and the dive shows
a drawing at each depth. All words, facts, tours and saving work.

## Tests

contracts `learning-ocean.test.ts`, web `lib/ocean.test.ts` (relief against measured depths), `e2e/learning-ocean.spec.ts`
(water level, tap, places, dive, tour, saving, without 3D; desktop and phone).
