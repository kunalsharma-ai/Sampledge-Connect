import { describe, expect, it } from 'vitest';
import { contrastRatio, mix, parseHex } from './color.js';
import {
  ZONE_COMBOS,
  ZONE_LIBRARY,
  ZONE_THEMES,
  ZONE_TONES,
  ZONE_TONE_GROUPS,
  type ZoneBackgroundKind,
} from './zone-library.js';
import {
  ZONE_PARTS,
  hexToHsl,
  hslToHex,
  over,
  resolveZone,
  zonesOfTheme,
  type ZoneStyleInput,
} from './zones.js';

const KINDS: ZoneBackgroundKind[] = [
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
];

/** Everything that is read or clicked in a zone can be read. */
function problems(style: ZoneStyleInput, behind = '#F6F8FC'): string[] {
  const z = resolveZone(style, { behind });
  const c = z.theme.colors;
  const between = z.background.stops.flatMap((a, i) =>
    z.background.stops.slice(i + 1).map((b) => mix(a, b, 0.5)),
  );
  const bgs = [
    ...z.background.stops,
    ...between,
    c.surface,
    c.surfaceRaised,
    c.surfaceSunken,
    z.colors.input,
    c.bubbleOther,
  ];
  const out: string[] = [];
  const need = (what: string, fg: string, bg: string, min: number) => {
    const r = contrastRatio(fg, bg);
    if (r < min - 0.01) out.push(`${what} ${fg} on ${bg}: ${r.toFixed(2)}`);
  };
  for (const bg of bgs) {
    for (const k of ['text', 'textMuted', 'textSubtle', 'accent', 'accent2'] as const)
      need(k, c[k], bg, 4.45);
    for (const k of ['success', 'warning', 'danger', 'info'] as const) need(k, c[k], bg, 4.45);
    need('icon', z.colors.icon, bg, 2.95);
  }
  need('button', z.colors.buttonText, z.colors.button, 4.5);
  need('accentFg', c.accentFg, c.accent, 4.5);
  need('own bubble', c.bubbleOwnFg, c.bubbleOwn, 4.5);
  need('badge', z.badgeText, z.colors.badge, 4.5);
  for (const p of ZONE_PARTS)
    for (const bg of z.background.stops) {
      const at = over(z.parts[p].bg, bg);
      need(`${p} text`, z.parts[p].text, at, 4.45);
      need(`${p} muted`, z.parts[p].textMuted, at, 4.45);
      need(`${p} accent`, z.parts[p].accent, at, 4.45);
    }
  return out;
}

describe('zone theme library', () => {
  it('has 30 themes in five collections and more than 30 combinations', () => {
    expect(ZONE_THEMES).toHaveLength(30);
    for (const c of ['corporate', 'neon', 'fresh', 'elegant', 'creative'])
      expect(ZONE_THEMES.filter((t) => t.collection === c)).toHaveLength(6);
    expect(ZONE_COMBOS.length).toBeGreaterThanOrEqual(30);
    expect(new Set(ZONE_LIBRARY.map((t) => t.id)).size).toBe(ZONE_LIBRARY.length);
    expect(new Set(ZONE_LIBRARY.map((t) => t.name)).size).toBe(ZONE_LIBRARY.length);
    expect(new Set(ZONE_COMBOS.map((t) => t.tones.join())).size).toBe(ZONE_COMBOS.length);
  });

  it('gives every combination different panels', () => {
    for (const t of ZONE_COMBOS) expect(new Set(t.tones).size, t.name).toBe(3);
  });

  it('lists every tone once in the picker', () => {
    const listed = ZONE_TONE_GROUPS.flatMap((g) => g.tones);
    expect([...listed].sort()).toEqual(Object.keys(ZONE_TONES).sort());
  });
});

// Thousands of colour combinations: a busy build machine needs more than the usual five seconds.
describe('readability', { timeout: 60_000 }, () => {
  it('holds for every theme and combination, in every mode', () => {
    for (const t of ZONE_LIBRARY)
      for (const [zone, s] of Object.entries(zonesOfTheme(t)))
        for (const mode of ['theme', 'light', 'dark'] as const)
          expect(problems({ ...s, mode }), `${t.name} ${zone} ${mode}`).toEqual([]);
  });

  it('holds for every tone with every background, over light and dark', () => {
    for (const tone of Object.keys(ZONE_TONES))
      for (const style of KINDS)
        for (const behind of ['#F6F8FC', '#080F1F'])
          expect(problems({ tone, background: { style } }, behind), `${tone} ${style}`).toEqual([]);
  });

  it('corrects a person’s own unreadable colours and says so', () => {
    const style: ZoneStyleInput = {
      tone: 'arctic-white',
      background: { style: 'gradient3', colors: ['#FFFFFF', '#000000', '#FF00AA'] },
      colors: { text: '#EEEEEE', accent: '#FFFF00', active: '#101010', buttonText: '#FFFF00' },
    };
    expect(problems(style)).toEqual([]);
    const keys = resolveZone(style).adjusted.map((a) => a.key);
    expect(keys).toContain('text');
    expect(keys).toContain('background2');
  });

  it('keeps readable choices exactly as picked', () => {
    const z = resolveZone({
      tone: 'royal-blue',
      colors: { background: '#102A6B', text: '#FFFFFF', active: '#FFFFFF' },
    });
    expect(z.adjusted).toEqual([]);
    expect(z.background.stops[0]).toBe('#102A6B');
    // A white chosen row in a dark panel gets dark text.
    expect(contrastRatio(z.parts.active.text, '#FFFFFF')).toBeGreaterThan(4.5);
  });

  it('survives random colours', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const hex = () =>
      `#${Math.floor(rnd() * 0xffffff)
        .toString(16)
        .padStart(6, '0')
        .toUpperCase()}`;
    for (let i = 0; i < 300; i++) {
      const style: ZoneStyleInput = {
        tone: 'navy',
        background: {
          style: KINDS[i % KINDS.length],
          colors: [hex(), hex(), hex()],
          opacity: 0.3 + rnd() * 0.7,
        },
        colors: {
          surface: hex(),
          text: hex(),
          accent: hex(),
          selected: `${hex()}80`,
          header: hex(),
          button: hex(),
          input: hex(),
        },
      };
      expect(problems(style), JSON.stringify(style)).toEqual([]);
    }
  });
});

describe('modes', () => {
  it('gives light and dark versions of any tone', () => {
    for (const tone of Object.keys(ZONE_TONES)) {
      expect(resolveZone({ tone, mode: 'light' }).theme.mode, tone).toBe('light');
      expect(resolveZone({ tone, mode: 'dark' }).theme.mode, tone).toBe('dark');
    }
    expect(resolveZone({ tone: 'mint', mode: 'system' }, { systemDark: true }).theme.mode).toBe(
      'dark',
    );
  });
});

describe('colour formats', () => {
  it('goes from hex to HSL and back', () => {
    for (const h of ['#1E3A9E', '#FFB3A1', '#808080', '#00FF00']) {
      const { h: hue, s, l } = hexToHsl(h);
      const back = parseHex(hslToHex(hue, s, l));
      const from = parseHex(h);
      for (const k of ['r', 'g', 'b'] as const) expect(Math.abs(back[k] - from[k])).toBeLessThan(5);
    }
  });
});
