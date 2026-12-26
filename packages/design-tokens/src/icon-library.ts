import { ICON_LIBRARY_JSON } from './icon-library-data.js';
import type { DrawPart } from './icon-draw.js';

export { ICON_ART } from './icon-art.js';

/**
 * The icon library of Iconverse Studio (docs/iconverse.md). It is a separate entry point
 * (`@sampledge/design-tokens/icon-library`) because it is large: apps load it when somebody opens
 * the studio or uses an icon from it, not on every page.
 */
export interface LibraryIcon {
  name: string;
  label: string;
  categories: string[];
  words: string;
  parts: DrawPart[];
}

export const ICON_CATEGORIES = [
  { id: 'communication', label: 'Communication' },
  { id: 'calls', label: 'Calls and video' },
  { id: 'people', label: 'People and community' },
  { id: 'work', label: 'Work and projects' },
  { id: 'tasks', label: 'Tasks and approvals' },
  { id: 'time', label: 'Calendar and time' },
  { id: 'files', label: 'Files and storage' },
  { id: 'knowledge', label: 'Knowledge and learning' },
  { id: 'business', label: 'Business and finance' },
  { id: 'analytics', label: 'Analytics and reports' },
  { id: 'security', label: 'Security and access' },
  { id: 'games', label: 'Games and rewards' },
  { id: 'social', label: 'Social and lifestyle' },
  { id: 'nature', label: 'Nature and space' },
  { id: 'travel', label: 'Places and travel' },
  { id: 'devices', label: 'Devices and technology' },
  { id: 'symbols', label: 'Symbols' },
  { id: 'controls', label: 'Buttons and controls' },
] as const;

type Row = [name: string, categories: string[], parts: DrawPart[], words: string];

let list: LibraryIcon[] | null = null;
let index: Map<string, LibraryIcon> | null = null;

export function iconLibrary(): LibraryIcon[] {
  list ??= (JSON.parse(ICON_LIBRARY_JSON) as Row[]).map(([name, categories, parts, words]) => {
    const t = name.replace(/-/g, ' ');
    return { name, label: t.charAt(0).toUpperCase() + t.slice(1), categories, words, parts };
  });
  return list;
}

export function libraryIcon(name: string): LibraryIcon | undefined {
  index ??= new Map(iconLibrary().map((i) => [i.name, i]));
  return index.get(name);
}
