/** The 3D part of the boards: its own download on the web, its own runtime on the phone. */
export * from './kit.js';
export * from './scene.js';
export { mountCoin, type CoinView } from './coin.js';
export { chessPicture } from './chess.js';
export { showroom, snipPicture, type Showroom, type SnipPicture, type SnipShot } from './salon.js';
export { mountNeonRush } from './neon-rush.js';
export { mountColorClash } from './color-clash.js';
export { mountMindMatrix } from './mind-matrix.js';
export { ARENAS, arenaPicture } from './arena.js';
export { tablePicture, type TableInput, type TablePicture } from './table.js';
export { exhibitPicture, type ExhibitPicture } from './exhibit.js';
export { mountLudoRoyal, type LudoCamera, type LudoRoyalView } from './ludo-royal.js';
// The plain data behind the pictures, for the tests (apps/web/lib/games-in-3d.test.ts).
export { MODELS } from './models.js';
export { planOf, type Plan } from './table-layout.js';
export { styleOf } from './table-style.js';
export { WORLDS } from '../worlds.js';
