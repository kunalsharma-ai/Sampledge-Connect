'use client';
import * as React from 'react';
import { Ban } from 'lucide-react';
import {
  HUB_LIMITS,
  HUB_LIMIT_DAYS,
  HUB_LIMIT_INFO,
  type HubLimit,
  type HubMyLimit,
  type HubPerson,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Textarea, cn } from '@sampledge/ui';
import { useHubActions } from '@/lib/community-hub';
import { ConfirmDialog } from '../games/confirm-dialog';
import { selectClass } from '../workspace/work-ui';
import { HubInfo, useRun } from './hub-ui';

export function ReasonBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Textarea
      className="mt-3"
      rows={3}
      maxLength={300}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Reason"
      placeholder="Reason (optional). The author sees it."
    />
  );
}

/** Hiding or removing somebody's post or comment, with a reason. */
export function TakeAwayDialog({
  what,
  how,
  onConfirm,
  onClose,
}: {
  what: 'post' | 'comment';
  how: 'hide' | 'remove';
  onConfirm: (reason: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const [reason, setReason] = React.useState('');
  return (
    <ConfirmDialog
      open
      title={how === 'hide' ? `Hide this ${what}?` : `Remove this ${what}?`}
      description={
        how === 'hide'
          ? `It goes out of sight until a moderator decides. Its author is told.`
          : what === 'post'
            ? 'It disappears for everyone. Its author is told and still sees it. You can bring it back.'
            : 'Its words are deleted for good. Its author is told.'
      }
      confirm={how === 'hide' ? 'Hide' : 'Remove'}
      tone="danger"
      onClose={onClose}
      onConfirm={async () => {
        await onConfirm(reason);
        onClose();
      }}
    >
      <ReasonBox value={reason} onChange={setReason} />
    </ConfirmDialog>
  );
}

/** Stops somebody from posting, or from taking part at all, for a while or until it is lifted. */
export function LimitDialog({
  person,
  channel,
  onClose,
}: {
  person: HubPerson;
  channel: { channelId: string; name: string };
  onClose: () => void;
}) {
  const act = useHubActions();
  const run = useRun();
  const { manager } = React.useContext(HubInfo);
  const [limit, setLimit] = React.useState<HubLimit>('posting');
  const [days, setDays] = React.useState<number | null>(7);
  const [everywhere, setEverywhere] = React.useState(false);
  const [reason, setReason] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent
        title={`Limit ${person.name}`}
        description="They are told what they can’t do, until when, and why."
        className="max-w-md"
      >
        <fieldset className="grid gap-2">
          <legend className="sr-only">What they can’t do</legend>
          {HUB_LIMITS.map((l) => (
            <label
              key={l}
              className={cn(
                'flex cursor-pointer items-start gap-2.5 rounded-lg border p-3',
                limit === l ? 'border-accent' : 'border-border',
              )}
            >
              <input
                type="radio"
                name="hub-limit"
                className="mt-1"
                checked={limit === l}
                onChange={() => setLimit(l)}
              />
              <span>
                <span className="block text-label text-text">{HUB_LIMIT_INFO[l].label}</span>
                <span className="block text-meta text-text-muted">{HUB_LIMIT_INFO[l].hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block text-label text-text">
            For how long
            <select
              className={cn(selectClass, 'mt-1')}
              value={days ?? ''}
              onChange={(e) => setDays(e.target.value ? Number(e.target.value) : null)}
            >
              {HUB_LIMIT_DAYS.map((d) => (
                <option key={d} value={d}>
                  {d === 1 ? '1 day' : `${d} days`}
                </option>
              ))}
              <option value="">Until I lift it</option>
            </select>
          </label>
          <label className="block text-label text-text">
            Where
            <select
              className={cn(selectClass, 'mt-1')}
              value={everywhere ? 'all' : 'one'}
              disabled={!manager}
              onChange={(e) => setEverywhere(e.target.value === 'all')}
            >
              <option value="one">{channel.name}</option>
              {manager ? <option value="all">Every channel</option> : null}
            </select>
          </label>
        </div>
        <Textarea
          className="mt-3"
          rows={3}
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          aria-label="Reason"
          placeholder="Reason (optional). They see it."
        />
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              const ok = await run(
                act.limitPerson(person.userId, {
                  channelId: everywhere ? null : channel.channelId,
                  limit,
                  days,
                  reason,
                }),
                'Couldn’t limit them',
                `${person.name}: ${HUB_LIMIT_INFO[limit].label.toLowerCase()}`,
              );
              setBusy(false);
              if (ok) onClose();
            }}
          >
            Limit
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export const untilText = (until: string | null) =>
  until
    ? `until ${new Date(until).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`
    : 'until a moderator lifts it';

/** Tells the person themselves why they can't write here. */
export function LimitNotice({ limited, where }: { limited: HubMyLimit; where: string }) {
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-2xl border border-warning bg-surface p-4"
      data-testid="hub-limited"
    >
      <Ban className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
      <p className="text-label font-normal text-text">
        <span className="font-semibold">
          {limited.limit === 'all' ? 'You are suspended' : 'You can’t post'} {where}{' '}
          {untilText(limited.until)}.
        </span>{' '}
        {HUB_LIMIT_INFO[limited.limit].hint.replace('They can', 'You can')}.
        {limited.reason ? ` Reason: ${limited.reason}` : ''}
      </p>
    </div>
  );
}
