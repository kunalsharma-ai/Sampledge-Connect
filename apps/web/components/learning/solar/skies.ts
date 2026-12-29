/** Colours of the drawn mist behind the planets; apart from the engine, so choosing one loads no 3D code. */
export const SPACE_SKIES = [
  { id: 'violet', label: 'Violet nebula', mist: ['#5a2bd0', '#0a78a8'] },
  { id: 'rose', label: 'Rose nebula', mist: ['#b3246e', '#3b34c8'] },
  { id: 'emerald', label: 'Emerald nebula', mist: ['#0b8f74', '#2348c0'] },
  { id: 'ember', label: 'Ember nebula', mist: ['#b4500f', '#6a1f8f'] },
] as const satisfies readonly { id: string; label: string; mist: [string, string] }[];
export type SpaceSkyId = (typeof SPACE_SKIES)[number]['id'];
