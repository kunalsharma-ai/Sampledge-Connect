import { router, type Href } from 'expo-router';
import { tileIconEntry, type MenuTile } from './menuTiles';

/** Opens the icon studio on this section's own icon (docs/iconverse.md). */
export function customizeTileIcon(tile: MenuTile) {
  const entry = tileIconEntry(tile);
  router.push(`/settings/icons${entry ? `?edit=${entry.id}` : ''}` as Href);
}
