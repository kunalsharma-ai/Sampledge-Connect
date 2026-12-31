'use client';
import * as React from 'react';
import { Check, Flag, Globe2, Save, Star, Trash2, X } from 'lucide-react';
import {
  worldCategory,
  type CalendarPlatformPolicy,
  type WorldModerate,
  type WorldModeration,
  type WorldModerationItem,
  type WorldPage,
} from '@sampledge/contracts';
import { Button, Input, StateView, Switch, cn, useToast } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Cover, Flags, whenText } from '../calendy/world-card';
import '../calendy/calendy.css';
import { selectClass } from '../workspace/work-ui';
import { errorText, usePlatformChange } from './api';

const LISTS = [
  { id: 'review', label: 'Waiting for approval' },
  { id: 'reported', label: 'Reported' },
  { id: 'live', label: 'Coming up' },
  { id: 'closed', label: 'Refused or taken down' },
] as const;
type List = (typeof LISTS)[number]['id'];
const RIGHTS = [
  { key: 'admins', label: 'Admins of an organization' },
  { key: 'members', label: 'Members of an organization' },
  { key: 'personal', label: 'Personal accounts' },
] as const;

/**
 * Console → Platform configuration → Global calendar (docs/global-calendar.md): who may publish
 * to everyone, and the events themselves. Public events only: personal, team and company events
 * never come here.
 */
export function CalendarTab({ online }: { online: boolean }) {
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const [view, setView] = React.useState<WorldModeration | null>(null);
  const [draft, setDraft] = React.useState<CalendarPlatformPolicy | null>(null);
  const [list, setList] = React.useState<List>('review');
  const [page, setPage] = React.useState<WorldPage<WorldModerationItem> | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [asking, setAsking] = React.useState<{
    id: string;
    action: 'refuse' | 'remove';
    reason: string;
  } | null>(null);
  const req = React.useCallback(
    async <T,>(method: string, path = '', body?: unknown) =>
      apiRequest<T>(method, `/v1/platform/calendar${path}`, {
        token: await getAccessToken(),
        body,
      }),
    [getAccessToken],
  );
  const load = React.useCallback(async () => {
    try {
      const [v, p] = await Promise.all([
        req<WorldModeration>('GET'),
        req<WorldPage<WorldModerationItem>>('GET', `/events?status=${list}`),
      ]);
      setView(v);
      setDraft((d) => d ?? v.policy);
      setPage(p);
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }, [req, list]);
  React.useEffect(() => void load(), [load]);
  usePlatformChange(['content'], () => void load());

  if (error)
    return (
      <StateView
        state="error"
        title="Couldn’t load the global calendar"
        description={error}
        action={
          <Button size="sm" variant="secondary" onClick={() => void load()}>
            Try again
          </Button>
        }
      />
    );
  if (!view || !draft) return <StateView state="loading" />;
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      toast({ title: done, tone: 'success' });
      setAsking(null);
      await load();
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const decide = (id: string, action: WorldModerate['action'], done: string, reason = '') =>
    run(() => req('POST', `/events/${id}`, { action, reason }), done);
  const dirty = JSON.stringify(draft) !== JSON.stringify(view.policy);
  const count: Partial<Record<List, number>> = view.counts;
  return (
    <div className="flex flex-col gap-5" data-testid="calendar-console">
      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center gap-2">
          <Globe2 className="size-5 text-accent" />
          <h2 className="flex-1 text-title font-semibold text-text">Publishing to everyone</h2>
          <Button
            size="sm"
            disabled={!dirty || busy || !online}
            onClick={() =>
              void run(async () => {
                const v = await req<WorldModeration>('PUT', '', draft);
                setDraft(v.policy);
              }, 'Saved')
            }
            data-testid="save-calendar-policy"
          >
            <Save /> Save
          </Button>
        </div>
        <div className="mt-3 grid gap-x-8 gap-y-3 md:grid-cols-2">
          {RIGHTS.map((r) => (
            <label key={r.key} className="flex items-center gap-3 text-label font-normal text-text">
              <span className="flex-1">{r.label}</span>
              <select
                value={draft[r.key]}
                onChange={(e) =>
                  setDraft({ ...draft, [r.key]: e.target.value } as CalendarPlatformPolicy)
                }
                className={cn(selectClass, 'h-9 w-auto')}
              >
                <option value="direct">Publish at once</option>
                <option value="review">After approval</option>
                <option value="off">Not allowed</option>
              </select>
            </label>
          ))}
          <label className="flex items-center gap-3 text-label font-normal text-text">
            <span className="flex-1">Public events a day, for one person</span>
            <Input
              type="number"
              min={1}
              max={100}
              value={draft.perDay}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  perDay: Math.max(1, Math.min(100, Math.round(Number(e.target.value)) || 1)),
                })
              }
              className="h-9 w-20"
            />
          </label>
          <label className="flex items-center gap-3 text-label font-normal text-text">
            <span className="flex-1">Comments on public events</span>
            <Switch
              label="Comments on public events"
              checked={draft.publicComments}
              onChange={(publicComments) => setDraft({ ...draft, publicComments })}
            />
          </label>
          <label className="flex items-center gap-3 text-label font-normal text-text">
            <span className="flex-1">Holidays by country</span>
            <Switch
              label="Holidays by country"
              checked={draft.holidays}
              onChange={(holidays) => setDraft({ ...draft, holidays })}
            />
          </label>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Events">
        {LISTS.map((l) => (
          <button
            key={l.id}
            role="tab"
            type="button"
            aria-selected={list === l.id}
            onClick={() => {
              setPage(null);
              setList(l.id);
            }}
            data-testid={`calendar-list-${l.id}`}
            className={cn(
              'rounded-full border px-3.5 py-1.5 text-label',
              list === l.id
                ? 'border-accent bg-accent-soft text-text'
                : 'border-border font-normal text-text-muted hover:text-text',
            )}
          >
            {l.label}
            {count[l.id] ? ` (${count[l.id]})` : ''}
          </button>
        ))}
      </div>
      {!page ? (
        <StateView state="loading" />
      ) : page.items.length ? (
        <ul className="flex flex-col gap-3">
          {page.items.map(({ event: e, reports }) => (
            <li
              key={e.eventId}
              className="flex flex-col gap-3 overflow-hidden rounded-2xl border border-border bg-surface p-3 sm:flex-row"
              data-testid="calendar-review-item"
            >
              <Cover
                cover={e.cover}
                coverUrl={e.coverUrl}
                className="h-32 shrink-0 rounded-xl sm:h-auto sm:w-52"
              >
                <span className="absolute bottom-2 left-3 text-2xl" aria-hidden>
                  {worldCategory(e.category).emoji}
                </span>
              </Cover>
              <div className="min-w-0 flex-1">
                <p className="text-title font-semibold text-text">{e.title}</p>
                <p className="text-meta text-text-muted">
                  {whenText(e)} · <Flags codes={e.countries} />{' '}
                  {[e.location, e.city].filter(Boolean).join(', ')}
                </p>
                <p className="text-meta text-text-muted">
                  By {e.organizer.name}
                  {e.organizer.organization ? `, ${e.organizer.organization}` : ''}
                </p>
                <p className="mt-1.5 line-clamp-4 whitespace-pre-wrap break-words text-label font-normal text-text">
                  {e.description}
                </p>
                {e.link ? (
                  <p className="mt-1 break-all text-meta text-text-muted">Link: {e.link}</p>
                ) : null}
                {e.note ? <p className="mt-1 text-meta text-text-muted">Note: {e.note}</p> : null}
                {reports.length ? (
                  <ul className="mt-2 flex flex-col gap-1 rounded-lg bg-danger/10 p-2 text-meta text-text">
                    {reports.slice(0, 5).map((r, n) => (
                      <li key={n} className="flex gap-1.5">
                        <Flag className="mt-0.5 size-3 shrink-0" /> {r.reason}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {asking?.id === e.eventId ? (
                  <form
                    className="mt-3 flex flex-wrap gap-2"
                    onSubmit={(ev) => {
                      ev.preventDefault();
                      void decide(
                        e.eventId,
                        asking.action,
                        asking.action === 'refuse' ? 'Refused' : 'Taken down',
                        asking.reason,
                      );
                    }}
                  >
                    <Input
                      autoFocus
                      value={asking.reason}
                      maxLength={300}
                      onChange={(x) => setAsking({ ...asking, reason: x.target.value })}
                      placeholder="Why? The organizer reads this."
                      aria-label="Why"
                      className="min-w-[200px] flex-1"
                    />
                    <Button type="submit" variant="danger" disabled={busy}>
                      {asking.action === 'refuse' ? 'Refuse' : 'Take down'}
                    </Button>
                    <Button type="button" variant="ghost" onClick={() => setAsking(null)}>
                      Back
                    </Button>
                  </form>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {e.status !== 'live' ? (
                      <Button
                        size="sm"
                        disabled={busy || !online}
                        onClick={() => void decide(e.eventId, 'approve', 'Published')}
                        data-testid="calendar-approve"
                      >
                        <Check /> Approve
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy || !online}
                        onClick={() =>
                          void decide(
                            e.eventId,
                            e.featured ? 'unfeature' : 'feature',
                            e.featured ? 'No longer featured' : 'Featured on the front page',
                          )
                        }
                      >
                        <Star /> {e.featured ? 'Stop featuring' : 'Feature'}
                      </Button>
                    )}
                    {reports.length ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy || !online}
                        onClick={() => void decide(e.eventId, 'dismiss_reports', 'Reports closed')}
                      >
                        <Check /> It’s fine
                      </Button>
                    ) : null}
                    {e.status === 'review' || e.status === 'live' ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy || !online}
                        onClick={() =>
                          setAsking({
                            id: e.eventId,
                            action: e.status === 'review' ? 'refuse' : 'remove',
                            reason: '',
                          })
                        }
                      >
                        {e.status === 'review' ? <X /> : <Trash2 />}
                        {e.status === 'review' ? 'Refuse' : 'Take down'}
                      </Button>
                    ) : null}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <StateView
          state="empty"
          title={list === 'review' ? 'Nothing is waiting' : 'Nothing here'}
        />
      )}
      {page?.next ? (
        <Button
          variant="secondary"
          className="self-center"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            req<WorldPage<WorldModerationItem>>('GET', `/events?status=${list}&cursor=${page.next}`)
              .then((p) => setPage({ items: [...page.items, ...p.items], next: p.next }))
              .catch((e) => toast({ title: errorText(e), tone: 'danger' }))
              .finally(() => setBusy(false));
          }}
        >
          Show more
        </Button>
      ) : null}
    </div>
  );
}
