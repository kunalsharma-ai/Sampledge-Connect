# Logo Challenge

Which company does this logo belong to? Two arena games (`brain-logo`, `brain-logo-topic`), 277 brands,
seven ways to play (mix, pick, type, partly hidden, missing pieces, clues only, sprint) and thirteen kinds
of business. Rules in `packages/contracts/src/brain-logos.ts`, on the arena's question engine.

- Answers are checked by the server's replay. Typed names allow small slips; look-alike names don't pass.
- Drawings: `apps/web/public/logos/*.svg`, from Simple Icons (CC0). `scripts/brain-logos/build.mjs` makes
  them and measures where the ink is, so a hidden logo never hides everything.

## Trademarks

The logos belong to their owners. The game shows them only to ask whose they are, says so in the game, and
claims no partnership. To take a brand out, delete its line in `brain-logo-data.ts` and run the script. A
workspace owner can switch the whole game off in Game settings. Whether to show them to the public is a
business decision for the owner of SampConnect; this page is not legal advice.
