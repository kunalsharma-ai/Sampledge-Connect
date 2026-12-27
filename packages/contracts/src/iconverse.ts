import { z } from 'zod';
import { iconEntry, type IconEntry, type IconSide } from './iconverse-registry.js';

/**
 * Iconverse Studio (docs/iconverse.md): every person can give each icon of the app its own
 * shape, style, colours, container and motion. The choice is part of their appearance
 * (`appearance.icons`, synced by /v1/me/appearance); the workspace can set defaults and rules.
 * Which icons exist is iconverse-registry.ts; how they are drawn is design-tokens icon-draw.ts.
 */

// ── What an icon can look like ──

export const ICON_STYLE_GROUPS = [
  { id: 'minimal', label: 'Modern minimal' },
  { id: 'premium', label: 'Premium 3D' },
  { id: 'future', label: 'Futuristic' },
  { id: 'creative', label: 'Creative and colourful' },
  { id: 'business', label: 'Professional' },
] as const;
export type IconStyleGroup = (typeof ICON_STYLE_GROUPS)[number]['id'];

export const ICON_STYLES = [
  { id: 'outline', label: 'Outline', group: 'minimal' },
  { id: 'rounded', label: 'Rounded', group: 'minimal' },
  { id: 'thin', label: 'Thin line', group: 'minimal' },
  { id: 'bold', label: 'Bold line', group: 'minimal' },
  { id: 'solid', label: 'Solid', group: 'minimal' },
  { id: 'twotone', label: 'Two-tone', group: 'minimal' },
  { id: 'geometric', label: 'Geometric', group: 'minimal' },
  { id: 'glass3d', label: '3D glass', group: 'premium' },
  { id: 'glossy', label: 'Glossy', group: 'premium' },
  { id: 'metallic', label: 'Metallic', group: 'premium' },
  { id: 'chrome', label: 'Chrome', group: 'premium' },
  { id: 'softshadow', label: 'Soft shadow', group: 'premium' },
  { id: 'gradient', label: 'Premium gradient', group: 'premium' },
  { id: 'isometric', label: 'Isometric', group: 'premium' },
  { id: 'neon', label: 'Neon glow', group: 'future' },
  { id: 'cyber', label: 'Cyber', group: 'future' },
  { id: 'hologram', label: 'Holographic', group: 'future' },
  { id: 'electric', label: 'Electric gradient', group: 'future' },
  { id: 'hud', label: 'Futuristic frame', group: 'future' },
  { id: 'digital', label: 'Digital', group: 'future' },
  { id: 'colorful', label: 'Colourful gradient', group: 'creative' },
  { id: 'pastel', label: 'Pastel', group: 'creative' },
  { id: 'vibrant', label: 'Vibrant', group: 'creative' },
  { id: 'glassmorph', label: 'Glassmorphism', group: 'creative' },
  { id: 'soft3d', label: 'Soft 3D', group: 'creative' },
  { id: 'multicolor', label: 'Multicolour', group: 'creative' },
  { id: 'corporate', label: 'Corporate', group: 'business' },
  { id: 'executive', label: 'Executive', group: 'business' },
] as const satisfies readonly { id: string; label: string; group: IconStyleGroup }[];
export type IconStyleId = (typeof ICON_STYLES)[number]['id'];
export const ICON_STYLE_IDS = ICON_STYLES.map((s) => s.id) as [IconStyleId, ...IconStyleId[]];
const PREMIUM: readonly string[] = ['premium', 'business'];
export const isPremiumStyle = (id: IconStyleId) =>
  PREMIUM.includes(ICON_STYLES.find((s) => s.id === id)!.group);

export const ICON_CONTAINERS = [
  { id: 'none', label: 'No background' },
  { id: 'circle', label: 'Circle' },
  { id: 'rounded', label: 'Rounded square' },
  { id: 'square', label: 'Square' },
  { id: 'gradient-circle', label: 'Gradient circle' },
  { id: 'glass', label: 'Glass' },
  { id: 'raised', label: '3D raised' },
  { id: 'neon', label: 'Neon border' },
  { id: 'soft', label: 'Soft shadow' },
  { id: 'metallic', label: 'Premium metallic' },
  { id: 'animated-gradient', label: 'Moving gradient' },
  { id: 'transparent', label: 'Transparent' },
] as const;
export type IconContainerId = (typeof ICON_CONTAINERS)[number]['id'];
export const ICON_CONTAINER_IDS = ICON_CONTAINERS.map((s) => s.id) as [
  IconContainerId,
  ...IconContainerId[],
];

export const ICON_ANIMATIONS = [
  { id: 'none', label: 'Still' },
  { id: 'signature', label: 'Its own motion' },
  { id: 'float', label: 'Floating' },
  { id: 'pulse', label: 'Pulse' },
  { id: 'rotate', label: 'Full turn' },
  { id: 'bounce', label: 'Bounce' },
  { id: 'ring', label: 'Ringing' },
  { id: 'colors', label: 'Changing colours' },
  { id: 'glow', label: 'Neon glow' },
  { id: 'liquid', label: 'Liquid' },
  { id: 'particles', label: 'Particles' },
  { id: 'tilt3d', label: '3D turn on hover' },
  { id: 'hover', label: 'Grow on hover' },
  { id: 'draw', label: 'Drawing lines' },
  { id: 'morph', label: 'Changing shape' },
] as const;
export type IconAnimationId = (typeof ICON_ANIMATIONS)[number]['id'];
export const ICON_ANIMATION_IDS = ICON_ANIMATIONS.map((s) => s.id) as [
  IconAnimationId,
  ...IconAnimationId[],
];
/** When an animation plays. */
export const ICON_TRIGGERS = ['always', 'hover', 'selected'] as const;
export type IconTrigger = (typeof ICON_TRIGGERS)[number];

export const ICON_STATES = ['hover', 'active', 'selected', 'disabled', 'notification'] as const;
export type IconStateId = (typeof ICON_STATES)[number];

// ── One icon's look ──

const Hex = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .transform((v) => v.toUpperCase());
const color = Hex.nullable().optional();

/**
 * Which drawing: `lib:<name>` from the icon library, `art:<id>` one of SampConnect's own
 * animated icons, `my:<id>` an uploaded one.
 */
export const IconRefSchema = z
  .string()
  .regex(/^(lib:[a-z0-9-]{1,48}|art:[a-z0-9-]{1,48}|my:[A-Za-z0-9_-]{8,40})$/);

export const IconColorsSchema = z
  .object({
    primary: color,
    secondary: color,
    accent: color,
    /** The container's fill, and its second tone (gradients run from one to the other). */
    container: color,
    background: color,
    border: color,
    glow: color,
  })
  .strict();
export type IconColors = z.infer<typeof IconColorsSchema>;

const StateColorsSchema = z.object({ primary: color, secondary: color, container: color }).strict();
export type IconStateColors = z.infer<typeof StateColorsSchema>;

export const IconLookSchema = z
  .object({
    /** SampConnect's own drawing, even where a pack would change it. */
    original: z.literal(true).nullable().optional(),
    icon: IconRefSchema.nullable().optional(),
    style: z.enum(ICON_STYLE_IDS).nullable().optional(),
    container: z.enum(ICON_CONTAINER_IDS).nullable().optional(),
    animation: z.enum(ICON_ANIMATION_IDS).nullable().optional(),
    trigger: z.enum(ICON_TRIGGERS).nullable().optional(),
    /** Animation speed and strength, 1 = normal. */
    speed: z.number().min(0.25).max(3).nullable().optional(),
    intensity: z.number().min(0.2).max(2).nullable().optional(),
    size: z.number().min(0.6).max(1.3).nullable().optional(),
    stroke: z.number().min(0.75).max(3.5).nullable().optional(),
    /** Corner radius of the container, percent of its size. */
    radius: z.number().min(0).max(50).nullable().optional(),
    opacity: z.number().min(0.2).max(1).nullable().optional(),
    shadow: z.number().min(0).max(1).nullable().optional(),
    /** Direction of gradients, degrees. */
    angle: z.number().min(0).max(360).nullable().optional(),
    colors: IconColorsSchema.nullable().optional(),
    states: z
      .object({
        hover: StateColorsSchema.nullable().optional(),
        active: StateColorsSchema.nullable().optional(),
        selected: StateColorsSchema.nullable().optional(),
        disabled: StateColorsSchema.nullable().optional(),
        notification: StateColorsSchema.nullable().optional(),
      })
      .strict()
      .nullable()
      .optional(),
  })
  .strict();
export type IconLook = z.infer<typeof IconLookSchema>;

// ── Icon packs ──

export interface IconPack {
  id: string;
  name: string;
  description: string;
  look: IconLook;
  /** Colours taken in turn by the icons, so a pack can be colourful and still coordinated. */
  palette: IconColors[];
  /** Use SampConnect's own animated drawings where an icon has one. */
  art: boolean;
}

const c = (
  primary: string | null,
  secondary: string | null,
  accent: string | null,
  container: string | null = null,
  background: string | null = null,
  more: Partial<IconColors> = {},
): IconColors => ({ primary, secondary, accent, container, background, ...more });

export const ICON_PACKS: IconPack[] = [
  {
    id: 'royal-executive',
    name: 'Royal Executive',
    description: 'Royal blue tiles with a fine gold edge.',
    look: { style: 'executive', container: 'raised', animation: 'hover', radius: 28 },
    palette: [c('#F4F7FF', '#C9D6FF', '#F2C45A', '#1D3FB8', '#0F2470', { border: '#F2C45A' })],
    art: false,
  },
  {
    id: 'cyber-neon',
    name: 'Cyber Neon',
    description: 'Electric lines glowing on black.',
    look: { style: 'neon', container: 'neon', animation: 'glow', radius: 26 },
    palette: [
      c('#22E6FF', '#FF3DF2', '#B4FF39', '#070B1A', '#111A3A', {
        border: '#22E6FF',
        glow: '#22E6FF',
      }),
      c('#FF5CF4', '#22E6FF', '#FFE14D', '#070B1A', '#2A0F3A', {
        border: '#FF5CF4',
        glow: '#FF5CF4',
      }),
      c('#B4FF39', '#22E6FF', '#FF5CF4', '#070B1A', '#16280F', {
        border: '#B4FF39',
        glow: '#B4FF39',
      }),
    ],
    art: false,
  },
  {
    id: 'glass-universe',
    name: 'Glass Universe',
    description: 'Frosted glass with light passing through.',
    look: {
      style: 'glass3d',
      container: 'glass',
      animation: 'float',
      trigger: 'hover',
      radius: 30,
    },
    palette: [
      c('#3B82F6', '#A78BFA', '#22D3EE', '#60A5FA', '#C4B5FD'),
      c('#8B5CF6', '#F472B6', '#60A5FA', '#A78BFA', '#FBCFE8'),
      c('#0EA5A4', '#60A5FA', '#A7F3D0', '#5EEAD4', '#BAE6FD'),
    ],
    art: false,
  },
  {
    id: 'aurora-3d',
    name: 'Aurora 3D',
    description: 'Puffy 3D shapes in northern-light colours.',
    look: { style: 'soft3d', container: 'animated-gradient', animation: 'signature', radius: 32 },
    palette: [
      c('#FFFFFF', '#D1FAE5', '#FDE68A', '#0D9488', '#6D28D9'),
      c('#FFFFFF', '#E0E7FF', '#A7F3D0', '#4F46E5', '#0E7490'),
      c('#FFFFFF', '#FCE7F3', '#BAE6FD', '#7E22CE', '#0F766E'),
    ],
    art: true,
  },
  {
    id: 'minimal-professional',
    name: 'Minimal Professional',
    description: 'Clean thin lines, no backgrounds.',
    look: { style: 'outline', container: 'none', animation: 'none', stroke: 1.75, size: 1.1 },
    palette: [c(null, null, null)],
    art: false,
  },
  {
    id: 'crystal-gradient',
    name: 'Crystal Gradient',
    description: 'Clear gradients from edge to edge.',
    look: { style: 'gradient', container: 'soft', animation: 'hover', radius: 30 },
    palette: [
      c('#FFFFFF', '#DBEAFE', '#FDE68A', '#2563EB', '#7C3AED'),
      c('#FFFFFF', '#FCE7F3', '#FDE68A', '#BE185D', '#7C3AED'),
      c('#FFFFFF', '#CCFBF1', '#FDE68A', '#0F766E', '#1D4ED8'),
      c('#FFFFFF', '#FFEDD5', '#FEF9C3', '#C2410C', '#BE185D'),
    ],
    art: false,
  },
  {
    id: 'midnight-elite',
    name: 'Midnight Elite',
    description: 'Silver on midnight blue.',
    look: { style: 'metallic', container: 'rounded', animation: 'tilt3d', radius: 28 },
    palette: [c('#C7D2E3', '#8FA3C0', '#F1F5F9', '#0F172A', '#1E293B', { border: '#475569' })],
    art: false,
  },
  {
    id: 'oceanic',
    name: 'Oceanic',
    description: 'Deep sea blues that flow like water.',
    look: { style: 'twotone', container: 'gradient-circle', animation: 'liquid', trigger: 'hover' },
    palette: [
      c('#F0FDFF', '#A5F3FC', '#67E8F9', '#0E7490', '#0C4A6E'),
      c('#F0F9FF', '#BAE6FD', '#99F6E4', '#0369A1', '#134E4A'),
    ],
    art: true,
  },
  {
    id: 'pastel-dream',
    name: 'Pastel Dream',
    description: 'Soft candy colours, easy on the eyes.',
    look: { style: 'pastel', container: 'circle', animation: 'bounce', trigger: 'hover' },
    palette: [
      c('#9D174D', '#F472B6', '#FBCFE8', '#FCE7F3', '#FDF2F8'),
      c('#5B21B6', '#A78BFA', '#DDD6FE', '#EDE9FE', '#F5F3FF'),
      c('#065F46', '#34D399', '#A7F3D0', '#D1FAE5', '#ECFDF5'),
      c('#1E40AF', '#60A5FA', '#BFDBFE', '#DBEAFE', '#EFF6FF'),
      c('#92400E', '#FBBF24', '#FDE68A', '#FEF3C7', '#FFFBEB'),
    ],
    art: true,
  },
  {
    id: 'titanium-pro',
    name: 'Titanium Pro',
    description: 'Brushed titanium with a cool blue light.',
    look: { style: 'solid', container: 'metallic', animation: 'hover', radius: 24 },
    palette: [c('#1F2937', '#64748B', '#2563EB', '#C3CAD5', '#8A94A6', { border: '#F1F5F9' })],
    art: false,
  },
  {
    id: 'holographic',
    name: 'Holographic',
    description: 'Shifting foil colours.',
    look: {
      style: 'hologram',
      container: 'transparent',
      animation: 'colors',
      size: 1.1,
      radius: 28,
    },
    palette: [
      c('#7C3AED', '#0891B2', '#DB2777', null, null, { border: '#A78BFA' }),
      c('#0891B2', '#DB2777', '#7C3AED', null, null, { border: '#67E8F9' }),
    ],
    art: false,
  },
  {
    id: 'neon-matrix',
    name: 'Neon Matrix',
    description: 'Digital green on deep black.',
    look: { style: 'digital', container: 'neon', animation: 'draw', trigger: 'hover', radius: 14 },
    palette: [
      c('#4ADE80', '#86EFAC', '#22D3EE', '#03120A', '#052E16', {
        border: '#22C55E',
        glow: '#22C55E',
      }),
    ],
    art: false,
  },
  {
    id: 'colorful-social',
    name: 'Colourful Social',
    description: 'Every section its own happy colour.',
    look: {
      style: 'solid',
      container: 'rounded',
      animation: 'signature',
      trigger: 'hover',
      radius: 34,
    },
    palette: [
      c('#FFFFFF', '#FFE4E6', '#FDE68A', '#E11D48', '#BE185D'),
      c('#FFFFFF', '#DCFCE7', '#FDE68A', '#15803D', '#0F766E'),
      c('#FFFFFF', '#DBEAFE', '#FDE68A', '#2563EB', '#4F46E5'),
      c('#FFFFFF', '#FFEDD5', '#FEF08A', '#C2410C', '#B91C1C'),
      c('#FFFFFF', '#F3E8FF', '#FDE68A', '#9333EA', '#7E22CE'),
      c('#FFFFFF', '#CFFAFE', '#FDE68A', '#0E7490', '#0369A1'),
    ],
    art: true,
  },
  {
    id: 'corporate-platinum',
    name: 'Corporate Platinum',
    description: 'Navy on platinum, ready for the boardroom.',
    look: { style: 'corporate', container: 'soft', animation: 'none', radius: 22 },
    palette: [c('#1E3A5F', '#5B7BA3', '#B08D3E', '#F3F4F6', '#D5DAE1', { border: '#FFFFFF' })],
    art: false,
  },
  {
    id: 'modern-geometric',
    name: 'Modern Geometric',
    description: 'Sharp lines and square corners.',
    look: {
      style: 'geometric',
      container: 'square',
      animation: 'morph',
      trigger: 'hover',
      radius: 6,
    },
    palette: [
      c('#FFFFFF', '#FDE047', '#FDE047', '#111827', '#111827'),
      c('#111827', '#1D4ED8', '#1D4ED8', '#FDE047', '#FDE047'),
      c('#FFFFFF', '#FDE047', '#FDE047', '#1D4ED8', '#1D4ED8'),
    ],
    art: false,
  },
  {
    id: 'liquid-motion',
    name: 'Liquid Motion',
    description: 'Shapes that flow and never quite sit still.',
    look: {
      style: 'colorful',
      container: 'animated-gradient',
      animation: 'liquid',
      speed: 0.7,
      radius: 42,
    },
    palette: [
      c('#FFFFFF', '#E0F2FE', '#BAE6FD', '#2563EB', '#0E7490'),
      c('#FFFFFF', '#FFE4E6', '#FED7AA', '#DB2777', '#C2410C'),
      c('#FFFFFF', '#EDE9FE', '#FBCFE8', '#7C3AED', '#BE185D'),
    ],
    art: false,
  },
  {
    id: 'premium-metallic',
    name: 'Premium Metallic',
    description: 'Gold, silver and rose gold.',
    look: { style: 'metallic', container: 'metallic', animation: 'tilt3d', radius: 28 },
    palette: [
      c('#7A5310', '#B7791F', '#5C3D0A', '#F1D28A', '#C99A3B', { border: '#FFF3CF' }),
      c('#374151', '#6B7280', '#1F2937', '#E5E7EB', '#A3ACB9', { border: '#FFFFFF' }),
      c('#7F3341', '#B4637A', '#5B2130', '#F3C9C2', '#D29A93', { border: '#FFEDE9' }),
    ],
    art: false,
  },
  {
    id: 'futuristic-galaxy',
    name: 'Futuristic Galaxy',
    description: 'Violet space with drifting stars.',
    look: { style: 'electric', container: 'gradient-circle', animation: 'particles' },
    palette: [
      c('#F5F3FF', '#C4B5FD', '#F9A8D4', '#4C1D95', '#0F0A2E', { glow: '#A78BFA' }),
      c('#EFF6FF', '#93C5FD', '#C4B5FD', '#1E3A8A', '#0F0A2E', { glow: '#60A5FA' }),
      c('#FDF2F8', '#F9A8D4', '#93C5FD', '#831843', '#1A0A2E', { glow: '#F472B6' }),
    ],
    art: true,
  },
];
/** Choosing this means "SampConnect's own icons" (over a workspace default pack). */
export const ORIGINAL_PACK = 'original';
export const ICON_PACK_IDS = ICON_PACKS.map((p) => p.id);
export const iconPack = (id: string | null | undefined): IconPack | null =>
  ICON_PACKS.find((p) => p.id === id) ?? null;

/** The treatment that suits each app palette (Match icons to theme). */
export const PALETTE_ICON_PACK: Record<string, string> = {
  sapphire: 'royal-executive',
  royal: 'royal-executive',
  emerald: 'aurora-3d',
  rose: 'crystal-gradient',
  amber: 'crystal-gradient',
  ocean: 'oceanic',
  sunset: 'liquid-motion',
  violet: 'futuristic-galaxy',
  lime: 'colorful-social',
  tropical: 'oceanic',
  gold: 'premium-metallic',
  aurora: 'aurora-3d',
  purple: 'futuristic-galaxy',
  ruby: 'crystal-gradient',
  sakura: 'pastel-dream',
  coral: 'liquid-motion',
  forest: 'aurora-3d',
  cyber: 'cyber-neon',
  lavender: 'pastel-dream',
  mocha: 'corporate-platinum',
  glacier: 'glass-universe',
  mono: 'midnight-elite',
  brand: 'crystal-gradient',
  custom: 'crystal-gradient',
};

// ── A person's (or the workspace's) whole choice ──

const PackRef = z.string().regex(/^[a-z0-9-]{2,40}$/);
/** off: your icon colours. theme: theme colours, but icons you coloured yourself keep theirs. all: every icon. */
export const ICON_MATCH = ['off', 'theme', 'all'] as const;
export type IconMatch = (typeof ICON_MATCH)[number];
export const ICON_ITEMS_MAX = 300;
export const ICON_FAVOURITES_MAX = 80;
export const ICON_PREFS_MAX_CHARS = 60_000;

export const IconPrefsSchema = z
  .object({
    match: z.enum(ICON_MATCH).nullable().optional(),
    pack: PackRef.nullable().optional(),
    /** A different pack for one side of the app. */
    sides: z
      .object({
        work: PackRef.nullable().optional(),
        connect: PackRef.nullable().optional(),
        business: PackRef.nullable().optional(),
      })
      .strict()
      .nullable()
      .optional(),
    items: z.record(z.string().regex(/^[a-z]+\.[a-z0-9-]{1,48}$/), IconLookSchema).optional(),
    favourites: z.array(IconRefSchema).max(ICON_FAVOURITES_MAX).optional(),
  })
  .strict()
  .refine((p) => Object.keys(p.items ?? {}).length <= ICON_ITEMS_MAX, 'Too many customized icons')
  .refine((p) => JSON.stringify(p).length <= ICON_PREFS_MAX_CHARS, 'Too many customized icons');
export type IconPrefs = z.infer<typeof IconPrefsSchema>;

// ── Workspace rules ──

export const ICON_AUDIENCES = ['everyone', 'admins', 'nobody'] as const;
export type IconAudience = (typeof ICON_AUDIENCES)[number];
export const IconPolicySchema = z
  .object({
    /** Who may choose their own icons. Everyone else sees the workspace's. */
    customize: z.enum(ICON_AUDIENCES),
    /** Who may upload their own SVG icons. */
    uploads: z.enum(ICON_AUDIENCES),
    /** Styles and packs people may pick; null = all of them. */
    styles: z.array(z.enum(ICON_STYLE_IDS)).nullable(),
    packs: z.array(PackRef).nullable(),
    /** Moving icons allowed. */
    animations: z.boolean(),
  })
  .strict();
export type IconPolicy = z.infer<typeof IconPolicySchema>;
export const DEFAULT_ICON_POLICY: IconPolicy = {
  customize: 'everyone',
  uploads: 'everyone',
  styles: null,
  packs: null,
  animations: true,
};

// ── Saved collections and uploaded icons ──

export const ICON_COLLECTIONS_MAX = 40;
export const ICON_UPLOADS_MAX = 60;
export const ICON_SVG_MAX_BYTES = 32 * 1024;

export const SaveIconCollectionSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    prefs: IconPrefsSchema,
    /** Shared with everyone in the workspace (admins with theme rights only). */
    shared: z.boolean().default(false),
  })
  .strict();
export type SaveIconCollection = z.input<typeof SaveIconCollectionSchema>;
export interface IconCollection {
  id: string;
  name: string;
  prefs: IconPrefs;
  shared: boolean;
  mine: boolean;
  updatedAt: string;
}

/** One part of a drawing: role, then a path, or a tag with its attributes. */
export type IconPart =
  | [role: 'b' | 'l' | 'd', d: string]
  | [role: 'b' | 'l' | 'd', tag: string, attrs: Record<string, string>];
export interface UploadedIcon {
  id: string;
  name: string;
  /** The drawing's own coordinates. */
  viewBox: [number, number, number, number];
  parts: IconPart[];
  shared: boolean;
  mine: boolean;
}
export const UploadIconSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    svg: z.string().min(10).max(ICON_SVG_MAX_BYTES),
    shared: z.boolean().default(false),
  })
  .strict();

/** GET /v1/me/icons */
export interface IconStudioState {
  policy: IconPolicy;
  /** The workspace's own icons, for everyone who hasn't chosen (or may not choose). */
  defaults: IconPrefs | null;
  collections: IconCollection[];
  uploads: UploadedIcon[];
  /** What this person may do. */
  can: { customize: boolean; upload: boolean; manage: boolean };
}

// ── Working out one icon's look ──

export interface IconSources {
  mine: IconPrefs | null | undefined;
  defaults?: IconPrefs | null;
  policy?: IconPolicy | null;
  /** The person may choose their own icons (default yes). */
  canCustomize?: boolean;
  /** The app palette in use, for Match icons to theme. */
  palette?: string;
}
export interface ResolvedIcon extends IconLook {
  /** Colours come from the theme. */
  matched: boolean;
}

const sideKey = (s: IconSide): 'work' | 'connect' | 'business' | null => (s === 'both' ? null : s);

function packFor(p: IconPrefs | null | undefined, e: IconEntry): string | null {
  if (!p) return null;
  const s = sideKey(e.side);
  return (s && p.sides?.[s]) || p.pack || null;
}

/** A pack's look for one icon: its colours in turn, and its own drawing where there is one. */
export function packLook(pack: IconPack, e: IconEntry): IconLook {
  return {
    ...pack.look,
    ...(pack.art && e.art ? { icon: `art:${e.art}` } : {}),
    colors: pack.palette[e.order % pack.palette.length]!,
  };
}

/** Lays `over` on top of `under`, field by field; an empty field keeps what is below. */
export function mergeLook(under: IconLook | null, over: IconLook | null | undefined): IconLook {
  const out: Record<string, unknown> = { ...(under ?? {}) };
  for (const [k, v] of Object.entries(over ?? {})) {
    if (v === null || v === undefined) continue;
    if (k === 'colors' || k === 'states') {
      const base = { ...((out[k] as Record<string, unknown>) ?? {}) };
      for (const [n, x] of Object.entries(v)) if (x !== null && x !== undefined) base[n] = x;
      out[k] = base;
    } else out[k] = v;
  }
  return out as IconLook;
}

/** Coloured by hand, in any of its states. */
export const hasIconColors = (l: IconLook | null | undefined) =>
  [l?.colors, ...Object.values(l?.states ?? {})].some((c) => Object.values(c ?? {}).some(Boolean));
const isEmpty = (l: IconLook) => Object.values(l).every((v) => v === null || v === undefined);

/**
 * The look of one icon, or null for SampConnect's own drawing, untouched. Yours first, then
 * your pack, then the workspace's; packs never reach the small action and status icons, which
 * only change when chosen one by one.
 */
export function resolveIcon(id: string, src: IconSources): ResolvedIcon | null {
  const e = iconEntry(id);
  if (!e) return null;
  const mine = src.canCustomize === false ? null : src.mine;
  const org = src.defaults;
  const policy = src.policy;
  const menu = e.kind === 'side' || e.kind === 'module' || e.kind === 'submodule';
  const match: IconMatch = menu ? (mine?.match ?? org?.match ?? 'off') : 'off';

  const chosen = menu ? packFor(mine, e) : null;
  const allowed =
    !chosen || chosen === ORIGINAL_PACK || !policy?.packs || policy.packs.includes(chosen);
  let packId = chosen && allowed ? chosen : menu ? packFor(org, e) : null;
  const own = mine?.items?.[id];
  // Someone who picked a pack of their own no longer sees the workspace's single icons.
  const orgItem = chosen ? undefined : org?.items?.[id];
  if (match !== 'off' && !packId) packId = PALETTE_ICON_PACK[src.palette ?? ''] ?? null;
  const pack = iconPack(packId);

  if ((own ?? orgItem)?.original) return null;
  let look = mergeLook(pack ? packLook(pack, e) : null, orgItem);
  look = mergeLook(look, own);
  if (isEmpty(look)) return null;

  const keepOwn = match === 'theme' && hasIconColors(own);
  const matched = match !== 'off' && !keepOwn;
  if (matched) look = { ...look, colors: null, states: null };
  if (policy?.styles && look.style && !policy.styles.includes(look.style) && own?.style)
    look = { ...look, style: pack?.look.style ?? null };
  if (policy && !policy.animations) look = { ...look, animation: 'none' };
  return { ...look, matched };
}

/** What a choice uses that the workspace doesn't allow (null = fine). */
export function iconPrefsProblem(
  p: IconPrefs,
  policy: IconPolicy,
  canUpload: boolean,
): string | null {
  const packs = [p.pack, ...Object.values(p.sides ?? {})].filter(
    (x): x is string => !!x && x !== ORIGINAL_PACK,
  );
  for (const id of packs) {
    if (!iconPack(id)) return 'That icon pack doesn’t exist any more';
    if (policy.packs && !policy.packs.includes(id))
      return 'Your workspace doesn’t offer that icon pack';
  }
  for (const [id, look] of Object.entries(p.items ?? {})) {
    if (!iconEntry(id)) return 'That icon isn’t part of SampConnect';
    if (look.style && policy.styles && !policy.styles.includes(look.style))
      return 'Your workspace doesn’t offer that icon style';
    if (look.animation && look.animation !== 'none' && !policy.animations)
      return 'Your workspace has turned moving icons off';
    if (look.icon?.startsWith('my:') && !canUpload && policy.uploads === 'nobody')
      return 'Your workspace has turned uploaded icons off';
  }
  return null;
}
