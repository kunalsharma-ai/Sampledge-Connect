import { z } from 'zod';

/**
 * Your own order of the menu sections (docs/navigation.md → "Your menu order"), one list per
 * side. Saved in your appearance, so it follows you to every device and works offline, and it
 * changes nobody else's menu. It only sorts: which sections exist, their names and who may open
 * them stay with the console, your plan and your role, whatever is saved here.
 */
export const MENU_ORDER_SIDES = ['work', 'social', 'business'] as const;
export type MenuOrderSide = (typeof MENU_ORDER_SIDES)[number];
/** The console switch for arranging the menu (absent from the catalogue = on). */
export const MENU_ORDER_FEATURE = 'personalisation.menu_order';

const Ids = z.array(z.string().regex(/^[a-z0-9-]{1,40}$/)).max(60);
export const MenuOrderSchema = z
  .object({
    work: Ids.optional(),
    social: Ids.optional(),
    business: Ids.optional(),
    /** Your shortcuts at the top of the phone's Connect tab (docs/navigation.md → "Phone"). */
    shortcuts: Ids.optional(),
  })
  .strict();
export type MenuOrder = z.infer<typeof MenuOrderSchema>;

/** Adds the ids of `reference` that `list` misses, each right after the one it follows there. */
function fillIn(list: string[], reference: string[]): string[] {
  const out = [...list];
  reference.forEach((id, i) => {
    if (out.includes(id)) return;
    out.splice(i === 0 ? 0 : out.indexOf(reference[i - 1]!) + 1, 0, id);
  });
  return out;
}

/**
 * `items` (in the default order) in the person's order. A section that is not in the saved list,
 * like one added later, shows up next to the section it follows by default.
 */
export function applyMenuOrder<T>(
  items: T[],
  idOf: (item: T) => string,
  saved: readonly string[] | null | undefined,
): T[] {
  if (!saved?.length) return items;
  const byId = new Map(items.map((item) => [idOf(item), item]));
  const known = [...new Set(saved)].filter((id) => byId.has(id));
  return fillIn(known, [...byId.keys()]).map((id) => byId.get(id)!);
}

/**
 * What to save after arranging the sections `shown` on this device: sections that are saved but
 * not shown here (another app's, or off right now) keep their place.
 */
export function nextMenuOrder(
  shown: string[],
  saved: readonly string[] | null | undefined,
): string[] {
  return fillIn(shown, [...new Set(saved ?? [])]).slice(0, 60);
}

/** `list` with the item at `from` moved to `to` (out of range: unchanged). */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const out = [...list];
  out.splice(to, 0, ...out.splice(from, 1));
  return out;
}
