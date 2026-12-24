'use client';
import * as React from 'react';
import { Button, Dialog, DialogContent, Field, Input, Textarea } from '@sampledge/ui';
import { errorText } from './api';

/**
 * Every sensitive console action asks here first: what it does, why (kept in the audit log) and,
 * for the ones that are hard to take back, the organization's address typed again.
 */
export function ConfirmDialog({
  title,
  what,
  action,
  danger = true,
  needsReason = true,
  typed,
  children,
  onClose,
  onConfirm,
  ready = true,
}: {
  title: string;
  what: string;
  /** The button's words. */
  action: string;
  danger?: boolean;
  needsReason?: boolean;
  /** Must be typed exactly before the button works. */
  typed?: string;
  /** More choices between the explanation and the reason. */
  children?: React.ReactNode;
  onClose: () => void;
  onConfirm: (reason: string, typed: string) => Promise<unknown>;
  ready?: boolean;
}) {
  const [reason, setReason] = React.useState('');
  const [text, setText] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const ok =
    ready &&
    (!needsReason || reason.trim().length >= 3) &&
    (!typed || text.trim().toLowerCase() === typed.toLowerCase());
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent title={title} description={what}>
        <form
          className="flex flex-col gap-4"
          data-testid="confirm-action"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              await onConfirm(reason.trim(), text.trim());
              onClose();
            } catch (err) {
              setError(errorText(err));
              setBusy(false);
            }
          }}
        >
          {children}
          <Field
            label={needsReason ? 'Reason' : 'Reason (optional)'}
            htmlFor="cd-reason"
            hint="Kept with your name and the time in the audit log."
          >
            <Textarea
              id="cd-reason"
              rows={2}
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          {typed ? (
            <Field label={`Type ${typed} to confirm`} htmlFor="cd-typed">
              <Input
                id="cd-typed"
                autoComplete="off"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </Field>
          ) : null}
          {error ? (
            <p role="alert" className="text-meta text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={danger ? 'danger' : 'primary'}
              loading={busy}
              disabled={!ok}
              data-testid="confirm-button"
            >
              {action}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
