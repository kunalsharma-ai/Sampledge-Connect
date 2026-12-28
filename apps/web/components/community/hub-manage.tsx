'use client';
import * as React from 'react';
import { ArrowDown, ArrowUp, ShieldCheck } from 'lucide-react';
import {
  COMMUNITY_SECTIONS,
  SAFETY_REPORT_REASON_LABELS,
  type HubReportItem,
  type HubSettings,
} from '@sampledge/contracts';
import { Button, Input, StateView, Switch, Textarea, cn } from '@sampledge/ui';
import { useHubActions, useHubReports } from '@/lib/community-hub';
import { shortAgo } from '@/lib/posts';
import { ConfirmDialog } from '../games/confirm-dialog';
import { selectClass } from '../workspace/work-ui';
import type { HubFrame } from './hub-feed';
import { HubPostCard } from './hub-post-card';
import { CARD, HubEmpty, PersonFace, count, useRun } from './hub-ui';

/** What people reported in the channels you run, longest waiting first. */
export function HubReports({ frame }: { frame: HubFrame }) {
  const act = useHubActions();
  const run = useRun();
  const list = useHubReports();
  const [remove, setRemove] = React.useState<HubReportItem | null>(null);
  const [reason, setReason] = React.useState('');
  const decide = async (r: HubReportItem, decision: 'keep' | 'remove') => {
    const ok = await run(
      act.decide(r.targetId, { decision, reason }),
      'Couldn’t save that',
      decision === 'keep' ? 'Kept' : 'Removed',
    );
    if (ok) list.put(r.targetId, null);
  };
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-h2 text-text">Reported posts</h2>
        <p className="text-label font-normal text-text-muted">
          From the channels you look after. The author isn’t told who reported it.
        </p>
      </div>
      {!list.items ? (
        <StateView state={list.error ? 'error' : 'loading'} description={list.error?.message} />
      ) : !list.items.length ? (
        <HubEmpty
          icon={ShieldCheck}
          title="Nothing to look at"
          text="No reported posts are waiting."
        />
      ) : (
        list.items.map((r) => (
          <article key={r.targetId} className={cn(CARD, 'space-y-3 p-4')} data-testid="hub-report">
            <h3 className="text-label font-semibold text-text">
              {r.comment ? 'Comment' : 'Post'} reported by{' '}
              {count(r.reports.length, 'person', 'people')}
            </h3>
            <ul className="space-y-1 text-label font-normal text-text-muted">
              {r.reports.map((x, i) => (
                <li key={i}>
                  <span className="font-medium text-text">
                    {SAFETY_REPORT_REASON_LABELS[x.reason]}
                  </span>
                  {x.details ? `: ${x.details}` : ''}
                  <span className="text-meta text-text-subtle">
                    {' '}
                    · {x.byName}, {shortAgo(x.at)}
                  </span>
                </li>
              ))}
            </ul>
            {r.comment ? (
              <div className="flex gap-3 rounded-xl border-l-4 border-danger bg-surface-raised p-3">
                <PersonFace person={r.comment.author} size="sm" />
                <span className="min-w-0">
                  <span className="block text-label text-text">{r.comment.author.name}</span>
                  <span className="block whitespace-pre-wrap break-words text-label font-normal text-text">
                    {r.comment.text}
                  </span>
                </span>
              </div>
            ) : null}
            <HubPostCard
              post={r.post}
              readOnly
              handlers={{
                go: frame.go,
                onChange: () => undefined,
                onEdit: () => undefined,
                onRepost: () => undefined,
              }}
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => void decide(r, 'keep')}>
                Keep it
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setReason('');
                  setRemove(r);
                }}
              >
                Remove
              </Button>
            </div>
          </article>
        ))
      )}
      {list.next ? (
        <Button variant="ghost" className="w-full" onClick={() => void list.loadMore()}>
          Show more
        </Button>
      ) : null}
      <ConfirmDialog
        open={!!remove}
        title={remove?.comment ? 'Remove this comment?' : 'Remove this post?'}
        description="Its author is told, with your reason."
        confirm="Remove"
        tone="danger"
        onClose={() => setRemove(null)}
        onConfirm={async () => {
          await decide(remove!, 'remove');
          setRemove(null);
        }}
      >
        <Textarea
          className="mt-3"
          rows={3}
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          aria-label="Reason"
          placeholder="Reason (optional)"
        />
      </ConfirmDialog>
    </section>
  );
}

/** The hub's menu, who can start channels, and the guidelines. */
export function HubSettingsForm({ frame, onSaved }: { frame: HubFrame; onSaved: () => void }) {
  const act = useHubActions();
  const run = useRun();
  const now = frame.home.settings;
  const [s, setS] = React.useState<HubSettings>(() => {
    const left = COMMUNITY_SECTIONS.filter((d) => !now.sections.some((x) => x.id === d.id));
    return {
      ...now,
      sections: [
        ...now.sections,
        ...left.map((d) => ({ id: d.id, label: null, hidden: false, who: 'everyone' as const })),
      ],
    };
  });
  const [busy, setBusy] = React.useState(false);
  const patch = (i: number, p: Partial<HubSettings['sections'][number]>) =>
    setS({ ...s, sections: s.sections.map((x, k) => (k === i ? { ...x, ...p } : x)) });
  const move = (i: number, by: number) => {
    const l = [...s.sections];
    [l[i], l[i + by]] = [l[i + by]!, l[i]!];
    setS({ ...s, sections: l });
  };
  return (
    <section className="space-y-4" data-testid="hub-settings">
      <div>
        <h2 className="text-h2 text-text">Hub settings</h2>
        <p className="text-label font-normal text-text-muted">
          They count for everyone at {frame.home.company.name}.
        </p>
      </div>
      <div className={cn(CARD, 'p-4 sm:p-6')}>
        <h3 className="text-h3 text-text">Menu</h3>
        <p className="mb-3 text-label font-normal text-text-muted">
          Rename, reorder or hide entries, or keep them for people who run a channel. Entries stay
          inside their own group.
        </p>
        <ul className="divide-y divide-border">
          {s.sections.map((x, i) => {
            const d = COMMUNITY_SECTIONS.find((y) => y.id === x.id)!;
            return (
              <li key={x.id} className="flex flex-wrap items-center gap-2 py-2.5">
                <span className="flex">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    disabled={!i}
                    aria-label={`Move ${d.label} up`}
                    onClick={() => move(i, -1)}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    disabled={i === s.sections.length - 1}
                    aria-label={`Move ${d.label} down`}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDown />
                  </Button>
                </span>
                <Input
                  className="min-w-36 flex-1"
                  value={x.label ?? ''}
                  maxLength={30}
                  placeholder={d.label}
                  aria-label={`Name of ${d.label}`}
                  onChange={(e) => patch(i, { label: e.target.value || null })}
                />
                {d.required ? (
                  <span className="w-52 text-meta text-text-subtle">Always there</span>
                ) : (
                  <span className="flex w-52 items-center gap-3">
                    <select
                      className={cn(selectClass, 'flex-1')}
                      aria-label={`Who sees ${d.label}`}
                      value={x.who}
                      onChange={(e) => patch(i, { who: e.target.value as typeof x.who })}
                    >
                      <option value="everyone">Everyone</option>
                      <option value="admins">Channel admins</option>
                    </select>
                    <Switch
                      checked={!x.hidden}
                      onChange={(on) => patch(i, { hidden: !on })}
                      label={`Show ${d.label}`}
                    />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <div className={cn(CARD, 'space-y-4 p-4 sm:p-6')}>
        <label className="block">
          <span className="mb-1 block text-label text-text">Who can start a channel</span>
          <select
            className={cn(selectClass, 'max-w-sm')}
            value={s.createChannels}
            onChange={(e) =>
              setS({ ...s, createChannels: e.target.value as HubSettings['createChannels'] })
            }
          >
            <option value="everyone">Everyone whose role allows it</option>
            <option value="admins">Admins only</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-label text-text">Community guidelines</span>
          <Textarea
            rows={6}
            maxLength={4000}
            value={s.guidelines}
            onChange={(e) => setS({ ...s, guidelines: e.target.value })}
            placeholder="How we treat each other here"
          />
          <span className="mt-1 block text-meta text-text-subtle">
            Shown while writing a post and on every channel’s page.
          </span>
        </label>
      </div>
      <Button
        loading={busy}
        onClick={async () => {
          setBusy(true);
          if (await run(act.saveSettings(s), 'Couldn’t save the settings', 'Saved')) onSaved();
          setBusy(false);
        }}
      >
        Save
      </Button>
    </section>
  );
}
