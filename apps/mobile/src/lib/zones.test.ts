import { applyZones, zoneStyleAt } from '@sampledge/contracts';
import { ZONE_LIBRARY, resolveZone, zonesOfTheme } from '@sampledge/design-tokens';
import { describe, expect, it } from 'vitest';
import { contrast, THEMES } from '../theme/themes';
import { gradientPoints, placeOfRoute, zonePlace, zoneTheme } from './zones';

describe('panel looks on the phone', () => {
  it('knows which panel each screen is', () => {
    expect(placeOfRoute('messages', true)).toEqual({ module: 'messages', zone: 'list' });
    expect(placeOfRoute('connect', true)?.zone).toBe('nav');
    expect(placeOfRoute('conversation/[id]')).toEqual({ module: 'messages', zone: 'main' });
    // The address leaves "index" out.
    expect(placeOfRoute('knowledge')).toEqual({ module: 'knowledge', zone: 'list' });
    expect(placeOfRoute('knowledge/index')).toEqual({ module: 'knowledge', zone: 'list' });
    expect(placeOfRoute('knowledge/[id]')).toEqual({ module: 'knowledge', zone: 'main' });
    expect(placeOfRoute('task/[id]')).toEqual({ module: 'tasks', zone: 'main' });
    // Calls, sign-in and full-screen video keep their own colours; so do the tabs as a whole.
    for (const r of ['call/[id]', 'sign-in', 'posts/reels', '(tabs)', '(tabs)/messages', ''])
      expect(placeOfRoute(r), r).toBeNull();
  });

  it('limits a look to its section', () => {
    const zones = zonesOfTheme(ZONE_LIBRARY[0]!);
    const t = applyZones(null, 'module:tasks', zones);
    const at = (route: string) => {
      const p = placeOfRoute(route)!;
      return zoneStyleAt(t, p.zone, zonePlace(p.module, 'work'));
    };
    expect(at('task/[id]')).toEqual(zones.main);
    expect(at('tasks')).toEqual(zones.list);
    expect(at('conversation/[id]')).toBeNull();
  });

  it('is readable in every theme', { timeout: 60_000 }, () => {
    for (const def of ZONE_LIBRARY)
      for (const [zone, style] of Object.entries(zonesOfTheme(def))) {
        const look = resolveZone(style, { behind: THEMES.arctic.colors.background });
        const c = zoneTheme(look, THEMES.arctic).colors;
        const pairs: [string, string, string, number][] = [
          ['text', c.text, look.hardest, 4.49],
          ['quiet text', c.textMuted, look.hardest, 4.49],
          ['accent', c.accent, c.background, 4.49],
          ['faint text', c.textSubtle, c.background, 2.99],
          ['text on cards', c.text, c.surface, 4.49],
          ['quiet text on cards', c.textMuted, c.surfaceRaised, 4.49],
          ['quiet text in fields', c.textMuted, c.surfaceSunken, 4.49],
          ['button', c.onAccent, c.accent, 4.49],
          ['own bubble', c.bubbleOwnText, c.bubbleOwn, 4.49],
          ['other bubble', c.text, c.bubbleOther, 4.49],
        ];
        for (const [what, ink, bg, min] of pairs)
          expect(contrast(ink, bg), `${def.id} ${zone} ${what}`).toBeGreaterThanOrEqual(min);
      }
  });

  it('turns CSS angles into gradient points', () => {
    const { start, end } = gradientPoints(180);
    expect([start.x, start.y, end.x, end.y].map((n) => Math.round(n * 100) / 100)).toEqual([
      0.5, 0, 0.5, 1,
    ]);
    const d = gradientPoints(135);
    expect([d.start.x, d.end.y].map((n) => Math.round(n * 100) / 100)).toEqual([0, 1]);
  });
});
