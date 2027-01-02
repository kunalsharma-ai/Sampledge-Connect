'use client';
import * as React from 'react';
import { Copy, Gift, Plus, QrCode, Star, Users } from 'lucide-react';
import {
  FEEDBACK_ABOUT_LABELS,
  FEEDBACK_FILTERS,
  FEEDBACK_FILTER_LABELS,
  LOYALTY_NEEDS,
  PointsByTeamSchema,
  dayName,
  rewardText,
  shopMoney,
  type FeedbackFilter,
  type FeedbackList,
  type FeedbackRow,
  type LoyaltyHome,
  type LoyaltyMember,
  type LoyaltyMemberList,
  type OpenClaim,
} from '@sampledge/contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  StateView,
  Textarea,
  cn,
  useToast,
} from '@sampledge/ui';
import { qrSvg } from '@/components/workspace/calendar/share-calendar';
import { RewardRow } from '@/components/loyalty/reward-row';
import { useBusinessChange } from '@/lib/business';
import { useLoyaltyApi, type LoyaltyApi } from '@/lib/loyalty';
import { Problem, shopError } from '@/lib/shop';
import { selectClass } from './chatbot-screen';
import { FeedbackSettingsForm, ProgrammeForm } from './loyalty-setup';
import { Ask, CustomerPicker, SureButton } from './shop-parts';

type Tab = 'overview' | 'members' | 'feedback' | 'programme' | 'questions';
const TABS: Record<Tab, string> = {
  overview: 'Overview',
  members: 'Members',
  feedback: 'Feedback',
  programme: 'Programme',
  questions: 'Feedback settings',
};
const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const plus = (n: number) => `${n > 0 ? '+' : ''}${n.toLocaleString()}`;
/** Copies a link and says so. */
function useCopy() {
  const { toast } = useToast();
  return (text: string) =>
    void navigator.clipboard
      .writeText(text)
      .then(() => toast({ title: 'Link copied', tone: 'success' }));
}

/** Business → Loyalty & Feedback (docs/loyalty.md). */
export function LoyaltyScreen({
  focusId,
  onFocusHandled,
  onOpenCrmContact,
}: {
  /** An answer to open: a low score somebody was told about. */
  focusId?: string | null;
  onFocusHandled?: () => void;
  onOpenCrmContact?: (id: string) => void;
}) {
  const api = useLoyaltyApi();
  const [home, setHome] = React.useState<LoyaltyHome | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<Tab>('overview');
  const [member, setMember] = React.useState<string | null>(null);
  const [lit, setLit] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    api.home().then(
      (h) => (setHome(h), setError(null)),
      (e) => setError(shopError(e)),
    );
  }, [api]);
  React.useEffect(load, [load]);
  useBusinessChange(['loyalty'], load);
  React.useEffect(() => {
    if (!focusId) return;
    setTab('feedback');
    setLit(focusId);
    onFocusHandled?.();
  }, [focusId, onFocusHandled]);
  const tabs = (Object.keys(TABS) as Tab[]).filter(
    (t) => home?.canManage || (t !== 'programme' && t !== 'questions'),
  );
  return (
    <main
      className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0"
      aria-label="Loyalty & Feedback"
      data-testid="loyalty-screen"
    >
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 md:px-6">
        <span className="grid size-9 place-items-center rounded-lg bg-[linear-gradient(135deg,var(--sec-from),var(--sec-via))] text-white shadow-sm">
          <Gift className="size-5" />
        </span>
        <div className="min-w-0">
          <h1 className="font-display text-h3 text-text">Loyalty & Feedback</h1>
          <p className="text-meta text-text-subtle">
            Points and rewards for customers, and what they say about you
          </p>
        </div>
      </header>
      {!home ? (
        <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />
      ) : (
        <>
          <div
            className="flex flex-wrap gap-1.5 border-b border-border px-4 py-2 md:px-6"
            role="tablist"
            aria-label="Loyalty & Feedback"
          >
            {tabs.map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={cn(
                  'h-8 rounded-full border px-3 text-label',
                  tab === t
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border text-text-muted',
                )}
              >
                {TABS[t]}
                {t === 'feedback' && home.lowOpen ? (
                  <span className="ms-1.5 rounded-full bg-danger px-1.5 text-meta text-white">
                    {home.lowOpen}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-auto p-4 md:p-6">
            <div className="mx-auto max-w-5xl">
              {tab === 'overview' ? (
                <Overview
                  api={api}
                  home={home}
                  onHome={setHome}
                  onTab={setTab}
                  onMember={setMember}
                />
              ) : tab === 'members' ? (
                <Members api={api} home={home} onMember={setMember} />
              ) : tab === 'feedback' ? (
                <Feedback api={api} home={home} lit={lit} onOpenCrmContact={onOpenCrmContact} />
              ) : tab === 'programme' ? (
                <ProgrammeForm api={api} home={home} onHome={setHome} />
              ) : (
                <FeedbackSettingsForm api={api} home={home} onHome={setHome} />
              )}
            </div>
          </div>
        </>
      )}
      {home && member ? (
        <MemberDialog
          api={api}
          home={home}
          id={member}
          onClose={() => setMember(null)}
          onOpenCrmContact={onOpenCrmContact}
        />
      ) : null}
    </main>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <dt className="text-meta text-text-muted">{label}</dt>
      <dd className="mt-1 font-display text-h3 tabular-nums text-text">{value}</dd>
      <dd className="text-meta text-text-subtle">{hint}</dd>
    </div>
  );
}

/** A page for customers: its link, and a code to print for the counter. */
function PageLink({ title, text, url }: { title: string; text: string; url: string }) {
  const copy = useCopy();
  const [svg, setSvg] = React.useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-4">
      <div className="min-w-0 flex-1">
        <h3 className="text-label font-semibold text-text">{title}</h3>
        <p className="text-meta text-text-subtle">{text}</p>
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="block truncate text-label text-accent hover:underline"
        >
          {url.replace(/^https?:\/\//, '')}
        </a>
      </div>
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" onClick={() => copy(url)}>
          <Copy /> Copy
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setSvg(qrSvg(url, '#111827'))}>
          <QrCode /> QR code
        </Button>
      </div>
      {svg ? (
        <Dialog open onOpenChange={(o) => !o && setSvg(null)}>
          <DialogContent title={title} description="Print it for the counter or the bill.">
            <div
              className="mx-auto w-56 rounded-xl bg-white p-3 [&_svg]:size-full"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
            <div className="mt-4 flex justify-center">
              <Button
                onClick={() => {
                  const at = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
                  const a = document.createElement('a');
                  a.href = at;
                  a.download = `${title}.svg`;
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(at), 1000);
                }}
              >
                Download
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

function Overview({
  api,
  home,
  onHome,
  onTab,
  onMember,
}: {
  api: LoyaltyApi;
  home: LoyaltyHome;
  onHome: (h: LoyaltyHome) => void;
  onTab: (t: Tab) => void;
  onMember: (id: string) => void;
}) {
  const { settings: s, feedback: f, scores } = home;
  const asks = f.afterOrder || f.afterBooking || f.afterChat || f.afterTicket || f.page;
  return (
    <div className="space-y-6">
      {!s.on ? (
        <div className="rounded-xl border border-border bg-surface p-5" data-testid="loyalty-start">
          <h2 className="text-h3 text-text">Thank customers who come back</h2>
          <p className="mt-1 max-w-2xl text-label text-text-muted">
            Customers collect {s.pointsName} with orders and bookings, reach levels and choose
            rewards. You decide all of it. {home.crm ? '' : LOYALTY_NEEDS}
          </p>
          {home.canManage ? (
            <Button className="mt-3" onClick={() => onTab('programme')}>
              Set up the programme
            </Button>
          ) : (
            <p className="mt-2 text-meta text-text-subtle">A Business manager can switch it on.</p>
          )}
        </div>
      ) : null}
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          label="Members"
          value={home.members.toLocaleString()}
          hint={s.on ? 'Programme is on' : 'Programme is off'}
        />
        <Tile
          label="Held by members"
          value={home.points.toLocaleString()}
          hint={`${s.pointsName} not used yet`}
        />
        <Tile
          label="Satisfied customers"
          value={scores.csat === null ? 'No answers' : `${scores.csat}%`}
          hint={`${scores.csatCount} answers in 90 days, 4 or 5 of 5`}
        />
        <Tile
          label="Recommendation (NPS)"
          value={scores.nps === null ? 'No answers' : plus(scores.nps)}
          hint={`${scores.npsCount} answers in 90 days, from -100 to 100`}
        />
      </dl>
      {home.lowOpen ? (
        <button
          type="button"
          onClick={() => onTab('feedback')}
          className="flex w-full items-center gap-3 rounded-xl border border-danger/40 bg-danger/10 p-4 text-start text-label text-text"
        >
          <Star className="size-5 text-danger" />
          {home.lowOpen === 1
            ? 'One customer was not happy, and nobody looked after it yet.'
            : `${home.lowOpen} customers were not happy, and nobody looked after it yet.`}
        </button>
      ) : null}
      {home.toHandOver.length ? (
        <section>
          <h2 className="mb-2 text-label font-semibold text-text">Gifts to hand over</h2>
          <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
            {home.toHandOver.map((c) => (
              <GiftRow key={c.id} api={api} c={c} onHome={onHome} onMember={onMember} />
            ))}
          </ul>
        </section>
      ) : null}
      {s.on || f.page ? (
        <section className="space-y-3">
          <h2 className="text-label font-semibold text-text">Pages for customers</h2>
          {s.on ? (
            <PageLink
              title="Points page"
              text="Customers join here, or get the link to their card by email."
              url={home.pointsUrl}
            />
          ) : null}
          {f.page ? (
            <PageLink
              title="Feedback page"
              text="Anybody with the link can say how it was."
              url={home.feedbackUrl}
            />
          ) : null}
        </section>
      ) : null}
      {!asks && home.canManage ? (
        <div className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-label font-semibold text-text">Ask customers how it was</h2>
          <p className="text-meta text-text-subtle">
            One short question after an order, a booking or a conversation.
          </p>
          <Button size="sm" variant="secondary" className="mt-2" onClick={() => onTab('questions')}>
            Choose when to ask
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function GiftRow({
  api,
  c,
  onHome,
  onMember,
}: {
  api: LoyaltyApi;
  c: OpenClaim;
  onHome: (h: LoyaltyHome) => void;
  onMember: (id: string) => void;
}) {
  const { toast } = useToast();
  const act = (what: 'given' | 'cancel') =>
    api.claim(c.id, what).then(
      (h) => {
        onHome(h);
        toast({
          title: what === 'given' ? 'Marked as handed over' : 'Cancelled, the points are back',
          tone: 'success',
        });
      },
      (e) => toast({ title: shopError(e), tone: 'danger' }),
    );
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3" data-testid="gift-row">
      <div className="min-w-0 flex-1">
        <p className="text-label text-text">{c.name}</p>
        <button
          type="button"
          className="text-meta text-text-subtle hover:underline"
          onClick={() => onMember(c.memberId)}
        >
          {c.memberName}, {day(c.at)}
        </button>
      </div>
      <Button size="sm" onClick={() => void act('given')}>
        Handed over
      </Button>
      <SureButton sure="Give the points back?" onSure={() => void act('cancel')}>
        Cancel
      </SureButton>
    </li>
  );
}

// ─── members ──────────────────────────────────────────────────────────────

function Members({
  api,
  home,
  onMember,
}: {
  api: LoyaltyApi;
  home: LoyaltyHome;
  onMember: (id: string) => void;
}) {
  const { toast } = useToast();
  const [q, setQ] = React.useState('');
  const [level, setLevel] = React.useState('');
  const [list, setList] = React.useState<LoyaltyMemberList | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const load = React.useCallback(() => {
    api.members(q.trim(), level).then(
      (l) => (setList(l), setError(null)),
      (e) => setError(shopError(e)),
    );
  }, [api, q, level]);
  React.useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);
  useBusinessChange(['loyalty'], load);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Input
          aria-label="Find a member"
          placeholder="Name, email, phone or card code"
          className="min-w-56 flex-1"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {home.settings.levels.length ? (
          <select
            aria-label="Level"
            className={cn(selectClass, 'w-44')}
            value={level}
            onChange={(e) => setLevel(e.target.value)}
          >
            <option value="">All levels</option>
            {home.settings.levels.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        ) : null}
        <Button disabled={!home.settings.on} onClick={() => setAdding(true)}>
          <Plus /> Add member
        </Button>
      </div>
      {!list ? (
        <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />
      ) : list.members.length ? (
        <>
          <ul
            className="divide-y divide-border rounded-xl border border-border bg-surface"
            data-testid="member-list"
          >
            {list.members.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => onMember(m.id)}
                  className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-start hover:bg-surface-raised"
                >
                  <span className="min-w-40 flex-1">
                    <span className="block truncate text-label text-text">{m.name}</span>
                    <span className="block truncate text-meta text-text-subtle">
                      {m.email ?? m.phone ?? 'No email or phone'}
                    </span>
                  </span>
                  <span className="font-mono text-meta text-text-muted">{m.code}</span>
                  {m.level ? <Badge tone="accent">{m.level}</Badge> : null}
                  <span className="w-28 text-end text-label font-semibold tabular-nums text-text">
                    {m.points.toLocaleString()} {home.settings.pointsName}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {list.total > list.members.length ? (
            <p className="text-meta text-text-subtle">
              The first {list.members.length} of {list.total}. Search to find the others.
            </p>
          ) : null}
        </>
      ) : (
        <StateView
          state="empty"
          title={q || level ? 'Nobody found' : 'No members yet'}
          description={
            q || level
              ? 'Try another name, email or card code.'
              : 'Customers join with a purchase, on the points page, or you add them.'
          }
        />
      )}
      {adding ? (
        <Dialog open onOpenChange={(o) => !o && setAdding(false)}>
          <DialogContent
            title="Add a member"
            description="They get the link to their card, unless they want no messages."
          >
            <CustomerPicker
              onPick={(c) =>
                void api.join(c.id).then(
                  (m) => {
                    setAdding(false);
                    onMember(m.id);
                  },
                  (e) => toast({ title: shopError(e), tone: 'danger' }),
                )
              }
            />
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

function MemberDialog({
  api,
  home,
  id,
  onClose,
  onOpenCrmContact,
}: {
  api: LoyaltyApi;
  home: LoyaltyHome;
  id: string;
  onClose: () => void;
  onOpenCrmContact?: (id: string) => void;
}) {
  const copy = useCopy();
  const [m, setM] = React.useState<LoyaltyMember | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [mode, setMode] = React.useState<'points' | 'reward' | null>(null);
  const load = React.useCallback(() => {
    api.member(id).then(setM, (e) => setError(shopError(e)));
  }, [api, id]);
  React.useEffect(load, [load]);
  useBusinessChange(['loyalty'], load);
  const s = home.settings;
  const money = (n: number) => shopMoney(n, home.currency);
  if (m && mode === 'points')
    return (
      <PointsDialog
        api={api}
        m={m}
        name={s.pointsName}
        onClose={() => setMode(null)}
        onDone={(x) => (setM(x), setMode(null))}
      />
    );
  if (m && mode === 'reward')
    return (
      <Dialog open onOpenChange={(o) => !o && setMode(null)}>
        <DialogContent
          title={`A reward for ${m.name}`}
          description={`${m.points.toLocaleString()} ${s.pointsName} to spend`}
        >
          <ul className="space-y-2">
            {s.rewards
              .filter((r) => r.active && (r.kind === 'gift' || home.has.orders))
              .map((r) => (
                <RewardRow
                  key={r.id}
                  title={r.name}
                  text={rewardText(r, money)}
                  points={r.points}
                  pointsName={s.pointsName}
                  disabled={r.points > m.points}
                  onTake={(key) =>
                    api.take(m.id, { rewardId: r.id, key }).then((x) => {
                      setM(x);
                      setMode(null);
                    })
                  }
                />
              ))}
          </ul>
        </DialogContent>
      </Dialog>
    );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={m?.name ?? 'Member'}
        description={m ? `Card ${m.code}, member since ${day(m.joinedAt)}` : 'Loading'}
        className="max-h-[92dvh] w-[min(640px,calc(100vw-2rem))]"
      >
        {!m ? (
          <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />
        ) : (
          <div className="space-y-5" data-testid="member-dialog">
            <div className="flex flex-wrap items-end gap-3">
              <p className="font-display text-display leading-none text-text">
                {m.points.toLocaleString()}{' '}
                <span className="text-label text-text-muted">{s.pointsName}</span>
              </p>
              {m.level ? <Badge tone="accent">{m.level}</Badge> : null}
              <p className="text-meta text-text-subtle">
                {m.earned.toLocaleString()} collected in all
                {m.brought ? `, brought ${m.brought} friend${m.brought > 1 ? 's' : ''}` : ''}
                {m.endsAt
                  ? `, end on ${dayName(m.endsAt, { dateStyle: 'medium' })} without a new purchase`
                  : ''}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={!s.on} onClick={() => setMode('points')}>
                Give or take {s.pointsName}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={!s.on || !s.rewards.some((r) => r.active)}
                onClick={() => setMode('reward')}
              >
                <Gift /> Give a reward
              </Button>
              <Button size="sm" variant="secondary" onClick={() => copy(m.link)}>
                <Copy /> Link to the card
              </Button>
              {onOpenCrmContact ? (
                <Button size="sm" variant="ghost" onClick={() => onOpenCrmContact(m.contactId)}>
                  <Users /> Open in the CRM
                </Button>
              ) : null}
            </div>
            {m.claims.length ? (
              <section>
                <h3 className="mb-1.5 text-label font-semibold text-text">Rewards</h3>
                <ul className="divide-y divide-border rounded-xl border border-border">
                  {m.claims.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                      <span className="min-w-0 flex-1 text-label text-text">{c.name}</span>
                      {c.code ? (
                        <span className="font-mono text-meta text-text-muted">{c.code}</span>
                      ) : null}
                      <Badge tone={c.state === 'ready' ? 'warning' : 'neutral'}>
                        {c.state === 'cancelled'
                          ? 'Cancelled'
                          : c.kind === 'gift'
                            ? c.state === 'ready'
                              ? 'To hand over'
                              : 'Handed over'
                            : c.codeUsed
                              ? 'Code used'
                              : c.endsAt && new Date(c.endsAt) < new Date()
                                ? 'Code ended'
                                : 'Code not used yet'}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            <section>
              <h3 className="mb-1.5 text-label font-semibold text-text">History</h3>
              {m.entries.length ? (
                <ul className="divide-y divide-border rounded-xl border border-border">
                  {m.entries.map((e) => (
                    <li key={e.id} className="flex items-center gap-3 px-3 py-2">
                      <span className="min-w-0 flex-1">
                        <span className="block text-label text-text">{e.text}</span>
                        <span className="block text-meta text-text-subtle">
                          {day(e.at)}
                          {e.byName ? `, ${e.byName}` : ''}
                        </span>
                      </span>
                      <span
                        className={cn(
                          'text-label font-semibold tabular-nums',
                          e.points > 0 ? 'text-success' : 'text-text-muted',
                        )}
                      >
                        {plus(e.points)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-meta text-text-subtle">Nothing yet.</p>
              )}
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function PointsDialog({
  api,
  m,
  name,
  onClose,
  onDone,
}: {
  api: LoyaltyApi;
  m: LoyaltyMember;
  name: string;
  onClose: () => void;
  onDone: (m: LoyaltyMember) => void;
}) {
  const [n, setN] = React.useState('');
  const [take, setTake] = React.useState(false);
  const [reason, setReason] = React.useState('');
  const [key] = React.useState(() => crypto.randomUUID());
  return (
    <Ask
      title={`Give or take ${name}`}
      description={`${m.name} has ${m.points.toLocaleString()}. Your name and the reason stay in the history.`}
      button={take ? 'Take' : 'Give'}
      onClose={onClose}
      onGo={async () => {
        const ok = PointsByTeamSchema.safeParse({ points: Number(n) * (take ? -1 : 1), reason, key }); // prettier-ignore
        if (!ok.success) throw new Problem(ok.error.issues[0]!.message);
        onDone(await api.give(m.id, ok.data));
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="What" htmlFor="p-what">
          <select
            id="p-what"
            className={selectClass}
            value={take ? 'take' : 'give'}
            onChange={(e) => setTake(e.target.value === 'take')}
          >
            <option value="give">Give</option>
            <option value="take">Take away</option>
          </select>
        </Field>
        <Field label={`How many ${name}`} htmlFor="p-n">
          <Input
            id="p-n"
            inputMode="numeric"
            value={n}
            onChange={(e) => setN(e.target.value.replace(/\D/g, '').slice(0, 7))}
          />
        </Field>
      </div>
      <Field label="Why" htmlFor="p-why" hint="Only your team sees this.">
        <Input
          id="p-why"
          maxLength={200}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
    </Ask>
  );
}

// ─── feedback ─────────────────────────────────────────────────────────────

function Feedback({
  api,
  home,
  lit,
  onOpenCrmContact,
}: {
  api: LoyaltyApi;
  home: LoyaltyHome;
  lit: string | null;
  onOpenCrmContact?: (id: string) => void;
}) {
  const { toast } = useToast();
  const [filter, setFilter] = React.useState<FeedbackFilter>(home.lowOpen ? 'open' : 'all');
  const [list, setList] = React.useState<FeedbackList | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [doing, setDoing] = React.useState<FeedbackRow | null>(null);
  const load = React.useCallback(() => {
    api.feedback(filter).then(
      (l) => (setList(l), setError(null)),
      (e) => setError(shopError(e)),
    );
  }, [api, filter]);
  React.useEffect(load, [load]);
  useBusinessChange(['loyalty'], load);
  const found = !!lit && !!list?.answers.some((a) => a.id === lit);
  React.useEffect(() => {
    if (found) document.getElementById(`answer-${lit}`)?.scrollIntoView({ block: 'center' });
  }, [found, lit]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Which answers">
        {FEEDBACK_FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={cn(
              'h-8 rounded-full border px-3 text-label',
              filter === f
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border text-text-muted',
            )}
          >
            {FEEDBACK_FILTER_LABELS[f]} {list ? list.counts[f] : ''}
          </button>
        ))}
      </div>
      {!list ? (
        <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />
      ) : list.answers.length ? (
        <ul className="space-y-3" data-testid="feedback-list">
          {list.answers.map((a) => (
            <li
              key={a.id}
              id={`answer-${a.id}`}
              className={cn(
                'rounded-xl border bg-surface p-4',
                a.id === lit ? 'border-accent ring-2 ring-accent/30' : 'border-border',
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  tone={
                    a.low
                      ? 'danger'
                      : a.score >= (a.question === 'csat' ? 4 : 9)
                        ? 'success'
                        : 'neutral'
                  }
                >
                  {a.score} of {a.question === 'csat' ? 5 : 10}
                </Badge>
                {a.contactId && onOpenCrmContact ? (
                  <button
                    type="button"
                    className="text-label font-semibold text-text hover:underline"
                    onClick={() => onOpenCrmContact(a.contactId!)}
                  >
                    {a.name || 'A customer'}
                  </button>
                ) : (
                  <span className="text-label font-semibold text-text">
                    {a.name || 'Without a name'}
                  </span>
                )}
                <span className="text-meta text-text-subtle">
                  {FEEDBACK_ABOUT_LABELS[a.about]}
                  {a.about === 'order' || a.about === 'page' ? '' : `: ${a.what}`}
                  {a.about === 'order' ? `: ${a.what.replace(/^Order /, '')}` : ''}, {day(a.at)}
                  {a.staffName ? `, with ${a.staffName}` : ''}
                </span>
              </div>
              {a.comment ? (
                <p className="mt-2 whitespace-pre-wrap text-body text-text">{a.comment}</p>
              ) : null}
              {a.about === 'page' && (a.name || a.email) ? (
                <p className="mt-1 text-meta text-text-subtle">
                  Typed on the open page{a.email ? `: ${a.email}` : ''}. Not checked.
                </p>
              ) : null}
              {a.done ? (
                <p className="mt-2 text-meta text-text-subtle">
                  Looked after by {a.done.byName}, {day(a.done.at)}
                  {a.done.note ? `: ${a.done.note}` : ''}{' '}
                  <button
                    type="button"
                    className="text-accent hover:underline"
                    onClick={() =>
                      void api
                        .done(a.id, false, '')
                        .then(load, (e) => toast({ title: shopError(e), tone: 'danger' }))
                    }
                  >
                    Open again
                  </button>
                </p>
              ) : a.low ? (
                <Button size="sm" variant="secondary" className="mt-3" onClick={() => setDoing(a)}>
                  Mark as looked after
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <StateView
          state="empty"
          title={filter === 'open' ? 'Nothing to look after' : 'No answers yet'}
          description={
            filter === 'open'
              ? 'Low scores appear here until somebody took care of them.'
              : 'Answers of customers appear here.'
          }
        />
      )}
      {doing ? (
        <DoneDialog
          onClose={() => setDoing(null)}
          onGo={async (note) => {
            await api.done(doing.id, true, note);
            setDoing(null);
            load();
          }}
        />
      ) : null}
    </div>
  );
}

function DoneDialog({
  onClose,
  onGo,
}: {
  onClose: () => void;
  onGo: (note: string) => Promise<void>;
}) {
  const [note, setNote] = React.useState('');
  return (
    <Ask
      title="Looked after"
      description="Write down what you did, for the rest of the team."
      button="Save"
      onClose={onClose}
      onGo={() => onGo(note)}
    >
      <Field label="What you did" htmlFor="d-note" hint="Optional">
        <Textarea
          id="d-note"
          rows={3}
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
    </Ask>
  );
}
