/**
 * The games `@sampledge/game-boards` draws (docs/games-adventure.md), by rules id. This file is
 * also all of contracts that the phone's board bundle needs, so keep its imports small.
 */
import { ADVENTURE_RULES } from './games-adventure.js';
import type { SoloRules } from './games-solo.js';
import { STYLE_RULES } from './games-style.js';

export const CANVAS_RULES: Record<string, SoloRules> = { ...ADVENTURE_RULES, ...STYLE_RULES };
