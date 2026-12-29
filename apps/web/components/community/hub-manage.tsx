'use client';
import * as React from 'react';
import { ArrowDown, ArrowUp, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import {
  COMMUNITY_SECTIONS,
  HUB_HISTORY,
  HUB_LIMIT_INFO,
  HUB_POWERS,
  HUB_RULES_MAX,
  HUB_RULE_ACTIONS,
  HUB_RULE_ACTION_INFO,
  SAFETY_REPORT_REASON_LABELS,
  uuidv7,
  type HubPowerWho,
  type HubReportItem,
  type HubRuleAction,
  type HubSettings,
} from '@sampledge/contracts';
import { Button, Input, StateView, Switch, Textarea, cn } from '@sampledge/ui';
import { useHubActions, useHubHistory, useHubLimited, useHubReports } from '@/lib/community-hub';
import { shortAgo } from '@/lib/posts';
import { selectClass } from '../workspace/work-ui';
import type { HubFrame } from './hub-feed';
import { LimitDialog, TakeAwayDialog, untilText } from './hub-moderate';
import { HubPostCard } from './hub-post-card';
import { CARD, HubEmpty, HubInfo, PersonFace, count, useRun } from './hub-ui';

const TABS = [
  ['queue', 'Queue'],
  ['people', 'Limited people'],
  ['history', 'History'],
  ['rules', 'Rules'],
] as const;

/** Looking after the channels you run: what waits, who is limited, what was done, and the rules. */
export function HubModeration({
  frame,
  title,
  onSaved,
}: {
  frame: HubFrame;
  title: string;
  onSaved: () => void;
}) {
  const [tab, setTab] = React.useState<(typeof TABS)[number][0]>('queue');
  return (
    <section className="space-y-4" data-testid="hub-moderation">
      <div>
        <h2 className="text-h2 text-text">{title}</h2>
        <p className="text-label font-normal text-text-muted">
          For the channels you look after. Everything done here is kept in the history.
        </p>
      </div>
      <div role="tablist" aria-label={title} className="scroll-fade-x flex gap-1.5 overflow-x-auto">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn(
              'h-9 shrink-0 rounded-full border px-3.5 text-label',
              tab === id
                ? 'border-accent bg-accent text-accent-fg'
                : 'border-border bg-surface text-text-muted hover:text-text',
            )}
          >
            {label}
            {id === 'queue' && frame.home.reported ? ` (${frame.home.reported})` : ''}
          </button>
        ))}
      </div>
      {tab === 'queue' ? (
        <Queue frame={frame} />
      ) : tab === 'people' ? (
        <LimitedPeople />
      ) : tab === 'history' ? (
        <History frame={frame} />
      ) : (
        <Rules frame={frame} onSaved={onSaved} />
      )}
    </section>
  );
}

/** What people reported and what a rule found, longest waiting first. */
function Queue({ frame }: { frame: HubFrame }) {
  const act = useHubActions();
  const run = useRun();
  const list = useHubReports();
  const [remove, setRemove] = React.useState<HubReportItem | null>(null);
  const [limit, setLimit] = React.useState<HubReportItem | null>(null);
  const decide = async (
    r: HubReportItem,
    decision: 'keep' | 'hide' | 'remove',
    ok: string,
    reason = '',
  ) => {
    if (!(await run(act.decide(r.targetId, { decision, reason }), 'Couldn’t save that', ok)))
      return;
    if (decision === 'hide') void list.refresh();
    else list.put(r.targetId, null);
  };
  const author = (r: HubReportItem) => (r.comment ?? r.post).author;
  return (
    <>
      {!list.items ? (
        <StateView state={list.error ? 'error' : 'loading'} description={list.error?.message} />
      ) : !list.items.length ? (
        <HubEmpty icon={ShieldCheck} title="Nothing to look at" text="No reports are waiting." />
      ) : (
        list.items.map((r) => (
          <article key={r.targetId} className={cn(CARD, 'space-y-3 p-4')} data-testid="hub-report">
            <h3 className="flex flex-wrap items-center gap-2 text-label font-semibold text-text">
              {r.comment ? 'Comment' : 'Post'} with {count(r.reports.length, 'report')}
              {r.hidden ? (
                <span className="rounded-full bg-warning/15 px-2 py-0.5 text-meta text-text">
                  Hidden while it waits
                </span>
              ) : null}
            </h3>
            <ul className="space-y-1 text-label font-normal text-text-muted">
              {r.reports.map((x, i) => (
                <li key={i}>
                  <span className="font-medium text-text">
                    {x.rule ?? SAFETY_REPORT_REASON_LABELS[x.reason]}
                  </span>
                  {x.details ? `: ${x.details}` : ''}
                  <span className="text-meta text-text-subtle">
                    {' '}
                    · {x.byName ?? 'Found by a rule'}, {shortAgo(x.at)}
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
            <div className="flex flex-wrap justify-end gap-2">
              {author(r).userId && author(r).userId !== frame.home.me.userId ? (
                <Button variant="ghost" onClick={() => setLimit(r)}>
                  Limit {author(r).name}
                </Button>
              ) : null}
              {r.hidden ? null : (
                <Button variant="outline" onClick={() => void decide(r, 'hide', 'Hidden')}>
                  Hide for now
                </Button>
              )}
              <Button
                variant="outline"
                onClick={() => void decide(r, 'keep', r.hidden ? 'It is back' : 'Kept')}
              >
                {r.hidden ? 'Show it again' : 'Keep it'}
              </Button>
              <Button variant="danger" onClick={() => setRemove(r)}>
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
      {remove ? (
        <TakeAwayDialog
          what={remove.comment ? 'comment' : 'post'}
          how="remove"
          onConfirm={(reason) => decide(remove, 'remove', 'Removed', reason)}
          onClose={() => setRemove(null)}
        />
      ) : null}
      {limit ? (
        <LimitDialog
          person={author(limit)}
          channel={limit.post.channel}
          onClose={() => setLimit(null)}
        />
      ) : null}
    </>
  );
}

function LimitedPeople() {
  const act = useHubActions();
  const run = useRun();
  const { manager } = React.useContext(HubInfo);
  const list = useHubLimited();
  if (!list.data)
    return <StateView state={list.error ? 'error' : 'loading'} description={list.error?.message} />;
  if (!list.data.items.length)
    return (
      <HubEmpty
        icon={ShieldCheck}
        title="Nobody is limited"
        text="You can limit someone from the menu of a post or comment."
      />
    );
  return (
    <ul className={cn(CARD, 'divide-y divide-border px-4')}>
      {list.data.items.map((l) => (
        <li key={l.id} className="flex flex-wrap items-center gap-3 py-3">
          <PersonFace person={l.person} />
          <span className="min-w-0 flex-1 basis-52">
            <span className="block text-label text-text">{l.person.name}</span>
            <span className="block text-meta text-text-muted">
              {HUB_LIMIT_INFO[l.limit].label} in {l.channel?.name ?? 'every channel'}{' '}
              {untilText(l.until)}
            </span>
            <span className="block text-meta text-text-subtle">
              {l.reason ? `${l.reason} · ` : ''}by {l.byName}, {shortAgo(l.at)}
            </span>
          </span>
          {l.channel || manager ? (
            <Button
              size="sm"
              variant="outline"
              aria-label={`Lift the limit of ${l.person.name}`}
              onClick={() =>
                void run(
                  act
                    .limitPerson(l.person.userId, {
                      channelId: l.channel?.channelId ?? null,
                      limit: null,
                    })
                    .then(() => list.refresh()),
                  'Couldn’t lift it',
                  `${l.person.name} can take part again`,
                )
              }
            >
              Lift
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function History({ frame }: { frame: HubFrame }) {
  const [channelId, setChannelId] = React.useState('');
  const list = useHubHistory(channelId && `channelId=${channelId}`);
  const mine = frame.home.channels.filter((c) => c.can.manage);
  return (
    <>
      <select
        className={cn(selectClass, 'max-w-xs')}
        aria-label="Channel"
        value={channelId}
        onChange={(e) => setChannelId(e.target.value)}
      >
        <option value="">Every channel you look after</option>
        {mine.map((c) => (
          <option key={c.channelId} value={c.channelId}>
            {c.name}
          </option>
        ))}
      </select>
      {!list.items ? (
        <StateView state={list.error ? 'error' : 'loading'} description={list.error?.message} />
      ) : !list.items.length ? (
        <HubEmpty
          icon={ShieldCheck}
          title="No decisions yet"
          text="What moderators do shows here, with who and when."
        />
      ) : (
        <ul className={cn(CARD, 'divide-y divide-border px-4')}>
          {list.items.map((h) => (
            <li key={h.id} className="flex gap-3 py-3">
              <PersonFace person={h.person} size="sm" />
              <div className="min-w-0 flex-1 text-label font-normal text-text">
                <p>
                  <span className="font-medium">{h.byName ?? 'A community rule'}</span>{' '}
                  {HUB_HISTORY[h.action]}{' '}
                  <span className="font-medium">
                    {h.target === 'person' ? h.person.name : `a ${h.target} by ${h.person.name}`}
                  </span>
                </p>
                {h.excerpt ? <p className="truncate text-text-muted">“{h.excerpt}”</p> : null}
                {h.reason ? <p className="text-text-muted">Reason: {h.reason}</p> : null}
                <p className="text-meta text-text-subtle">
                  {h.channel?.name ?? 'Every channel'} · {new Date(h.at).toLocaleString()}
                  {h.postId ? (
                    <>
                      {' · '}
                      <button
                        type="button"
                        className="font-medium text-accent hover:underline"
                        onClick={() => frame.go({ view: 'post', postId: h.postId })}
                      >
                        Open the post
                      </button>
                    </>
                  ) : null}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {list.next ? (
        <Button
          variant="ghost"
          className="w-full"
          loading={list.loadingMore}
          onClick={() => void list.loadMore()}
        >
          Show more
        </Button>
      ) : null}
    </>
  );
}

/** Prohibited content. People who manage the hub write it; channel admins read it. */
function Rules({ frame, onSaved }: { frame: HubFrame; onSaved: () => void }) {
  const act = useHubActions();
  const run = useRun();
  const now = frame.home.settings;
  const manager = frame.home.manager;
  const [rules, setRules] = React.useState(() =>
    now.rules.map((r) => ({ ...r, typed: r.words.join(', ') })),
  );
  const [autoHide, setAutoHide] = React.useState(now.autoHide);
  const [busy, setBusy] = React.useState(false);
  const patch = (i: number, p: Partial<(typeof rules)[number]>) =>
    setRules(rules.map((r, k) => (k === i ? { ...r, ...p } : r)));
  if (!manager)
    return now.rules.length ? (
      <ul className={cn(CARD, 'divide-y divide-border px-4')}>
        {now.rules.map((r) => (
          <li key={r.id} className="py-3">
            <p className="text-label text-text">{r.title}</p>
            {r.about ? <p className="text-label font-normal text-text-muted">{r.about}</p> : null}
            <p className="text-meta text-text-subtle">{HUB_RULE_ACTION_INFO[r.action].hint}</p>
          </li>
        ))}
      </ul>
    ) : (
      <HubEmpty
        icon={ShieldCheck}
        title="No rules yet"
        text="People who manage the hub can add them here."
      />
    );
  return (
    <>
      <div className={cn(CARD, 'space-y-4 p-4 sm:p-6')}>
        <div>
          <h3 className="text-h3 text-text">What isn’t allowed</h3>
          <p className="text-label font-normal text-text-muted">
            People can choose a rule when they report something. A rule with words also looks for
            them in new posts and comments. SampConnect’s own safety checks always run as well.
          </p>
        </div>
        {rules.map((r, i) => (
          <fieldset key={r.id} className="space-y-3 rounded-xl border border-border p-3">
            <legend className="sr-only">Rule {i + 1}</legend>
            <div className="flex gap-2">
              <Input
                value={r.title}
                maxLength={80}
                aria-label={`Name of rule ${i + 1}`}
                placeholder="Name, for example: No selling"
                onChange={(e) => patch(i, { title: e.target.value })}
              />
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Delete rule ${i + 1}`}
                onClick={() => setRules(rules.filter((_, k) => k !== i))}
              >
                <Trash2 />
              </Button>
            </div>
            <Input
              value={r.about}
              maxLength={300}
              aria-label={`Explanation of rule ${i + 1}`}
              placeholder="What it means (optional)"
              onChange={(e) => patch(i, { about: e.target.value })}
            />
            <label className="block text-label text-text">
              What happens
              <select
                className={cn(selectClass, 'mt-1')}
                value={r.action}
                onChange={(e) => patch(i, { action: e.target.value as HubRuleAction })}
              >
                {HUB_RULE_ACTIONS.map((a) => (
                  <option key={a} value={a}>
                    {HUB_RULE_ACTION_INFO[a].label}: {HUB_RULE_ACTION_INFO[a].hint}
                  </option>
                ))}
              </select>
            </label>
            {r.action === 'tell' ? null : (
              <label className="block text-label text-text">
                Words and phrases, with commas between them
                <Textarea
                  className="mt-1"
                  rows={2}
                  value={r.typed}
                  onChange={(e) => patch(i, { typed: e.target.value })}
                  placeholder="for sale, discount code"
                />
              </label>
            )}
          </fieldset>
        ))}
        {rules.length < HUB_RULES_MAX ? (
          <Button
            variant="outline"
            onClick={() =>
              setRules([
                ...rules,
                { id: uuidv7(), title: '', about: '', words: [], action: 'tell', typed: '' },
              ])
            }
          >
            <Plus /> Add a rule
          </Button>
        ) : null}
      </div>
      <label className={cn(CARD, 'block p-4 text-label text-text sm:p-6')}>
        Hide something by itself once this many people reported it
        <select
          className={cn(selectClass, 'mt-1 max-w-xs')}
          value={autoHide}
          onChange={(e) => setAutoHide(Number(e.target.value))}
        >
          <option value={0}>Never, a moderator decides</option>
          {[...new Set([1, 2, 3, 5, 10, 20, autoHide])]
            .filter(Boolean)
            .sort((a, b) => a - b)
            .map((n) => (
              <option key={n} value={n}>
                {count(n, 'person', 'people')}
              </option>
            ))}
        </select>
        <span className="mt-1 block text-meta font-normal text-text-subtle">
          It stays out of sight until a moderator looks at it.
        </span>
      </label>
      <Button
        loading={busy}
        onClick={async () => {
          setBusy(true);
          const next = rules.map(({ typed, ...r }) => ({
            ...r,
            words:
              r.action === 'tell'
                ? []
                : typed
                    .split(/[,\n]/)
                    .map((w) => w.trim())
                    .filter(Boolean),
          }));
          const ok = await run(
            act.saveSettings({ ...now, rules: next, autoHide }),
            'Couldn’t save the rules',
            'Saved',
          );
          setBusy(false);
          if (ok) onSaved();
        }}
      >
        Save
      </Button>
    </>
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
        <fieldset>
          <legend className="text-label text-text">Who can do what</legend>
          <p className="mb-2 text-meta text-text-subtle">
            People who manage the whole hub can always do all of this.
          </p>
          <ul className="divide-y divide-border rounded-xl border border-border">
            {HUB_POWERS.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5">
                <span className="min-w-44 flex-1">
                  <span className="block text-label text-text">{p.label}</span>
                  <span className="block text-meta text-text-subtle">{p.hint}</span>
                </span>
                <select
                  className={cn(selectClass, 'w-56')}
                  aria-label={p.label}
                  value={s.powers[p.id]}
                  onChange={(e) =>
                    setS({
                      ...s,
                      powers: { ...s.powers, [p.id]: e.target.value as HubPowerWho },
                    })
                  }
                >
                  <option value="admins">
                    {p.id === 'links' ? 'Company channel admins' : 'Channel admins'}
                  </option>
                  <option value="managers">Only hub managers</option>
                </select>
              </li>
            ))}
          </ul>
        </fieldset>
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
