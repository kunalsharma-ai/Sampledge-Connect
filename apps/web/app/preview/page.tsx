'use client';
import * as React from 'react';
import { Eye } from 'lucide-react';
import type { PreviewSession } from '@sampledge/contracts';
import { Button, StateView } from '@sampledge/ui';
import { BrandLoader } from '@/components/brand';
import { Account } from '@/components/workspace/account';
import { ApiFailure, apiRequest } from '@/lib/api';
import { PreviewAuthProvider } from '@/lib/auth';

/**
 * The console's read-only look at one person's app (docs/console-control.md → Preview). It opens
 * once, with the code the console put in the address, and shows the app under a bar that says so.
 */
export default function PreviewPage() {
  const [p, setP] = React.useState<PreviewSession | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const asked = React.useRef(false);
  React.useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    const code = window.location.hash.slice(1);
    window.history.replaceState(null, '', '/preview');
    if (!code) return setError('This preview has ended. Start it again in the console.');
    apiRequest<PreviewSession>('POST', '/v1/auth/preview', { body: { code } }).then(
      (s) => {
        // Starts on something a preview can show, not on their private messages.
        const first = ['member', 'guest'].includes(s.user.role) ? 'apps' : 'admin';
        window.history.replaceState(null, '', `/preview?s=${first}`);
        setP(s);
      },
      (e) => setError(e instanceof ApiFailure ? e.error.message : String(e)),
    );
  }, []);
  const end = React.useCallback(async () => {
    if (p)
      await apiRequest('POST', '/v1/auth/preview/end', { token: p.accessToken }).catch(
        () => undefined,
      );
    setP(null);
    setError('This preview has ended. You can close this window.');
  }, [p]);
  // It ends by itself after its time, and when it is stopped from elsewhere.
  React.useEffect(() => {
    if (!p) return;
    const left = Date.parse(p.preview.expiresAt) - Date.now();
    const t = setTimeout(() => void end(), Math.max(0, left));
    const check = setInterval(() => {
      apiRequest('GET', '/v1/me', { token: p.accessToken }).catch((e) =>
        e instanceof ApiFailure && e.status === 401 ? end() : undefined,
      );
    }, 15_000);
    return () => {
      clearTimeout(t);
      clearInterval(check);
    };
  }, [p, end]);

  if (error)
    return (
      <main className="grid min-h-dvh place-items-center p-6">
        <StateView state="empty" title="Preview" description={error} />
      </main>
    );
  if (!p) return <BrandLoader label="Opening the preview…" />;
  return (
    <PreviewAuthProvider preview={p} onEnd={end}>
      <div className="flex h-dvh flex-col" data-testid="preview">
        <PreviewBar p={p} onEnd={() => void end()} />
        <div className="relative min-h-0 flex-1 [--app-height:calc(100dvh-3rem)]">
          <Account slot="current" />
        </div>
      </div>
    </PreviewAuthProvider>
  );
}

function PreviewBar({ p, onEnd }: { p: PreviewSession; onEnd: () => void }) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.ceil((Date.parse(p.preview.expiresAt) - now) / 60_000));
  return (
    <div
      role="status"
      data-testid="preview-bar"
      className="flex h-12 shrink-0 items-center gap-3 bg-warning px-4 text-meta leading-tight text-black"
    >
      <Eye className="size-4" aria-hidden />
      <span className="min-w-0 flex-1">
        Preview: {p.preview.orgName} as {p.preview.userName} sees it. Read-only, private content is
        hidden, and this is recorded. {left} minute{left === 1 ? '' : 's'} left.
      </span>
      <Button size="sm" variant="secondary" onClick={onEnd} data-testid="end-preview">
        End preview
      </Button>
    </div>
  );
}
