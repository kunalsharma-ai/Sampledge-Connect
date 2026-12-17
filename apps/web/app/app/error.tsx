'use client';
import * as React from 'react';
import { Button } from '@sampledge/ui';
import { isStaleBuildError, reloadForNewVersion, reportClientError } from '@/lib/client-errors';

/** Last line of defence for /app: a friendly page instead of a blank screen. */
export default function AppError({ error, reset }: { error: Error; reset: () => void }) {
  React.useEffect(() => {
    if (isStaleBuildError(error) && reloadForNewVersion()) return;
    reportClientError('render', error);
  }, [error]);
  return (
    <div
      role="alert"
      className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-bg p-6 text-center"
    >
      <p className="text-title font-semibold text-text">SampConnect hit a problem</p>
      <p className="max-w-sm text-label font-normal text-text-muted">
        Nothing you saved is lost, and messages you wrote are still queued. Try again, or reload the
        page.
      </p>
      <div className="flex gap-2">
        <Button onClick={reset}>Try again</Button>
        <Button variant="secondary" onClick={() => window.location.reload()}>
          Reload page
        </Button>
      </div>
    </div>
  );
}
