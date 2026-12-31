# Speed

How SampConnect stays quick, in the full app and inside the panels (they are the same code). Asked by
Kunal on 2026-12-31.

## Opening

`/app` holds only what every opening needs. Everything else loads when it is opened:

- **Sections** come from `components/workspace/lazy-sections.tsx`. A new section goes there, never as a
  plain import in `workspace.tsx`.
- **Windows** (dialogs, viewers, studios) use `onDemand(load, needed)` from `lib/on-demand.tsx`: the code
  loads at the first opening, and the window then stays mounted.
- **Calls** load at the first sign of a call (`CallLayer`, `lib/call-engine.ts`), the games' rules with
  Games or Brain Arena or a moment after opening (`components/games/match/match-provider.tsx`).
- Packages say `sideEffects` in `package.json`, so a page takes only what it uses. Code that must run just by
  being imported has to be listed there.

## Coming back

`components/keep-sections.tsx` keeps the last four of the sections in its list as they were left, up to ten
minutes, and shows them at once while they ask for news. Their effects stop meanwhile (React's
`Activity`). Something that plays, streams or draws (`canvas`, `video`, `audio`, `iframe`) and a section
with an open window are really closed. A section with whole other screens inside marks the page that may
stay with `data-keep`.

An effect that empties a screen before loading uses `useAgain()` (`lib/again.ts`), or the kept screen goes
blank on return.

## Drawing

- Pictures made of many shapes are drawn near the screen only: `useNear()` (`lib/near.ts`).
- Endless animations rest out of sight by themselves (`components/motion-rest.tsx`). Animate `transform`
  and `opacity`, not `left`, `width` or `box-shadow`.
- A card that comes later holds its place with `WaitingSpace`, so nothing jumps.

## Server

- `database/shared-reads.ts`: identical single reads of a few small collections (session, person,
  organization, settings) share one answer while it is on its way and for one second after. Every write in
  the process empties them, so a change counts from the next read.
- `common/route-index.ts`: Express gets only the routes with the same first part, in their order.
- News and safety lists are read in small portions, so nobody waits behind them.
- `common/compress-answers.ts`: the API compresses its text answers itself, so a new API image is enough.
  The gateway (`deploy/samp-connect/nginx.conf`) does the same for what comes to it uncompressed.
- On opening, `NetworkProvider` asks again only for what is older than five seconds and on the screen.
