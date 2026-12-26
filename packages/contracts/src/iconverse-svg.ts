import type { IconPart } from './iconverse.js';

/**
 * Reads an uploaded SVG into plain drawing parts (docs/iconverse.md → Your own SVG icons). The
 * file itself is never kept or shown: only the shapes below, with checked numbers, are taken
 * out of it and drawn by the app, so nothing in the file can run or load anything. A file with
 * scripts, event handlers, links or embedded content is refused, with the reason.
 */
export type SvgIconResult =
  | { ok: true; viewBox: [number, number, number, number]; parts: IconPart[] }
  | { ok: false; reason: string };

const PARTS_MAX = 80;
const PATH_MAX = 8000;
const NUM = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?(px)?$/i;
const PATH = /^[MmLlHhVvCcSsQqTtAaZz0-9eE+\-.,\s]+$/;
const POINTS = /^[0-9eE+\-.,\s]+$/;
// Read after spaces are collapsed. Nothing in it can match in two ways, so a hostile value
// can't make the check slow.
const TRANSFORM = /^(?:(?:matrix|translate|scale|rotate|skewX|skewY) ?\([0-9eE+\-., ]+\)[ ,]*)+$/;
const SHAPES: Record<string, string[]> = {
  path: ['d'],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
  circle: ['cx', 'cy', 'r'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  line: ['x1', 'y1', 'x2', 'y2'],
  polyline: ['points'],
  polygon: ['points'],
};
/** Harmless and not needed for the drawing: left out, with everything inside. */
const SKIPPED = new Set([
  'title',
  'desc',
  'metadata',
  'defs',
  'clippath',
  'mask',
  'marker',
  'pattern',
  'filter',
  'lineargradient',
  'radialgradient',
  'symbol',
  'text',
  'tspan',
  'namedview',
]);

const bad = (reason: string): SvgIconResult => ({ ok: false, reason });

function attributes(src: string): Map<string, string> | null {
  const out = new Map<string, string>();
  let rest = src.trim().replace(/\/$/, '').trim();
  while (rest) {
    const m = /^([A-Za-z_][\w:.-]*)\s*=\s*("([^"<]*)"|'([^'<]*)')\s*/.exec(rest);
    if (!m) return null;
    out.set(m[1]!.toLowerCase(), m[3] ?? m[4] ?? '');
    rest = rest.slice(m[0].length);
  }
  return out;
}

/** `fill` and `stroke` from the attribute or the style, inherited from the group. */
function paint(a: Map<string, string>, key: 'fill' | 'stroke', inherited: string | null) {
  const style = a.get('style');
  const m = style && new RegExp(`(?:^|;)\\s*${key}\\s*:\\s*([^;]+)`, 'i').exec(style);
  const v = (m ? m[1]! : (a.get(key) ?? '')).trim().toLowerCase();
  return v || inherited;
}

const WHITE = /^(#fff|#ffffff|white|rgb\(\s*255\s*,\s*255\s*,\s*255\s*\))$/i;

export function readSvgIcon(source: string): SvgIconResult {
  // Comments and the XML header say nothing about the drawing.
  const text = source
    .replace(/^\uFEFF/, '')
    .replace(/<\?xml[^?]*\?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();
  if (/<!(doctype|entity|\[cdata\[)/i.test(text))
    return bad('This SVG has a document type or data block. Export it as a plain SVG.');
  if (
    /<\s*(\w+:)?(script|foreignobject|iframe|object|embed|image|audio|video|animate\w*|set|handler|listener|a)\b/i.test(
      text,
    )
  )
    return bad('This SVG has scripts, links, pictures or other embedded content.');
  if (/\son[a-z]+\s*=/i.test(text)) return bad('This SVG has actions inside it (event handlers).');
  if (/javascript:|data:|@import|expression\s*\(/i.test(text))
    return bad('This SVG has code or loads something from outside.');
  if (/&(?!(amp|lt|gt|quot|apos);)/i.test(text))
    return bad('This SVG has special codes in it. Export it as a plain SVG.');
  if (!/^<svg[\s>]/i.test(text) || !/<\/svg>$/i.test(text)) return bad('This isn’t an SVG file.');

  const parts: IconPart[] = [];
  let coloured = false;
  const groups: { transform: string; fill: string | null; stroke: string | null }[] = [];
  let viewBox: [number, number, number, number] | null = null;
  let skip: { tag: string; depth: number } | null = null;
  const tag = /<(\/?)([A-Za-z_][\w:.-]*)((?:"[^"<]*"|'[^'<]*'|[^<>"'])*)>/g;
  for (let m = tag.exec(text); m; m = tag.exec(text)) {
    const close = !!m[1];
    const name = m[2]!.toLowerCase().replace(/^svg:/, '');
    const selfClosed = /\/\s*$/.test(m[3]!);
    if (skip) {
      if (name === skip.tag && !selfClosed) skip.depth += close ? -1 : 1;
      if (skip.depth === 0) skip = null;
      continue;
    }
    if (close) {
      if (name === 'g') groups.pop();
      continue;
    }
    const a = attributes(m[3]!);
    if (!a) return bad('Part of this SVG can’t be read. Export it as a plain SVG.');
    for (const [k, v] of a)
      if (
        /href$/.test(k) ||
        (/url\s*\(/i.test(v) && !/^url\(\s*['"]?#[\w-]+['"]?\s*\)$/i.test(v) && k !== 'style')
      )
        return bad('This SVG links to something outside it.');
    if (/url\s*\(\s*['"]?(?!#)/i.test(a.get('style') ?? ''))
      return bad('This SVG links to something outside it.');
    const parent = groups[groups.length - 1] ?? { transform: '', fill: null, stroke: null };
    const own = (a.get('transform') ?? '').replace(/\s+/g, ' ').trim();
    if (own.length > 400 || (own && !TRANSFORM.test(own)))
      return bad('This SVG has a transform that can’t be read.');
    const transform = [parent.transform, own].filter(Boolean).join(' ');
    const fill = paint(a, 'fill', parent.fill);
    const stroke = paint(a, 'stroke', parent.stroke);

    if (name === 'svg') {
      if (viewBox) return bad('This SVG has another SVG inside it.');
      const vb = (a.get('viewbox') ?? '')
        .trim()
        .split(/[\s,]+/)
        .map(Number);
      const w = parseFloat(a.get('width') ?? '');
      const h = parseFloat(a.get('height') ?? '');
      if (vb.length === 4 && vb.every(Number.isFinite))
        viewBox = vb as [number, number, number, number];
      else if (w > 0 && h > 0) viewBox = [0, 0, w, h];
      if (
        !viewBox ||
        viewBox[2] <= 0 ||
        viewBox[3] <= 0 ||
        Math.max(...viewBox.map(Math.abs)) > 1e5
      )
        return bad('This SVG doesn’t say how big it is (viewBox).');
      groups.push({ transform, fill, stroke });
    } else if (name === 'g') {
      if (!selfClosed) groups.push({ transform, fill, stroke });
    } else if (SHAPES[name]) {
      if (a.get('display') === 'none' || (fill === 'none' && (!stroke || stroke === 'none')))
        continue;
      const attrs: Record<string, string> = {};
      for (const k of SHAPES[name]!) {
        const v = a.get(k)?.trim();
        if (!v) continue;
        const fine =
          k === 'd'
            ? v.length <= PATH_MAX && PATH.test(v)
            : k === 'points'
              ? v.length <= PATH_MAX && POINTS.test(v)
              : NUM.test(v);
        if (!fine) return bad('A shape in this SVG can’t be read, or is too detailed for an icon.');
        attrs[k] = v.replace(/px$/i, '');
      }
      if (!Object.keys(attrs).length) continue;
      if (transform) attrs.transform = transform;
      const outlined = fill === 'none' || name === 'line';
      // White drawn over a coloured shape is a detail of it, so one-colour styles keep it visible.
      const detail = coloured && WHITE.test((outlined ? stroke : fill) ?? '');
      if (!outlined && !WHITE.test(fill ?? '')) coloured = true;
      parts.push([detail ? 'd' : outlined ? 'l' : 'b', name, attrs]);
      if (parts.length > PARTS_MAX)
        return bad(`This drawing has more than ${PARTS_MAX} shapes. Use a simpler icon.`);
    } else if (SKIPPED.has(name.replace(/^.*:/, ''))) {
      if (!selfClosed) skip = { tag: name, depth: 1 };
    } else if (name === 'style') {
      return bad('This SVG uses a style sheet. Export it with “presentation attributes” instead.');
    } else if (name === 'use') {
      return bad('This SVG reuses shapes by reference. Expand them before exporting.');
    } else return bad(`This SVG has a part SampConnect can’t draw (${name.slice(0, 20)}).`);
  }
  if (!viewBox || !parts.length) return bad('There are no shapes to draw in this SVG.');
  return { ok: true, viewBox, parts };
}
