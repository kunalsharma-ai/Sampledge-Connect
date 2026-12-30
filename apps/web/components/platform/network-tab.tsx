'use client';
import * as React from 'react';
import { Pause, Play, Plus, Save, Search, ShieldAlert, Trash2 } from 'lucide-react';
import {
  NETWORK_ALERT_LABELS,
  NETWORK_CATEGORIES,
  NETWORK_CATEGORY_LABELS,
  NETWORK_PARTS,
  NETWORK_PART_INFO,
  PROFILE_AUDIENCES,
  PROFILE_AUDIENCE_LABELS,
  type NetworkAlert,
  type NetworkCategory,
  type NetworkConsole,
  type NetworkSettings,
  type NetworkWorkspaceRule,
  type PlatformOrg,
} from '@sampledge/contracts';
import { Avatar, Button, Input, StateView, Switch, cn, useToast } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { errorText, usePlatformApi } from './api';

/**
 * Console → Features → Network settings (docs/network.md → Console settings): the section's name,
 * its parts and who has them, weekly connection requests, messages, notifications, protection
 * against spam and rules for one workspace. Saved in the database and live at once.
 */
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const zones = (): string[] => {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return [];
  }
};

function Card({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <h2 className="text-label font-semibold text-text">{title}</h2>
      {hint ? <p className="mt-0.5 text-meta text-text-muted">{hint}</p> : null}
      <div className="mt-2 divide-y divide-border">{children}</div>
    </section>
  );
}

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-label font-normal text-text">{label}</p>
        {hint ? <p className="text-meta text-text-muted">{hint}</p> : null}
      </div>
      {children}
    </div>
  );
}

/** A whole number; empty means "the usual one" where that is possible. */
function Num({
  label,
  value,
  min,
  max,
  placeholder,
  onChange,
}: {
  label: string;
  value: number | null;
  min: number;
  max: number;
  placeholder?: string;
  onChange: (v: number | null) => void;
}) {
  const [text, setText] = React.useState(value === null ? '' : String(value));
  React.useEffect(() => setText(value === null ? '' : String(value)), [value]);
  const commit = () => {
    if (text.trim() === '' && placeholder) return onChange(null);
    const n = Math.round(Number(text));
    const v = Number.isFinite(n) && text.trim() ? Math.min(max, Math.max(min, n)) : (value ?? min);
    setText(String(v));
    onChange(v);
  };
  return (
    <Input
      type="number"
      min={min}
      max={max}
      aria-label={label}
      value={text}
      placeholder={placeholder}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value && Number.isInteger(n) && n >= min && n <= max) onChange(n);
        if (!e.target.value && placeholder) onChange(null);
      }}
      onBlur={commit}
      className="w-24"
    />
  );
}

/** Small on/off chips: who has it, or which choices people get. */
function Chips<T extends string>({
  label,
  all,
  name,
  on,
  locked = [],
  onChange,
}: {
  label: string;
  all: readonly T[];
  name: (x: T) => string;
  on: (x: T) => boolean;
  locked?: readonly T[];
  onChange: (x: T, on: boolean) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {all.map((x) => (
        <button
          key={x}
          type="button"
          aria-pressed={on(x)}
          disabled={locked.includes(x)}
          onClick={() => onChange(x, !on(x))}
          className={cn(
            'rounded-full border px-2.5 py-1 text-meta transition-colors',
            on(x)
              ? 'border-accent bg-accent-soft text-text'
              : 'border-border text-text-subtle line-through hover:text-text',
            locked.includes(x) && 'opacity-70',
          )}
        >
          {name(x)}
        </button>
      ))}
    </div>
  );
}
const toggled = <T,>(list: readonly T[], x: T, inList: boolean): T[] =>
  inList ? [...list.filter((y) => y !== x), x] : list.filter((y) => y !== x);

export function NetworkTab({ online }: { online: boolean }) {
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const [view, setView] = React.useState<NetworkConsole | null>(null);
  const [draft, setDraft] = React.useState<NetworkSettings | null>(null);
  const [names, setNames] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const call = React.useCallback(
    async (method: 'GET' | 'PUT', body?: NetworkSettings) => {
      const v = await apiRequest<NetworkConsole>(method, '/v1/platform/network/settings', {
        token: await getAccessToken(),
        body,
      });
      setView(v);
      setDraft(v.settings);
      setNames((n) => ({ ...n, ...v.workspaceNames }));
    },
    [getAccessToken],
  );
  React.useEffect(() => {
    call('GET').catch((e) => setError(errorText(e)));
  }, [call]);
  const timeZones = React.useMemo(zones, []);
  if (error)
    return <StateView state="error" title="Couldn’t load Network settings" description={error} />;
  if (!view || !draft) return <StateView state="loading" title="Loading Network settings" />;

  const set = (p: Partial<NetworkSettings>) => setDraft({ ...draft, ...p });
  const { weekly, message, antiSpam, notifications } = draft;
  const changed = JSON.stringify(draft) !== JSON.stringify(view.settings);
  const nameOk = draft.name.trim().length >= 2;
  const resets = new Date(view.week.resetsAt).toLocaleString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
  const save = async () => {
    setBusy(true);
    try {
      await call('PUT', draft);
      toast({ title: 'Saved. It applies to everyone right away.', tone: 'success' });
    } catch (e) {
      toast({ title: 'Not saved', description: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex max-w-4xl flex-col gap-4 pb-20" data-testid="network-console">
      <dl className="grid grid-cols-3 gap-3">
        {(
          [
            [view.week.requests, 'requests this week'],
            [view.week.people, 'people sent one'],
            [view.week.atLimit, 'reached their limit'],
          ] as const
        ).map(([n, t]) => (
          <div
            key={t}
            className="flex flex-col-reverse rounded-2xl border border-border bg-surface p-3 sm:p-4"
          >
            <dt className="text-meta text-text-muted">{t}</dt>
            <dd className="text-title font-semibold tabular-nums text-text">
              {n.toLocaleString()}
            </dd>
          </div>
        ))}
      </dl>

      <Card title="The section">
        <Row label="Show this section" hint="Off: it leaves the menu. Connections and chats stay.">
          <Switch
            checked={draft.enabled}
            onChange={(enabled) => set({ enabled })}
            label="Show this section"
          />
        </Row>
        <Row label="Name" hint="In the menu and at the top of the page">
          <Input
            aria-label="Name of the section"
            maxLength={24}
            value={draft.name}
            onChange={(e) => set({ name: e.target.value })}
            className="w-52"
          />
        </Row>
        <Row label="Who has it">
          <Chips
            label="Who has the section"
            all={NETWORK_CATEGORIES}
            name={(c) => NETWORK_CATEGORY_LABELS[c]}
            on={(c) => !draft.notFor.includes(c)}
            onChange={(c, on) => set({ notFor: toggled(draft.notFor, c, !on) })}
          />
        </Row>
        <Row
          label="List everybody"
          hint="Every member of every workspace can be found, also before they open the section. Each person’s own privacy still decides what is shown."
        >
          <Switch
            checked={draft.listEveryone}
            onChange={(listEveryone) => set({ listEveryone })}
            label="List everybody"
          />
        </Row>
      </Card>

      <Card
        title="Parts of the section"
        hint="Switch a part on or off, and tap a kind of account to leave it out."
      >
        {NETWORK_PARTS.map((p) => {
          const rule = draft.parts[p];
          const put = (x: Partial<typeof rule>) =>
            set({ parts: { ...draft.parts, [p]: { ...rule, ...x } } });
          return (
            <div key={p} className="py-3">
              <div className="flex items-center gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-label font-normal text-text">{NETWORK_PART_INFO[p].label}</p>
                  <p className="text-meta text-text-muted">{NETWORK_PART_INFO[p].hint}</p>
                </div>
                <Switch
                  checked={rule.on}
                  onChange={(on) => put({ on })}
                  label={NETWORK_PART_INFO[p].label}
                />
              </div>
              {rule.on ? (
                <div className="mt-2">
                  <Chips
                    label={`Who has: ${NETWORK_PART_INFO[p].label}`}
                    all={NETWORK_CATEGORIES}
                    name={(c) => NETWORK_CATEGORY_LABELS[c]}
                    on={(c) => !rule.notFor.includes(c)}
                    onChange={(c, on) => put({ notFor: toggled(rule.notFor, c, !on) })}
                  />
                </div>
              ) : null}
            </div>
          );
        })}
      </Card>

      <Card
        title="Weekly connection requests"
        hint={`This week’s count starts again on ${resets}.`}
      >
        <Row label="Limit connection requests" hint="Off: people can send as many as they like">
          <Switch
            checked={weekly.on}
            onChange={(on) => set({ weekly: { ...weekly, on } })}
            label="Limit connection requests"
          />
        </Row>
        {weekly.on ? (
          <>
            <Row label="Requests a week" hint="For everybody without a number of their own below">
              <div className="flex items-center gap-1.5">
                {[10, 20].map((n) => (
                  <Button
                    key={n}
                    size="sm"
                    variant={weekly.limit === n ? 'primary' : 'secondary'}
                    aria-pressed={weekly.limit === n}
                    onClick={() => set({ weekly: { ...weekly, limit: n } })}
                  >
                    {n}
                  </Button>
                ))}
                <Num
                  label="Requests a week"
                  value={weekly.limit}
                  min={0}
                  max={1000}
                  onChange={(v) => set({ weekly: { ...weekly, limit: v ?? 0 } })}
                />
              </div>
            </Row>
            {NETWORK_CATEGORIES.map((c: NetworkCategory) => (
              <Row key={c} label={NETWORK_CATEGORY_LABELS[c]}>
                <Num
                  label={`Requests a week, ${NETWORK_CATEGORY_LABELS[c]}`}
                  value={weekly.byCategory[c]}
                  min={0}
                  max={1000}
                  placeholder={String(weekly.limit)}
                  onChange={(v) =>
                    set({
                      weekly: { ...weekly, byCategory: { ...weekly.byCategory, [c]: v } },
                    })
                  }
                />
              </Row>
            ))}
            <Row label="The week starts" hint="At midnight, in this time zone">
              <select
                aria-label="The week starts on"
                className={SELECT}
                value={weekly.resetDay}
                onChange={(e) => set({ weekly: { ...weekly, resetDay: Number(e.target.value) } })}
              >
                {DAYS.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </select>
              <select
                aria-label="Time zone"
                className={SELECT}
                value={weekly.timeZone}
                onChange={(e) => set({ weekly: { ...weekly, timeZone: e.target.value } })}
              >
                {[...new Set([weekly.timeZone, ...timeZones])].map((z) => (
                  <option key={z}>{z}</option>
                ))}
              </select>
            </Row>
          </>
        ) : null}
      </Card>

      <Card title="Messages with a request">
        <Row label="Longest message" hint="Characters, for every request">
          <Num
            label="Longest message"
            value={message.max}
            min={Math.max(20, message.min)}
            max={1000}
            onChange={(v) => set({ message: { ...message, max: v ?? 300 } })}
          />
        </Row>
        <Row label="Shortest message" hint="When somebody only takes requests with a message">
          <Num
            label="Shortest message"
            value={message.min}
            min={1}
            max={Math.min(300, message.max)}
            onChange={(v) => set({ message: { ...message, min: v ?? 10 } })}
          />
        </Row>
        <Row
          label="New profiles ask for a message"
          hint="Everybody can change this for themselves at any time"
        >
          <Switch
            checked={message.requiredByDefault}
            onChange={(requiredByDefault) => set({ message: { ...message, requiredByDefault } })}
            label="New profiles ask for a message"
          />
        </Row>
      </Card>

      <Card
        title="Notifications"
        hint="What people hear about. Nobody is told when they are declined."
      >
        {(
          [
            ['request', 'Somebody wants to connect'],
            ['accepted', 'A request was accepted'],
            ['cancelled', 'A request was withdrawn'],
            ['removed', 'A connection was removed'],
          ] as const
        ).map(([k, label]) => (
          <Row key={k} label={label}>
            <Switch
              checked={notifications[k]}
              onChange={(v) => set({ notifications: { ...notifications, [k]: v } })}
              label={label}
            />
          </Row>
        ))}
      </Card>

      <Card title="Protection against spam">
        <Row label="Protect people from spam">
          <Switch
            checked={antiSpam.on}
            onChange={(on) => set({ antiSpam: { ...antiSpam, on } })}
            label="Protect people from spam"
          />
        </Row>
        {antiSpam.on
          ? (
              [
                [
                  'askAgainDays',
                  'Days before asking the same person again',
                  'After a no or a withdrawn request',
                  0,
                  365,
                ],
                [
                  'perHour',
                  'Requests in one hour',
                  'More are stopped until the hour is over',
                  1,
                  200,
                ],
                [
                  'sameMessage',
                  'People who can get the same message in a day',
                  '0 doesn’t check',
                  0,
                  100,
                ],
                [
                  'declines',
                  'Declined requests in 30 days',
                  'More shows up under suspicious activity',
                  1,
                  500,
                ],
              ] as const
            ).map(([k, label, hint, min, max]) => (
              <Row key={k} label={label} hint={hint}>
                <Num
                  label={label}
                  value={antiSpam[k]}
                  min={min}
                  max={max}
                  onChange={(v) => set({ antiSpam: { ...antiSpam, [k]: v ?? min } })}
                />
              </Row>
            ))
          : null}
      </Card>

      <Card
        title="Privacy choices"
        hint="Who people can pick for each part of their profile. Everyone and Only me always stay. What somebody already chose keeps working."
      >
        <div className="pt-3">
          <Chips
            label="Privacy choices"
            all={PROFILE_AUDIENCES}
            name={(a) => PROFILE_AUDIENCE_LABELS[a].label}
            on={(a) => draft.audiences.includes(a)}
            locked={['everyone', 'nobody']}
            onChange={(a, on) => {
              const next = toggled(draft.audiences, a, on);
              set({ audiences: PROFILE_AUDIENCES.filter((x) => next.includes(x)) });
            }}
          />
        </div>
      </Card>

      <Workspaces
        rules={draft.workspaces}
        names={names}
        usual={weekly.on ? weekly.limit : null}
        onName={(id, name) => setNames((n) => ({ ...n, [id]: name }))}
        onChange={(workspaces) => set({ workspaces })}
      />
      <Suspicious online={online} />

      {changed ? (
        <div className="sticky bottom-3 z-10 flex items-center gap-2 rounded-2xl border border-border bg-surface p-3 shadow-lg">
          <p className="min-w-0 flex-1 text-label font-normal text-text-muted">
            {nameOk ? 'You have changes that are not saved.' : 'The section needs a name.'}
          </p>
          <Button size="sm" variant="ghost" onClick={() => setDraft(view.settings)}>
            Undo
          </Button>
          <Button
            size="sm"
            disabled={busy || !online || !nameOk}
            onClick={() => void save()}
            data-testid="save-network-settings"
          >
            <Save /> Save
          </Button>
        </div>
      ) : null}
    </div>
  );
}
const SELECT =
  'h-9 max-w-[14rem] rounded-lg border border-border bg-surface px-2.5 text-label font-normal text-text focus:border-accent focus:outline-none';

/** The section off, parts off or another limit for one workspace. */
function Workspaces({
  rules,
  names,
  usual,
  onName,
  onChange,
}: {
  rules: NetworkWorkspaceRule[];
  names: Record<string, string>;
  usual: number | null;
  onName: (id: string, name: string) => void;
  onChange: (rules: NetworkWorkspaceRule[]) => void;
}) {
  const api = usePlatformApi();
  const [q, setQ] = React.useState('');
  const [found, setFound] = React.useState<PlatformOrg[] | null>(null);
  React.useEffect(() => {
    if (!q.trim()) return setFound(null);
    let gone = false;
    const t = setTimeout(() => {
      api
        .orgs({ q: q.trim() } as Parameters<typeof api.orgs>[0])
        .then((r) => !gone && setFound(r.items))
        .catch(() => !gone && setFound([]));
    }, 250);
    return () => {
      gone = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  const put = (id: string, x: Partial<NetworkWorkspaceRule>) =>
    onChange(rules.map((r) => (r.tenantId === id ? { ...r, ...x } : r)));
  const free = found?.filter((o) => !rules.some((r) => r.tenantId === o.tenantId)).slice(0, 6);
  return (
    <Card title="One workspace" hint="Different rules for the people of a workspace you pick.">
      <div className="py-3">
        <div className="relative max-w-sm">
          <Search
            className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle"
            aria-hidden
          />
          <Input
            aria-label="Find a workspace"
            placeholder="Find a workspace"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="ps-9"
          />
        </div>
        {free ? (
          <ul className="mt-2 flex flex-wrap gap-2">
            {free.length ? (
              free.map((o) => (
                <li key={o.tenantId}>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      onName(o.tenantId, o.name);
                      onChange([
                        ...rules,
                        { tenantId: o.tenantId, off: false, partsOff: [], weekly: null },
                      ]);
                      setQ('');
                    }}
                  >
                    <Plus /> {o.name}
                  </Button>
                </li>
              ))
            ) : (
              <li className="text-meta text-text-muted">No other workspace matches.</li>
            )}
          </ul>
        ) : null}
      </div>
      {rules.map((r) => {
        const name = names[r.tenantId] ?? 'Workspace';
        return (
          <div key={r.tenantId} className="py-3" data-testid="network-workspace-rule">
            <div className="flex flex-wrap items-center gap-3">
              <p className="min-w-0 flex-1 truncate text-label text-text">{name}</p>
              <span className="text-meta text-text-muted">Has the section</span>
              <Switch
                checked={!r.off}
                onChange={(on) => put(r.tenantId, { off: !on })}
                label={`${name} has the section`}
              />
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={`Remove the rule for ${name}`}
                onClick={() => onChange(rules.filter((x) => x.tenantId !== r.tenantId))}
              >
                <Trash2 />
              </Button>
            </div>
            {r.off ? null : (
              <div className="mt-2 flex flex-col gap-2">
                <Chips
                  label={`Parts for ${name}`}
                  all={NETWORK_PARTS}
                  name={(p) => NETWORK_PART_INFO[p].label}
                  on={(p) => !r.partsOff.includes(p)}
                  onChange={(p, on) => put(r.tenantId, { partsOff: toggled(r.partsOff, p, !on) })}
                />
                {usual !== null ? (
                  <label className="flex items-center gap-2 text-meta text-text-muted">
                    Requests a week
                    <Num
                      label={`Requests a week, ${name}`}
                      value={r.weekly}
                      min={0}
                      max={1000}
                      placeholder={String(usual)}
                      onChange={(weekly) => put(r.tenantId, { weekly })}
                    />
                  </label>
                ) : null}
              </div>
            )}
          </div>
        );
      })}
    </Card>
  );
}

/** People whose requests look like spam. Their messages are never shown. */
function Suspicious({ online }: { online: boolean }) {
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const [items, setItems] = React.useState<NetworkAlert[] | null>(null);
  const [failed, setFailed] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const load = React.useCallback(async () => {
    try {
      const r = await apiRequest<NetworkAlert[]>('GET', '/v1/platform/network/alerts', {
        token: await getAccessToken(),
      });
      setItems(r);
      setFailed(null);
    } catch (e) {
      setFailed(errorText(e));
    }
  }, [getAccessToken]);
  React.useEffect(() => void load(), [load]);
  const pause = async (a: NetworkAlert, days: number) => {
    setBusy(a.id);
    try {
      await apiRequest('PUT', `/v1/platform/network/people/${a.person.userId}/pause`, {
        token: await getAccessToken(),
        body: { days },
      });
      toast({
        title: days ? `Requests are paused for ${days} days` : 'They can send requests again',
        tone: 'success',
      });
      await load();
    } catch (e) {
      toast({ title: 'That didn’t work', description: errorText(e), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card
      title="Suspicious activity"
      hint="People whose requests look like spam. What they wrote is not shown here."
    >
      {failed ? (
        <p className="py-3 text-label font-normal text-danger">{failed}</p>
      ) : !items ? (
        <p className="py-3 text-label font-normal text-text-muted">Loading…</p>
      ) : !items.length ? (
        <p className="flex items-center gap-2 py-3 text-label font-normal text-text-muted">
          <ShieldAlert className="size-4" aria-hidden /> Nothing to look at.
        </p>
      ) : (
        items.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center gap-3 py-3">
            <Avatar name={a.person.displayName} who={a.person.userId} size="sm" />
            <div className="min-w-0 flex-1 basis-48">
              <p className="truncate text-label font-normal text-text">
                {a.person.displayName} <span className="text-text-subtle">@{a.person.handle}</span>
              </p>
              <p className="text-meta text-text-muted">
                {NETWORK_ALERT_LABELS[a.kind]}
                {a.count > 1 ? `, ${a.count} times` : ''}.{' '}
                {a.pausedUntil
                  ? `Paused until ${new Date(a.pausedUntil).toLocaleDateString()}.`
                  : `Last on ${new Date(a.lastAt).toLocaleDateString()}.`}
              </p>
            </div>
            {a.pausedUntil ? (
              <Button
                size="sm"
                variant="secondary"
                disabled={!online || busy === a.id}
                onClick={() => void pause(a, 0)}
              >
                <Play /> Allow again
              </Button>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                disabled={!online || busy === a.id}
                onClick={() => void pause(a, 7)}
              >
                <Pause /> Pause for 7 days
              </Button>
            )}
          </div>
        ))
      )}
    </Card>
  );
}
