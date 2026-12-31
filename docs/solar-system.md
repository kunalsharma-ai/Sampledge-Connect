# Solar Explorer

Part of the [Learning Hub](learning-hub.md), category `solar`: the solar system in 3D with real positions,
from Mercury to the edge of what can be seen, edge to edge on the screen. Web and phone (the phone shows the same page).

Code: `apps/web/components/learning/solar/`, `apps/web/lib/solar-sky.ts`, facts in
`packages/contracts/src/learning-solar.ts` and `learning-space.ts`, questions in `learning-solar-quiz.ts`.

## Rules

- Correct before pretty. What is squeezed, approximate or drawn says so where it is seen, and the page
  "What is real here" lists all of it.
- Every fact names a source and the day it was checked. A missing value reads "Information not yet available".
- Nothing claims to be live. Positions are calculated on the device.

## Positions

Astronomy Engine 2.1 (MIT) gives the Sun, the planets, the Moon, Pluto and Jupiter's four large moons, and the
tilt and turn of each planet, from 1900 to 2100. Distances are good to about 0.1% and are shown with no more
digits than that. Ceres, Vesta, Eris, Haumea, Makemake and the comets Halley and Encke follow one fixed
ellipse from JPL and are labelled approximate. Other moons have the right size, tilt and speed of path; where
they stand on it is an illustration, and the page says so.

`solar-sky.test.ts` compares with dates known elsewhere: Mars on 27 August 2003, Venus in front of the Sun in
2012, the Moon on 14 November 2016, the solar eclipse of 8 April 2024, Halley in 1986 and others.

## Two scales

**Overview** squeezes distances (distance to the power 0.42) and enlarges worlds, so all of them are in sight.
**True scale** uses one scale for everything; dots mark worlds that would be smaller than a pixel. The bar above
the picture always names the scale in use.

## The engine

`engine.ts` draws the system with three.js through `createStage` of `@sampledge/game-boards`, which measures the
device and lowers its own quality. The camera stands still and the world moves, so far places keep their
precision. Maps load in two sizes, only for worlds that are large enough on screen, and are freed again. Names
are drawn on a canvas above, and one that would cover another is left out. Zooming out far enough leads to the
Milky Way, zooming in there leads back. `scale.ts` holds both scales, `balls.ts` the worlds, `tail.ts` comets.

Picture quality: automatic, simple (fewer points, no moving clouds) or best. With less movement chosen
(system setting or Console) the clock stands still at first and the camera jumps instead of flying.

## Beyond

`deep.ts` draws the Milky Way (arms where they were measured, the rest a model), the universe in steps of ten
and the models: black hole, comet, meteor, neutron star, exoplanets and others.

## Eclipses

`lib/eclipses.ts` finds the coming solar and lunar eclipses with Astronomy Engine, on the device, and works out both
shadows from the real places and sizes of the Sun, the Earth and the Moon. `eclipse.ts` draws one: every point of the
Earth and the Moon asks how much of the Sun's disc it still sees (`sunLeft` in `shaders.ts`), so full shadow, part shadow
and the path over the ground are where they really are. Only the empty way between Earth and Moon is drawn shorter, along
the shadow; the glass cones are drawn, and clouds are thinned so that the shadow is seen. The page says so.

Its clock runs from the first to the last minute; it can be stopped and moved. Beside it stands the Sun as it is seen
where it is covered most, or the Moon in the shadow, at their real sizes. The page lists the next twelve and says what the
capital of a chosen country sees. The country comes from the browser's language at first and is kept only on the device.
`eclipses.test.ts` compares with eclipses known elsewhere: 2027, 2028 and Dallas on 8 April 2024.

## Ways in

The hub's first page offers it at the top: a button beside "Explore the globe" and a banner under the globe
(`invite.tsx`) with all eight planets. The search box finds worlds, places and missions. Its card under "Science
and knowledge" and the button in Space & Astronomy open it too. All of them go when the console hides the category.

## Pictures

`apps/web/public/learn/solar/`, 3.9 MB in all, loaded as needed. `maps.ts` names maker, licence
and address of every map and what was changed; world pages and "What is real here" show it. NASA and USGS maps
are in the public domain. Solar System Scope is CC BY 4.0 and is credited. Stars and constellations come from
d3-celestial (BSD 3-Clause, Olaf Frohn). `scripts/learning/build-solar.mjs` builds the folder; raise
`LEARN_DATA_VERSION` after changing a file that is already out. Worlds without a map are drawn from their
measured colours.

Pictures on the pages of places and missions come from NASA's library, images.nasa.gov (`photos/`, 0.8 MB,
loaded one page at a time). `SPACE_PHOTOS` gives maker, number and what each shows; paintings, false colour and
infrared say so. Only NASA's own pictures: those of ESA, JAXA and ISRO have other rules, so BepiColombo, Juice
and the ISRO missions have none. Other photos are the Learning Hub's own.

## Drawing

Drawn, not photographed: clouds on Earth, Venus and Titan, the movement of cloud bands, dust on Mars,
sunspots, flares and corona, the belts' dots, the glow around planets, the coloured mist between the stars
(`skies.ts`), the streaks while the camera flies (`warp.ts`) and the ring that marks an arrival.

## Content

Worlds: the Sun, 8 planets, 5 dwarf planets, moons, two comets and Vesta. Places (`SPACE_PLACES`) carry how
sure science is: observed, well tested theory, or open question. Missions carry the day their state was checked.

## Quizzes

Planets, moons and small worlds, distances, missions and galaxies. They are ordinary Learning Hub quizzes: the
server makes and marks the rounds, and points, streak, results and badges are the same. Badges: Grand tour
(all 8 planets opened) and Astronomer (all space quizzes finished). The path is Space explorer.

## Screen

The picture fills the screen; everything else floats on it and can be put away. How that works for both
explorers is in [learning-hub.md → Full screen](learning-hub.md#full-screen). What is Solar Explorer's own:

- **Menu** (top left): the sections. **Row of worlds** (bottom): flies there. **Clock** under it.
- A world opens a **small card** with three figures and its facts one at a time, each with its source. **Read
  more** opens the panel with every tab. Sections that are lists or tools (planets, distances, comparing,
  missions, quizzes) open the panel at once.
- **Tour**: from the Sun outwards, stop by stop; it waits, goes back or ends when asked, and stops as soon as
  anything else is chosen.
- **View options**: sky colours, what is shown, picture quality, on phones also the scale.

It is always dark, also in the light look. Keyboard on the picture: arrows turn, Shift and arrows move, `+` `-`
zoom, `0` resets, space stops the clock, `H` hides the controls.

## Without 3D

If the device can't draw 3D, loses it, or `learning.globe` is off, `orrery.tsx` shows a flat map with the same
positions, and every page still works.

## Keeping it right

Console → Features & modules → Learning Hub → Look and first page → Solar Explorer numbers: known moons (number, month, source) and what a mission does
now (state, words, day checked). An entry older than the one in the app is not used. Changes are in the audit
log. Everything else is in the contracts files; change `SOLAR_CHECKED` together with the facts.

## Tests

contracts `learning-solar.test.ts` (gravity, escape speed and years follow from mass, size and distance), web
`solar-sky.test.ts`, API `learning.test.ts`, and `e2e/learning-solar.spec.ts` (all pages, tabs, overlaps, full
screen, tour, a phone on its side, eclipses, quiz points, without 3D).
