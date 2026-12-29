#!/usr/bin/env node
/**
 * Draws every desktop icon from the official logo in @sampledge/design-tokens (brand.ts:
 * the Connect C, an open C with a gold spark), so there is one source of truth.
 *
 *   pnpm --filter @sampledge/design-tokens build
 *   pnpm --filter @sampledge/desktop icons
 *
 * Writes (all committed, so builds don't need this step):
 *   build/icon.png          1024 px, Windows (.ico) and Linux icons are made from it by electron-builder
 *   build/icon-mac.png      1024 px with the macOS margin, made into .icns by electron-builder
 *   resources/tray/...      tray icons (normal, with unread dot, macOS template) at 1x/2x
 *   resources/badge/...     Windows taskbar overlay badges 1..9 and 9+
 *   resources/app.png       256 px window icon (Linux title bars, notifications)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import { BRAND, LOGO_GEOMETRY, logoSvg } from '@sampledge/design-tokens';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = (rel, svg, size) => {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();
  writeFileSync(p, png);
  console.log(`${rel} (${size}px)`);
};

const g = LOGO_GEOMETRY;

const c = (stroke, extra = '') =>
  `<path d="${g.c}" fill="none" stroke="${stroke}" stroke-width="${g.cWidth}" stroke-linecap="round"${extra}/>`;
/** The spark, or the bigger unread dot in its place (cut clear of the C). */
const dot = (fill, unread) =>
  `<circle cx="${unread ? 90 : g.dot.cx}" cy="${g.dot.cy}" r="${unread ? 23 : g.dot.r + 1.5}" fill="${fill}"/>`;
const cut = `<defs><mask id="m" maskUnits="userSpaceOnUse" width="120" height="120"><rect width="120" height="120" fill="#fff"/>
<circle cx="90" cy="${g.dot.cy}" r="29" fill="#000"/></mask></defs>`;

/** The C alone, filling the square (tray icons are tiny, so no tile). */
const mark = ({ unread = false } = {}) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="8 7 106 106">
${unread ? cut : ''}${c('#14A877', unread ? ' mask="url(#m)"' : '')}
${dot(unread ? '#E5484D' : BRAND.gold, unread)}
</svg>`;

/** macOS menu bar: black shapes; macOS tints them for light and dark bars. */
const template = (unread = false) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="8 7 106 106">
${unread ? cut : ''}${c('#000', unread ? ' mask="url(#m)"' : '')}
${dot('#000', unread)}
</svg>`;

/** Taskbar overlay: a red circle with the count. */
const badge = (label) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
<circle cx="16" cy="16" r="15" fill="#E5484D" stroke="#FFFFFF" stroke-width="2"/>
<text x="16" y="21.5" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${label.length > 1 ? 13 : 17}" fill="#FFFFFF">${label}</text>
</svg>`;

/** The tile with room around it, as macOS app icons expect (824 of 1024). */
const macIcon = () => {
  const inner = logoSvg('classic', { size: 824, radius: 0.225 })
    .replace(/<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
<defs><filter id="s" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="10" stdDeviation="12" flood-opacity="0.28"/></filter></defs>
<g transform="translate(100 100) scale(${824 / 120})" filter="url(#s)">${inner}</g>
</svg>`;
};

out('build/icon.png', logoSvg('classic', { size: 1024 }), 1024);
out('build/icon-mac.png', macIcon(), 1024);
out('resources/app.png', logoSvg('classic', { size: 256 }), 256);
for (const [suffix, scale] of [
  ['', 1],
  ['@2x', 2],
]) {
  out(`resources/tray/tray${suffix}.png`, mark(), 16 * scale);
  out(`resources/tray/tray-unread${suffix}.png`, mark({ unread: true }), 16 * scale);
  out(`resources/tray/trayTemplate${suffix}.png`, template(), 16 * scale);
  out(`resources/tray/trayUnreadTemplate${suffix}.png`, template(true), 16 * scale);
}
// Linux panels draw tray icons at 22-48 px; give them a larger picture.
out('resources/tray/tray-linux.png', mark(), 64);
out('resources/tray/tray-linux-unread.png', mark({ unread: true }), 64);
for (let n = 1; n <= 9; n++) out(`resources/badge/${n}.png`, badge(String(n)), 32);
out('resources/badge/9plus.png', badge('9+'), 32);
