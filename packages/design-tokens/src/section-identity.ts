/**
 * Section identities: every place in SampConnect has its own look (colours, ambient scene,
 * motion and icon tile) on top of one shared design system (type, spacing, radius, buttons,
 * timing). Work uses deeper, professional tones; Network uses warmer, brighter social tones,
 * so you always know which space you are in.
 *
 * Section colours are accents only. Surfaces, text and chat bubbles keep coming from the
 * person's theme (palette + light/dark), and every derived colour is contrast-checked against
 * that theme (see section-identity.test.ts). Shared by web and phone. docs/section-looks.md.
 */
import { contrastRatio, ensureContrast, mix, pickForeground, withAlpha } from './color.js';

export type SectionKey =
  | 'home'
  | 'messages'
  | 'calls'
  | 'contacts'
  | 'feed'
  | 'channels'
  | 'meetings'
  | 'projects'
  | 'tasks'
  | 'knowledge'
  | 'my-calendy'
  | 'journey'
  | 'client-inbox'
  | 'files'
  | 'vault'
  | 'celebrations'
  | 'games'
  | 'publishing'
  | 'vibe'
  | 'insights'
  | 'analytics'
  | 'ai'
  | 'admin'
  | 'platform'
  | 'people'
  | 'jobs'
  | 'live-now'
  | 'community-posts'
  | 'communities'
  | 'notifications'
  | 'profile'
  | 'saved'
  | 'search'
  | 'help'
  | 'settings'
  | 'streaks'
  | 'benefits'
  | 'rankings'
  | 'avatar'
  | 'brain'
  | 'team-status'
  | 'apps'
  | 'business-inbox'
  | 'crm'
  | 'campaigns'
  | 'chatbot'
  | 'webchat'
  | 'catalog'
  | 'orders'
  | 'bookings'
  | 'support-desk'
  | 'business-integrations'
  | 'loyalty'
  | 'business-reports'
  | 'broadcasts'
  | 'automation'
  | 'business-profile'
  | 'voice'
  | 'reading'
  | 'my-notes'
  | 'learning'
  | 'languages'
  | 'live';

export type SectionSpace = 'work' | 'network';

/** How a section moves. Each maps to one animation family on web and phone. */
export type SectionMotion =
  | 'sweep' // a slow light sweep (Home)
  | 'float' // shapes drift up gently (Messages)
  | 'pulse' // rings expand from a point (Calls)
  | 'tilt' // cards lean toward the pointer (Contacts, Files)
  | 'rise' // items rise in as you scroll (Feed)
  | 'stack' // layered cards fan out (Community Hub)
  | 'breathe' // a slow glow in and out (Meetings)
  | 'fill' // bars and rings fill (Projects, Insights)
  | 'burst' // a tick burst on completion (Tasks)
  | 'wave' // soft waves (Client Inbox)
  | 'sparkle' // twinkling confetti (Celebrations, People)
  | 'orbit' // orbs orbit slowly (AI)
  | 'still'; // calm, no ambient motion (admin, settings)

/** The ambient background drawn behind a section's header area. */
export type SectionScene =
  | 'sweep'
  | 'bubbles'
  | 'rings'
  | 'cards'
  | 'stories'
  | 'layers'
  | 'grid'
  | 'bars'
  | 'ticks'
  | 'waves'
  | 'blocks'
  | 'confetti'
  | 'chart'
  | 'orbs'
  | 'lines'
  | 'constellation'
  | 'spark';

export interface SectionPalette {
  /** Deep stop: icon tile body, active nav pill. */
  from: string;
  /** Middle stop. */
  via: string;
  /** Light stop: highlights, glows. */
  to: string;
}

export interface SectionIdentityDef {
  /** The vibe, in plain words (design guide, Settings preview). */
  vibe: string;
  work: SectionPalette;
  /** Warmer, brighter social version; falls back to `work` when the section is the same. */
  network?: SectionPalette;
  motion: SectionMotion;
  scene: SectionScene;
}

export const SECTION_IDENTITIES: Record<SectionKey, SectionIdentityDef> = {
  home: {
    vibe: 'SampConnect emerald and gold, a soft light sweep',
    work: { from: '#0F6B4F', via: '#12A37A', to: '#E3B341' },
    network: { from: '#C2185B', via: '#F97316', to: '#FACC15' },
    motion: 'sweep',
    scene: 'sweep',
  },
  messages: {
    vibe: 'Ocean blue to cyan glass, floating bubbles',
    work: { from: '#1D4ED8', via: '#2563EB', to: '#06B6D4' },
    network: { from: '#0369A1', via: '#8B5CF6', to: '#EC4899' },
    motion: 'float',
    scene: 'bubbles',
  },
  calls: {
    vibe: 'Electric green to teal, pulse rings',
    work: { from: '#047857', via: '#10B981', to: '#2DD4BF' },
    network: { from: '#0F766E', via: '#06B6D4', to: '#A3E635' },
    motion: 'pulse',
    scene: 'rings',
  },
  contacts: {
    vibe: 'Warm coral to peach, cards that lean in',
    work: { from: '#C2412D', via: '#F97362', to: '#FDBA74' },
    network: { from: '#BE123C', via: '#FB923C', to: '#FDE68A' },
    motion: 'tilt',
    scene: 'cards',
  },
  feed: {
    vibe: 'Magenta to orange story gradient, cards rise as you scroll',
    work: { from: '#A21CAF', via: '#DB2777', to: '#F97316' },
    network: { from: '#7E22CE', via: '#EC4899', to: '#F59E0B' },
    motion: 'rise',
    scene: 'stories',
  },
  channels: {
    vibe: 'Indigo to violet, layered stacked cards',
    work: { from: '#3730A3', via: '#6366F1', to: '#A78BFA' },
    motion: 'stack',
    scene: 'layers',
  },
  meetings: {
    vibe: 'Royal violet to lilac, a breathing time grid',
    work: { from: '#5B21B6', via: '#8B5CF6', to: '#C4B5FD' },
    motion: 'breathe',
    scene: 'grid',
  },
  projects: {
    vibe: 'Deep teal to lime, progress that fills in',
    work: { from: '#115E59', via: '#14B8A6', to: '#A3E635' },
    motion: 'fill',
    scene: 'bars',
  },
  tasks: {
    vibe: 'Amber to honey, a tick burst when you finish',
    work: { from: '#B45309', via: '#F59E0B', to: '#FDE047' },
    motion: 'burst',
    scene: 'ticks',
  },
  knowledge: {
    vibe: 'Ink blue to violet, pages that rise like a notebook',
    work: { from: '#1E3A8A', via: '#6366F1', to: '#C084FC' },
    network: { from: '#4C1D95', via: '#8B5CF6', to: '#F0ABFC' },
    motion: 'rise',
    scene: 'lines',
  },
  journey: {
    vibe: 'Deep violet through fresh green to sunlight, a plant growing towards the sky',
    work: { from: '#5B21B6', via: '#059669', to: '#FACC15' },
    network: { from: '#5B21B6', via: '#059669', to: '#FACC15' },
    motion: 'rise',
    scene: 'orbs',
  },
  'my-calendy': {
    vibe: 'Dawn violet to warm coral and gold, a day passing over the sky',
    work: { from: '#6D28D9', via: '#DB2777', to: '#FBBF24' },
    network: { from: '#6D28D9', via: '#DB2777', to: '#FBBF24' },
    motion: 'float',
    scene: 'orbs',
  },
  'client-inbox': {
    vibe: 'Tangerine to rose, soft waves',
    work: { from: '#C2410C', via: '#F43F5E', to: '#FB7185' },
    motion: 'wave',
    scene: 'waves',
  },
  files: {
    vibe: 'Slate to steel blue, folders that lift in 3D',
    work: { from: '#334155', via: '#475569', to: '#60A5FA' },
    motion: 'tilt',
    scene: 'blocks',
  },
  vault: {
    vibe: 'Deep sea to champagne gold, a safe that opens in layers',
    work: { from: '#0F3D5E', via: '#0E7490', to: '#F5C451' },
    network: { from: '#134E4A', via: '#0D9488', to: '#FCD34D' },
    motion: 'stack',
    scene: 'layers',
  },
  celebrations: {
    vibe: 'Rose gold with confetti sparkle',
    work: { from: '#BE185D', via: '#F472B6', to: '#FBBF24' },
    network: { from: '#C026D3', via: '#F59E0B', to: '#FDE047' },
    motion: 'sparkle',
    scene: 'confetti',
  },
  games: {
    vibe: 'Arcade indigo to magenta, playful sparkle',
    work: { from: '#4338CA', via: '#7C3AED', to: '#DB2777' },
    network: { from: '#7C3AED', via: '#DB2777', to: '#F97316' },
    motion: 'sparkle',
    scene: 'confetti',
  },
  publishing: {
    vibe: 'Rose to fuchsia to indigo, a megaphone burst',
    work: { from: '#E11D48', via: '#C026D3', to: '#4F46E5' },
    network: { from: '#F43F5E', via: '#D946EF', to: '#6366F1' },
    motion: 'sparkle',
    scene: 'confetti',
  },
  // Sections only in MADP's panels (docs/panel-network.md).
  vibe: {
    vibe: 'Coral to violet, a heartbeat',
    work: { from: '#DB2777', via: '#F43F5E', to: '#FB923C' },
    network: { from: '#E11D74', via: '#F43F5E', to: '#FB923C' },
    motion: 'sparkle',
    scene: 'confetti',
  },
  insights: {
    vibe: 'Midnight navy to aqua, charts that draw in',
    work: { from: '#1E3A8A', via: '#0EA5E9', to: '#22D3EE' },
    network: { from: '#6D28D9', via: '#06B6D4', to: '#34D399' },
    motion: 'fill',
    scene: 'chart',
  },
  analytics: {
    vibe: 'Deep indigo to violet to hot coral, a command centre at dusk',
    work: { from: '#3730A3', via: '#7C3AED', to: '#F43F5E' },
    motion: 'fill',
    scene: 'chart',
  },
  ai: {
    vibe: 'Aurora purple, pink and cyan, drifting orbs',
    work: { from: '#6D28D9', via: '#EC4899', to: '#22D3EE' },
    motion: 'orbit',
    scene: 'orbs',
  },
  admin: {
    vibe: 'Graphite and gold, calm and precise',
    work: { from: '#3F3F46', via: '#52525B', to: '#D4A017' },
    motion: 'still',
    scene: 'lines',
  },
  platform: {
    vibe: 'Obsidian and crown gold',
    work: { from: '#1C1917', via: '#44403C', to: '#EAB308' },
    motion: 'still',
    scene: 'lines',
  },
  people: {
    vibe: 'Sunset pink to amber, sparks of discovery',
    work: { from: '#BE123C', via: '#FB7185', to: '#F59E0B' },
    motion: 'sparkle',
    scene: 'spark',
  },
  'live-now': {
    vibe: 'Deep teal to live green, waves of people arriving',
    work: { from: '#07474C', via: '#0D8A80', to: '#22C55E' },
    motion: 'pulse',
    scene: 'rings',
  },
  'community-posts': {
    vibe: 'Warm coral to violet, news that is carried on',
    work: { from: '#E11D48', via: '#C026D3', to: '#7C3AED' },
    motion: 'float',
    scene: 'spark',
  },
  jobs: {
    vibe: 'Trusted blue to teal, a door that opens',
    work: { from: '#1D4ED8', via: '#0891B2', to: '#2DD4BF' },
    motion: 'float',
    scene: 'blocks',
  },
  communities: {
    vibe: 'Cyan to indigo, a connected constellation',
    work: { from: '#0E7490', via: '#6366F1', to: '#A78BFA' },
    motion: 'float',
    scene: 'constellation',
  },
  notifications: {
    vibe: 'Alert rose to ember',
    work: { from: '#BE123C', via: '#F43F5E', to: '#FB923C' },
    motion: 'pulse',
    scene: 'rings',
  },
  profile: {
    vibe: 'SampConnect royal blue to violet',
    work: { from: '#2952E3', via: '#7C5CFF', to: '#22D3EE' },
    network: { from: '#C026D3', via: '#7C5CFF', to: '#F59E0B' },
    motion: 'sweep',
    scene: 'sweep',
  },
  saved: {
    vibe: 'Bookmark gold',
    work: { from: '#A16207', via: '#EAB308', to: '#FDE047' },
    motion: 'still',
    scene: 'blocks',
  },
  search: {
    vibe: 'Sky blue clarity',
    work: { from: '#0369A1', via: '#38BDF8', to: '#A5F3FC' },
    motion: 'still',
    scene: 'lines',
  },
  help: {
    vibe: 'Friendly mint',
    work: { from: '#0F766E', via: '#2DD4BF', to: '#99F6E4' },
    motion: 'float',
    scene: 'bubbles',
  },
  settings: {
    vibe: 'Graphite, quiet and tidy',
    work: { from: '#3F3F46', via: '#71717A', to: '#A1A1AA' },
    motion: 'still',
    scene: 'lines',
  },
  streaks: {
    vibe: 'Flame orange to gold',
    work: { from: '#C2410C', via: '#F97316', to: '#FACC15' },
    motion: 'pulse',
    scene: 'rings',
  },
  benefits: {
    vibe: 'Violet to rose and gold, a present that opens',
    work: { from: '#6D28D9', via: '#DB2777', to: '#F59E0B' },
    motion: 'sparkle',
    scene: 'confetti',
  },
  rankings: {
    vibe: 'Royal purple to trophy gold',
    work: { from: '#7E22CE', via: '#C026D3', to: '#FACC15' },
    motion: 'sparkle',
    scene: 'confetti',
  },
  avatar: {
    vibe: 'Leaf green to violet, playful',
    work: { from: '#15803D', via: '#22C55E', to: '#A78BFA' },
    motion: 'float',
    scene: 'bubbles',
  },
  brain: {
    vibe: 'Electric indigo to lime',
    work: { from: '#3730A3', via: '#6366F1', to: '#A3E635' },
    motion: 'fill',
    scene: 'bars',
  },
  'team-status': {
    vibe: 'Jade to sky, people coming online',
    work: { from: '#047857', via: '#10B981', to: '#38BDF8' },
    motion: 'pulse',
    scene: 'rings',
  },
  apps: {
    vibe: 'Blue steel to cyan, a tidy launcher',
    work: { from: '#1D4ED8', via: '#3B82F6', to: '#67E8F9' },
    motion: 'tilt',
    scene: 'blocks',
  },
  'business-inbox': {
    vibe: 'Coral to rose, customer messages',
    work: { from: '#BE123C', via: '#FB7185', to: '#FDBA74' },
    motion: 'wave',
    scene: 'waves',
  },
  crm: {
    vibe: 'Deep teal to sea blue',
    work: { from: '#0F766E', via: '#0891B2', to: '#7DD3FC' },
    motion: 'stack',
    scene: 'layers',
  },
  chatbot: {
    vibe: 'Indigo to sky, answers that light up',
    work: { from: '#3730A3', via: '#2563EB', to: '#67E8F9' },
    motion: 'float',
    scene: 'bubbles',
  },
  webchat: {
    vibe: 'Emerald to lime, a window that opens',
    work: { from: '#047857', via: '#16A34A', to: '#BEF264' },
    motion: 'rise',
    scene: 'cards',
  },
  catalog: {
    vibe: 'Violet to amber, a shop window',
    work: { from: '#7E22CE', via: '#DB2777', to: '#F59E0B' },
    motion: 'float',
    scene: 'cards',
  },
  'business-reports': {
    vibe: 'Navy to mint, the numbers climbing',
    work: { from: '#1E3A8A', via: '#0F766E', to: '#6EE7B7' },
    motion: 'rise',
    scene: 'cards',
  },
  loyalty: {
    vibe: 'A thank you that customers come back for',
    work: { from: '#7C2D92', via: '#C2417C', to: '#F9A8D4' },
    motion: 'rise',
    scene: 'cards',
  },
  'business-integrations': {
    vibe: 'Everything your business uses, working together',
    work: { from: '#134E4A', via: '#0E7490', to: '#67E8F9' },
    motion: 'rise',
    scene: 'cards',
  },
  'support-desk': {
    vibe: 'Every question answered, nobody forgotten',
    work: { from: '#1E3A8A', via: '#0369A1', to: '#7DD3FC' },
    motion: 'rise',
    scene: 'cards',
  },
  bookings: {
    vibe: 'Indigo to rose, a day filling up',
    work: { from: '#4338CA', via: '#A21CAF', to: '#FB7185' },
    motion: 'rise',
    scene: 'cards',
  },
  orders: {
    vibe: 'Deep teal to sky, a parcel on its way',
    work: { from: '#0F766E', via: '#0284C7', to: '#7DD3FC' },
    motion: 'rise',
    scene: 'cards',
  },
  campaigns: {
    vibe: 'Tangerine to magenta',
    work: { from: '#C2410C', via: '#EC4899', to: '#FBBF24' },
    motion: 'sweep',
    scene: 'spark',
  },
  broadcasts: {
    vibe: 'Signal red to orange',
    work: { from: '#B91C1C', via: '#EF4444', to: '#FB923C' },
    motion: 'pulse',
    scene: 'rings',
  },
  automation: {
    vibe: 'Violet to magenta, steps that flow',
    work: { from: '#7E22CE', via: '#A855F7', to: '#F0ABFC' },
    motion: 'rise',
    scene: 'constellation',
  },
  reading: {
    vibe: 'Library green to brass, a lamp over an open book',
    work: { from: '#0B4238', via: '#14735C', to: '#E0B457' },
    motion: 'float',
    scene: 'bubbles',
  },
  'my-notes': {
    vibe: 'Violet to coral and gold, pages worth keeping',
    work: { from: '#4C1D95', via: '#B4336F', to: '#F6B73C' },
    motion: 'rise',
    scene: 'lines',
  },
  languages: {
    vibe: 'Sky blue to coral, greetings around the globe',
    work: { from: '#063A86', via: '#0F6FD0', to: '#F0563F' },
    motion: 'float',
    scene: 'bubbles',
  },
  learning: {
    vibe: 'Deep navy to royal blue, the Earth from space',
    work: { from: '#0B1F5E', via: '#1D4ED8', to: '#60A5FA' },
    motion: 'float',
    scene: 'bubbles',
  },
  voice: {
    vibe: 'Coral to amber, warm and open',
    work: { from: '#BE3455', via: '#E8604C', to: '#FDBA5B' },
    motion: 'float',
    scene: 'bubbles',
  },
  live: {
    vibe: 'Hot pink to violet, a stage light',
    work: { from: '#7A1FA2', via: '#E0245E', to: '#FF8A5C' },
    motion: 'pulse',
    scene: 'rings',
  },
  'business-profile': {
    vibe: 'Navy to teal, a shop front',
    work: { from: '#1E3A8A', via: '#0F766E', to: '#5EEAD4' },
    motion: 'still',
    scene: 'lines',
  },
};

export const SECTION_KEYS = Object.keys(SECTION_IDENTITIES) as SectionKey[];

/** Navigation ids that are not section keys themselves, mapped to the section they belong to. */
const ALIASES: Record<string, SectionKey> = {
  publish: 'publishing',
  'network-home': 'home',
  network: 'people',
  content: 'feed',
  recordings: 'vault',
  integrations: 'admin',
  'apps-admin': 'admin',
  branding: 'admin',
  billing: 'admin',
  'scan-profile': 'profile',
  inbox: 'client-inbox',
  activity: 'notifications',
  statuses: 'feed',
  approvals: 'tasks',
  more: 'settings',
  'settings-icons': 'avatar',
  create: 'feed',
};

/** The section a navigation id (web module, phone tab or route) belongs to. */
export function sectionKeyFor(id: string): SectionKey {
  if (id in SECTION_IDENTITIES) return id as SectionKey;
  return ALIASES[id] ?? 'settings';
}

export function sectionPalette(key: SectionKey, space: SectionSpace = 'work'): SectionPalette {
  const def = SECTION_IDENTITIES[key];
  return (space === 'network' && def.network) || def.work;
}

/** The colours a section uses on a given theme. All checked for contrast. */
export interface SectionColors extends SectionPalette {
  /** Text, icons and the accent on this theme's surfaces (≥ 4.5:1). */
  ink: string;
  /** Text on top of `ink` used as a background. */
  inkFg: string;
  /** Hovered accent. */
  inkHover: string;
  /** Tinted background for chips, the active nav pill and selected rows. */
  soft: string;
  /** Stronger tint for borders. */
  line: string;
  /** Coloured glow / shadow. */
  glow: string;
  /** Ambient wash behind the header area (very low alpha). */
  wash: string;
  /** Second ambient colour. */
  wash2: string;
}

/**
 * Colours for a section on a theme. `surface` is the theme's surface colour; `dark` its mode.
 * `ink` is nudged until it reads at 4.5:1 on both the surface and the raised surface.
 */
export function sectionColors(
  key: SectionKey,
  space: SectionSpace,
  theme: { dark: boolean; surface: string; surfaceRaised?: string },
): SectionColors {
  const p = sectionPalette(key, space);
  const { dark, surface } = theme;
  const raised = theme.surfaceRaised ?? surface;
  const base = dark ? mix(p.via, p.to, 0.35) : mix(p.from, p.via, 0.35);
  const toward = dark ? '#FFFFFF' : '#000000';
  // Must read on both surfaces: check the lower-contrast one.
  const worst = contrastRatio(base, surface) < contrastRatio(base, raised) ? surface : raised;
  const ink = ensureContrast(base, worst, 4.5, toward);
  const inkFg = pickForeground(ink, '#FFFFFF', dark ? '#0B1020' : '#0B1020');
  return {
    ...p,
    ink,
    inkFg,
    inkHover: dark ? mix(ink, '#FFFFFF', 0.12) : mix(ink, '#000000', 0.12),
    soft: withAlpha(p.via, dark ? 0.18 : 0.1),
    line: withAlpha(p.via, dark ? 0.4 : 0.3),
    glow: withAlpha(p.via, dark ? 0.5 : 0.35),
    wash: withAlpha(p.via, dark ? 0.22 : 0.14),
    wash2: withAlpha(p.to, dark ? 0.16 : 0.12),
  };
}

/**
 * A section's two strong stops for coloured cards and heroes: white text reads at 4.5:1 or
 * better on both, and so on everything between them.
 */
export function sectionVivid(
  key: SectionKey,
  space: SectionSpace = 'work',
  /** The other half of the palette, to tell cards of one section apart. */
  other = false,
): [string, string] {
  const p = sectionPalette(key, space);
  // Darkened towards the section's own deep stop first, so gold turns amber and not olive.
  const deep = (c: string) =>
    ensureContrast(ensureContrast(c, '#FFFFFF', 4.6, p.from), '#FFFFFF', 4.6, '#000000');
  return other ? [deep(p.via), deep(p.to)] : [deep(p.from), deep(p.via)];
}

/**
 * Each part of Analytics & Insights borrows one section's look (docs/insights.md → Design), so
 * web and phone agree and no two neighbours share a colour. Keys are HubSectionId (contracts).
 */
export const INSIGHT_LOOKS = {
  overview: 'insights',
  insights: 'ai',
  social: 'feed',
  audience: 'apps',
  content: 'crm',
  engagement: 'notifications',
  stories: 'my-calendy',
  networking: 'communities',
  communication: 'messages',
  calls: 'calls',
  groups: 'channels',
  productivity: 'tasks',
  streaks: 'streaks',
  rewards: 'celebrations',
  goals: 'projects',
  reports: 'files',
} as const satisfies Record<string, SectionKey>;

/** CSS linear-gradient over a section's three stops. */
export function sectionGradientCss(
  key: SectionKey,
  space: SectionSpace = 'work',
  angle = 135,
): string {
  const p = sectionPalette(key, space);
  return `linear-gradient(${angle}deg, ${p.from} 0%, ${p.via} 55%, ${p.to} 100%)`;
}

/**
 * CSS custom properties for a section on a theme. Set on a section's container: the
 * `--sec-*` variables power section visuals, and (unless the person turned section colours
 * off) the theme's accent variables are re-pointed at the section's ink, so every existing
 * accent-coloured control inside the section picks up its colour. Chat bubbles keep the
 * person's own colours.
 */
export function sectionCssVars(
  key: SectionKey,
  space: SectionSpace,
  theme: { dark: boolean; surface: string; surfaceRaised?: string },
  opts: { overrideAccent?: boolean } = {},
): Record<string, string> {
  const c = sectionColors(key, space, theme);
  const vars: Record<string, string> = {
    '--sec-from': c.from,
    '--sec-via': c.via,
    '--sec-to': c.to,
    '--sec-ink': c.ink,
    '--sec-ink-fg': c.inkFg,
    '--sec-soft': c.soft,
    '--sec-line': c.line,
    '--sec-glow': c.glow,
    '--sec-wash': c.wash,
    '--sec-wash-2': c.wash2,
    '--sec-vivid': `linear-gradient(135deg, ${sectionVivid(key, space).join(', ')})`,
    '--sec-vivid-2': `linear-gradient(135deg, ${sectionVivid(key, space, true).join(', ')})`,
    '--sec-gradient': `linear-gradient(135deg, ${c.from} 0%, ${c.via} 55%, ${c.to} 100%)`,
  };
  if (opts.overrideAccent !== false) {
    vars['--sc-color-accent'] = c.ink;
    vars['--sc-color-accent-hover'] = c.inkHover;
    vars['--sc-color-accent-fg'] = c.inkFg;
    vars['--sc-color-accent-soft'] = c.soft;
    vars['--sc-color-ring'] = withAlpha(c.ink, 0.55);
  }
  return vars;
}
