import { runBoards } from './runtime-core.js';
import * as three from './three/index.js';

runBoards(() => Promise.resolve(three));
