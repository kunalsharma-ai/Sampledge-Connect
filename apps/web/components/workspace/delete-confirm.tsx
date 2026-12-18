'use client';
import * as React from 'react';
import { DELETE_ACTION_WORDS, deleteConfirmTitle, type DeleteAction } from '@sampledge/contracts';
import { Button, Dialog, DialogContent } from '@sampledge/ui';

/**
 * The one confirmation every delete uses (docs/delete-controls.md): it names how many items and
 * what kind ("Delete 3 calls?"), says what the action means (Archive, Remove, Delete or
 * Permanently delete), and lists anything else worth knowing before it happens.
 */
export function DeleteConfirm({
  open,
  action = 'delete',
  count,
  singular,
  plural,
  details = [],
  confirmLabel,
  title,
  busy,
  onCancel,
  onConfirm,
  testId = 'delete-confirm',
}: {
  open: boolean;
  action?: DeleteAction;
  count: number;
  singular: string;
  plural?: string;
  /** Extra lines (what stays, who else is affected, legal holds). */
  details?: React.ReactNode[];
  confirmLabel?: string;
  /** Overrides the counted title ("Clear your whole call log?"). */
  title?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  testId?: string;
}) {
  const words = DELETE_ACTION_WORDS[action];
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onCancel()}>
      <DialogContent
        title={title ?? deleteConfirmTitle(action, count, singular, plural)}
        description={words.help}
        className="w-[min(460px,calc(100vw-2rem))]"
      >
        <div data-testid={testId} className="flex flex-col gap-4">
          {details.length ? (
            <ul className="flex list-disc flex-col gap-1 ps-5 text-label text-text-muted">
              {details.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={onCancel} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant={action === 'archive' ? 'primary' : 'danger'}
              loading={busy}
              onClick={onConfirm}
              data-testid={`${testId}-ok`}
            >
              {confirmLabel ??
                `${words.label} ${count === 1 ? singular : (plural ?? `${singular}s`)}`}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Select mode state shared by lists with multi-select delete. */
export function useSelection<T extends string>() {
  const [on, setOn] = React.useState(false);
  const [ids, setIds] = React.useState<Set<T>>(new Set());
  return {
    on,
    ids,
    count: ids.size,
    start: () => setOn(true),
    stop: () => {
      setOn(false);
      setIds(new Set());
    },
    has: (id: T) => ids.has(id),
    toggle: (id: T) =>
      setIds((s) => {
        const n = new Set(s);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        return n;
      }),
    setAll: (all: T[]) => setIds((s) => (s.size === all.length ? new Set() : new Set(all))),
    clear: () => setIds(new Set()),
  };
}
