'use client';
import * as React from 'react';
import { Button } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import {
  isStaleBuildError,
  reloadForNewVersion,
  reportClientError,
  setClientErrorToken,
} from '@/lib/client-errors';

/**
 * Keeps one broken screen from blanking the whole app: the section shows a short message with
 * Try again, and everything around it (menu, calls, chats) keeps working. The error is reported
 * to monitoring. After an update the old screen files are gone; then the page reloads once to
 * get the new version instead of showing an error.
 */
export class SectionErrorBoundary extends React.Component<
  { children: React.ReactNode; label?: string; resetKey?: unknown },
  { error: Error | null }
> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidCatch(error: Error) {
    if (isStaleBuildError(error) && reloadForNewVersion()) return;
    reportClientError('render', error);
  }

  override componentDidUpdate(prev: { resetKey?: unknown }) {
    // Opening another section clears the error.
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div
        role="alert"
        className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center"
      >
        <p className="text-title font-semibold text-text">
          {this.props.label ?? 'This screen'} couldn’t open
        </p>
        <p className="max-w-sm text-label font-normal text-text-muted">
          Something went wrong while showing it. Nothing you saved is lost. Try again, or reload the
          page if it keeps happening.
        </p>
        <div className="flex gap-2">
          <Button onClick={() => this.setState({ error: null })}>Try again</Button>
          <Button variant="secondary" onClick={() => window.location.reload()}>
            Reload page
          </Button>
        </div>
      </div>
    );
  }
}

/** Sends uncaught script errors and promise rejections to monitoring while signed in. */
export function ClientErrorReporter() {
  const { status, getAccessToken } = useAuth();
  React.useEffect(() => {
    setClientErrorToken(status === 'signed-in' ? getAccessToken : null);
    return () => setClientErrorToken(null);
  }, [status, getAccessToken]);
  React.useEffect(() => {
    const onError = (e: ErrorEvent) => reportClientError('script', e.error ?? e.message);
    const onRejection = (e: PromiseRejectionEvent) => {
      if (isStaleBuildError(e.reason)) return void reloadForNewVersion();
      reportClientError('promise', e.reason);
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);
  return null;
}
