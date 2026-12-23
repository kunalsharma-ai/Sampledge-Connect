'use client';
import * as React from 'react';
import {
  KH_COLORS,
  KH_NOTEBOOK_ICONS,
  KH_NOTEBOOK_SUGGESTIONS,
  type KhItemSummary,
  type KhTree,
} from '@sampledge/contracts';
import { StickyNote } from 'lucide-react';
import { Button, Dialog, DialogContent, Input, cn, useToast } from '@sampledge/ui';
import { useKh, useKhApi } from '@/lib/knowledge';
import { TREE, byOrder } from './kh-items';

/** Create or change a notebook: name, icon and colour (with the suggested starters). */
export function NotebookDialog({
  open,
  onOpenChange,
  initial,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial: KhItemSummary | null;
  onSave: (v: { title: string; icon: string; color: string }) => void;
}) {
  const [title, setTitle] = React.useState('');
  const [icon, setIcon] = React.useState<string>(KH_NOTEBOOK_ICONS[0]);
  const [color, setColor] = React.useState<string>(KH_COLORS[0]);
  React.useEffect(() => {
    if (!open) return;
    setTitle(initial?.title ?? '');
    setIcon(initial?.icon ?? KH_NOTEBOOK_ICONS[0]);
    setColor(initial?.color ?? KH_COLORS[0]);
  }, [open, initial]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={initial ? 'Notebook settings' : 'New notebook'}
        description={
          initial
            ? 'Rename it, or change its icon and colour.'
            : 'One notebook per subject, client or project.'
        }
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSave({ title: title.trim() || 'Untitled notebook', icon, color });
            onOpenChange(false);
          }}
        >
          <div
            className="kh-spine flex items-center gap-3 rounded-xl border border-border bg-surface-raised py-3 pe-3 ps-6"
            style={{ ['--kh-color' as string]: color }}
          >
            <span className="text-[28px] leading-none" aria-hidden>
              {icon}
            </span>
            <Input
              autoFocus
              aria-label="Notebook name"
              placeholder="Notebook name"
              value={title}
              maxLength={200}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          {!initial ? (
            <div>
              <p className="mb-1.5 text-meta font-semibold text-text-muted">Suggestions</p>
              <div className="flex flex-wrap gap-1.5">
                {KH_NOTEBOOK_SUGGESTIONS.map((s) => (
                  <button
                    key={s.title}
                    type="button"
                    onClick={() => {
                      setTitle(s.title);
                      setIcon(s.icon);
                      setColor(s.color);
                    }}
                    className="rounded-full border border-border bg-surface px-2.5 py-1 text-meta text-text hover:border-accent"
                  >
                    {s.icon} {s.title}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <div>
            <p className="mb-1.5 text-meta font-semibold text-text-muted">Icon</p>
            <div className="flex flex-wrap gap-1">
              {KH_NOTEBOOK_ICONS.map((i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`Icon ${i}`}
                  aria-pressed={icon === i}
                  onClick={() => setIcon(i)}
                  className={cn(
                    'grid size-9 place-items-center rounded-lg text-[20px] hover:bg-surface-raised',
                    icon === i && 'bg-accent/15 ring-2 ring-accent',
                  )}
                >
                  {i}
                </button>
              ))}
            </div>
          </div>
          <ColorRow value={color} onChange={setColor} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" data-testid="kh-notebook-save">
              {initial ? 'Save' : 'Create notebook'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ColorRow({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (c: string) => void;
}) {
  return (
    <div>
      <p className="mb-1.5 text-meta font-semibold text-text-muted">Colour</p>
      <div className="flex flex-wrap gap-2">
        {KH_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`Colour ${c}`}
            aria-pressed={value === c}
            onClick={() => onChange(c)}
            className={cn(
              'size-7 rounded-full shadow-sm',
              value === c && 'ring-2 ring-accent ring-offset-2 ring-offset-surface',
            )}
            style={{ background: c }}
          />
        ))}
      </div>
    </div>
  );
}

/** Name (and colour) for a section. */
export function NameDialog({
  open,
  onOpenChange,
  title,
  label,
  initial,
  initialColor,
  withColor,
  submit,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  label: string;
  initial: string;
  initialColor?: string | null;
  withColor?: boolean;
  submit: string;
  onSave: (name: string, color: string | null) => void;
}) {
  const [name, setName] = React.useState(initial);
  const [color, setColor] = React.useState<string | null>(initialColor ?? null);
  React.useEffect(() => {
    if (open) {
      setName(initial);
      setColor(initialColor ?? KH_COLORS[Math.floor(Math.random() * KH_COLORS.length)]!);
    }
  }, [open, initial, initialColor]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSave(name.trim(), withColor ? color : null);
            onOpenChange(false);
          }}
        >
          <Input
            autoFocus
            aria-label={label}
            placeholder={label}
            value={name}
            maxLength={200}
            onChange={(e) => setName(e.target.value)}
          />
          {withColor ? <ColorRow value={color} onChange={setColor} /> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">{submit}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Puts a note into a notebook, moves a page to another section, or takes it out as a note. */
export function MoveDialog({
  open,
  onOpenChange,
  item,
  before,
  onMoved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  item: Pick<KhItemSummary, 'itemId' | 'kind' | 'title' | 'sectionId'>;
  /** The latest text goes to the server first. */
  before?: () => Promise<void>;
  onMoved?: (it: Pick<KhItemSummary, 'itemId' | 'kind' | 'notebookId' | 'sectionId'>) => void;
}) {
  const api = useKhApi();
  const { data: tree } = useKh<KhTree>(open ? TREE : null, { quiet: true });
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const mine = (tree?.notebooks ?? []).filter((n) => (n.role ?? 'owner') === 'owner').sort(byOrder);
  const move = async (to: { notebookId: string | null; sectionId?: string | null }) => {
    setBusy(true);
    try {
      await before?.();
      const moved = await api.moveNow(item.itemId, { ...to, parentId: null, order: Date.now() });
      onOpenChange(false);
      toast({ title: 'Moved', tone: 'success' });
      onMoved?.(moved);
    } catch (e) {
      toast({ title: 'Couldn’t move it', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const row =
    'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-start text-label text-text hover:bg-surface-raised disabled:opacity-45';
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={`Move “${item.title || 'Untitled'}”`}
        description="Choose a notebook, or a section in it."
      >
        <ul className="max-h-[50vh] space-y-1 overflow-y-auto" data-testid="kh-move">
          {item.kind === 'page' ? (
            <li>
              <button
                type="button"
                disabled={busy}
                className={row}
                onClick={() => void move({ notebookId: null, sectionId: null })}
              >
                <StickyNote className="size-5 text-accent" /> My Notes (out of its notebook)
              </button>
            </li>
          ) : null}
          {mine.map((n) => (
            <li key={n.itemId}>
              <button
                type="button"
                disabled={busy}
                className={cn(row, 'font-semibold')}
                onClick={() => void move({ notebookId: n.itemId })}
              >
                <span className="text-[20px] leading-none" aria-hidden>
                  {n.icon ?? '📓'}
                </span>
                {n.title}
              </button>
              <ul className="ms-8">
                {(tree?.sections ?? [])
                  .filter((s) => s.notebookId === n.itemId)
                  .sort(byOrder)
                  .map((s) => (
                    <li key={s.itemId}>
                      <button
                        type="button"
                        disabled={busy || s.itemId === item.sectionId}
                        className={row}
                        onClick={() => void move({ notebookId: n.itemId, sectionId: s.itemId })}
                      >
                        <span
                          className="h-4 w-1.5 rounded-full"
                          style={{ background: s.color ?? 'var(--sc-color-accent)' }}
                          aria-hidden
                        />
                        {s.title}
                        {s.itemId === item.sectionId ? (
                          <span className="ms-auto text-meta text-text-muted">It is here</span>
                        ) : null}
                      </button>
                    </li>
                  ))}
              </ul>
            </li>
          ))}
          {tree && !mine.length ? (
            <li className="p-3 text-label text-text-muted">
              You have no notebooks yet. Make one under My Notebooks first.
            </li>
          ) : null}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
