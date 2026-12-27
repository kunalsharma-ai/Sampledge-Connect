import { GEO_BRAIN_GAMES, MATH_BRAIN_GAMES, PACK_GAME } from '@sampledge/contracts';
import type { ComponentType } from 'react';
import { GeoRun } from './geo/GeoRun';
import { MathBoard, type BrainBoardProps } from './MathBoard';
import { SceneBrainBoard } from './SceneBrainBoard';
import { TypingBoard } from './TypingBoard';

const MATH_IDS = new Set<string>([...MATH_BRAIN_GAMES.map((g) => g.id), PACK_GAME.quiz]);
const GEO_IDS = new Set<string>(GEO_BRAIN_GAMES.map((g) => g.id));

/** The phone board an arena game plays on (its own board, or its scene for the rest). */
export function phoneBoardFor(id: string): ComponentType<BrainBoardProps> {
  if (id === 'brain-typing' || id === PACK_GAME.typing) return TypingBoard;
  if (GEO_IDS.has(id)) return GeoRun;
  return MATH_IDS.has(id) ? MathBoard : SceneBrainBoard;
}
