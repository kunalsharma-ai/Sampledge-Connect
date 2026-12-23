import { Extension, type Editor } from '@tiptap/core';
import { Plugin, PluginKey, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PmNode } from '@tiptap/pm/model';
import { khPersonColor, type KhCursorEvent, type KhDoc } from '@sampledge/contracts';

/**
 * Working together in the editor (docs/knowledge-hub.md → Working together): bringing in what
 * others saved without moving the caret or the undo history, and showing where they are.
 */

const REMOTE = 'khRemote';
export const isRemote = (tr: Transaction) => tr.getMeta(REMOTE) === true;

/** Replaces only what differs between two nodes' contents; `at` is where the content starts. */
function patch(tr: Transaction, now: PmNode, next: PmNode, at: number) {
  const start = now.content.findDiffStart(next.content);
  if (start === null) return;
  let { a, b } = now.content.findDiffEnd(next.content)!;
  const overlap = start - Math.min(a, b);
  if (overlap > 0) {
    a += overlap;
    b += overlap;
  }
  tr.replace(at + start, at + a, next.slice(start, b));
}

/** Shows `doc` in the editor, touching only the blocks that changed. */
export function applyRemote(editor: Editor, doc: KhDoc) {
  const { state, schema } = editor;
  try {
    const next = schema.nodeFromJSON(doc);
    next.check();
    const tr = state.tr;
    if (next.childCount === state.doc.childCount) {
      const blocks: { node: PmNode; pos: number; i: number }[] = [];
      state.doc.forEach((node, pos, i) => blocks.push({ node, pos, i }));
      for (const { node, pos, i } of blocks.reverse()) {
        const to = next.child(i);
        if (node.eq(to)) continue;
        if (node.sameMarkup(to) && !node.isLeaf) patch(tr, node, to, pos + 1);
        else tr.replaceWith(pos, pos + node.nodeSize, to);
      }
    } else patch(tr, state.doc, next, 0);
    if (!tr.docChanged) return;
    tr.setMeta('addToHistory', false).setMeta(REMOTE, true);
    editor.view.dispatch(tr);
    if (editor.state.doc.eq(next)) return;
  } catch {
    // A shape this editor would write differently: show it whole.
  }
  const { from } = editor.state.selection;
  const focused = editor.isFocused;
  editor.commands.setContent(doc, { emitUpdate: false });
  if (focused) editor.commands.focus(Math.min(from, editor.state.doc.content.size - 1));
}

type Cursors = Map<string, { from: number; to: number; name: string; color: string; at: number }>;
const cursorsKey = new PluginKey<Cursors>('khCursors');

/** Moves or removes someone's caret. */
export function showCursor(editor: Editor, e: KhCursorEvent) {
  if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(cursorsKey, e));
}
/** Forgets the carets of people who left. */
export function keepCursors(editor: Editor, keys: Set<string>) {
  const now = cursorsKey.getState(editor.state);
  for (const key of now?.keys() ?? [])
    if (!keys.has(key))
      showCursor(editor, { itemId: '', key, userId: '', name: '', anchor: null, head: null });
}

export const LiveCursors = Extension.create({
  name: 'khLiveCursors',
  addProseMirrorPlugins() {
    return [
      new Plugin<Cursors>({
        key: cursorsKey,
        state: {
          init: () => new Map(),
          apply(tr, old) {
            const e = tr.getMeta(cursorsKey) as KhCursorEvent | undefined;
            if (!e && !(tr.docChanged && old.size)) return old;
            const next: Cursors = new Map();
            for (const [k, c] of old)
              next.set(k, { ...c, from: tr.mapping.map(c.from), to: tr.mapping.map(c.to) });
            if (e) {
              if (e.anchor === null || e.head === null) next.delete(e.key);
              else {
                const max = tr.doc.content.size;
                next.set(e.key, {
                  from: Math.max(0, Math.min(e.anchor, max)),
                  to: Math.max(0, Math.min(e.head, max)),
                  name: e.name,
                  color: khPersonColor(e.userId),
                  at: Date.now(),
                });
              }
            }
            return next;
          },
        },
        props: {
          decorations(state) {
            const all = cursorsKey.getState(state);
            if (!all?.size) return null;
            const out: Decoration[] = [];
            for (const [key, c] of all) {
              const [lo, hi] = c.from < c.to ? [c.from, c.to] : [c.to, c.from];
              if (lo !== hi)
                out.push(
                  Decoration.inline(lo, hi, { style: `background:${c.color}33`, class: 'kh-sel' }),
                );
              out.push(
                Decoration.widget(
                  c.to,
                  () => {
                    const caret = document.createElement('span');
                    caret.className = 'kh-caret';
                    caret.style.setProperty('--kh-person', c.color);
                    const tag = document.createElement('span');
                    tag.textContent = c.name;
                    caret.append(tag);
                    return caret;
                  },
                  { key: `${key}-${c.at}`, side: 10, ignoreSelection: true },
                ),
              );
            }
            return DecorationSet.create(state.doc, out);
          },
        },
      }),
    ];
  },
});
