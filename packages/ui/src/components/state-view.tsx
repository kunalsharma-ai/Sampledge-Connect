import * as React from 'react';
import { CircleAlert, CloudOff, Inbox, LoaderCircle, ShieldAlert, CircleCheck } from 'lucide-react';
import { cn } from '../cn.js';
import { AnimatedLogo } from './logo.js';

export type ViewState = 'loading' | 'empty' | 'error' | 'success' | 'permission-denied' | 'offline';

const DEFAULTS: Record<
  ViewState,
  { icon: React.ComponentType<{ className?: string }>; title: string; tone: string }
> = {
  loading: { icon: LoaderCircle, title: 'Loading', tone: 'text-text-subtle' },
  empty: { icon: Inbox, title: 'Nothing here yet', tone: 'text-text-subtle' },
  error: { icon: CircleAlert, title: 'Something went wrong', tone: 'text-danger' },
  success: { icon: CircleCheck, title: 'Done', tone: 'text-success' },
  'permission-denied': { icon: ShieldAlert, title: "You don't have access", tone: 'text-warning' },
  offline: { icon: CloudOff, title: "You're offline", tone: 'text-warning' },
};

/** The icon of the section an empty screen stands in, drawn in its scene. */
export const EmptyIconContext = React.createContext<React.ComponentType<{
  className?: string;
}> | null>(null);

/**
 * An empty screen's small scene: a message with the section's icon (or the logo), an answer being
 * typed, and a heart. Its motion is in apps/web/app/globals.css (.sc-empty).
 */
function EmptyScene() {
  const Icon = React.useContext(EmptyIconContext);
  return (
    <span aria-hidden className="sc-sign sc-empty">
      <span className="sc-empty-one" data-logo={Icon ? undefined : ''}>
        {Icon ? <Icon className="size-8" /> : <AnimatedLogo mode="intro" className="size-11" />}
        <svg viewBox="0 0 24 24" className="sc-empty-heart">
          <path
            d="M12 20.5 4.2 13A5.2 5.2 0 0 1 12 6.3 5.2 5.2 0 0 1 19.8 13Z"
            fill="currentColor"
          />
        </svg>
      </span>
      <span className="sc-empty-two">
        <i />
        <i />
        <i />
      </span>
    </span>
  );
}

/** The states that show the logo, and how it moves there. */
const LOGO_MODE: Partial<Record<ViewState, 'loading' | 'intro' | 'celebrate'>> = {
  loading: 'loading',
  success: 'celebrate',
};

/**
 * Standard screen state. Every screen renders one of these for its
 * loading, empty, error, success, permission-denied and offline cases. Waiting and done show the
 * animated logo, an empty screen its scene; problems keep their own sign. An organization with its own brand gets icons.
 */
export function StateView({
  state,
  title,
  description,
  action,
  className,
}: {
  state: ViewState;
  title?: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  const d = DEFAULTS[state];
  const Icon = d.icon;
  const logo = LOGO_MODE[state];
  return (
    <div
      role={state === 'error' ? 'alert' : 'status'}
      data-state={state}
      className={cn(
        'flex flex-col items-center justify-center gap-3 px-6 py-12 text-center',
        state === 'loading' ? 'sc-wait-in' : 'sc-arrive',
        className,
      )}
    >
      {state === 'empty' ? <EmptyScene /> : null}
      {logo ? <AnimatedLogo mode={logo} className="sc-sign my-1 size-16" /> : null}
      <span
        className={cn(
          (logo || state === 'empty') && 'sc-unsign',
          'sc-state-icon flex size-12 items-center justify-center rounded-xl border border-border bg-surface-raised',
          d.tone,
        )}
      >
        <Icon
          className={cn('size-5', state === 'loading' && 'animate-spin motion-reduce:animate-none')}
        />
      </span>
      <h3 className="text-h3 text-text">{title ?? d.title}</h3>
      {description ? (
        <p className="max-w-sm text-label font-normal text-text-muted">{description}</p>
      ) : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
