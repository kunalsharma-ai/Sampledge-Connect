'use client';
import type { ShortcutActionId } from '@sampledge/contracts';
import { ShortcutKeys } from '../shortcuts/keys';
import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import {
  CornerDownLeft,
  Hash,
  MessageSquarePlus,
  Palette,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import type { Conversation } from '@sampledge/contracts';
import { Kbd, cn, useZoneSurface } from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { conversationTitle } from './helpers';

export interface PaletteAction {
  id: string;
  label: string;
  hint?: string;
  icon: typeof Hash;
  run: () => void;
  /** The keyboard shortcut that does the same, shown at the end of the row. */
  shortcut?: ShortcutActionId;
}

/** Cmd/Ctrl+K palette: jump to any conversation or run a workspace action. Works offline. */
export function CommandPalette({
  open,
  onOpenChange,
  conversations,
  me,
  directory,
  onSelect,
  onSearchAll,
  actions,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  conversations: Conversation[];
  me: string;
  directory: Map<string, DirectoryEntry>;
  onSelect: (id: string) => void;
  /** Opens Find with what was typed. */
  onSearchAll?: (q: string) => void;
  actions: PaletteAction[];
}) {
  const zone = useZoneSurface();
  const [q, setQ] = React.useState('');
  const [index, setIndex] = React.useState(0);
  React.useEffect(() => {
    if (open) {
      setQ('');
      setIndex(0);
    }
  }, [open]);

  const needle = q.trim().toLowerCase();
  const items: PaletteAction[] = [
    ...conversations
      // A game room's chat lives inside the game, never in the inbox (docs/games-hub.md).
      .filter((c) => !c.gameRoomId)
      .map((c) => ({ c, title: conversationTitle(c, me, directory) }))
      .filter(({ title }) => !needle || title.toLowerCase().includes(needle))
      .slice(0, 8)
      .map(({ c, title }) => ({
        id: c.conversationId,
        label: title,
        hint:
          c.kind === 'dm' || c.kind === 'personal'
            ? undefined
            : c.kind === 'group'
              ? 'Group'
              : 'Channel',
        icon: c.kind === 'dm' || c.kind === 'group' ? Users : Hash,
        run: () => onSelect(c.conversationId),
      })),
    ...actions.filter((a) => !needle || a.label.toLowerCase().includes(needle)),
  ];
  // Always offer a full search once something is typed: first when nothing else matches.
  if (needle && onSearchAll) {
    const all: PaletteAction = {
      id: 's:all',
      label: `Search everything for “${q.trim()}”`,
      hint: 'Messages, files, people…',
      icon: Search,
      run: () => onSearchAll(q.trim()),
    };
    if (items.length) items.push(all);
    else items.unshift(all);
  }
  const safeIndex = Math.min(index, Math.max(items.length - 1, 0));

  const choose = (a: PaletteAction | undefined) => {
    if (!a) return;
    onOpenChange(false);
    a.run();
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[50] bg-black/40 backdrop-blur-sm" />
        <DialogPrimitive.Content
          {...zone}
          aria-label="Command palette"
          className="fixed left-1/2 top-[14vh] z-[60] w-[min(600px,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-surface shadow-lg data-[state=open]:animate-[sc-dialog-in_var(--sc-duration-slow)_var(--sc-ease-emphasized)]"
        >
          <DialogPrimitive.Title className="sr-only">Command palette</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">
            Search conversations and actions
          </DialogPrimitive.Description>
          <div className="flex items-center gap-3 border-b border-border px-4">
            <Search className="size-4 text-text-subtle" />
            <input
              autoFocus
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setIndex(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setIndex((i) => Math.min(i + 1, items.length - 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setIndex((i) => Math.max(i - 1, 0));
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  choose(items[safeIndex]);
                }
              }}
              placeholder="Jump to a conversation, run a command, or search everything"
              aria-label="Search"
              role="combobox"
              aria-expanded="true"
              aria-controls="palette-list"
              className="h-14 flex-1 bg-transparent text-body text-text outline-none placeholder:text-text-subtle"
            />
            <DialogPrimitive.Close
              aria-label="Close search (Esc)"
              title="Close (Esc)"
              className="-mr-1 inline-flex min-h-7 min-w-7 shrink-0 cursor-pointer items-center justify-center rounded-md p-1 text-text-muted transition-colors hover:bg-surface-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Kbd aria-hidden className="pointer-events-none">
                Esc
              </Kbd>
            </DialogPrimitive.Close>
          </div>
          <ul id="palette-list" role="listbox" className="max-h-[360px] overflow-y-auto p-2">
            {items.length === 0 ? (
              <li className="px-3 py-8 text-center text-label font-normal text-text-subtle">
                Type to search conversations, commands and everything else.
              </li>
            ) : null}
            {items.map((a, i) => (
              <li key={a.id} role="option" aria-selected={i === safeIndex}>
                <button
                  onMouseEnter={() => setIndex(i)}
                  onClick={() => choose(a)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left',
                    i === safeIndex ? 'bg-accent-soft text-text' : 'text-text-muted',
                  )}
                >
                  <a.icon className={cn('size-4', i === safeIndex && 'text-accent')} />
                  <span className="flex-1 truncate text-label">{a.label}</span>
                  {a.hint ? <span className="text-meta text-text-subtle">{a.hint}</span> : null}
                  {a.shortcut ? <ShortcutKeys id={a.shortcut} /> : null}
                  {i === safeIndex ? (
                    <CornerDownLeft className="size-3.5 text-text-subtle" />
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export const PALETTE_ICONS = { MessageSquarePlus, Palette, RefreshCw };
