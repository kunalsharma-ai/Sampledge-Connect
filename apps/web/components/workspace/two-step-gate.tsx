'use client';
import * as React from 'react';
import { ShieldCheck, X } from 'lucide-react';
import type { MfaStatus } from '@sampledge/contracts';
import { Button, Dialog, DialogContent } from '@sampledge/ui';
import { useI18n } from '@sampledge/i18n/react';
import { TWO_STEP_REQUIRED_EVENT, apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { TwoStepCard } from './two-step-card';

/** Checked again this often, so the reminder turns into the set-up screen on the day. */
const EVERY_MS = 30 * 60_000;

/**
 * The workspace's two-step rule for someone who hasn't set it up (docs/sign-in.md → Two-step
 * rule): a reminder with the date, then, once it applies, the set-up itself. The server
 * enforces it; this only shows the way through.
 */
export function TwoStepGate() {
  const { tokenFor, personal, logout } = useAuth();
  const { t, fmt } = useI18n();
  const [status, setStatus] = React.useState<MfaStatus | null>(null);
  const [hidden, setHidden] = React.useState(false);
  const [settingUp, setSettingUp] = React.useState(false);

  React.useEffect(() => {
    if (personal) return;
    let alive = true;
    const check = async () => {
      try {
        const token = await tokenFor('current');
        if (!token) return;
        const s = await apiRequest<MfaStatus>('GET', '/v1/auth/mfa', { token });
        if (alive) setStatus(s);
      } catch {
        /* offline: asked again later */
      }
    };
    void check();
    const timer = setInterval(() => void check(), EVERY_MS);
    const on = () => void check();
    window.addEventListener(TWO_STEP_REQUIRED_EVENT, on);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener(TWO_STEP_REQUIRED_EVENT, on);
    };
  }, [personal, tokenFor]);

  if (!status?.required || !status.requiredFrom || (status.enabled && !settingUp)) return null;
  const due = Date.parse(status.requiredFrom) <= Date.now();

  if (!due && !settingUp)
    return hidden ? null : (
      <div
        role="status"
        data-testid="two-step-reminder"
        className="fixed inset-x-0 top-0 z-[70] flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-border bg-surface px-4 py-2 text-label font-normal text-text shadow-md"
      >
        <ShieldCheck className="size-4 text-accent" aria-hidden />
        {t('Your workspace requires two-step verification from {date}.', {
          date: fmt.date(status.requiredFrom),
        })}
        <Button size="sm" onClick={() => setSettingUp(true)}>
          {t('Set up now')}
        </Button>
        <button
          type="button"
          aria-label={t('Remind me later')}
          onClick={() => setHidden(true)}
          className="rounded-sm p-1 text-text-subtle hover:bg-surface-raised hover:text-text"
        >
          <X className="size-4" />
        </button>
      </div>
    );

  return (
    <Dialog open onOpenChange={(o) => !o && !due && setSettingUp(false)}>
      <DialogContent
        title={t('Set up two-step verification')}
        description={t(
          'Your workspace asks everyone to confirm sign-in with a code from an authenticator app. It takes about a minute.',
        )}
        // Nothing behind this opens until it is done, so there is nothing to close to.
        className={due ? '[&>button[aria-label=Close]]:hidden' : undefined}
        data-testid="two-step-gate"
        // Not on Sign out, the only button there until the card has loaded.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
      >
        <TwoStepCard onFinished={() => window.location.reload()} />
        {due ? (
          <div className="mt-4 flex justify-end">
            <Button size="sm" variant="ghost" onClick={() => void logout()}>
              {t('Sign out')}
            </Button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
