'use client';
import * as React from 'react';
import { CircleCheck, CircleX, Clock, Copy } from 'lucide-react';
import type { AppTestResult } from '@sampledge/contracts';
import { Button, useToast } from '@sampledge/ui';

/** A value to paste somewhere else, with a Copy button. */
export function CopyRow({ label, value }: { label: string; value: string }) {
  const { toast } = useToast();
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="w-28 shrink-0 text-meta text-text-subtle">{label}</span>
      <code className="min-w-0 flex-1 truncate rounded-md bg-surface-raised px-2 py-1 text-meta text-text">
        {value}
      </code>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Copy ${label}`}
        onClick={() => {
          void navigator.clipboard.writeText(value).then(
            () => toast({ title: `${label} copied`, tone: 'success' }),
            () => toast({ title: 'Couldn’t copy. Select it and copy by hand.', tone: 'danger' }),
          );
        }}
      >
        <Copy />
      </Button>
    </div>
  );
}

/** Each check of Test connection, with what to do about the ones that failed. */
export function TestResults({ result }: { result: AppTestResult }) {
  return (
    <ul className="grid gap-1.5 rounded-xl bg-surface-raised p-3" aria-label="Test results">
      {result.checks.map((c) => {
        // Only the last step is left: that's waiting, not a failure.
        const waiting = !c.ok && c.label.startsWith('First s');
        const Icon = c.ok ? CircleCheck : waiting ? Clock : CircleX;
        return (
          <li key={c.label} className="flex items-start gap-2 text-meta">
            <Icon
              className={`mt-0.5 size-4 shrink-0 ${c.ok ? 'text-success' : waiting ? 'text-warning' : 'text-danger'}`}
              aria-hidden
            />
            <span className="min-w-0 break-words">
              <span className="text-text">{c.label}:</span>{' '}
              <span className="text-text-muted">{c.detail}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
