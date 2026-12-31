# Climate Explorer

Part of the Learning Hub's Discovery Hub (module `climate`, on for every organisation like the others, switched in
Console → Features & modules → My Library). The same page runs in the full app and inside the panels. Two cards under
Explorers open it: **Climate Explorer** and **Raise the sea** (which starts at Mumbai).

## What it shows

`CLIMATE_THINGS` in `packages/contracts/src/learning-climate.ts`, with facts and their sources:

- **Warming** (2). How much warmer each place was than in the 1980s, 1980 to 2025, and the ice on the Arctic Ocean each
  September, 2002 to 2024. The panel has a bar for every year.
- **The year** (4). Snow, sea ice and plants in the twelve months of 2024: the whole Earth, India, the Sahel, the north.
- **Rising sea** (9). Real coasts whose sea can be raised to 70 metres: Kolkata, Mumbai, Bangkok, Shanghai, the Nile
  Delta, Venice, the Netherlands, New York and Miami. The part of today's land that lies lower is counted.
- **How it works** (3). Greenhouse effect, water cycle and a cyclone, drawn.

Saved and recent things have kind `climate` and the id of the thing. The search box finds all of them. Sliders play once
by themselves; the sea rises only when somebody asks for it.

## Data

`scripts/learning/build-climate.mjs` makes `apps/web/public/learn/climate/` (about 8 MB). Nothing is fetched from outside
while the app runs, and nothing here is live. Raise `LEARN_DATA_VERSION` after changing a file that is already out.

- `warm.bin`: 46 years × 90 × 180 cells of two degrees, twentieths of a degree, five years averaged. Read back from the
  colours of NASA GIBS's MERRA-2 maps (monthly air temperature at 2 metres, steps of half a degree). Months in which a
  place is colder or hotter than the map's colours reach are left out there, and April 2000 is missing at the source.
  `CLIMATE_WARMER` is the same for the whole Earth without averaging years. MERRA-2 joins measurements with a weather
  model: it differs a little from NASA's record of thermometers (GISTEMP), and shows less warming over India than
  measurements there. The page says so.
- `ice.webp`: 23 pictures from above the pole, AMSR-E and AMSR2, five days of each September. `CLIMATE_ICE` counts the
  sea with at least 15 % ice; 2024 gives 4.41 million km², NSIDC's own monthly figure is 4.38.
- `month-*.webp`: MODIS plants (EVI) and snow, AMSR2 sea ice, on NASA's Blue Marble. North of 62° the
  satellite sees no snow in the dark of December and January; November and February stand in there.
- `<coast>.bin`: 385 × 385 heights in tenths of a metre from Terrain Tiles (AWS Open Data). What is sea today is found
  by filling from the deep, and lies 1,500 metres lower in the file. `<coast>.webp`: Landsat (WELD), about 1999.

## Rising sea

All land lower than the chosen height is filled, also behind dikes, as in a bath. Tides, storms and sinking land are left
out, and the heights can be wrong by several metres. **It is no flood map and no forecast**; the page says so. Low land is
drawn much too tall, and hills above 70 metres are pressed together.

## The engine

`components/learning/model-stage.ts` is the stage it shares with Galaxy Explorer: one model at a time, camera, names,
hands. `components/learning/climate/`: `engine.ts` (which model), `globe.ts` (warming, ice, months), `coast.ts`,
`greenhouse.ts`, `water.ts`, `cyclone.ts`, `words.ts`.

## Cards

`card-warming.webp` and `card-flood.webp` are pictures of the page itself.

## Without 3D

If the device can't draw 3D or `learning.globe` is off, a flat picture or sign is shown. All words, numbers, bars, tours
and saving work.

## Tests

contracts `learning-climate.test.ts`, web `lib/climate.test.ts`, `e2e/learning-climate.spec.ts` (desktop and phone, also
without 3D).
