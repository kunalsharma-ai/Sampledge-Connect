import { describe, expect, it } from 'vitest';
import { appIconBackground, appIconFrameCount, appIconSvg, APP_ICON_DESIGNS } from './app-icons.js';
import { LOGO_GEOMETRY } from './brand.js';
import {
  chatLayersToCss,
  chatLayersToSvg,
  chatThemeStyle,
  customChatThemeStyle,
  RICH_CHAT_VISUALS,
} from './chat-themes.js';
import { contrastRatio } from './color.js';
import { THEME_IDS, getTheme } from './themes.js';

const apps = THEME_IDS.filter((t) => t !== 'custom-brand').map((t) => getTheme(t));

describe('chat theme library', () => {
  it('has artwork for every library theme', () => {
    expect(Object.keys(RICH_CHAT_VISUALS).length).toBe(93);
  });

  it('keeps every bubble readable in every app theme, light and dark', () => {
    for (const app of apps)
      for (const id of Object.keys(RICH_CHAT_VISUALS)) {
        const s = chatThemeStyle(id, app.colors, app.mode);
        expect(contrastRatio(s.bubbleOwnFg, s.bubbleOwn), `${id} own`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(s.bubbleOtherFg, s.bubbleOther), `${id} other`).toBeGreaterThanOrEqual(
          4.5,
        );
        expect(s.rich, id).toBe(true);
      }
  });

  it('paints the same layers as CSS (web) and SVG (phone)', () => {
    const app = getTheme('midnight-executive');
    for (const id of Object.keys(RICH_CHAT_VISUALS)) {
      const s = chatThemeStyle(id, app.colors, 'dark');
      expect(chatLayersToCss(s.layers), id).toBe(s.background);
      const svg = chatLayersToSvg(s.layers, `t-${id}`);
      expect(svg.fill ?? svg.scene, id).toBeTruthy();
    }
  });
});

describe('your own chat themes', () => {
  const app = getTheme('midnight-executive');
  it('solid, gradient and emoji backgrounds with readable custom bubbles', () => {
    const solid = customChatThemeStyle(
      {
        background: { kind: 'solid', color: '#FFEEAA' },
        bubbles: { own: '#FFFF00', other: '#000000', otherText: '#111111' },
      },
      app.colors,
      'dark',
    );
    expect(solid.bubbleOwn).toBe('#FFFF00');
    expect(contrastRatio(solid.bubbleOwnFg, solid.bubbleOwn)).toBeGreaterThanOrEqual(4.5);
    // An unreadable text colour is replaced.
    expect(contrastRatio(solid.bubbleOtherFg, solid.bubbleOther)).toBeGreaterThanOrEqual(4.5);
    const grad = customChatThemeStyle(
      { background: { kind: 'gradient', colors: ['#6366F1', '#EC4899'], angle: 90 } },
      app.colors,
      'light',
    );
    expect(grad.background).toMatch(/linear-gradient\(90deg/);
    const emoji = customChatThemeStyle(
      { background: { kind: 'emoji', emojis: ['😀', '💙'], color: '#DBEAFE', density: 'dense' } },
      app.colors,
      'light',
    );
    expect(emoji.layers.some((l) => l.kind === 'art' && l.fit === 'tile')).toBe(true);
  });
});

describe('app icons', () => {
  it('draws every variation as SVG, full-bleed and with a safe zone', () => {
    for (const id of Object.keys(APP_ICON_DESIGNS)) {
      expect(appIconSvg(id)).toMatch(/^<svg [^>]*viewBox="0 0 64 64"/);
      expect(appIconSvg(id, { rounded: false })).toMatch(
        /rx="0"|<rect width="64" height="64" fill/,
      );
      expect(appIconBackground(id)).toMatch(/^#[0-9A-F]{6}$/i);
    }
    expect(Object.keys(APP_ICON_DESIGNS).length).toBe(38);
  });

  it('draws every icon from the official logo shapes', () => {
    for (const id of Object.keys(APP_ICON_DESIGNS)) {
      const svg = appIconSvg(id);
      expect(svg).toContain(LOGO_GEOMETRY.left.body);
      expect(svg).toContain(LOGO_GEOMETRY.right.body);
    }
  });

  it('animates living colours icons only when asked', () => {
    expect(appIconFrameCount('rainbow')).toBe(4);
    expect(appIconFrameCount('original')).toBe(1);
    expect(appIconSvg('rainbow', { animate: true })).toContain(
      '<animate attributeName="stop-color"',
    );
    expect(appIconSvg('rainbow')).not.toContain('<animate');
    expect(appIconSvg('original', { animate: true })).not.toContain('<animate');
    expect(appIconSvg('rainbow', { frame: 1 })).toContain('#3B82F6');
  });
});
