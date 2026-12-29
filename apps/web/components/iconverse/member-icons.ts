'use client';
import * as React from 'react';
import { ICON_REGISTRY, isMenuIcon, type IconEntry } from '@sampledge/contracts';

/**
 * Which part of SampConnect the studio is for. In the full app: everything. For a member of a panel:
 * the sections of their own menu, and no buttons of things they don't have, such as calls.
 */
const Sections = React.createContext<readonly string[] | null>(null);
export const StudioSections = Sections.Provider;

const EXTRA = ['notifications', 'settings', 'profile', 'search', 'help'];
const NOT_FOR_MEMBERS =
  /^(action|status)\.(phone|video|mic|monitor-up|screen-share|paperclip|image-plus|upload|file-|folder-)/;

export function useStudioIcons() {
  const sections = React.useContext(Sections);
  return React.useMemo(() => {
    const fits = (e: IconEntry) =>
      !sections ||
      (e.id.startsWith('nav.')
        ? [...sections, ...EXTRA].includes(e.id.slice(4))
        : e.kind !== 'side' && !NOT_FOR_MEMBERS.test(e.id));
    const all = ICON_REGISTRY.filter(fits);
    const menu = all.filter(isMenuIcon);
    return {
      member: !!sections,
      fits,
      all,
      menu,
      /** The person's own menu, in its order. */
      own: sections
        ? sections.flatMap((s) => menu.find((e) => e.id === `nav.${s}`) ?? [])
        : menu.filter((e) => e.kind === 'module'),
    };
  }, [sections]);
}
