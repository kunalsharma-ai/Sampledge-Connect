import { CHAT_THEMES, DEFAULT_CHAT_BACKGROUND_ADJUST } from '@sampledge/contracts';
import { contrastRatio } from '@sampledge/design-tokens';
import { describe, expect, it } from 'vitest';
import { THEMES } from '../theme/themes';
import { chatLook, choiceFor, rgba } from './chatTheme';

describe('chat themes on the phone', () => {
  it('every theme keeps bubble text readable in every app theme', () => {
    for (const app of Object.values(THEMES))
      for (const t of CHAT_THEMES) {
        const l = chatLook(t.id, app.colors, app.dark);
        expect(contrastRatio(l.bubbleOwnFg, l.bubbleOwn)).toBeGreaterThanOrEqual(4.5);
      }
  });

  it('every theme (library, solids, emoji, scenes) is drawn as SVG the phone can render', () => {
    for (const dark of [true, false]) {
      const app = dark ? THEMES.midnight : THEMES.arctic;
      for (const t of CHAT_THEMES) {
        const l = chatLook(t.id, app.colors, dark);
        const xml = `${l.fillXml ?? ''}${l.scene?.xml ?? ''}`;
        // CSS4 rgb(r g b / a%) and CSS-only syntax are web-only; the phone gets plain SVG.
        expect(xml, t.id).not.toMatch(/rgb\(\d+ |var\(|linear-gradient/);
        expect(contrastRatio(l.bubbleOtherFg, l.bubbleOther), t.id).toBeGreaterThanOrEqual(4.5);
      }
    }
    const app = THEMES.midnight;
    expect(chatLook('blueprint', app.colors, true).fillXml).toMatch(/<pattern /);
    expect(chatLook('skyline-office', app.colors, true).scene?.aspect).toBeCloseTo(1440 / 420);
    expect(chatLook('aurora', app.colors, true).fillXml).toMatch(/radialGradient/);
    expect(chatLook('emoji-hearts', app.colors, true).fillXml).toMatch(/<pattern /);
    expect(chatLook('grad-sunset', app.colors, true).fillXml).toMatch(/linearGradient/);
  });

  it('your own themes: colours, gradients, emoji and pictures by address', () => {
    const app = THEMES.midnight;
    const now = '2026-12-10T00:00:00.000Z';
    const mine = [
      {
        id: 'abcdefgh1',
        name: 'Red',
        background: { kind: 'solid' as const, color: '#FF0000' },
        bubbles: { own: '#FFFF00' },
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'abcdefgh2',
        name: 'Pic',
        background: {
          kind: 'image' as const,
          imageId: 'a'.repeat(32),
          adjust: DEFAULT_CHAT_BACKGROUND_ADJUST,
        },
        bubbles: {},
        createdAt: now,
        updatedAt: now,
      },
    ];
    const ctx = { mine, imageUrl: (id: string) => `https://x.test/img/${id}` };
    const red = chatLook('my:abcdefgh1', app.colors, true, ctx);
    expect(red.bubbleOwn).toBe('#FFFF00');
    expect(contrastRatio(red.bubbleOwnFg, red.bubbleOwn)).toBeGreaterThanOrEqual(4.5);
    const pic = chatLook('my:abcdefgh2', app.colors, true, ctx);
    expect(pic.picture?.url).toBe(`https://x.test/img/${'a'.repeat(32)}`);
    expect(pic.rich).toBe(true);
    expect(pic.fillXml).toBeNull();
  });

  it('rgba conversion', () => {
    expect(rgba('#FF8000', 0.5)).toBe('rgba(255,128,0,0.5)');
  });

  it('tapping the default while following it keeps following the organization default', () => {
    const policy = { defaultThemeId: 'graphite' as const, allowed: null };
    expect(choiceFor('graphite', policy, null)).toBeNull();
    expect(choiceFor('graphite', policy, 'aurora')).toBe('graphite');
    expect(choiceFor('linen', policy, null)).toBe('linen');
  });
});
