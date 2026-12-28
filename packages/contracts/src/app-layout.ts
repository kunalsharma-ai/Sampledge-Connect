import { z } from 'zod';
import type { MyEntitlements } from './entitlements.js';
import { NAV_SECTIONS } from './sections.js';

/**
 * What "Open full SampConnect" shows, per connected app (docs/app-layout.md): Work and Connect with every section,
 * unless a Console Admin hid something for that app. It counts only in the tab the app opened; SampConnect opened on
 * its own shows everything. A menu setting, not a permission: features are taken away in the plans and allocations.
 */

/** Starts the id of a client's own app; every other id is a Samp app's key. */
export const CLIENT_APP_REF = 'client-app:';

/** The sections the Console can hide: Work and Connect. Business shows only to people with a Business seat anyway. */
export const APP_LAYOUT_SECTIONS = NAV_SECTIONS.filter((s) => s.side !== 'business');
const HIDEABLE = new Set(APP_LAYOUT_SECTIONS.filter((s) => !s.required).map((s) => s.id));

export interface AppLayout {
  /** The app may open the full SampConnect. */
  open: boolean;
  /** The Connect side shows. */
  connect: boolean;
  /** Hidden sections (NAV_SECTIONS ids). */
  hidden: string[];
}
export const FULL_LAYOUT: Readonly<AppLayout> = Object.freeze({
  open: true,
  connect: true,
  hidden: [],
});

export const SaveAppLayoutSchema = z.object({
  /** One client; absent: every client that uses the app. */
  tenantId: z.string().min(1).max(64).optional(),
  open: z.boolean(),
  connect: z.boolean(),
  hidden: z
    .array(z.string().max(40))
    .max(100)
    .refine((ids) => ids.every((id) => HIDEABLE.has(id)), 'sections that can be hidden')
    .transform((ids) => [...new Set(ids)]),
});
export type SaveAppLayoutRequest = z.input<typeof SaveAppLayoutSchema>;

/** GET /v1/platform/app-layouts/:app */
export interface AppLayoutView {
  app: string;
  layout: AppLayout;
  /** For one client: true while it follows the setting for all clients. */
  inherited: boolean;
  /** The clients of a Samp app, and which have a setting of their own. */
  clients: { tenantId: string; name: string; own: boolean }[];
}

/** How many things are hidden, as the Console says it. */
export function hiddenCount(l: AppLayout): number {
  const connect = new Set(APP_LAYOUT_SECTIONS.filter((s) => s.side === 'social').map((s) => s.id));
  return l.connect
    ? l.hidden.length
    : connect.size + l.hidden.filter((id) => !connect.has(id)).length;
}

/** GET /v1/me/app-layout?from=: what this tab leaves out. */
export type MyAppLayout = Pick<AppLayout, 'connect' | 'hidden'>;

/** The person's own menu settings with what the app they came from leaves out. */
export function withAppLayout(
  mine: MyEntitlements | null,
  layout: MyAppLayout | null,
): MyEntitlements | null {
  if (!mine || !layout || (layout.connect && !layout.hidden.length)) return mine;
  const hide = new Set(layout.hidden);
  if (!layout.connect) for (const s of APP_LAYOUT_SECTIONS) if (s.side === 'social') hide.add(s.id);
  const sections = { ...mine.sections };
  for (const id of hide) sections[id] = { label: null, order: null, ...sections[id], hidden: true };
  return { ...mine, sections };
}
