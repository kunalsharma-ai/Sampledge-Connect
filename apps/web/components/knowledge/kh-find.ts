import { Extension, type Editor } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PmNode } from '@tiptap/pm/model';

/** Find and replace: highlights every match and steps through them. */
export interface KhFind {
  query: string;
  matchCase: boolean;
  wholeWord: boolean;
}
interface FindState extends KhFind {
  matches: { from: number; to: number }[];
  current: number;
  deco: DecorationSet;
}
const key = new PluginKey<FindState>('khFind');
const OFF: FindState = {
  query: '',
  matchCase: false,
  wholeWord: false,
  matches: [],
  current: 0,
  deco: DecorationSet.empty,
};
const WORD = /[\p{L}\p{N}_]/u;
const MAX_MATCHES = 10_000;

export function findMatches(doc: PmNode, f: KhFind): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  if (!f.query) return out;
  // Some letters change length in lower case (İ), which would shift every match after them.
  const fold = (s: string) =>
    f.matchCase
      ? s
      : [...s].map((c) => (c.toLowerCase().length === c.length ? c.toLowerCase() : c)).join('');
  const q = fold(f.query);
  doc.descendants((node, pos) => {
    if (out.length >= MAX_MATCHES) return false;
    if (!node.isTextblock) return true;
    // Anything that isn't text (a line break) counts as one character, as in the document.
    const text = fold(node.textBetween(0, node.content.size, undefined, '\n'));
    for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + Math.max(1, q.length))) {
      const before = text[i - 1];
      const after = text[i + q.length];
      if (f.wholeWord && ((before && WORD.test(before)) || (after && WORD.test(after)))) continue;
      out.push({ from: pos + 1 + i, to: pos + 1 + i + q.length });
      if (out.length >= MAX_MATCHES) break;
    }
    return false;
  });
  return out;
}

function build(doc: PmNode, f: KhFind, current: number): FindState {
  const matches = findMatches(doc, f);
  const at = matches.length ? Math.min(current, matches.length - 1) : 0;
  return {
    ...f,
    matches,
    current: at,
    deco: DecorationSet.create(
      doc,
      matches.map((m, i) =>
        Decoration.inline(m.from, m.to, { class: i === at ? 'kh-found kh-found-now' : 'kh-found' }),
      ),
    ),
  };
}

export const FindReplace = Extension.create({
  name: 'khFind',
  addProseMirrorPlugins() {
    return [
      new Plugin<FindState>({
        key,
        state: {
          init: () => OFF,
          apply(tr, old) {
            const set = tr.getMeta(key) as (Partial<KhFind> & { current?: number }) | undefined;
            if (!set && (!tr.docChanged || !old.query)) return old;
            const f = { ...old, ...set };
            return f.query ? build(tr.doc, f, set?.current ?? old.current) : { ...OFF };
          },
        },
        props: { decorations: (s) => key.getState(s)?.deco },
      }),
    ];
  },
});

export const findState = (s: EditorState) => key.getState(s) ?? OFF;

export function setFind(editor: Editor, f: Partial<KhFind>) {
  if (editor.isDestroyed) return;
  // Start from the caret, as people expect.
  const from = editor.state.selection.from;
  const next = { ...findState(editor.state), ...f };
  const i = findMatches(editor.state.doc, next).findIndex((m) => m.from >= from);
  editor.view.dispatch(editor.state.tr.setMeta(key, { ...f, current: Math.max(0, i) }));
  reveal(editor);
}
function reveal(editor: Editor) {
  requestAnimationFrame(() => {
    if (!editor.isDestroyed)
      editor.view.dom
        .querySelector('.kh-found-now')
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
}
export function stepFind(editor: Editor, by: 1 | -1) {
  const { matches, current } = findState(editor.state);
  if (!matches.length) return;
  editor.view.dispatch(
    editor.state.tr.setMeta(key, { current: (current + by + matches.length) % matches.length }),
  );
  reveal(editor);
}
/** Replaces the current match and goes to the next one. */
export function replaceOne(editor: Editor, text: string) {
  const { matches, current } = findState(editor.state);
  const m = matches[current];
  if (!m) return;
  const tr = editor.state.tr.insertText(text, m.from, m.to);
  tr.setSelection(TextSelection.near(tr.doc.resolve(m.from + text.length)));
  editor.view.dispatch(tr);
  const again = findState(editor.state).matches.findIndex((x) => x.from >= m.from + text.length);
  editor.view.dispatch(editor.state.tr.setMeta(key, { current: Math.max(0, again) }));
  reveal(editor);
}
/** Replaces every match as one step to undo. Answers how many. */
export function replaceAll(editor: Editor, text: string): number {
  const { matches } = findState(editor.state);
  if (!matches.length) return 0;
  const tr = editor.state.tr;
  for (const m of [...matches].reverse()) tr.insertText(text, m.from, m.to);
  editor.view.dispatch(tr);
  return matches.length;
}
/** Leaves the last match selected when the bar closes. */
export function closeFind(editor: Editor) {
  if (editor.isDestroyed) return;
  const { matches, current } = findState(editor.state);
  const tr = editor.state.tr.setMeta(key, { query: '' });
  const m = matches[current];
  if (m) tr.setSelection(TextSelection.create(tr.doc, m.from, m.to));
  editor.view.dispatch(tr);
  if (editor.isEditable) editor.view.focus();
}
