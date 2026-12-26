import { z } from 'zod';

/**
 * Trinity Theme Studio (docs/trinity-themes.md): the look of the app's three visual zones, each
 * chosen on its own: `nav` (the side menu), `list` (conversation and other lists) and `main`
 * (the open chat or page). What you chose is part of your appearance (`Appearance.trinity`), so
 * it syncs like the rest; the colours themselves are worked out by `resolveZone` in
 * @sampledge/design-tokens, which also keeps every text and icon readable.
 */
export const ZONE_IDS = ['nav', 'list', 'main'] as const;
export type ZoneId = (typeof ZONE_IDS)[number];
export const ZONE_LABELS: Record<ZoneId, { name: string; identity: string; hint: string }> = {
  nav: { name: 'Left panel', identity: 'Navigation Identity', hint: 'Side menu and account' },
  list: {
    name: 'Middle panel',
    identity: 'Discovery & Listing Identity',
    hint: 'Chats, lists, search and filters',
  },
  main: {
    name: 'Right panel',
    identity: 'Main Workspace Identity',
    hint: 'Conversation, pages and message box',
  },
};

/** #RRGGBB, or #RRGGBBAA when the colour is see-through. */
const Hex = z
  .string()
  .regex(/^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, 'Use a colour like #1A2B3C')
  .transform((v) => v.toUpperCase());

/** Everything in a zone that can have its own colour. */
export const ZONE_COLOR_KEYS = [
  'background',
  'background2',
  'surface',
  'header',
  'sidebar',
  'navigation',
  'active',
  'hover',
  'selected',
  'accent',
  'accent2',
  'text',
  'textMuted',
  'icon',
  'border',
  'divider',
  'button',
  'buttonText',
  'input',
  'inputBorder',
  'scrollbar',
  'badge',
  'bubbleOwn',
  'bubbleOther',
] as const;
export type ZoneColorKey = (typeof ZONE_COLOR_KEYS)[number];

export const ZONE_BACKGROUNDS = [
  'solid',
  'gradient2',
  'gradient3',
  'mesh',
  'glass',
  'frosted',
  'transparent',
  'texture',
  'premium',
  'animated',
] as const;
export type ZoneBackgroundStyle = (typeof ZONE_BACKGROUNDS)[number];

/** `theme` keeps the colours as designed; the others give the same colours in light or dark. */
export const ZONE_MODES = ['theme', 'light', 'dark', 'system'] as const;
export type ZoneMode = (typeof ZONE_MODES)[number];

export const ZoneStyleSchema = z
  .object({
    /** The colours this zone starts from (a tone id in design-tokens). */
    tone: z.string().regex(/^[a-z0-9-]{2,40}$/),
    /** The theme or combination it came from: a library id, `org:<id>` or `my:<id>`. */
    source: z
      .string()
      .regex(/^((org|my):)?[a-z0-9-]{2,40}$/)
      .nullable()
      .optional(),
    mode: z.enum(ZONE_MODES).default('theme'),
    background: z
      .object({
        style: z.enum(ZONE_BACKGROUNDS).default('solid'),
        /** Your own gradient colours; empty follows the tone. */
        colors: z.array(Hex).max(3).optional(),
        /** CSS angle: 180 is top to bottom, 90 left to right. */
        angle: z.number().int().min(0).max(360).default(160),
        /** 1 is solid; lower lets the app's own background through. */
        opacity: z.number().min(0.3).max(1).default(1),
      })
      .strict()
      .optional(),
    /** Your own colours over the tone. */
    colors: z.partialRecord(z.enum(ZONE_COLOR_KEYS), Hex).optional(),
  })
  .strict();
export type ZoneStyle = z.infer<typeof ZoneStyleSchema>;

/** One look per zone. null is the app's own look (your palette), missing means "not set here". */
export const ZoneSetSchema = z
  .object({
    nav: ZoneStyleSchema.nullable().optional(),
    list: ZoneStyleSchema.nullable().optional(),
    main: ZoneStyleSchema.nullable().optional(),
  })
  .strict();
export type ZoneSet = z.infer<typeof ZoneSetSchema>;

export const ZONE_SIDES = ['work', 'social', 'business'] as const;
export type ZoneSide = (typeof ZONE_SIDES)[number];
/** How a section is built, for "similar layouts". */
export const ZONE_LAYOUTS = ['three', 'two'] as const;
export type ZoneLayout = (typeof ZONE_LAYOUTS)[number];

/** Where a look applies: everywhere, one side, sections with the same panels, or one section. */
export const ZoneScopeSchema = z
  .string()
  .regex(
    /^(all|side:(work|social|business)|layout:(three|two)|module:[a-z][a-z0-9-]{1,39})$/,
    'Unknown place',
  );
export type ZoneScope = string;

export const TRINITY_RULES_MAX = 40;
export const TrinitySchema = z
  .object({
    /**
     * Oldest first. For each zone the newest rule that covers the open section wins, so the last
     * thing you applied is what you see.
     */
    rules: z
      .array(z.object({ scope: ZoneScopeSchema, zones: ZoneSetSchema }).strict())
      .max(TRINITY_RULES_MAX),
    /** Your theme for all chats draws over the right panel (off: the panel's own colours do). */
    chatTheme: z.boolean().optional(),
  })
  .strict();
export type Trinity = z.infer<typeof TrinitySchema>;

/**
 * Sections whose screen has a list panel of its own next to the page (audited in
 * docs/trinity-themes.md). Everything else is the side menu and one page.
 */
export const THREE_PANEL_MODULES: readonly string[] = [
  'messages',
  'channels',
  'tasks',
  'knowledge',
  'vault',
  'business-inbox',
  'client-inbox',
  'call-records',
];
/** Settings and everything that opens inside it share its side list. */
export const zoneLayoutOf = (module: string): ZoneLayout =>
  THREE_PANEL_MODULES.includes(module) ? 'three' : 'two';

export interface ZonePlace {
  module: string;
  side: ZoneSide;
  /** The section's panels, when the screen knows better than {@link zoneLayoutOf}. */
  layout?: ZoneLayout;
}

export function scopeCovers(scope: ZoneScope, place: ZonePlace): boolean {
  if (scope === 'all') return true;
  const [kind, value] = scope.split(':');
  if (kind === 'side') return value === place.side;
  if (kind === 'module') return value === place.module;
  return value === (place.layout ?? zoneLayoutOf(place.module));
}

/** The look of one zone in one place, or null for the app's own look. */
export function zoneStyleAt(
  trinity: Trinity | null | undefined,
  zone: ZoneId,
  place: ZonePlace,
): ZoneStyle | null {
  const rules = trinity?.rules ?? [];
  for (let i = rules.length - 1; i >= 0; i--) {
    const r = rules[i]!;
    const style = r.zones[zone];
    if (style !== undefined && scopeCovers(r.scope, place)) return style;
  }
  return null;
}

/** All three zones as they show in one place. */
export const zoneSetAt = (
  trinity: Trinity | null | undefined,
  place: ZonePlace,
): Record<ZoneId, ZoneStyle | null> => ({
  nav: zoneStyleAt(trinity, 'nav', place),
  list: zoneStyleAt(trinity, 'list', place),
  main: zoneStyleAt(trinity, 'main', place),
});

/**
 * Applies a look somewhere. It becomes the newest rule; the same zones in older rules it fully
 * covers are dropped, so the saved list never grows without need.
 */
export function applyZones(
  trinity: Trinity | null | undefined,
  scope: ZoneScope,
  zones: ZoneSet,
): Trinity {
  const set = (Object.keys(zones) as ZoneId[]).filter((z) => zones[z] !== undefined);
  let mine: ZoneSet = {};
  const rules: Trinity['rules'] = [];
  for (const r of trinity?.rules ?? []) {
    if (r.scope !== scope && scope !== 'all') {
      rules.push(r);
      continue;
    }
    const left: ZoneSet = { ...r.zones };
    for (const z of set) delete left[z];
    // Zones of this very place that aren't changing now stay in it.
    if (r.scope === scope) mine = left;
    else if (Object.keys(left).length) rules.push({ ...r, zones: left });
  }
  for (const z of set) mine[z] = zones[z];
  // Everywhere is the app's own look already; a rule that only says so isn't needed.
  const plain = scope === 'all' && !rules.length && Object.values(mine).every((v) => !v);
  if (!plain && Object.keys(mine).length) {
    if (scope === 'all' && rules.length) {
      // What's left in narrower rules is about other zones, so the order between them is free.
      rules.unshift({ scope, zones: mine });
    } else rules.push({ scope, zones: mine });
  }
  return {
    ...(trinity ?? {}),
    // Over the limit the oldest go first.
    rules: rules.slice(-TRINITY_RULES_MAX),
  };
}

/** Removes a rule (its place shows what the others say again). */
export const removeZoneRule = (trinity: Trinity, scope: ZoneScope): Trinity => ({
  ...trinity,
  rules: trinity.rules.filter((r) => r.scope !== scope),
});

/* ---------- Names both apps show ---------- */

export const ZONE_BACKGROUND_INFO: readonly {
  id: ZoneBackgroundStyle;
  name: string;
  /** How many gradient colours of your own it takes. */
  colors: number;
}[] = [
  { id: 'solid', name: 'Solid colour', colors: 0 },
  { id: 'gradient2', name: 'Two colours', colors: 2 },
  { id: 'gradient3', name: 'Three colours', colors: 3 },
  { id: 'mesh', name: 'Mesh', colors: 3 },
  { id: 'glass', name: 'Glass', colors: 2 },
  { id: 'frosted', name: 'Frosted', colors: 2 },
  { id: 'transparent', name: 'See-through', colors: 0 },
  { id: 'texture', name: 'Soft texture', colors: 0 },
  { id: 'premium', name: 'Dark premium', colors: 0 },
  { id: 'animated', name: 'Moving colours', colors: 3 },
];

/** Colours by where they show. `see` ones can be see-through. */
export const ZONE_COLOR_GROUPS: { name: string; keys: [ZoneColorKey, string, 'see'?][] }[] = [
  {
    name: 'Backgrounds',
    keys: [
      ['background', 'Primary background'],
      ['background2', 'Secondary background'],
      ['surface', 'Cards and menus'],
      ['header', 'Header', 'see'],
      ['sidebar', 'Side panel', 'see'],
      ['navigation', 'Navigation and tabs', 'see'],
    ],
  },
  {
    name: 'Rows and menu items',
    keys: [
      ['active', 'Active menu item', 'see'],
      ['selected', 'Selected row', 'see'],
      ['hover', 'Hover', 'see'],
      ['badge', 'Notification badges'],
    ],
  },
  {
    name: 'Text and icons',
    keys: [
      ['text', 'Text'],
      ['textMuted', 'Secondary text'],
      ['icon', 'Icons'],
      ['accent', 'Accent'],
      ['accent2', 'Second accent'],
    ],
  },
  {
    name: 'Buttons and fields',
    keys: [
      ['button', 'Button'],
      ['buttonText', 'Button text'],
      ['input', 'Field'],
      ['inputBorder', 'Field border'],
    ],
  },
  {
    name: 'Lines and scrollbar',
    keys: [
      ['border', 'Borders'],
      ['divider', 'Dividers'],
      ['scrollbar', 'Scrollbar'],
    ],
  },
  {
    name: 'Message bubbles',
    keys: [
      ['bubbleOwn', 'Your messages'],
      ['bubbleOther', 'Other people’s messages'],
    ],
  },
];
/** Gradient directions as CSS angles. */
export const ZONE_DIRECTIONS: [number, string, string][] = [
  [180, '↓', 'Top to bottom'],
  [135, '↘', 'Towards the lower right'],
  [90, '→', 'Left to right'],
  [45, '↗', 'Towards the upper right'],
  [0, '↑', 'Bottom to top'],
  [225, '↙', 'Towards the lower left'],
];

/** A plain look to start designing from. */
export const plainZoneStyle = (tone: string): ZoneStyle => ({
  tone,
  source: null,
  mode: 'theme',
  background: { style: 'solid', angle: 160, opacity: 1 },
});
export const PLAIN_ZONE_TONE: Record<ZoneId, string> = {
  nav: 'royal-blue',
  list: 'platinum-grey',
  main: 'arctic-white',
};

const SIDE_NAMES: Record<string, string> = {
  work: 'Work',
  social: 'Connect',
  business: 'Business',
};
/** A place in plain words. `moduleName` gives a section's name in the app's menu. */
export function zoneScopeName(scope: ZoneScope, moduleName: (id: string) => string): string {
  if (scope === 'all') return 'The whole app';
  const [kind, id] = scope.split(':') as [string, string];
  if (kind === 'side') return `The ${SIDE_NAMES[id] ?? id} side`;
  if (kind === 'layout')
    return id === 'three' ? 'All sections with three panels' : 'All sections with two panels';
  return `Only ${moduleName(id)}`;
}

/* ---------- The theme library ---------- */

export const ZONE_COLLECTIONS = [
  { id: 'corporate', name: 'Premium Corporate' },
  { id: 'neon', name: 'Futuristic & Neon' },
  { id: 'fresh', name: 'Fresh & Vibrant' },
  { id: 'elegant', name: 'Elegant & Minimal' },
  { id: 'creative', name: 'Creative & Artistic' },
  { id: 'combos', name: 'Three-zone combinations' },
] as const;
export type ZoneCollectionId = (typeof ZONE_COLLECTIONS)[number]['id'];
export const ZONE_COLLECTION_IDS = ZONE_COLLECTIONS.map((c) => c.id) as unknown as readonly [
  ZoneCollectionId,
  ...ZoneCollectionId[],
];

export const ZONE_THEME_ID = /^[a-z0-9]{8,32}$/;
export const MY_ZONE_THEMES_MAX = 60;
export const ORG_ZONE_THEMES_MAX = 40;
export const ZONE_FAVOURITES_MAX = 100;
export const ZONE_RECENTS_MAX = 12;
export const ZONE_SAVED_COLORS_MAX = 24;

/** A saved combination needs all three zones. */
export const FullZoneSetSchema = z
  .object({ nav: ZoneStyleSchema, list: ZoneStyleSchema, main: ZoneStyleSchema })
  .strict();
export type FullZoneSet = z.infer<typeof FullZoneSetSchema>;

/** PUT /v1/me/zone-themes/:id and /v1/admin/zone-themes/:id body. */
export const SaveZoneThemeSchema = z
  .object({ name: z.string().trim().min(1).max(40), zones: FullZoneSetSchema })
  .strict();
export type SaveZoneTheme = z.infer<typeof SaveZoneThemeSchema>;
export const SavedZoneThemeSchema = SaveZoneThemeSchema.extend({
  id: z.string().regex(ZONE_THEME_ID),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SavedZoneTheme = z.infer<typeof SavedZoneThemeSchema>;

/** Library ids, `org:<id>` and `my:<id>`. */
const ZoneThemeRef = z.string().regex(/^((org|my):)?[a-z0-9-]{2,40}$/);
export const SetZoneThemeMarksSchema = z
  .object({
    favourites: z.array(ZoneThemeRef).max(ZONE_FAVOURITES_MAX).optional(),
    recent: z.array(ZoneThemeRef).max(ZONE_RECENTS_MAX).optional(),
    /** Colours you kept in the colour picker. */
    colors: z.array(Hex).max(ZONE_SAVED_COLORS_MAX).optional(),
  })
  .strict();
export type ZoneThemeMarks = z.infer<typeof SetZoneThemeMarksSchema>;

/**
 * An organization's rules (Super Admins, and Admins given `themes.manage`).
 * `personal`: `full` = people design their own; `presets` = ready-made and organization themes
 * only; `locked` = everyone sees the organization's default.
 */
export const ZONE_PERSONAL = ['full', 'presets', 'locked'] as const;
export const ZoneThemePolicySchema = z
  .object({
    enabled: z.boolean().default(true),
    personal: z.enum(ZONE_PERSONAL).default('full'),
    /** Collections people may use; null means all. */
    collections: z.array(z.enum(ZONE_COLLECTION_IDS)).nullable().default(null),
    /** An organization theme for everyone who hasn't chosen (and for everyone when locked). */
    defaultThemeId: z.string().regex(ZONE_THEME_ID).nullable().default(null),
  })
  .strict();
export type ZoneThemePolicy = z.infer<typeof ZoneThemePolicySchema>;
export const DEFAULT_ZONE_THEME_POLICY: ZoneThemePolicy = {
  enabled: true,
  personal: 'full',
  collections: null,
  defaultThemeId: null,
};

/** GET /v1/me/zone-themes */
export interface ZoneThemeState {
  mine: SavedZoneTheme[];
  favourites: string[];
  recent: string[];
  colors: string[];
  org: SavedZoneTheme[];
  policy: ZoneThemePolicy;
  /** You may change the organization's themes and rules. */
  canManage: boolean;
}
export const EMPTY_ZONE_THEME_STATE: ZoneThemeState = {
  mine: [],
  favourites: [],
  recent: [],
  colors: [],
  org: [],
  policy: DEFAULT_ZONE_THEME_POLICY,
  canManage: false,
};

/** Whether a zone carries colours of the person's own rather than a ready-made look. */
export const isOwnZoneStyle = (s: ZoneStyle) =>
  Object.keys(s.colors ?? {}).length > 0 ||
  (s.background?.colors?.length ?? 0) > 0 ||
  !!s.source?.startsWith('my:');

/** The organization's themes and rules, which decide what of your choice shows. */
export type ZoneRules = Pick<ZoneThemeState, 'org' | 'policy'> & {
  /** Which collection a library theme id is in (from design-tokens). */
  collectionOf: (id: string) => ZoneCollectionId | null;
};

function limitZone(style: ZoneStyle | null, zone: ZoneId, r: ZoneRules): ZoneStyle | null {
  if (!style) return null;
  if (style.source?.startsWith('org:')) {
    // The organization's copy, so its edits reach everyone; a deleted one keeps the look.
    const t = r.org.find((o) => `org:${o.id}` === style.source);
    if (t && !isOwnZoneStyle({ ...style, source: null }))
      return { ...t.zones[zone], source: style.source };
    if (t && r.policy.personal !== 'full') return { ...t.zones[zone], source: style.source };
  }
  if (isOwnZoneStyle(style)) return r.policy.personal === 'full' ? style : null;
  const c = style.source ? r.collectionOf(style.source) : null;
  if (c && r.policy.collections && !r.policy.collections.includes(c)) return null;
  if (!c && r.policy.personal !== 'full') return null;
  return style;
}

/**
 * What actually shows, after the organization's rules: nothing when themes are off, the
 * organization's default when locked or when the person never chose, otherwise their own choice
 * without what isn't allowed. What they saved is kept and shows again if the rules change.
 */
export function effectiveTrinity(
  trinity: Trinity | null | undefined,
  r: ZoneRules,
): Trinity | null {
  if (!r.policy.enabled) return null;
  const def = r.org.find((o) => o.id === r.policy.defaultThemeId);
  const fallback: Trinity | null = def
    ? {
        rules: [
          {
            scope: 'all',
            zones: Object.fromEntries(
              ZONE_IDS.map((z) => [z, { ...def.zones[z], source: `org:${def.id}` }]),
            ) as ZoneSet,
          },
        ],
      }
    : null;
  if (r.policy.personal === 'locked' || !trinity) return fallback;
  return {
    ...trinity,
    rules: trinity.rules.map((rule) => ({
      scope: rule.scope,
      zones: Object.fromEntries(
        (Object.keys(rule.zones) as ZoneId[]).map((z) => [
          z,
          limitZone(rule.zones[z] ?? null, z, r),
        ]),
      ) as ZoneSet,
    })),
  };
}

/**
 * What the server saves when someone changes their zones: with themes off or locked the saved
 * choice stays as it was; with ready-made themes only, zones carrying colours of their own go.
 */
export function keepAllowedTrinity(
  next: Trinity | null | undefined,
  saved: Trinity | null | undefined,
  policy: ZoneThemePolicy,
): Trinity | null | undefined {
  if (!policy.enabled || policy.personal === 'locked') return saved;
  if (policy.personal === 'full' || !next) return next;
  return {
    ...next,
    rules: next.rules.flatMap((r) => {
      const zones = Object.fromEntries(
        Object.entries(r.zones).filter(([, s]) => !s || !isOwnZoneStyle(s)),
      ) as ZoneSet;
      return Object.keys(zones).length ? [{ scope: r.scope, zones }] : [];
    }),
  };
}

/** Changes to the library, as the offline queue sends them. */
export type ZoneThemeChange =
  | { op: 'save'; theme: SavedZoneTheme }
  | { op: 'delete'; id: string }
  | ({ op: 'marks' } & ZoneThemeMarks);

/** The library after a change, for showing it at once. */
export function applyZoneThemeChange(s: ZoneThemeState, c: ZoneThemeChange): ZoneThemeState {
  if (c.op === 'save') {
    const i = s.mine.findIndex((t) => t.id === c.theme.id);
    return {
      ...s,
      mine: i < 0 ? [...s.mine, c.theme] : s.mine.map((t, j) => (i === j ? c.theme : t)),
    };
  }
  if (c.op === 'delete') {
    const gone = (r: string) => r !== `my:${c.id}`;
    return {
      ...s,
      mine: s.mine.filter((t) => t.id !== c.id),
      favourites: s.favourites.filter(gone),
      recent: s.recent.filter(gone),
    };
  }
  return {
    ...s,
    favourites: c.favourites ?? s.favourites,
    recent: c.recent ?? s.recent,
    colors: c.colors ?? s.colors,
  };
}

/** The request a change becomes (one queue slot per theme, so only its last edit is sent). */
export function zoneThemeChangeRequest(c: ZoneThemeChange): {
  key: string;
  method: 'PUT' | 'DELETE';
  path: string;
  body?: Record<string, unknown>;
} {
  if (c.op === 'save')
    return {
      key: `my-zone-theme:${c.theme.id}`,
      method: 'PUT',
      path: `/v1/me/zone-themes/${c.theme.id}`,
      body: { name: c.theme.name, zones: c.theme.zones },
    };
  if (c.op === 'delete')
    return {
      key: `my-zone-theme:${c.id}`,
      method: 'DELETE',
      path: `/v1/me/zone-themes/${c.id}`,
    };
  const { op: _op, ...marks } = c;
  return { key: 'my-zone-theme-marks', method: 'PUT', path: '/v1/me/zone-themes', body: marks };
}
