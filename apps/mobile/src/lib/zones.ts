import type { ZoneId, ZonePlace, ZoneSide } from '@sampledge/contracts';
import { withAlpha, type ResolvedZone } from '@sampledge/design-tokens';
import type { Palette, Theme } from '../theme/themes';

/**
 * Trinity Theme Studio on the phone (docs/trinity-themes.md). A phone shows one panel at a time,
 * so each screen takes the look of the panel it is on a computer: the bottom bar and the menu are
 * the left panel, lists the middle one, an open chat or page the right one. Section names are
 * the web's, so "Only Tasks" means the same everywhere.
 */
type RoutePlace = { module: string; zone: ZoneId };

const TABS: Record<string, RoutePlace> = {
  index: { module: 'home', zone: 'main' },
  connect: { module: 'home', zone: 'nav' },
  messages: { module: 'messages', zone: 'list' },
  calls: { module: 'calls', zone: 'list' },
  people: { module: 'people', zone: 'main' },
  create: { module: 'feed', zone: 'main' },
  activity: { module: 'notifications', zone: 'list' },
  profile: { module: 'profile', zone: 'main' },
  inbox: { module: 'business-inbox', zone: 'list' },
  business: { module: 'crm', zone: 'main' },
};

/** Screens that list things a tap opens (the middle panel on a computer). */
const LISTS: Record<string, string> = {
  channels: 'channels',
  tasks: 'tasks',
  projects: 'projects',
  approvals: 'approvals',
  'knowledge/index': 'knowledge',
  vault: 'vault',
  files: 'vault',
  contacts: 'contacts',
  'call-records/index': 'call-records',
  recordings: 'call-records',
  saved: 'saved',
  scheduled: 'messages',
  'new-conversation': 'messages',
};

/** Stack routes by their first part, where the web's section has another name. */
const MODULES: Record<string, string> = {
  conversation: 'messages',
  'conversation-info': 'messages',
  'conversation-shared': 'messages',
  'message-info': 'messages',
  'message-reactions': 'messages',
  pinned: 'messages',
  forward: 'messages',
  poll: 'messages',
  loop: 'messages',
  greeting: 'messages',
  summary: 'messages',
  task: 'tasks',
  board: 'tasks',
  project: 'projects',
  approval: 'approvals',
  knowledge: 'knowledge',
  files: 'vault',
  inbox: 'business-inbox',
  business: 'crm',
  calendar: 'meetings',
  meeting: 'meetings',
  meetings: 'meetings',
  minutes: 'meetings',
  'booking-pages': 'meetings',
  assistant: 'ai',
  person: 'profile',
  'people-list': 'people',
  posts: 'feed',
  birthday: 'celebrations',
  'work-analytics': 'analytics',
  'work-insights': 'analytics',
};

/** Full-screen pictures, video and sign-in keep their own colours. */
const NONE = new Set([
  '',
  'call',
  'sign-in',
  'forgot-password',
  'social',
  'sso',
  'posts/reels',
  'brain/play',
  'scan-profile/scan',
  'network/status/[userId]',
  '(tabs)',
]);

/** The section and panel of a route (`tabs`: one of the bottom bar's), or null for none. */
export function placeOfRoute(name: string, tabs = false): RoutePlace | null {
  if (tabs) return TABS[name] ?? null;
  const first = name.split('/')[0]!;
  if (NONE.has(name) || NONE.has(first)) return null;
  const list = LISTS[name] ?? LISTS[`${name}/index`];
  if (list) return { module: list, zone: 'list' };
  if (first === 'network')
    return { module: name.includes('communities') ? 'communities' : 'people', zone: 'main' };
  return { module: MODULES[first] ?? first, zone: 'main' };
}

export const zonePlace = (module: string, side: ZoneSide): ZonePlace => ({ module, side });

/** A panel's colours under the names the phone uses. */
export function zoneTheme(z: ResolvedZone, base: Theme): Theme {
  const c = z.theme.colors;
  const solid = (hex: string) => hex.slice(0, 7);
  const colors: Palette = {
    background: solid(c.bg),
    surface: solid(c.surface),
    surfaceRaised: solid(c.surfaceRaised),
    surfaceSunken: solid(z.colors.input),
    border: c.border,
    accent: c.accent,
    accentSecondary: c.accent2,
    onAccent: c.accentFg,
    text: c.text,
    textMuted: c.textMuted,
    textSubtle: c.textSubtle,
    bubbleOwn: solid(c.bubbleOwn),
    bubbleOwnText: c.bubbleOwnFg,
    bubbleOther: solid(c.bubbleOther),
    success: c.success,
    warning: c.warning,
    danger: c.danger,
    // The panel's own background takes the place of the app's soft light.
    glow: [withAlpha(c.accent, 0), withAlpha(c.accent2, 0)],
  };
  return { ...base, dark: z.theme.mode === 'dark', colors };
}

/** A CSS gradient angle as expo-linear-gradient's start and end points. */
export function gradientPoints(angle: number) {
  const r = (angle * Math.PI) / 180;
  const x = Math.sin(r) / 2;
  const y = -Math.cos(r) / 2;
  // Reaches the corners, like CSS.
  const k = 1 / Math.max(Math.abs(Math.sin(r)), Math.abs(Math.cos(r)));
  return {
    start: { x: 0.5 - x * k, y: 0.5 - y * k },
    end: { x: 0.5 + x * k, y: 0.5 + y * k },
  };
}
