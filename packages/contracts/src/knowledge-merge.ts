import type { KhDoc, KhMark, KhNode } from './knowledge.js';

/**
 * Three-way merge of Knowledge Hub documents (docs/knowledge-hub.md → Working together).
 *
 * `base` is the copy both sides started from, `mine` and `theirs` are what each made of it. Edits
 * in different places both land, down to different words of one paragraph. Where both sides wrote
 * in the same spot, both texts are kept (theirs first); an edit beats a delete. Nothing anyone
 * typed is dropped, and the result only depends on its inputs, so every device that merges the
 * same three copies gets the same document.
 *
 * The three documents must be in the same form (all cleaned by khSanitize, or all read from the
 * editor), because nodes are compared as JSON.
 */
export function mergeKhDocs(base: KhDoc, mine: KhDoc, theirs: KhDoc): KhDoc {
  return mergeNode(base, mine, theirs) as KhDoc;
}

/** Same content, whatever order the attributes were written in. */
export const sameKhNode = (a: KhNode | null | undefined, b: KhNode | null | undefined): boolean =>
  a === b || (!!a && !!b && keyOf(a) === keyOf(b));

/** A short fingerprint of a document: equal for documents sameKhNode calls the same. */
export function khFingerprint(n: KhNode): string {
  const s = keyOf(n);
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return `${s.length.toString(36)}-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
}

/** Largest table the alignment compares cell by cell (two 2,000-item runs). */
const MAX_CELLS = 4_000_000;

/** Attributes the editor writes out though they are the default: the same as leaving them out. */
const DEFAULTS: Record<string, unknown> = { indent: 0, colspan: 1, rowspan: 1 };
const isDefault = (k: string, v: unknown) =>
  v === undefined || v === null || (k in DEFAULTS && DEFAULTS[k] === v);

const keys = new WeakMap<object, string>();
function stable(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stable);
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(o).sort())
      if (!isDefault(k, o[k])) out[k] = stable(o[k]);
    return out;
  }
  return v;
}
function keyOf(n: object): string {
  let k = keys.get(n);
  if (k === undefined) keys.set(n, (k = JSON.stringify(stable(n))));
  return k;
}

/** Characters with their formatting, or one non-text inline node. */
interface Token {
  key: string;
  text?: string;
  marks?: KhMark[];
  node?: KhNode;
}

const INLINE = new Set(['text', 'hardBreak', 'emoji']);
const isTextBlock = (n: KhNode) => !!n.content?.length && n.content.every((c) => INLINE.has(c.type));
const isInlineHost = (...ns: KhNode[]) =>
  ns.some(isTextBlock) && ns.every((n) => !n.content?.length || isTextBlock(n));

function tokens(n: KhNode): Token[] {
  const out: Token[] = [];
  for (const c of n.content ?? []) {
    if (c.type === 'text') {
      const m = c.marks?.length ? JSON.stringify(stable(c.marks)) : '';
      for (const ch of c.text ?? '') out.push({ key: ch + m, text: ch, marks: c.marks });
    } else out.push({ key: keyOf(c), node: c });
  }
  return out;
}
function fromTokens(list: Token[]): KhNode[] {
  const out: KhNode[] = [];
  let run: { text: string; marks?: KhMark[]; mk: string } | null = null;
  const flush = () => {
    if (run)
      out.push(
        run.marks?.length
          ? { type: 'text', text: run.text, marks: run.marks }
          : { type: 'text', text: run.text },
      );
    run = null;
  };
  for (const t of list) {
    if (t.node) {
      flush();
      out.push(t.node);
      continue;
    }
    const mk = t.marks?.length ? JSON.stringify(stable(t.marks)) : '';
    if (run && run.mk === mk) run.text += t.text!;
    else {
      flush();
      run = { text: t.text!, marks: t.marks, mk };
    }
  }
  flush();
  return out;
}

/** For each item of `next`, the index of the same item in `base` (-1 when it is new). */
function align(base: string[], next: string[]): Int32Array {
  const out = new Int32Array(next.length).fill(-1);
  let s = 0;
  while (s < base.length && s < next.length && base[s] === next[s]) {
    out[s] = s;
    s++;
  }
  let eb = base.length;
  let en = next.length;
  while (eb > s && en > s && base[eb - 1] === next[en - 1]) out[--en] = --eb;
  const n = eb - s;
  const m = en - s;
  if (!n || !m || n * m > MAX_CELLS) return out;
  // Longest common subsequence of what is left in the middle.
  const w = m + 1;
  const t = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      t[i * w + j] =
        base[s + i] === next[s + j]
          ? t[(i + 1) * w + j + 1]! + 1
          : Math.max(t[(i + 1) * w + j]!, t[i * w + j + 1]!);
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (base[s + i] === next[s + j]) out[s + j++] = s + i++;
    else if (t[(i + 1) * w + j]! >= t[i * w + j + 1]!) i++;
    else j++;
  }
  return out;
}

const flatText = (n: KhNode): string =>
  n.type === 'text' ? (n.text ?? '') : (n.content ?? []).map(flatText).join('');

/** An edited version of the same block: same type, and much of the text is still there. */
function similar(a: KhNode, b: KhNode): boolean {
  if (a.type !== b.type) return false;
  if (a.attrs?.['fileId'] !== b.attrs?.['fileId']) return false;
  const x = flatText(a);
  const y = flatText(b);
  const max = Math.max(x.length, y.length);
  if (max === 0) return true;
  let p = 0;
  const min = Math.min(x.length, y.length);
  while (p < min && x[p] === y[p]) p++;
  let e = 0;
  while (e < min - p && x[x.length - 1 - e] === y[y.length - 1 - e]) e++;
  return p + e >= min * 0.5 && (min > 0 || max < 40);
}

/** align(), then pairs edited blocks with what they were, in order, between the exact matches. */
function alignNodes(base: KhNode[], next: KhNode[]): Int32Array {
  const out = align(base.map(keyOf), next.map(keyOf));
  let from = 0;
  for (let i = 0; i <= next.length; i++) {
    if (i < next.length && out[i] === -1) continue;
    const lo = from ? out[from - 1]! + 1 : 0;
    const hi = i < next.length ? out[i]! : base.length;
    let b = lo;
    for (let j = from; j < i && b < hi; j++)
      for (let k = b; k < hi; k++)
        if (similar(base[k]!, next[j]!)) {
          out[j] = k;
          b = k + 1;
          break;
        }
    from = i + 1;
  }
  return out;
}

/**
 * Walks both alignments. `both` merges an item all three have; a run only some have goes through
 * the rules in mergeKhDocs' description.
 */
function merge3<T>(
  base: T[],
  mine: T[],
  theirs: T[],
  toMine: Int32Array,
  toTheirs: Int32Array,
  same: (a: T, b: T) => boolean,
  both: (o: T, a: T, b: T) => T,
): T[] {
  const inMine = new Int32Array(base.length).fill(-1);
  const inTheirs = new Int32Array(base.length).fill(-1);
  toMine.forEach((b, i) => b >= 0 && (inMine[b] = i));
  toTheirs.forEach((b, i) => b >= 0 && (inTheirs[b] = i));
  const out: T[] = [];
  let a = 0;
  let b = 0;
  const run = (aEnd: number, bEnd: number) => {
    // Theirs first: new or edited items, and untouched ones that mine still has.
    for (; b < bEnd; b++) {
      const o = toTheirs[b]!;
      if (o >= 0 && same(base[o]!, theirs[b]!)) continue; // mine deleted it
      out.push(theirs[b]!);
    }
    for (; a < aEnd; a++) {
      const o = toMine[a]!;
      if (o >= 0 && same(base[o]!, mine[a]!)) continue; // they deleted it
      out.push(mine[a]!);
    }
  };
  for (let o = 0; o < base.length; o++) {
    const i = inMine[o]!;
    const j = inTheirs[o]!;
    if (i < 0 || j < 0) continue;
    run(i, j);
    out.push(both(base[o]!, mine[i]!, theirs[j]!));
    a = i + 1;
    b = j + 1;
  }
  run(mine.length, theirs.length);
  return out;
}

function mergeAttrs(o: KhNode, a: KhNode, b: KhNode): Record<string, unknown> | undefined {
  const names = new Set([a, b].flatMap((n) => Object.keys(n.attrs ?? {})));
  const out: Record<string, unknown> = {};
  for (const k of names) {
    const [vo, va, vb] = [o.attrs?.[k], a.attrs?.[k], b.attrs?.[k]];
    const val = (v: unknown) => (isDefault(k, v) ? '' : JSON.stringify(stable(v)));
    const v = val(va) !== val(vo) ? va : vb;
    if (v !== undefined) out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

function mergeNode(o: KhNode, a: KhNode, b: KhNode): KhNode {
  if (sameKhNode(a, b) || sameKhNode(b, o)) return a;
  if (sameKhNode(a, o)) return b;
  const out: KhNode = { type: a.type !== o.type ? a.type : b.type };
  const attrs = mergeAttrs(o, a, b);
  if (attrs) out.attrs = attrs;
  let content: KhNode[];
  if (isInlineHost(o, a, b)) {
    const [to, ta, tb] = [tokens(o), tokens(a), tokens(b)];
    const ks = (l: Token[]) => l.map((t) => t.key);
    const ko = ks(to);
    content = fromTokens(
      merge3(
        to,
        ta,
        tb,
        align(ko, ks(ta)),
        align(ko, ks(tb)),
        (x, y) => x.key === y.key,
        (x) => x,
      ),
    );
  } else {
    const [co, ca, cb] = [o.content ?? [], a.content ?? [], b.content ?? []];
    content = merge3(co, ca, cb, alignNodes(co, ca), alignNodes(co, cb), sameKhNode, mergeNode);
  }
  if (content.length) out.content = content;
  return out;
}
