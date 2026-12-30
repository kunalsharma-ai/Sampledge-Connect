'use client';
import * as React from 'react';
import { Button, Dialog, DialogContent } from '@sampledge/ui';

/**
 * A small confirmation pop-up (Restart a game, Redeem a reward…). `onConfirm` may be async:
 * the button shows it is working and the dialog stays open until it settles.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirm,
  cancel = 'Cancel',
  tone = 'primary',
  children,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  description?: string;
  confirm: string;
  cancel?: string;
  tone?: 'primary' | 'danger';
  children?: React.ReactNode;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent title={title} description={description} className="max-w-md">
        {children}
        <div className="mt-5 flex flex-wrap justify-end gap-2" data-testid="confirm-dialog">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {cancel}
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Working…' : confirm}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
