import { galaxyThing } from '@sampledge/contracts';
import { createModels, type ModelInput } from '../model-stage';
import { createFigure } from './figure';
import { createHole } from './hole';
import { createLife, createSizes } from './lives';
import { createMeeting } from './meeting';
import { createPhoto } from './photo';
import type { Model } from './shade';

/** All pictures of Galaxy Explorer (docs/galaxy-explorer.md → The engine). */
async function make(id: string, light: boolean): Promise<Model> {
  const t = galaxyThing(id)!;
  if (t.mode === 'holes') return createHole(id, light);
  if (t.stars) return createFigure(t);
  if (id === 'meeting') return createMeeting(light);
  if (id === 'sizes') return createSizes(light);
  if (t.mode === 'stars') return createLife(id === 'giant-life', light);
  return createPhoto(id, t.name, light);
}
export const createGalaxies = (input: ModelInput) =>
  createModels(input, { make, sways: (id) => !galaxyThing(id)?.steps });
export type { ModelEngine as GalaxyEngine } from '../model-stage';
