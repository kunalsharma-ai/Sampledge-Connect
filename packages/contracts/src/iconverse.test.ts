import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ICON_POLICY,
  ICON_PACKS,
  ICON_REGISTRY,
  IconPrefsSchema,
  PALETTE_ICON_PACK,
  applyIconPack,
  changeIconLook,
  iconPack,
  iconPrefsProblem,
  isMenuIcon,
  menuIconFor,
  readSvgIcon,
  resolveIcon,
  restoreIcons,
  type IconPrefs,
} from './index.js';

const svg = (inside: string, attrs = 'viewBox="0 0 24 24"') =>
  `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${inside}</svg>`;

describe('icon registry', () => {
  it('gives every icon one id of its own', () => {
    const ids = ICON_REGISTRY.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of ICON_REGISTRY) expect(e.id).toMatch(/^[a-z]+\.[a-z0-9-]{1,48}$/);
  });
  it('knows the main sections on every side', () => {
    for (const id of [
      'side.work',
      'side.connect',
      'side.business',
      'nav.messages',
      'nav.calls',
      'nav.knowledge',
      'nav.team-status',
      'nav.settings',
    ])
      expect(resolveIcon(id, { mine: { pack: 'cyber-neon' } }), id).not.toBeNull();
    expect(menuIconFor('messages')?.id).toBe('nav.messages');
  });
});

describe('icon packs', () => {
  it('has 18 packs, all valid, and one for every palette it names', () => {
    expect(ICON_PACKS).toHaveLength(18);
    for (const p of ICON_PACKS)
      expect(
        IconPrefsSchema.safeParse({ pack: p.id, items: { 'nav.messages': p.look } }).success,
        p.id,
      ).toBe(true);
    for (const id of Object.values(PALETTE_ICON_PACK)) expect(iconPack(id), id).toBeTruthy();
  });
});

describe('resolveIcon', () => {
  const own = { items: { 'nav.messages': { icon: 'lib:rocket', colors: { primary: '#FF0000' } } } };
  it('leaves SampConnect’s own drawing alone until something is chosen', () => {
    for (const e of ICON_REGISTRY) expect(resolveIcon(e.id, { mine: null })).toBeNull();
  });
  it('changes one icon without touching another', () => {
    expect(resolveIcon('nav.messages', { mine: own })?.icon).toBe('lib:rocket');
    for (const e of ICON_REGISTRY)
      if (e.id !== 'nav.messages') expect(resolveIcon(e.id, { mine: own })).toBeNull();
  });
  it('puts a person’s icon over their pack, and packs only on menu icons', () => {
    const mine = { ...own, pack: 'royal-executive' };
    expect(resolveIcon('nav.messages', { mine })?.colors?.primary).toBe('#FF0000');
    for (const e of ICON_REGISTRY)
      expect(!!resolveIcon(e.id, { mine }), e.id).toBe(isMenuIcon(e) || false);
  });
  it('puts one icon back to the original while the rest keep the pack', () => {
    const mine = { pack: 'cyber-neon', items: { 'nav.calls': { original: true as const } } };
    expect(resolveIcon('nav.calls', { mine })).toBeNull();
    expect(resolveIcon('nav.messages', { mine })).not.toBeNull();
  });
  it('applies a side’s pack to that side only', () => {
    const mine = { sides: { work: 'cyber-neon' } };
    expect(resolveIcon('side.work', { mine })).not.toBeNull();
    expect(resolveIcon('side.connect', { mine })).toBeNull();
  });
  it('keeps colours someone chose when icons match the theme, until they say all', () => {
    const at = (match: 'off' | 'theme' | 'all') =>
      resolveIcon('nav.messages', { mine: { ...own, match }, palette: 'ocean' })!;
    expect(at('off').colors?.primary).toBe('#FF0000');
    expect(at('theme')).toMatchObject({ matched: false, colors: { primary: '#FF0000' } });
    expect(at('all').matched).toBe(true);
    expect(at('all').colors ?? null).toBeNull();
    expect(at('all').icon).toBe('lib:rocket');
  });
  it('shows the workspace’s icons to people who chose nothing or may not choose', () => {
    const defaults = { pack: 'minimal-professional' };
    expect(resolveIcon('nav.calls', { mine: null, defaults })).not.toBeNull();
    expect(
      resolveIcon('nav.messages', { mine: own, defaults, canCustomize: false })?.icon,
    ).not.toBe('lib:rocket');
    expect(resolveIcon('nav.calls', { mine: { pack: 'original' }, defaults })).toBeNull();
  });
  it('stops motion when the workspace turned it off', () => {
    const policy = { ...DEFAULT_ICON_POLICY, animations: false };
    expect(
      resolveIcon('nav.messages', { mine: { pack: 'liquid-motion' }, policy })?.animation,
    ).toBe('none');
    expect(
      iconPrefsProblem({ items: { 'nav.messages': { animation: 'float' } } }, policy, true),
    ).toMatch(/moving/);
    expect(
      iconPrefsProblem(
        { pack: 'cyber-neon' },
        { ...DEFAULT_ICON_POLICY, packs: ['oceanic'] },
        true,
      ),
    ).toMatch(/pack/);
  });
});

describe('uploaded SVG icons', () => {
  it('reads plain shapes', () => {
    const r = readSvgIcon(
      svg(
        '<g fill="none" stroke="#000"><path d="M4 4h16v16H4z"/><circle cx="12" cy="12" r="3"/></g>',
      ),
    );
    expect(r.ok && r.parts).toHaveLength(2);
  });
  it('keeps white drawn over a colour as a detail', () => {
    const r = readSvgIcon(
      svg('<path fill="#7c3aed" d="M2 2h20v20z"/><circle r="3" fill="none" stroke="#fff"/>'),
    );
    expect(r.ok && r.parts.map((x) => x[0])).toEqual(['b', 'd']);
  });
  it.each([
    ['a script', '<script>alert(1)</script><path d="M0 0h9"/>'],
    ['a script in capitals', '<SCRIPT>alert(1)</SCRIPT><path d="M0 0h9"/>'],
    ['a handler', '<path d="M0 0h9" onclick="alert(1)"/>'],
    ['a handler with odd case', '<path d="M0 0h9" oNLoad=alert(1) />'],
    ['a link', '<a href="https://x.test"><path d="M0 0h9"/></a>'],
    ['a javascript link', '<path xlink:href="javascript:alert(1)" d="M0 0h9"/>'],
    ['an embedded page', '<foreignObject><p>x</p></foreignObject><path d="M0 0h9"/>'],
    ['a picture', '<image href="data:image/png;base64,AA"/><path d="M0 0h9"/>'],
    ['a style sheet', '<style>@import url(//x)</style><path d="M0 0h9"/>'],
    ['an outside reference', '<use href="//x.test/a.svg#b"/><path d="M0 0h9"/>'],
    [
      'an animation of a link',
      '<set attributeName="href" to="javascript:alert(1)"/><path d="M0 0h9"/>',
    ],
    ['a path with other text', '<path d="M0 0h9;url(//x)"/>'],
  ])('refuses %s', (_n, inside) => {
    expect(readSvgIcon(svg(inside)).ok).toBe(false);
  });
  it('answers quickly to a transform made to be slow', () => {
    const t = `${'rotate(1)  '.repeat(30)}!`;
    const from = Date.now();
    expect(readSvgIcon(svg(`<path transform="${t}" d="M0 0h9"/>`)).ok).toBe(false);
    expect(Date.now() - from).toBeLessThan(200);
  });
  it('refuses document types, entities, empty and cut-off files', () => {
    for (const bad of [
      `<!DOCTYPE svg [<!ENTITY a "b">]>${svg('<path d="M0 0h9"/>')}`,
      svg(''),
      '<svg viewBox="0 0 24 24"><path d="M0 0',
      '<html></html>',
      svg('<path d="M0 0h9"/>', 'viewBox="0 0 0 24"'),
    ])
      expect(readSvgIcon(bad).ok, bad).toBe(false);
  });
});

describe('changing icons', () => {
  const start: IconPrefs = { items: { 'nav.calls': { style: 'twotone' } } };

  it('changes several icons at once, clears a setting with null, and leaves the rest', () => {
    const p = changeIconLook(start, ['nav.messages', 'nav.tasks'], { size: 1.1, stroke: 2 });
    expect(p.items!['nav.calls']).toEqual({ style: 'twotone' });
    expect(changeIconLook(p, ['nav.tasks'], { size: null }).items!['nav.tasks']).toEqual({
      stroke: 2,
    });
    expect(
      changeIconLook(p, ['nav.tasks'], { size: null, stroke: null }).items!['nav.tasks'],
    ).toBeUndefined();
    expect(start.items!['nav.messages']).toBeUndefined();
  });

  it('keeps icons someone changed when a pack is used, unless they say replace', () => {
    const pack = ICON_PACKS[0]!.id;
    const keep = applyIconPack(start, pack, 'app', ICON_REGISTRY, 'keep');
    expect(keep.items!['nav.calls']).toEqual({ style: 'twotone' });
    expect(applyIconPack(start, pack, 'app', ICON_REGISTRY, 'replace').items).toBeUndefined();
    const one = applyIconPack({}, pack, { ids: ['nav.tasks'] }, ICON_REGISTRY, 'keep');
    expect(Object.keys(one.items!)).toEqual(['nav.tasks']);
    expect(one.pack).toBeUndefined();
  });

  it('restores one icon to the original even under a pack', () => {
    const p = restoreIcons({ ...start, pack: ICON_PACKS[0]!.id }, ['nav.calls'], 'original');
    expect(resolveIcon('nav.calls', { mine: p })).toBeNull();
    expect(resolveIcon('nav.tasks', { mine: p })).not.toBeNull();
  });
});
