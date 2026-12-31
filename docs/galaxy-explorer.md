# Galaxy Explorer

Part of the Learning Hub's Discovery Hub (module `galaxy`, on for every organisation like the others, switched in
Console → Features & modules → My Library). The same page runs in the full app and inside the panels. Two cards under
Explorers open it: **Galaxy Explorer** and **Fly to a black hole**. The Milky Way and the universe in steps of ten stay
in Solar Explorer ([solar-system.md](solar-system.md)).

## What it shows

`GALAXY_THINGS` in `packages/contracts/src/learning-galaxy.ts`, with facts and their sources:

- **Galaxies** (9). Eight made from real pictures, and two spirals that meet and end as one.
- **Nebulae** (9), all made from real pictures.
- **Stars** (7). The life of the Sun and of a giant on a slider, eight stars at one scale, and four constellations that
  can be seen from the side, every star at its distance.
- **Black holes** (4). Fly closer on a slider and see how light bends. The distance shown fits each hole's own size.

Saved and recent things have kind `galaxy` and the id of the thing. The search box finds all of them.

## From a picture to a shape

`photo.ts` keeps the colour and place of every spot in the picture and adds depth by kind (`SHAPES`): a disc is turned
back from its slant, a galaxy seen from its edge is made round about its axis, a ball, a shell or tube of gas, two wings.
Clouds become a sheet with hills: which parts lie in front follows brightness, so their depth is a likeness, and they
turn only as far as the picture allows. The picture itself lies sharp in the shape and fades into dots of light where it
would be seen from its edge. **Nobody has seen these things from another side**, and the page says so.

## Pictures

`scripts/learning/build-galaxy.mjs` makes `apps/web/public/learn/galaxy/` (about 2 MB) from pictures on nasa.gov and
Wikimedia Commons. Maker, page and licence stand in the contracts and are shown under each picture (public domain, free
to use under NASA's guidelines, or CC BY 4.0). Nothing is fetched from outside while the app runs. `sheet.webp` holds the round signs, `card-*.webp` are pictures of the page
itself for its two cards. Raise `LEARN_DATA_VERSION` after changing a file that is already out.

## The engine

`components/learning/galaxy/`: `engine.ts` (one stage, camera, names, hands), `shade.ts` (dots of light, stars, sky),
`photo.ts`, `lives.ts`, `figure.ts`, `meeting.ts`, `hole.ts`, `words.ts`.

- `meeting.ts` moves the two centres by gravity with drag, and the stars by the pull of both (the method of Alar and Juri
  Toomre). It is one way it could go, not a forecast.
- `hole.ts` follows every ray of light round a black hole that does not turn (Schwarzschild) on the graphics card, into a
  smaller picture on _Simple_ quality.

## Real, worked out, drawn

The page says it under _What is real_. Drawn: the lives of stars, surfaces, gas round black holes, jets, the far sky.

## Without 3D

If the device can't draw 3D or `learning.globe` is off, the pictures and drawings of the constellations are shown. All
words, facts, tours and saving work.

## Tests

contracts `learning-galaxy.test.ts`, web `lib/galaxy.test.ts`, `e2e/learning-galaxy.spec.ts` (desktop and phone, also
without 3D).
