'use client';
import * as React from 'react';
import {
  ArrowLeft,
  BarChart3,
  CalendarDays,
  Lightbulb,
  Megaphone,
  PencilLine,
  Plus,
  Target,
} from 'lucide-react';
import {
  HUB_CAMPAIGN_FIGURES,
  HUB_CAMPAIGN_KINDS,
  HUB_POST_KIND_INFO,
  HUB_TEXT_MAX,
  HUB_TITLE_MAX,
  SOCIAL_PLATFORM_BY_ID,
  hubCampaignKind,
  uuidv7,
  type HubCampaign,
  type HubCampaignKind,
  type HubCampaignResults,
  type HubPost,
} from '@sampledge/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  Input,
  PersonLink,
  StateView,
  Switch,
  Textarea,
  cn,
} from '@sampledge/ui';
import { useHubActions, useHubCampaigns, useHubRead } from '@/lib/community-hub';
import { ConfirmDialog } from '../games/confirm-dialog';
import { errorText } from '../network/ui';
import { PlatformMark } from '../publishing/platform-ui';
import { selectClass } from '../workspace/work-ui';
import { CoverPicker, Field } from './hub-channel-form';
import { isoOf, localInput } from './hub-composer';
import { HubFeed, type HubFrame } from './hub-feed';
import { PillTabs } from './hub-leaderboard';
import { HubPostCard } from './hub-post-card';
import {
  CARD,
  Cover,
  HubEmpty,
  MentionBox,
  PersonFace,
  count,
  useNameable,
  namedIn,
  useRun,
} from './hub-ui';

const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
export const campaignWhen = (c: Pick<HubCampaign, 'state' | 'startsAt' | 'endsAt'>) =>
  c.state === 'upcoming'
    ? `Starts ${day(c.startsAt)}`
    : c.state === 'over'
      ? `Ended ${day(c.endsAt!)}`
      : c.endsAt
        ? `Until ${day(c.endsAt)}`
        : 'Running, no end date';

export function CampaignsSection({ frame, title }: { frame: HubFrame; title: string }) {
  const [state, setState] = React.useState<'current' | 'over'>('current');
  const [creating, setCreating] = React.useState(false);
  const list = useHubCampaigns(state);
  const make = list.canCreate ? (
    <Button onClick={() => setCreating(true)}>
      <Plus /> New campaign
    </Button>
  ) : null;
  return (
    <section className="space-y-4" data-testid="hub-campaigns">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-h2 text-text">{title}</h2>
          <p className="text-label font-normal text-text-muted">
            Share ideas, vote and take part in what the company is working on.
          </p>
        </div>
        {make}
      </div>
      <PillTabs
        label={title}
        tabs={
          [
            ['current', 'Now and next'],
            ['over', 'Past'],
          ] as const
        }
        value={state}
        onChange={setState}
      />
      {!list.items ? (
        <StateView
          state={list.error ? 'error' : 'loading'}
          title={list.error ? 'Couldn’t load the campaigns' : 'Loading campaigns'}
          description={list.error?.message}
          action={
            list.error ? <Button onClick={() => void list.refresh()}>Try again</Button> : undefined
          }
        />
      ) : list.items.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {list.items.map((c) => (
            <CampaignCard key={c.campaignId} campaign={c} frame={frame} />
          ))}
        </div>
      ) : (
        <HubEmpty
          icon={Megaphone}
          title={state === 'over' ? 'No past campaigns' : 'No campaigns right now'}
          text="A campaign collects ideas, votes and posts around one goal, in one or more channels."
          action={state === 'over' ? undefined : make}
        />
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
      {creating ? (
        <CampaignForm
          frame={frame}
          onClose={() => setCreating(false)}
          onDone={(c) => frame.go({ view: 'campaign', campaignId: c.campaignId })}
        />
      ) : null}
    </section>
  );
}

function CampaignCard({ campaign: c, frame }: { campaign: HubCampaign; frame: HubFrame }) {
  const kind = hubCampaignKind(c.kind);
  return (
    <button
      type="button"
      onClick={() => frame.go({ view: 'campaign', campaignId: c.campaignId })}
      className={cn(
        CARD,
        'sc-hub-in flex flex-col overflow-hidden text-left transition-shadow hover:shadow-md',
      )}
    >
      <Cover channel={{ cover: c.cover, coverUrl: null }} className="h-20 w-full">
        <span className="absolute bottom-3 left-4 rounded-full bg-black/55 px-2.5 py-1 text-meta text-white">
          {kind.emoji} {kind.label}
        </span>
      </Cover>
      <span className="flex flex-1 flex-col gap-1.5 p-4">
        <span className="line-clamp-2 text-h3 text-text">{c.title}</span>
        {c.goal ? (
          <span className="line-clamp-2 text-label font-normal text-text-muted">{c.goal}</span>
        ) : null}
        <span className="mt-auto pt-2 text-meta text-text-subtle">
          {campaignWhen(c)} · {count(c.counts.people, 'person', 'people')} ·{' '}
          {c.ideas ? count(c.counts.ideas, 'idea') : count(c.counts.posts, 'post')}
        </span>
      </span>
    </button>
  );
}

/** Beside the feed: what runs now. */
export function RunningCampaigns({ items, frame }: { items: HubCampaign[]; frame: HubFrame }) {
  if (!items.length) return null;
  return (
    <section className={cn(CARD, 'p-3')}>
      <h3 className="mb-2 flex items-center gap-1.5 px-1 text-label font-semibold text-text">
        <Megaphone className="size-4 text-accent" aria-hidden /> Take part
      </h3>
      <ul className="space-y-1">
        {items.map((c) => (
          <li key={c.campaignId}>
            <button
              type="button"
              onClick={() => frame.go({ view: 'campaign', campaignId: c.campaignId })}
              className="flex w-full items-center gap-2.5 rounded-lg px-1 py-1.5 text-left hover:bg-surface-raised"
            >
              <span
                className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-raised text-lg"
                aria-hidden
              >
                {hubCampaignKind(c.kind).emoji}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-label text-text">{c.title}</span>
                <span className="block text-meta text-text-subtle">{campaignWhen(c)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Tab = 'ideas' | 'posts' | 'about' | 'results';

export function CampaignPage({ id, frame }: { id: string; frame: HubFrame }) {
  const act = useHubActions();
  const run = useRun();
  const {
    data: c,
    error,
    set,
    refresh,
  } = useHubRead<HubCampaign>(`/campaigns/${id}`, ['campaigns', 'list', 'post']);
  const [picked, setTab] = React.useState<Tab | null>(null);
  const [open, setOpen] = React.useState<'idea' | 'edit' | 'end' | 'delete' | null>(null);
  const [ideas, setIdeas] = React.useState(0);
  const back = () => frame.go({ view: 'campaigns' });
  if (!c)
    return error ? (
      <StateView
        state="error"
        title="This campaign isn’t available"
        description="It was deleted, or it is in channels you can’t see."
        action={<Button onClick={back}>See all campaigns</Button>}
      />
    ) : (
      <StateView state="loading" title="Loading the campaign" />
    );
  const tab = picked ?? (c.ideas ? 'ideas' : 'posts');
  const home = frame.home.channels.find((x) => x.channelId === c.homeId);
  const mayPost =
    c.state === 'running'
      ? [
          home,
          ...frame.home.channels.filter((x) => c.channels.some((y) => y.channelId === x.channelId)),
        ].find((x) => x?.can.post)
      : undefined;
  const tabs: (readonly [Tab, string])[] = [
    ...(c.ideas ? [['ideas', `Ideas ${c.counts.ideas}`] as const] : []),
    ['posts', `Posts ${c.counts.posts}`],
    ['about', 'About'],
    ...(c.can.manage ? [['results', 'Results'] as const] : []),
  ];
  return (
    <div className="space-y-4" data-testid="hub-campaign">
      <section className={cn(CARD, 'overflow-hidden')}>
        <Cover channel={{ cover: c.cover, coverUrl: null }} className="h-28 sm:h-36">
          <button
            type="button"
            aria-label="Back"
            onClick={back}
            className="absolute left-3 top-3 rounded-full bg-black/45 p-2 text-white hover:bg-black/60"
          >
            <ArrowLeft className="size-4" />
          </button>
          <span className="absolute bottom-3 left-4 rounded-full bg-black/55 px-2.5 py-1 text-meta text-white">
            {hubCampaignKind(c.kind).emoji} {hubCampaignKind(c.kind).label}
          </span>
        </Cover>
        <div className="space-y-3 p-4 sm:p-6">
          <div>
            <h2 className="break-words text-h1 text-text">{c.title}</h2>
            {c.goal ? (
              <p className="mt-1 flex items-start gap-1.5 text-body text-text">
                <Target className="mt-1 size-4 shrink-0 text-accent" aria-hidden /> {c.goal}
              </p>
            ) : null}
          </div>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-text-muted">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="size-4" aria-hidden /> {campaignWhen(c)}
            </span>
            <span>{count(c.counts.people, 'person', 'people')} took part</span>
            <span className="rounded-full bg-accent-soft px-2.5 py-1 text-text">#{c.hashtag}</span>
          </p>
          <Goals campaign={c} />
          <div className="flex flex-wrap gap-2">
            {c.can.idea ? (
              <Button onClick={() => setOpen('idea')}>
                <Lightbulb /> Share an idea
              </Button>
            ) : null}
            {mayPost ? (
              <Button
                variant={c.can.idea ? 'outline' : 'primary'}
                onClick={() =>
                  frame.compose({ channelId: mayPost.channelId, text: `\n\n#${c.hashtag}` })
                }
              >
                <PencilLine /> Post with #{c.hashtag}
              </Button>
            ) : null}
            {c.can.manage ? (
              <>
                <Button variant="outline" onClick={() => setOpen('edit')}>
                  Edit
                </Button>
                {c.state === 'over' ? null : (
                  <Button variant="outline" onClick={() => setOpen('end')}>
                    End it now
                  </Button>
                )}
                <Button variant="ghost" onClick={() => setOpen('delete')}>
                  Delete
                </Button>
              </>
            ) : null}
          </div>
          {c.votesLeft !== null && c.ideas && c.voting && c.state === 'running' ? (
            <p className="text-meta text-text-muted">
              {c.votesLeft
                ? `You have ${count(c.votesLeft, 'vote')} left.`
                : 'You used all your votes. Take one back to vote for another idea.'}
            </p>
          ) : null}
        </div>
      </section>
      <PillTabs label="Campaign" tabs={tabs} value={tab} onChange={setTab} />
      {tab === 'ideas' ? (
        <HubFeed
          key={`ideas${ideas}`}
          frame={frame}
          query={{ view: 'ideas', campaignId: id }}
          inChannel
          empty={{
            title: 'No ideas yet',
            text: c.can.idea ? 'Yours can be the first.' : 'Ideas show here with their votes.',
          }}
        />
      ) : tab === 'posts' ? (
        <HubFeed
          frame={frame}
          query={{ view: 'latest', campaignId: id }}
          empty={{
            title: 'No posts yet',
            text: `Posts with #${c.hashtag} in the campaign’s channels show here.`,
          }}
        />
      ) : tab === 'about' ? (
        <section className={cn(CARD, 'space-y-5 p-4 sm:p-6')}>
          {c.about ? <p className="whitespace-pre-wrap text-body text-text">{c.about}</p> : null}
          <div>
            <h3 className="mb-2 text-label text-text">Channels</h3>
            <div className="flex flex-wrap gap-2">
              {c.channels.map((x) => (
                <Button
                  key={x.channelId}
                  size="sm"
                  variant="outline"
                  onClick={() => frame.go({ view: 'channel', channelId: x.channelId })}
                >
                  {x.name}
                </Button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <PersonFace person={c.owner} />
            <span>
              <span className="block text-meta text-text-subtle">Started by</span>
              <PersonLink
                userId={c.owner.userId}
                name={c.owner.name}
                className="text-label text-text"
              />
            </span>
          </div>
        </section>
      ) : (
        <Results campaign={c} frame={frame} />
      )}

      {open === 'idea' ? (
        <IdeaDialog
          campaign={c}
          onClose={() => setOpen(null)}
          onDone={() => {
            setTab('ideas');
            setIdeas((n) => n + 1);
            void refresh();
          }}
        />
      ) : null}
      {open === 'edit' ? (
        <CampaignForm frame={frame} edit={c} onClose={() => setOpen(null)} onDone={set} />
      ) : null}
      <ConfirmDialog
        open={open === 'end' || open === 'delete'}
        title={open === 'delete' ? 'Delete this campaign?' : 'End this campaign now?'}
        description={
          open === 'delete'
            ? 'Its page and results go. The posts and ideas stay in their channel.'
            : 'People can’t share ideas or vote any more. Everything stays readable.'
        }
        confirm={open === 'delete' ? 'Delete' : 'End it'}
        tone={open === 'delete' ? 'danger' : undefined}
        onClose={() => setOpen(null)}
        onConfirm={async () => {
          const ok =
            open === 'delete'
              ? await run(act.deleteCampaign(id).then(back), 'Couldn’t delete it', 'Deleted')
              : await run(
                  act.updateCampaign(id, { end: true }).then(set),
                  'Couldn’t end it',
                  'The campaign is over',
                );
          if (ok) setOpen(null);
        }}
      />
    </div>
  );
}

/** How far it is on the way to what it wants to reach. */
function Goals({ campaign: c }: { campaign: HubCampaign }) {
  const goals = (
    [
      ['people', 'people'],
      ['posts', 'posts'],
      ['ideas', 'ideas'],
    ] as const
  ).filter(([k]) => c.targets[k]);
  if (!goals.length) return null;
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {goals.map(([k, label]) => {
        const want = c.targets[k]!;
        const have = c.counts[k];
        return (
          <div key={k}>
            <p className="mb-1 text-meta text-text-muted">
              {have.toLocaleString()} of {want.toLocaleString()} {label}
            </p>
            <Bar value={have / want} label={`${label}: ${have} of ${want}`} />
          </div>
        );
      })}
    </div>
  );
}

const Bar = ({ value, label }: { value: number; label: string }) => (
  <span
    role="img"
    aria-label={label}
    className="block h-2 overflow-hidden rounded-full bg-surface-raised"
  >
    <span
      className="block h-full rounded-full bg-accent"
      style={{ width: `${Math.min(100, Math.max(0, value * 100))}%` }}
    />
  </span>
);

function Results({ campaign: c, frame }: { campaign: HubCampaign; frame: HubFrame }) {
  const {
    data: r,
    error,
    refresh,
  } = useHubRead<HubCampaignResults>(`/campaigns/${c.campaignId}/results`, ['campaigns', 'list']);
  const most = Math.max(1, ...(r?.days.map((d) => d.actions) ?? []));
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {HUB_CAMPAIGN_FIGURES.map((f) => (
          <div key={f.id} className={cn(CARD, 'p-3')}>
            <dt className="text-meta text-text-subtle">{f.label}</dt>
            <dd className="text-h2 tabular-nums text-text">{c.counts[f.id].toLocaleString()}</dd>
          </div>
        ))}
      </dl>
      {!r ? (
        <StateView
          state={error ? 'error' : 'loading'}
          title={error ? 'Couldn’t load the results' : 'Counting'}
          description={error?.message}
          action={error ? <Button onClick={() => void refresh()}>Try again</Button> : undefined}
        />
      ) : (
        <>
          {r.days.length ? (
            <section className={cn(CARD, 'p-4')}>
              <h3 className="mb-3 flex items-center gap-2 text-label font-semibold text-text">
                <BarChart3 className="size-4 text-accent" aria-hidden /> Day by day
              </h3>
              <ul
                className="max-h-72 space-y-2 overflow-y-auto"
                tabIndex={0}
                aria-label="Day by day"
              >
                {r.days.map((d) => (
                  <li key={d.day} className="grid grid-cols-[6rem_1fr_auto] items-center gap-3">
                    <span className="text-meta text-text-muted">{day(`${d.day}T12:00:00`)}</span>
                    <Bar value={d.actions / most} label={`${d.actions} actions`} />
                    <span className="text-meta tabular-nums text-text">
                      {count(d.people, 'person', 'people')}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {r.departments.length ? (
            <section className={cn(CARD, 'p-4')}>
              <h3 className="mb-3 text-label font-semibold text-text">Teams that took part</h3>
              <ul className="space-y-2">
                {r.departments.map((d) => (
                  <li
                    key={d.name}
                    className="grid grid-cols-[minmax(6rem,12rem)_1fr_auto] items-center gap-3"
                  >
                    <span className="truncate text-label font-normal text-text">{d.name}</span>
                    <Bar
                      value={d.people ? d.active / d.people : 0}
                      label={`${d.active} of ${d.people} people`}
                    />
                    <span className="text-meta tabular-nums text-text-muted">
                      {d.active} of {d.people}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {r.social ? (
            <section className={cn(CARD, 'p-4')}>
              <h3 className="text-label font-semibold text-text">On social media</h3>
              <p className="mb-3 text-meta text-text-muted">
                Company posts with #{c.hashtag}. These numbers come from the platforms and are not
                part of the ones above.
              </p>
              {r.social.length ? (
                <ul className="divide-y divide-border">
                  {r.social.map((p) => (
                    <li key={p.socialPostId} className="py-3">
                      <button
                        type="button"
                        className="min-h-6 text-left text-label text-text hover:underline"
                        onClick={() => frame.go({ view: 'social', postId: p.socialPostId })}
                      >
                        {p.text || 'Post without words'}
                      </button>
                      {p.accounts.map((a, i) => (
                        <p
                          key={i}
                          className="mt-1 flex flex-wrap items-center gap-2 text-meta text-text-muted"
                        >
                          <PlatformMark
                            platform={a.platform}
                            size="sm"
                            className="!size-4 !rounded"
                          />
                          {a.account || SOCIAL_PLATFORM_BY_ID[a.platform].name}:{' '}
                          {STATUS[a.status] ?? a.status}
                          {a.status === 'published' ? ` · ${reach(a.metrics)}` : ''}
                        </p>
                      ))}
                      {p.accounts.length ? null : (
                        <p className="mt-1 text-meta text-text-muted">Not sent to an account yet</p>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-label font-normal text-text-muted">
                  No company post uses the hashtag yet. Write one under Social media.
                </p>
              )}
            </section>
          ) : null}
          {r.topPosts.length ? (
            <>
              <h3 className="text-h3 text-text">What people liked most</h3>
              {r.topPosts.map((p) => (
                <HubPostCard
                  key={p.postId}
                  post={p}
                  handlers={{
                    go: frame.go,
                    onChange: () => void refresh(),
                    onEdit: (edit) => frame.compose({ edit }),
                    onRepost: (repost) => frame.compose({ repost }),
                  }}
                />
              ))}
            </>
          ) : null}
        </>
      )}
    </div>
  );
}
const STATUS: Record<string, string> = {
  draft: 'draft',
  queued: 'planned',
  publishing: 'being published',
  published: 'published',
  failed: 'failed',
  needs_action: 'needs a last step',
  canceled: 'canceled',
};
type Metrics = NonNullable<HubCampaignResults['social']>[number]['accounts'][number]['metrics'];
const reach = (m: Metrics) => {
  const parts = m
    ? (['views', 'likes', 'comments', 'shares'] as const).flatMap((k) =>
        m[k] === null ? [] : [`${m[k]!.toLocaleString()} ${k}`],
      )
    : [];
  return parts.join(', ') || 'numbers unavailable';
};

function IdeaDialog({
  campaign: c,
  onClose,
  onDone,
}: {
  campaign: HubCampaign;
  onClose: () => void;
  onDone: (p: HubPost | null) => void;
}) {
  const act = useHubActions();
  const clientId = React.useRef(uuidv7());
  const [title, setTitle] = React.useState('');
  const [text, setText] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);
  const place = c.channels.find((x) => x.channelId === c.homeId);
  const people = useNameable(c.homeId, place?.visibility !== 'invite');
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent
        title="Share an idea"
        description={`For “${c.title}”. Everyone in ${place?.name ?? 'the channel'} can read it${c.voting ? ' and vote' : ''}.`}
        onInteractOutside={(e) => (title || text) && e.preventDefault()}
      >
        <div className="space-y-3">
          <Input
            autoFocus
            value={title}
            maxLength={HUB_TITLE_MAX}
            aria-label="Your idea in one line"
            placeholder="Your idea in one line"
            onChange={(e) => setTitle(e.target.value)}
          />
          <MentionBox
            value={text}
            onChange={setText}
            people={people}
            maxLength={HUB_TEXT_MAX}
            aria-label="More about it"
            placeholder={HUB_POST_KIND_INFO.idea.placeholder}
            className="min-h-32"
          />
          {problem ? (
            <p role="alert" className="text-label font-normal text-danger">
              {problem}
            </p>
          ) : null}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!title.trim()}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setProblem(null);
              try {
                onDone(
                  await act.createPost({
                    clientId: clientId.current,
                    channelId: c.homeId,
                    kind: 'idea',
                    campaignId: c.campaignId,
                    title: title.trim(),
                    text: text.trim(),
                    mentionIds: namedIn(text, people),
                  }),
                );
                onClose();
              } catch (e) {
                setProblem(errorText(e));
              }
              setBusy(false);
            }}
          >
            Share it
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CampaignForm({
  frame,
  edit,
  onClose,
  onDone,
}: {
  frame: HubFrame;
  edit?: HubCampaign;
  onClose: () => void;
  onDone: (c: HubCampaign) => void;
}) {
  const act = useHubActions();
  const clientId = React.useRef(uuidv7());
  const mine = frame.home.channels.filter((c) => c.can.manage && !c.archived);
  const [f, setF] = React.useState(() => ({
    kind: edit?.kind ?? ('ideas' as HubCampaignKind),
    title: edit?.title ?? '',
    goal: edit?.goal ?? '',
    about: edit?.about ?? '',
    hashtag: edit?.hashtag ?? '',
    cover: edit?.cover ?? ('indigo' as const),
    homeId: edit?.homeId ?? (mine.length === 1 ? mine[0]!.channelId : ''),
    also: edit?.channels.map((c) => c.channelId).filter((id) => id !== edit.homeId) ?? [],
    startsAt: localInput(edit?.startsAt),
    endsAt: localInput(edit?.endsAt),
    ideas: edit?.ideas ?? true,
    voting: edit?.voting ?? true,
    votesEach: edit?.votesEach ?? 0,
    people: edit?.targets.people ?? 0,
    posts: edit?.targets.posts ?? 0,
    ideasGoal: edit?.targets.ideas ?? 0,
    tell: true,
  }));
  const [busy, setBusy] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);
  const patch = (p: Partial<typeof f>) => setF({ ...f, ...p });
  const whole = (v: string) => Math.max(0, Math.floor(Number(v) || 0));
  const save = async () => {
    if (!f.homeId) return setProblem('Choose the channel it lives in.');
    if (!f.title.trim()) return setProblem('Give the campaign a name.');
    if (!f.hashtag.trim()) return setProblem('Choose a hashtag.');
    setBusy(true);
    setProblem(null);
    const body = {
      kind: f.kind,
      title: f.title,
      goal: f.goal,
      about: f.about,
      hashtag: f.hashtag,
      cover: f.cover,
      channelIds: [f.homeId, ...f.also],
      endsAt: isoOf(f.endsAt),
      ideas: f.ideas,
      voting: f.voting,
      votesEach: f.votesEach || null,
      targets: { people: f.people || null, posts: f.posts || null, ideas: f.ideasGoal || null },
    };
    try {
      onDone(
        edit
          ? await act.updateCampaign(edit.campaignId, {
              ...body,
              ...(f.startsAt && f.startsAt !== localInput(edit.startsAt)
                ? { startsAt: isoOf(f.startsAt)! }
                : {}),
            })
          : await act.createCampaign({
              ...body,
              clientId: clientId.current,
              startsAt: isoOf(f.startsAt),
              tell: f.tell,
            }),
      );
      onClose();
    } catch (e) {
      setProblem(errorText(e));
    }
    setBusy(false);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent
        title={edit ? 'Edit the campaign' : 'New campaign'}
        className="flex w-[min(640px,calc(100vw-1rem))] flex-col overflow-hidden p-0"
        titleClassName="px-5 pt-5"
        bodyClassName="mt-3 flex min-h-0 flex-col"
        onInteractOutside={(e) => e.preventDefault()}
        data-testid="hub-campaign-form"
      >
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-4">
          <div
            role="radiogroup"
            aria-label="Kind of campaign"
            className="grid gap-2 sm:grid-cols-2"
          >
            {HUB_CAMPAIGN_KINDS.map((k) => (
              <button
                key={k.id}
                type="button"
                role="radio"
                aria-checked={f.kind === k.id}
                onClick={() => patch({ kind: k.id, ...(edit ? {} : { ideas: k.ideas }) })}
                className={cn(
                  'flex items-start gap-3 rounded-xl border p-3 text-left',
                  f.kind === k.id ? 'border-accent bg-accent-soft' : 'border-border',
                )}
              >
                <span className="text-xl" aria-hidden>
                  {k.emoji}
                </span>
                <span>
                  <span className="block text-label text-text">{k.label}</span>
                  <span className="block text-meta text-text-muted">{k.hint}</span>
                </span>
              </button>
            ))}
          </div>
          <Field label="Name">
            <Input
              value={f.title}
              maxLength={100}
              placeholder="A better website"
              onChange={(e) => patch({ title: e.target.value })}
            />
          </Field>
          <Field label="Goal" hint="What it should achieve, in one line.">
            <Input
              value={f.goal}
              maxLength={200}
              placeholder="Ten ideas we can build this spring"
              onChange={(e) => patch({ goal: e.target.value })}
            />
          </Field>
          <Field label="About it">
            <Textarea
              rows={4}
              maxLength={3000}
              value={f.about}
              onChange={(e) => patch({ about: e.target.value })}
            />
          </Field>
          <Field
            label="Hashtag"
            hint="Posts with it belong to the campaign, in its channels and on the company’s social media."
          >
            <Input
              value={f.hashtag}
              maxLength={51}
              placeholder="#betterwebsite"
              onChange={(e) => patch({ hashtag: e.target.value.replace(/\s/g, '') })}
            />
          </Field>
          <Field
            label="Channel"
            hint={edit ? 'This one stays, because its ideas are there.' : 'Ideas are shared here.'}
          >
            <select
              className={selectClass}
              value={f.homeId}
              disabled={!!edit}
              onChange={(e) =>
                patch({ homeId: e.target.value, also: f.also.filter((x) => x !== e.target.value) })
              }
            >
              <option value="">Choose a channel</option>
              {mine.map((c) => (
                <option key={c.channelId} value={c.channelId}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          {mine.length > 1 ? (
            <fieldset>
              <legend className="mb-1 text-label text-text">Also in</legend>
              <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
                {mine
                  .filter((c) => c.channelId !== f.homeId)
                  .map((c) => {
                    const on = f.also.includes(c.channelId);
                    return (
                      <button
                        key={c.channelId}
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          patch({
                            also: on
                              ? f.also.filter((x) => x !== c.channelId)
                              : [...f.also, c.channelId].slice(0, 19),
                          })
                        }
                        className={cn(
                          'h-8 rounded-full border px-3 text-meta',
                          on
                            ? 'border-accent bg-accent text-accent-fg'
                            : 'border-border text-text-muted hover:text-text',
                        )}
                      >
                        {c.name}
                      </button>
                    );
                  })}
              </div>
            </fieldset>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Starts" hint={edit ? undefined : 'Empty: right away.'}>
              <Input
                type="datetime-local"
                value={f.startsAt}
                onChange={(e) => patch({ startsAt: e.target.value })}
              />
            </Field>
            <Field label="Ends" hint="Empty: until you end it.">
              <Input
                type="datetime-local"
                value={f.endsAt}
                onChange={(e) => patch({ endsAt: e.target.value })}
              />
            </Field>
          </div>
          <div className="space-y-3 rounded-xl border border-border p-3">
            <Toggle
              label="Collect ideas"
              checked={f.ideas}
              onChange={(ideas) => patch({ ideas })}
            />
            {f.ideas ? (
              <Toggle
                label="People vote for ideas"
                checked={f.voting}
                onChange={(voting) => patch({ voting })}
              />
            ) : null}
            {f.ideas && f.voting ? (
              <Field label="Votes for each person" hint="0 means as many as they like.">
                <Input
                  type="number"
                  min={0}
                  max={50}
                  className="max-w-28"
                  value={f.votesEach}
                  onChange={(e) => patch({ votesEach: Math.min(50, whole(e.target.value)) })}
                />
              </Field>
            ) : null}
            {edit ? null : (
              <Toggle
                label="Tell the followers when it starts"
                checked={f.tell}
                onChange={(tell) => patch({ tell })}
              />
            )}
          </div>
          <fieldset>
            <legend className="mb-1 text-label text-text">What you want to reach (optional)</legend>
            <div className="grid grid-cols-3 gap-3">
              {(
                [
                  ['people', 'People'],
                  ['posts', 'Posts'],
                  ['ideasGoal', 'Ideas'],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="text-meta text-text-muted">
                  {label}
                  <Input
                    type="number"
                    min={0}
                    className="mt-1"
                    value={f[k] || ''}
                    onChange={(e) => patch({ [k]: whole(e.target.value) })}
                  />
                </label>
              ))}
            </div>
          </fieldset>
          <CoverPicker
            colorsOnly
            look={{ cover: f.cover, coverUrl: null }}
            onLook={(l) => patch({ cover: l.cover })}
          />
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3">
          {problem ? (
            <p role="alert" className="mr-auto text-label font-normal text-danger">
              {problem}
            </p>
          ) : null}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void save()}>
            {edit ? 'Save' : 'Create'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const Toggle = ({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) => (
  <div className="flex items-center justify-between gap-3 text-label text-text">
    {label}
    <Switch checked={checked} onChange={onChange} label={label} />
  </div>
);
