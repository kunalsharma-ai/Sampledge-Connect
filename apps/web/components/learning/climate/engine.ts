import { climateThing } from '@sampledge/contracts';
import type { Model } from '../galaxy/shade';
import { createModels, type ModelInput } from '../model-stage';
import { dropPuff } from '../mountain/light';
import { createCoast } from './coast';
import { createCyclone } from './cyclone';
import { createIce, createMonths, createWarming } from './globe';
import { createGreenhouse } from './greenhouse';
import { createWater } from './water';

/** All pictures of Climate Explorer (docs/climate-explorer.md → The engine). */
async function make(id: string, light: boolean, sharp: number): Promise<Model> {
  const { mode } = climateThing(id)!;
  if (mode === 'sea') return createCoast(id, light, sharp);
  if (mode === 'seasons') return createMonths(id, sharp);
  if (id === 'warming') return createWarming(light, sharp);
  if (id === 'ice') return createIce(light, sharp);
  if (id === 'greenhouse') return createGreenhouse(light, sharp);
  return id === 'water' ? createWater(light) : createCyclone(light);
}
export function createClimate(input: ModelInput) {
  const e = createModels(input, { make });
  return { ...e, dispose: () => (e.dispose(), dropPuff()) };
}
export type { ModelEngine as ClimateEngine } from '../model-stage';
