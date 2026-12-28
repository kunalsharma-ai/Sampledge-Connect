'use client';
import * as React from 'react';
import { ACCOUNT_STATUS_INFO, SAFETY_CATEGORY_INFO } from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { AccountStatusIcon, AccountStatusTag, cn, useAccountStatus } from '@sampledge/ui';

/** "Suspended by SampConnect" on a profile and in a chat (docs/safety.md). */

const BOX = {
  danger: 'border-danger/40 bg-danger/10',
  warning: 'border-warning/40 bg-warning/10',
  info: 'border-info/40 bg-info/10',
  success: 'border-success/40 bg-success/10',
} as const;
const INK = {
  danger: 'text-danger',
  warning: 'text-warning',
  info: 'text-info',
  success: 'text-success',
} as const;
const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

export function StatusTag({ userId }: { userId: string | null | undefined }) {
  const t = useT();
  return <AccountStatusTag userId={userId} label={(s) => t(ACCOUNT_STATUS_INFO[s].short)} />;
}

/** The status card on a profile. */
export function AccountStatusCard({ userId, className }: { userId: string; className?: string }) {
  const t = useT();
  const s = useAccountStatus(userId, true);
  if (!s) return null;
  const info = ACCOUNT_STATUS_INFO[s.status];
  const over = s.status === 'lifted';
  const facts: [string, string][] = [
    [t('Status'), t(info.label)],
    [over ? t('Restored on') : t('Since'), day(s.since)],
    ...(over
      ? []
      : ([
          [t('Until'), s.until ? day(s.until) : t('Until further notice')],
          ...(s.reason ? [[t('General reason'), t(SAFETY_CATEGORY_INFO[s.reason].label)]] : []),
        ] as [string, string][])),
    [t('Account'), t(info.can)],
  ];
  return (
    <section
      className={cn('rounded-2xl border p-4 text-left', BOX[info.tone], className)}
      aria-label={t(info.title)}
      data-testid="account-status-card"
      data-status={s.status}
    >
      <div className="flex items-start gap-3">
        <AccountStatusIcon status={s.status} className="size-10" />
        <div className="min-w-0">
          <h3 className={cn('text-label font-bold uppercase tracking-wide', INK[info.tone])}>
            {t(info.title)}
          </h3>
          <p className="mt-1 text-meta text-text">{t(info.text)}</p>
        </div>
      </div>
      <dl className="mt-3 grid gap-x-4 gap-y-2 border-t border-border/70 pt-3 text-meta sm:grid-cols-2">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt className="text-text-muted">{k}</dt>
            <dd className="font-medium text-text">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Above the messages of a direct chat. */
export function AccountStatusBar({ userId }: { userId: string }) {
  const t = useT();
  const s = useAccountStatus(userId);
  if (!s) return null;
  const info = ACCOUNT_STATUS_INFO[s.status];
  const waits = s.status === 'suspended' || s.status === 'review';
  return (
    <div
      role="status"
      className={cn('flex items-start gap-3 border-b px-4 py-2.5 sm:px-6', BOX[info.tone])}
      data-testid="account-status-bar"
      data-status={s.status}
    >
      <AccountStatusIcon status={s.status} className="mt-0.5 size-6" />
      <p className="min-w-0 text-meta text-text">
        <b className={cn('block uppercase tracking-wide', INK[info.tone])}>{t(info.title)}</b>
        {t(info.text)} {waits ? t('What you write now waits until the account works again.') : null}
      </p>
    </div>
  );
}
