'use client';
import * as React from 'react';
import {
  ACCOUNT_STATUS_INFO,
  type AccountStatus,
  type AccountStatusCard,
  type AccountStatusTone,
} from '@sampledge/contracts';
import { cn } from '../cn.js';

/**
 * Accounts restricted by SampConnect (docs/safety.md → Suspended by SampConnect). The app provides
 * what the server lets this person see; every <Avatar userId=…> then wears the badge by itself,
 * and <AccountStatusTag> puts the words beside a name. Never used for a personal block.
 */
export interface AccountStatusSource {
  get(userId: string): AccountStatusCard | undefined;
  subscribe(fn: () => void): () => void;
  /** Ask about someone outside your chats and connections (an open profile). */
  want?(userId: string): void;
}
const Ctx = React.createContext<AccountStatusSource | null>(null);
export const AccountStatusProvider = Ctx.Provider;
const noop = () => () => {};

export function useAccountStatus(
  userId: string | null | undefined,
  ask = false,
): AccountStatusCard | undefined {
  const src = React.useContext(Ctx);
  React.useEffect(() => {
    if (ask && userId) src?.want?.(userId);
  }, [src, userId, ask]);
  return React.useSyncExternalStore(
    src?.subscribe ?? noop,
    () => (userId ? src?.get(userId) : undefined),
    () => undefined,
  );
}

const FILL: Record<AccountStatusTone, string> = {
  danger: '#c81e3a',
  warning: '#b45309',
  info: '#1d4ed8',
  success: '#15803d',
};
const TAG: Record<AccountStatusTone, string> = {
  danger: 'bg-danger/15 text-danger',
  warning: 'bg-warning/15 text-warning',
  info: 'bg-info/15 text-info',
  success: 'bg-success/15 text-success',
};

/** A shield with a different sign for each status, so it never depends on the colour alone. */
export function AccountStatusIcon({
  status,
  className,
  ...rest
}: { status: AccountStatus } & React.SVGProps<SVGSVGElement>) {
  const line = {
    fill: 'none',
    stroke: '#fff',
    strokeWidth: 2.2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn('shrink-0', className)} {...rest}>
      <path
        d="M12 1.6 21 5v6.4c0 5.4-3.7 9.6-9 11.2-5.3-1.6-9-5.8-9-11.2V5z"
        fill={FILL[ACCOUNT_STATUS_INFO[status].tone]}
      />
      {status === 'review' ? (
        <path d="M10.9 7.6a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6zm2.5 5.8 2.7 2.7" {...line} />
      ) : status === 'restricted' ? (
        <path d="M12 7.2v4.9l3 1.9" {...line} />
      ) : status === 'suspended' ? (
        <path d="M9.7 8v8M14.3 8v8" {...line} />
      ) : status === 'disabled' ? (
        <path d="m9 9 6 6m0-6-6 6" {...line} />
      ) : (
        <path d="m8.3 12.2 2.6 2.6 4.9-5.2" {...line} />
      )}
    </svg>
  );
}

/** The words beside a name in a list. "Restriction lifted" only shows in the chat and profile. */
export function AccountStatusTag({
  userId,
  label = (s) => ACCOUNT_STATUS_INFO[s].short,
  className,
}: {
  userId: string | null | undefined;
  /** For another language. */
  label?: (s: AccountStatus) => string;
  className?: string;
}) {
  const s = useAccountStatus(userId);
  if (!s || s.status === 'lifted') return null;
  const info = ACCOUNT_STATUS_INFO[s.status];
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full py-0.5 pl-1 pr-2 text-[11px] font-semibold leading-none',
        TAG[info.tone],
        className,
      )}
      title={info.label}
      data-testid="account-status-tag"
      data-status={s.status}
    >
      <AccountStatusIcon status={s.status} className="size-3.5" />
      {label(s.status)}
    </span>
  );
}
