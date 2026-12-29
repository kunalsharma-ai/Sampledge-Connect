'use client';
import * as React from 'react';
import { inConnect } from '@/lib/connect-mode';
import { Bell, BellOff, BellRing } from 'lucide-react';
import {
  LIVE_ALERTS,
  type LiveAlerts,
  type LiveBell,
  type LivePrefs,
  type LiveView,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, cn, useToast } from '@sampledge/ui';
import { liveError, useLiveApi, useLiveData } from '@/lib/live';
import { InvitePicker } from './go-live';

/** One of a few choices, each with a line of its own. */
export function Choices<T extends string>({
  label,
  value,
  items,
  onChange,
}: {
  label: string;
  value: T | undefined;
  items: readonly { id: T; label: string; hint: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-col gap-2" role="radiogroup" aria-label={label}>
      {items.map((x) => (
        <button
          key={x.id}
          type="button"
          role="radio"
          aria-checked={value === x.id}
          onClick={() => onChange(x.id)}
          className={cn(
            'rounded-xl border px-4 py-3 text-start focus-visible:outline-2 focus-visible:outline-accent',
            value === x.id
              ? 'border-accent bg-accent-soft'
              : 'border-border hover:bg-surface-raised',
          )}
          data-testid={`choice-${x.id}`}
        >
          <span className="block text-label text-text">{x.label}</span>
          <span className="block text-meta text-text-muted">{inConnect(x.hint)}</span>
        </button>
      ))}
    </div>
  );
}

/** "Tell me when somebody goes live": who for, once for everybody. */
export function AlertsDialog({
  onClose,
  onNotifications,
}: {
  onClose: () => void;
  onNotifications?: () => void;
}) {
  const api = useLiveApi();
  const { toast } = useToast();
  const { data, reload } = useLiveData<LivePrefs>('/prefs');
  const [now, setNow] = React.useState<LiveAlerts | null>(null);
  const set = (alerts: LiveAlerts) => {
    setNow(alerts);
    void api
      .req('PUT', '/prefs', { ...data, alerts })
      .then(reload)
      .catch((e) => toast({ title: liveError(e), tone: 'danger' }))
      .finally(() => setNow(null));
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Tell me when somebody goes live"
        description="Invitations always reach you. The bell on one broadcaster comes before this."
        className="w-[min(460px,calc(100vw-2rem))]"
        data-testid="live-alerts-dialog"
      >
        <Choices
          label="Who you hear about"
          value={now ?? data?.alerts}
          items={LIVE_ALERTS}
          onChange={set}
        />
        {onNotifications ? (
          <Button
            variant="ghost"
            className="mt-3"
            onClick={() => {
              onClose();
              onNotifications();
            }}
          >
            <Bell /> Sound, pop-up and quiet hours
          </Button>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

const BELLS = [
  { id: 'on', label: 'Always tell me', hint: 'Every time they go live' },
  { id: 'default', label: 'My usual choice', hint: 'As set for everybody in Vibe Live' },
  { id: 'off', label: 'Never', hint: 'Only when they invite you themselves' },
] as const satisfies readonly { id: LiveBell; label: string; hint: string }[];

export function BellDialog({
  host,
  bell,
  onChange,
  onClose,
}: {
  host: { userId: string; displayName: string };
  bell: LiveBell;
  onChange: (b: LiveBell) => void;
  onClose: () => void;
}) {
  const api = useLiveApi();
  const { toast } = useToast();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={`When ${host.displayName} goes live`}
        className="w-[min(420px,calc(100vw-2rem))]"
      >
        <Choices
          label="When they go live"
          value={bell}
          items={BELLS}
          onChange={(b) => {
            onChange(b);
            onClose();
            void api.req('PUT', `/creators/${host.userId}/bell`, { bell: b }).catch((e) => {
              onChange(bell);
              toast({ title: liveError(e), tone: 'danger' });
            });
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
export const BELL_ICON = { on: BellRing, default: Bell, off: BellOff } as const;

/** More people for a broadcast that is on. */
export function InviteLiveDialog({
  live,
  setLive,
  onClose,
}: {
  live: LiveView;
  setLive: (v: LiveView) => void;
  onClose: () => void;
}) {
  const api = useLiveApi();
  const { toast } = useToast();
  const [ids, setIds] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Invite people to watch"
        description="They get a notification now and may watch, whoever this broadcast is for."
        className="w-[min(480px,calc(100vw-2rem))]"
        data-testid="live-invite-dialog"
      >
        <InvitePicker value={ids} onChange={setIds} max={50} />
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!ids.length}
            loading={busy}
            data-testid="live-invite-send"
            onClick={() => {
              setBusy(true);
              void api
                .req<LiveView>('POST', `/${live.liveId}/invite`, { userIds: ids })
                .then((v) => {
                  setLive(v);
                  toast({
                    title: ids.length === 1 ? 'Invited' : `${ids.length} people invited`,
                    tone: 'success',
                  });
                  onClose();
                })
                .catch((e) => toast({ title: liveError(e), tone: 'danger' }))
                .finally(() => setBusy(false));
            }}
          >
            Invite{ids.length > 1 ? ` ${ids.length}` : ''}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
