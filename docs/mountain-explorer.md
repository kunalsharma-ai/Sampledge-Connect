# Mountain Explorer

Part of the Learning Hub's Discovery Hub (module `mountains`, on for every organisation like the others, switched in
Console → Features & modules → My Library). The same page runs in the full app and inside the panels. Two cards
under Explorers open it: **Mountain Explorer** and **Climb to 8,849 metres**.

## What it shows

- **Mountains** (`MOUNTAIN_PLACES`, 12). First all of them beside each other, standing on the sea at one true scale. A
  tap opens one close up: the real relief under a real satellite picture, with a sun to move, shadows, marked points,
  the measured height, facts and sources. Heights are as true as widths; _Twice as high_ is a choice under View options.
- **Climb** (`MOUNTAIN_STOPS`, 10). From the sea to the height of Everest, past the last trees, the highest town and the
  death zone, with how thin and how much colder the air is.
- **How they form** (`MOUNTAIN_MAKINGS`, 4). Folding, a volcano, a fault and a river, from beginning to end on a slider.

Saved and recent things have kind `mountain` and the id `peak:<id>`, `stop:<id>` or `make:<id>`. The search box finds all
of them.

## Data

`scripts/learning/build-mountains.mjs` builds `apps/web/public/learn/mountains/` (about 6 MB; a place, about 0.5 MB, is
loaded when it is opened). Nothing is fetched from outside while the app runs.

- `<place>.bin`: 385 × 385 heights, 16 bit, whole metres, north first, from Terrain Tiles, Registry of Open Data on AWS
  (SRTM and 3DEP of the USGS; EU-DEM in Europe). Radar leaves holes in steep faces, most of them round K2: dots more than
  420 m below what is usual round them take the usual height. The build prints how many.
- `<place>.webp`: Landsat 8 or 9 in natural colours, NASA's Harmonized Landsat Sentinel-2 (HLS L30) from NASA GIBS, one
  clear day. The day is in `scripts/learning/mountain-places.json` and on the page.
- `line.bin`, `line.webp`: 16 km round every top, 97 × 97 heights each, in the order of `MOUNTAIN_PLACES`.
- `card-*.webp`: pictures of the page itself, for its two cards.

The relief is smoothed, so sharp tops are lower in it (Everest: 8,749 m here, 8,849 m measured). The labels and the card
show the measured figure. Raise `LEARN_DATA_VERSION` after changing a file that is already out.

## The engine

`components/learning/mountain/`: `engine.ts` (one stage, camera, names, hands), `light.ts` (sun, sky, clouds), `relief.ts`
(a place; every dot looks towards the sun through the heights for its shadow, not on _Simple_ quality), `line.ts`,
`climb.ts` (the drawn mountain and what stands on it), `forge.ts` (how mountains form).

The satellite pictures have the shadows of their own morning. In snowy places these are filled with the colour of shaded
snow or rock, and yellow snow edges get their blue back; otherwise the picture is as it came.

## Real, worked out, drawn

The page says it under _What is real_. Drawn: the mountain of the climb and its models (only the tower has its true size),
how mountains form, moving clouds, sky and cut sides. Worked out: air and temperature (ISO standard atmosphere), shadows.

## Without 3D

If the device can't draw 3D or `learning.globe` is off, the satellite pictures and drawings of the stops are shown. All
words, facts, tours and saving work.

## Tests

contracts `learning-mountains.test.ts`, web `lib/mountains.test.ts` (relief against measured heights, the climb, the
making), `e2e/learning-mountains.spec.ts` (desktop and phone, also without 3D).
