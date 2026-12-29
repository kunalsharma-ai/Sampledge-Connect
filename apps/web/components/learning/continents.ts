import type { LearnContinent } from '@sampledge/contracts';

/** One bright colour for each continent: its button, and the points and towers of its countries. */
export const CONTINENT_COLOURS: Record<LearnContinent, string> = {
  AF: '#ffb03a',
  AN: '#d6f1ff',
  AS: '#ff6b8b',
  EU: '#8ea2ff',
  NA: '#3fe0a5',
  OC: '#37d3f5',
  SA: '#d98bff',
};
/** Degrees that must fit on the screen to see it whole. */
export const CONTINENT_SPAN: Record<LearnContinent, number> = {
  AF: 78, AN: 70, AS: 92, EU: 46, NA: 80, OC: 62, SA: 74,
}; // prettier-ignore
