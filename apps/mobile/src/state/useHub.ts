import { featureUsable, MENU_ORDER_FEATURE } from '@sampledge/contracts';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { useMyEntitlements } from '../components/PlanBits';
import { openInAccount } from '../lib/accountSwitch';
import { shortcutTiles } from '../lib/connectHub';
import { useApp } from './AppProvider';
import { useMenuTiles, type MenuTile } from './menuTiles';
import { useAppearanceChoice } from './useAppearanceChoice';

/** What the Connect tab and Home's shortcuts draw: every section this person may open. */
export function useHub() {
  const { sessions, sessionState } = useApp();
  const work = useMenuTiles('work').tiles;
  const social = useMenuTiles('social').tiles;
  const business = useMenuTiles('business').tiles;
  const all = useMemo(() => {
    const seen = new Set<string>();
    return [...work, ...social, ...business].filter((x) => !seen.has(x.key) && seen.add(x.key));
  }, [work, social, business]);
  const canArrange = featureUsable(useMyEntitlements().e, MENU_ORDER_FEATURE);
  const { appearance, choose } = useAppearanceChoice();
  const saved = canArrange ? appearance.menuOrder?.shortcuts : undefined;
  const dual = sessionState !== 'demo' && !sessions.isPersonal && !!sessions.primary;
  return {
    all,
    sides: { work, social, business },
    shortcuts: shortcutTiles(all, saved),
    canArrange,
    /** Saved to the account, so your other phones show the same shortcuts. */
    choose: (shortcuts: string[]) => choose({ menuOrder: { ...appearance.menuOrder, shortcuts } }),
    /** Opens a section in the account it lives in; throws when that account can't be reached. */
    open: async (tile: MenuTile) => {
      if (!dual || !tile.account) return router.push(tile.href);
      await openInAccount(sessions, tile.account, tile.href);
    },
  };
}
