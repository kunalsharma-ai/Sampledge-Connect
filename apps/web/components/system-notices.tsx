'use client';
import * as React from 'react';
import { CalendarClock, CircleCheck, Info, TriangleAlert, Wrench, X } from 'lucide-react';
import type { Announcement, MaintenanceNotice, MaintenancePhase } from '@sampledge/contracts';
import { useI18n } from '@sampledge/i18n/react';
import { cn } from '@sampledge/ui';
import { useSystemNotices, useSystemStatus } from '@/lib/system-notices';

const TONES = {
  info: { icon: Info, box: 'border-accent/30 bg-accent/10', ink: 'text-accent' },
  success: { icon: CircleCheck, box: 'border-success/30 bg-success/10', ink: 'text-success' },
  warning: { icon: TriangleAlert, box: 'border-warning/40 bg-warning/10', ink: 'text-warning' },
} as const;

/** One strip above the page; it takes its own room, so nothing is hidden behind it. */
export function NoticeBar({
  icon: Icon,
  box,
  ink,
  title,
  children,
  onClose,
  className,
  testId,
}: {
  icon: React.ComponentType<{ className?: string }>;
  box: string;
  ink: string;
  title: string;
  children?: React.ReactNode;
  onClose?: () => void;
  className?: string;
  testId?: string;
}) {
  const { t } = useI18n();
  return (
    <div
      role="status"
      data-testid={testId}
      className={cn('flex shrink-0 items-start gap-3 border-b px-4 py-2.5', box, className)}
    >
      <Icon className={cn('mt-0.5 size-4 shrink-0', ink)} aria-hidden />
      <div className="min-w-0 flex-1 text-meta text-text">
        <p className="text-label text-text">{title}</p>
        {children}
      </div>
      {onClose ? (
        <button
          type="button"
          aria-label={t('Close')}
          onClick={onClose}
          className="-m-1 rounded-sm p-1.5 text-text-muted hover:bg-surface-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <X className="size-4" />
        </button>
      ) : null}
    </div>
  );
}

export function AnnouncementBar({
  a,
  more = 0,
  onClose,
  className,
}: {
  a: Pick<Announcement, 'title' | 'text' | 'tone' | 'link' | 'dismissible'>;
  /** How many wait behind this one. */
  more?: number;
  onClose?: () => void;
  className?: string;
}) {
  const { t } = useI18n();
  const tone = TONES[a.tone];
  return (
    <NoticeBar
      {...tone}
      title={a.title}
      className={className}
      onClose={a.dismissible ? onClose : undefined}
      testId="system-announcement"
    >
      {a.text ? <p className="whitespace-pre-line break-words">{a.text}</p> : null}
      {a.link || more ? (
        <p className="mt-0.5 flex flex-wrap gap-x-3">
          {a.link ? (
            <a
              href={a.link}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-text underline underline-offset-2"
            >
              {t('Read more')}
            </a>
          ) : null}
          {more ? (
            <span className="text-text-muted">{t('{count} more', { count: more })}</span>
          ) : null}
        </p>
      ) : null}
    </NoticeBar>
  );
}

export function MaintenanceBar({
  m,
  phase,
  signedIn,
  exempt,
  onClose,
  className,
}: {
  m: MaintenanceNotice;
  phase: MaintenancePhase;
  /** People who are signed in can keep writing. */
  signedIn: boolean;
  exempt?: boolean;
  onClose?: () => void;
  className?: string;
}) {
  const { t, fmt } = useI18n();
  if (phase === 'off') return null;
  if (phase === 'planned')
    return (
      <NoticeBar
        icon={CalendarClock}
        box={TONES.info.box}
        ink={TONES.info.ink}
        title={t('Planned maintenance')}
        onClose={onClose}
        className={className}
        testId="maintenance-planned"
      >
        <p>
          {m.endsAt
            ? t('SampConnect will be updated from {start} to {end}.', {
                start: fmt.dateTime(m.startsAt!),
                end: fmt.dateTime(m.endsAt),
              })
            : t('SampConnect will be updated from {start}.', { start: fmt.dateTime(m.startsAt!) })}
        </p>
        {m.message ? <p className="whitespace-pre-line break-words">{m.message}</p> : null}
      </NoticeBar>
    );
  const back = m.endsAt && Date.parse(m.endsAt) > Date.now() ? m.endsAt : null;
  return (
    <NoticeBar
      icon={Wrench}
      box={TONES.warning.box}
      ink={TONES.warning.ink}
      title={t('SampConnect is being updated')}
      className={className}
      testId="maintenance-on"
    >
      {m.message ? <p className="whitespace-pre-line break-words">{m.message}</p> : null}
      <p>
        {exempt
          ? t('Your workspace keeps working, to check that everything is fine.')
          : signedIn
            ? t('You can read your chats. What you write is kept and sent when it is back.')
            : null}{' '}
        {back ? t('Expected back: {time}.', { time: fmt.dateTime(back) }) : null}
      </p>
    </NoticeBar>
  );
}

// A planned update someone has read stays closed until the page is opened again.
let readPlan: string | null = null;

/** Above every section (docs/maintenance.md): maintenance first, then one announcement. */
export function SystemNotices() {
  const { maintenance, phase, exempt, announcements, dismiss } = useSystemNotices();
  const [read, setRead] = React.useState(readPlan);
  const plan = maintenance ? JSON.stringify(maintenance) : null;
  const first = announcements[0];
  return (
    <>
      {maintenance && !(phase === 'planned' && read === plan) ? (
        <MaintenanceBar
          m={maintenance}
          phase={phase}
          signedIn
          exempt={exempt}
          onClose={() => setRead((readPlan = plan))}
        />
      ) : null}
      {first ? (
        <AnnouncementBar a={first} more={announcements.length - 1} onClose={() => dismiss(first)} />
      ) : null}
    </>
  );
}

/** On the sign-in pages. */
export function PublicMaintenance() {
  const s = useSystemStatus();
  return s ? (
    <MaintenanceBar m={s.maintenance} phase={s.phase} signedIn={false} className="relative z-20" />
  ) : null;
}
