import Ionicons from '@expo/vector-icons/Ionicons';
import {
  isMenuIcon,
  resolveIcon,
  type IconEntry,
  type IconLook,
  type IconStateId,
} from '@sampledge/contracts';
import { useMemo } from 'react';
import { View } from 'react-native';
import { useIconSources, useIconStore } from '../../state/icons';
import { useTheme } from '../../theme/ThemeProvider';
import { GradientIcon } from '../../ui/GradientIcon';
import { IconView, themeIconBase } from '../../ui/IconView';
import { useSectionIconBase } from '../../ui/section';

const PLACES: Record<string, string> = {
  'side.work': 'messages',
  'side.connect': 'home',
  'side.business': 'crm',
};
type IconName = keyof typeof Ionicons.glyphMap;

/** Any icon of the registry as it looks with the choice being edited, the app's own included. */
export function EntryIcon({
  entry,
  size = 40,
  state = null,
  look: forced,
}: {
  entry: IconEntry;
  size?: number;
  state?: IconStateId | null;
  /** Shows this look instead of the resolved one. */
  look?: IconLook;
}) {
  const sources = useIconSources();
  const { glyphs } = useIconStore();
  const { theme } = useTheme();
  const menu = isMenuIcon(entry);
  const section = PLACES[entry.id] ?? (menu ? entry.id.slice(4) : 'settings');
  const sectionBase = useSectionIconBase(section);
  const base = useMemo(
    () => (menu ? sectionBase : themeIconBase(theme)),
    [menu, sectionBase, theme],
  );
  const look = useMemo(
    () => (forced ? { matched: false, ...forced } : resolveIcon(entry.id, sources)),
    [forced, entry.id, sources],
  );
  const own = glyphs.get(`lib:${entry.glyph}`);
  const glyph = (look?.icon ? glyphs.get(look.icon) : null) ?? own;
  const ion = entry.ion as IconName | undefined;
  if (!look && ion && ion in Ionicons.glyphMap)
    return menu ? (
      <GradientIcon sectionKey={section} icon={ion} size={size} />
    ) : (
      <Ionicons
        name={`${ion}-outline` in Ionicons.glyphMap ? (`${ion}-outline` as IconName) : ion}
        size={size}
        color={theme.colors.text}
      />
    );
  if (!glyph) return <View style={{ width: size, height: size }} />;
  const colored = Object.values(look?.colors ?? {}).some(Boolean);
  return (
    <IconView
      look={look ?? {}}
      glyph={glyph}
      base={base}
      size={size}
      state={state}
      inline={!menu}
      color={!menu && !colored ? theme.colors.text : undefined}
    />
  );
}
