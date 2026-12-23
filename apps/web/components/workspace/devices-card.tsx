'use client';
import * as React from 'react';
import {
  History,
  KeyRound,
  Laptop,
  Link2,
  LogOut,
  MonitorSmartphone,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Unlink,
} from 'lucide-react';
import {
  SIGN_IN_EVENT_LABELS,
  SIGN_IN_HISTORY_DAYS,
  type SignInEvent,
  type SignInHistory,
} from '@sampledge/contracts';
import { Badge, Button, Dialog, DialogContent, useToast } from '@sampledge/ui';
import { useI18n } from '@sampledge/i18n/react';
import { ApiFailure, apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';

interface Device {
  sessionId: string;
  name: string;
  platform: string;
  createdAt: string;
  lastSeenAt: string;
  revokedAt: string | null;
  current: boolean;
}

const EVENT_ICON: Record<SignInEvent['kind'], typeof Laptop> = {
  signed_in: Laptop,
  failed: ShieldAlert,
  code_failed: ShieldAlert,
  signed_out: LogOut,
  device_signed_out: LogOut,
  others_signed_out: LogOut,
  password_changed: KeyRound,
  password_reset: KeyRound,
  two_step_on: ShieldCheck,
  two_step_off: ShieldAlert,
  method_connected: Link2,
  method_disconnected: Unlink,
};
const WARN: ReadonlySet<SignInEvent['kind']> = new Set(['failed', 'code_failed', 'two_step_off']);
/** Entries shown before "Show more". */
const FIRST = 6;

/**
 * Settings › Sign-in and security: where you are signed in, "Sign out all other devices", and
 * your own sign-in history (docs/sign-in.md). Only ever your own account.
 */
export function DevicesCard() {
  const { getAccessToken } = useAuth();
  const { t, fmt } = useI18n();
  const { toast } = useToast();
  const [devices, setDevices] = React.useState<Device[] | null>(null);
  const [events, setEvents] = React.useState<SignInEvent[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [confirmAll, setConfirmAll] = React.useState(false);
  const [more, setMore] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      const token = await getAccessToken();
      const [d, h] = await Promise.all([
        apiRequest<Device[]>('GET', '/v1/devices', { token }),
        apiRequest<SignInHistory>('GET', '/v1/auth/sign-ins', { token }),
      ]);
      setDevices(d.filter((x) => !x.revokedAt));
      setEvents(h.items);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiFailure ? e.error.message : (e as Error).message);
    }
  }, [getAccessToken]);
  React.useEffect(() => void load(), [load]);

  const act = async (id: string, fn: (token: string | null) => Promise<string>) => {
    setBusy(id);
    setError(null);
    try {
      const title = await fn(await getAccessToken());
      toast({ title, tone: 'success' });
      await load();
    } catch (e) {
      setError(e instanceof ApiFailure ? e.error.message : (e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const signOut = (d: Device) =>
    act(d.sessionId, async (token) => {
      await apiRequest('DELETE', `/v1/devices/${encodeURIComponent(d.sessionId)}`, { token });
      return t('Signed out {device}', { device: d.name });
    });
  const signOutOthers = () =>
    act('all', async (token) => {
      await apiRequest('POST', '/v1/auth/sign-out-others', { token });
      setConfirmAll(false);
      return t('All other devices are signed out');
    });

  const sorted = [...(devices ?? [])].sort((a, b) => Number(b.current) - Number(a.current));
  const others = sorted.filter((d) => !d.current).length;
  const shown = more ? events : events?.slice(0, FIRST);

  return (
    <>
      <section
        className="mt-6 rounded-xl border border-border p-4"
        data-testid="devices-card"
        aria-labelledby="devices-card-title"
      >
        <div className="flex flex-wrap items-start gap-3">
          <MonitorSmartphone className="mt-0.5 size-4 text-accent" aria-hidden />
          <div className="min-w-0 flex-1">
            <h3 id="devices-card-title" className="text-label text-text">
              {t('Your devices')}
            </h3>
            <p className="mt-0.5 text-meta text-text-muted">
              {t(
                'Everywhere your account is signed in. We tell you here and by email when it is used on a new device.',
              )}
            </p>
          </div>
          {others > 0 ? (
            <Button size="sm" variant="secondary" onClick={() => setConfirmAll(true)}>
              {t('Sign out all other devices')}
            </Button>
          ) : null}
        </div>
        {error ? (
          <p role="alert" className="mt-3 text-meta text-danger">
            {error}
          </p>
        ) : null}
        {devices ? (
          <ul className="mt-3 divide-y divide-border">
            {sorted.map((d) => {
              const Icon = d.platform === 'ios' || d.platform === 'android' ? Smartphone : Laptop;
              return (
                <li key={d.sessionId} className="flex items-center gap-3 py-2.5">
                  <Icon className="size-4 shrink-0 text-text-subtle" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 text-label text-text">
                      <span className="truncate">{d.name}</span>
                      {d.current ? <Badge tone="success">{t('This device')}</Badge> : null}
                    </span>
                    <span className="block text-meta text-text-muted">
                      {d.current
                        ? t('Signed in {date}', { date: fmt.date(d.createdAt) })
                        : t('Last active {when}', { when: fmt.relative(d.lastSeenAt) })}
                    </span>
                  </span>
                  {d.current ? null : (
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={busy === d.sessionId}
                      aria-label={t('Sign out {device}', { device: d.name })}
                      onClick={() => void signOut(d)}
                    >
                      {t('Sign out')}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>

      <section
        className="mt-6 rounded-xl border border-border p-4"
        data-testid="sign-in-history"
        aria-labelledby="sign-in-history-title"
      >
        <div className="flex items-start gap-3">
          <History className="mt-0.5 size-4 text-accent" aria-hidden />
          <div className="min-w-0 flex-1">
            <h3 id="sign-in-history-title" className="text-label text-text">
              {t('Sign-in history')}
            </h3>
            <p className="mt-0.5 text-meta text-text-muted">
              {t('The last {days} days. If something here wasn’t you, change your password.', {
                days: SIGN_IN_HISTORY_DAYS,
              })}
            </p>
          </div>
        </div>
        {shown ? (
          <ul className="mt-3 divide-y divide-border">
            {shown.map((e) => {
              const Icon = EVENT_ICON[e.kind] ?? Laptop;
              return (
                <li key={e.id} className="flex items-start gap-3 py-2.5">
                  <Icon
                    className={
                      WARN.has(e.kind)
                        ? 'mt-0.5 size-4 shrink-0 text-warning'
                        : 'mt-0.5 size-4 shrink-0 text-text-subtle'
                    }
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 text-label text-text">
                      {t(SIGN_IN_EVENT_LABELS[e.kind])}
                      {e.current ? <Badge tone="success">{t('This device')}</Badge> : null}
                      {e.newDevice ? <Badge tone="warning">{t('New device')}</Badge> : null}
                    </span>
                    <span className="block break-words text-meta text-text-muted">
                      {[e.via && t(e.via), e.device, e.ip, fmt.dateTime(e.at)]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        ) : null}
        {events && events.length === 0 ? (
          <p className="mt-3 text-meta text-text-muted">{t('Nothing here yet.')}</p>
        ) : null}
        {events && events.length > FIRST ? (
          <Button size="sm" variant="ghost" className="mt-2" onClick={() => setMore(!more)}>
            {more ? t('Show less') : t('Show more')}
          </Button>
        ) : null}
      </section>

      <Dialog open={confirmAll} onOpenChange={setConfirmAll}>
        <DialogContent
          title={t('Sign out all other devices?')}
          description={t(
            'Every other phone, browser and computer is signed out straight away, in all your SampConnect accounts. This device stays signed in. Messages waiting to be sent on those devices are lost.',
          )}
        >
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmAll(false)}>
              {t('Cancel')}
            </Button>
            <Button
              variant="danger"
              loading={busy === 'all'}
              onClick={() => void signOutOthers()}
              data-testid="sign-out-others-confirm"
            >
              {t('Sign out all other devices')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
