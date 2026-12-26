import { router, type Href } from 'expo-router';
import { entryForTile } from './icons';
import { TILE_LOOK, type MenuTile } from './menuTiles';

/** Opens the icon studio on this section's own icon (docs/iconverse.md). */
export function customizeTileIcon(tile: MenuTile) {
  const entry = entryForTile(TILE_LOOK[tile.key] ?? tile.section, tile.icon);
  router.push(`/settings/icons${entry ? `?edit=${entry.id}` : ''}` as Href);
}
