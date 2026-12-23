'use client';
import * as React from 'react';
import { Clock, ShieldCheck } from 'lucide-react';
import {
  DEFAULT_SESSION_POLICY,
  SESSION_IDLE_DAYS,
  SESSION_MAX_AGE_DAYS,
  TWO_STEP_GRACE_DAYS,
  type SessionPolicy,
} from '@sampledge/contracts';
import { Button, Switch, useToast } from '@sampledge/ui';
import { useI18n } from '@sampledge/i18n/react';
import { ApiFailure, apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const days = (n: number) =>
  n === 365 ? '1 year' : n % 30 === 0 ? `${n / 30} months` : `${n} days`;
const selectClass =
  'h-10 w-full rounded-md border border-border bg-surface-sunken px-3 text-label text-text';

/**
 * Administration › Devices: how long people stay signed in. Stored in the database. Sessions
 * renew silently while used; access tokens still last minutes and refresh tokens rotate.
 */
export function SessionPolicyAdmin({ canEdit }: { canEdit: boolean }) {
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const { t, fmt } = useI18n();
  const [saved, setSaved] = React.useState<SessionPolicy | null>(null);
  const [draft, setDraft] = React.useState<SessionPolicy>(DEFAULT_SESSION_POLICY);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    void (async () => {
      try {
        const p = await apiRequest<SessionPolicy>('GET', '/v1/auth/session-policy', {
          token: await getAccessToken(),
        });
        setSaved(p);
        setDraft(p);
      } catch (e) {
        setError(e instanceof ApiFailure ? e.error.message : 'Could not load the policy.');
      }
    })();
  }, [getAccessToken]);

  const dirty =
    !!saved &&
    (saved.idleDays !== draft.idleDays ||
      saved.maxAgeDays !== draft.maxAgeDays ||
      !!saved.requireTwoStep !== !!draft.requireTwoStep);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const p = await apiRequest<SessionPolicy>('PUT', '/v1/auth/session-policy', {
        token: await getAccessToken(),
        body: draft,
      });
      setSaved(p);
      setDraft(p);
      toast({ title: 'Sign-in sessions updated', tone: 'success' });
    } catch (e) {
      setError(e instanceof ApiFailure ? e.error.message : 'Could not save the policy.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      className="rounded-xl border border-border bg-surface p-4"
      data-testid="session-policy"
      aria-labelledby="session-policy-title"
    >
      <div className="flex items-start gap-3">
        <Clock className="mt-0.5 size-4 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 id="session-policy-title" className="text-label text-text">
            Sign-in sessions
          </h2>
          <p className="mt-0.5 text-meta text-text-muted">
            People stay signed in on each device and their session renews quietly while they use
            SampConnect. They sign in again only after signing out, a password change, an admin
            signing the device out, or the limits below.
          </p>
        </div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-meta text-text-muted">
          Sign in again after not using SampConnect for
          <select
            aria-label="Sign in again after not using SampConnect for"
            className={selectClass}
            disabled={!canEdit || !saved}
            value={draft.idleDays}
            onChange={(e) => setDraft({ ...draft, idleDays: Number(e.target.value) })}
          >
            {SESSION_IDLE_DAYS.map((n) => (
              <option key={n} value={n}>
                {days(n)}
                {n === DEFAULT_SESSION_POLICY.idleDays ? ' (recommended)' : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-meta text-text-muted">
          Always sign in again after
          <select
            aria-label="Always sign in again after"
            className={selectClass}
            disabled={!canEdit || !saved}
            value={draft.maxAgeDays ?? ''}
            onChange={(e) =>
              setDraft({
                ...draft,
                maxAgeDays: e.target.value ? Number(e.target.value) : null,
              })
            }
          >
            <option value="">Never (recommended)</option>
            {SESSION_MAX_AGE_DAYS.map((n) => (
              <option key={n} value={n}>
                {days(n)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="mt-4 flex items-start gap-3 border-t border-border pt-4">
        <ShieldCheck className="mt-0.5 size-4 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-label text-text">{t('Require two-step verification')}</p>
          <p className="mt-0.5 text-meta text-text-muted">
            {t(
              'Everyone who signs in with a password needs an authenticator app. People get {days} days to set it up, then SampConnect opens only once they have. Single sign-on follows your provider’s own rules.',
              { days: TWO_STEP_GRACE_DAYS },
            )}
          </p>
          {saved?.requireTwoStep && saved.twoStepDueAt ? (
            <p className="mt-1 text-meta text-text" data-testid="two-step-rule-date">
              {t('Required from {date}.', { date: fmt.date(saved.twoStepDueAt) })}
            </p>
          ) : null}
        </div>
        <Switch
          label={t('Require two-step verification')}
          checked={!!draft.requireTwoStep}
          disabled={!canEdit || !saved}
          onChange={(requireTwoStep) => setDraft({ ...draft, requireTwoStep })}
        />
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-label font-normal text-danger">
          {error}
        </p>
      ) : null}
      {canEdit ? (
        <div className="mt-4 flex justify-end">
          <Button size="sm" disabled={!dirty} loading={busy} onClick={save}>
            Save
          </Button>
        </div>
      ) : null}
    </section>
  );
}
