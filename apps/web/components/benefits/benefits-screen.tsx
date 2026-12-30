'use client';
import * as React from 'react';
import { Gift, Ticket, Wallet } from 'lucide-react';
import {
  BENEFIT_SOURCE_LABELS,
  txnSigned,
  type BenefitGame,
  type BenefitOrder,
  type BenefitPlay,
  type BenefitReward,
  type BenefitsHome,
  type RewardTxn,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, StateView, cn, useToast } from '@sampledge/ui';
import {
  benefitPicture,
  benefitReason,
  useBenefits,
  type BenefitFocus,
  type BenefitsApi,
} from '@/lib/benefits';
import { useStreaksApi } from '@/lib/streaks';
import { Counting } from '../rankings/kit';
import { PointsNote } from '../rewards/policy';
import { MyRewards, OrderDialog, Pills, TakeDialog } from './orders';
import { Bar, RewardCard, day, num, pts } from './parts';
import { TurnDialog, Wheel } from './turn';

/**
 * Rewards & Benefits (docs/rewards-benefits.md): what the points of SampConnect can be used for.
 * Everything here is set in MADP; this screen only shows it.
 */
type Tab = 'shop' | 'mine' | 'wallet';
const TABS = [
  { id: 'shop', label: 'Rewards', icon: Gift },
  { id: 'mine', label: 'My Rewards', icon: Ticket },
  { id: 'wallet', label: 'Points Wallet', icon: Wallet },
] as const;
const LOOK: [string, string] = ['#4C1D95', '#BE185D'];

export function BenefitsScreen({
  focus,
  onFocused,
}: {
  focus: BenefitFocus;
  onFocused: () => void;
}) {
  const { home, error, reload, api } = useBenefits();
  const { toast } = useToast();
  const [tab, setTab] = React.useState<Tab>('shop');
  const [version, setVersion] = React.useState(0);
  const [reward, setReward] = React.useState<BenefitReward | null>(null);
  const [order, setOrder] = React.useState<{ o: BenefitOrder; fresh?: boolean } | null>(null);
  const [turn, setTurn] = React.useState<{ game: BenefitGame | null; card: BenefitPlay | null }>();
  const [asking, setAsking] = React.useState<((ok: boolean) => void) | null>(null);
  const top = React.useRef<HTMLElement>(null);
  const changed = () => {
    setVersion((n) => n + 1);
    void reload();
  };
  const show = (t: Tab) => {
    setTab(t);
    top.current?.scrollTo?.({ top: 0 });
  };
  const openOrder = React.useCallback(
    async (id: string) => {
      setTab('mine');
      try {
        for (let before: string | undefined, i = 0; i < 5; i++) {
          const r = await api.mine('all', before);
          const o = r.items.find((x) => x.orderId === id);
          if (o) return setOrder({ o });
          if (!r.next) return;
          before = r.next;
        }
      } catch (e) {
        toast({ title: (e as Error).message, tone: 'danger' });
      }
    },
    [api, toast],
  );
  React.useEffect(() => {
    if (!focus) return;
    if (focus.orderId) void openOrder(focus.orderId);
    onFocused();
  }, [focus, onFocused, openOrder]);
  /** Goes on once the terms were agreed to; asks for them the first time. */
  const agreed = () =>
    home?.terms ? new Promise<boolean>((done) => setAsking(() => done)) : Promise.resolve(true);

  if (error && !home) {
    const why = benefitReason(error);
    return (
      <main className="flex min-w-0 flex-1 items-center justify-center p-6" data-testid="benefits">
        <StateView
          state={why ? 'empty' : 'error'}
          title={
            why === 'benefits_off'
              ? 'Rewards & Benefits opens soon'
              : why
                ? 'For adult members'
                : 'Rewards & Benefits didn’t load'
          }
          description={
            why === 'benefits_off'
              ? 'Your points are safe and keep adding up.'
              : (error as Error).message
          }
          action={why ? undefined : <Button onClick={() => void reload()}>Try again</Button>}
        />
      </main>
    );
  }
  return (
    <main
      ref={top}
      data-testid="benefits"
      className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden bg-bg pb-24 md:pb-6"
    >
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-3 sm:p-6">
        {!home ? (
          <div role="status" aria-label="Loading" className="grid gap-4">
            <div className="h-44 animate-pulse rounded-3xl bg-surface-raised" />
            <div className="h-64 animate-pulse rounded-3xl bg-surface-raised" />
          </div>
        ) : (
          <>
            <Hero
              home={home}
              onNext={() => {
                const r = home.rewards.find((x) => x.rewardId === home.next?.rewardId);
                if (r) setReward(r);
              }}
            />
            <div role="tablist" aria-label="Rewards & Benefits" className="flex gap-2">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  data-testid={`benefits-tab-${t.id}`}
                  onClick={() => show(t.id)}
                  className={cn(
                    'flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl border px-2 text-label font-bold transition',
                    tab === t.id
                      ? 'border-accent bg-accent text-accent-fg shadow-md'
                      : 'border-border bg-surface text-text hover:border-accent',
                  )}
                >
                  <t.icon aria-hidden className="size-4 max-sm:hidden" />
                  {t.label}
                  {t.id === 'mine' && home.mine.ready ? (
                    <span className="rounded-full bg-[#FDE047] px-1.5 text-[11px] font-black text-[#422006]">
                      {num(home.mine.ready)}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
            {tab === 'shop' ? (
              <Shop
                home={home}
                onReward={setReward}
                onTurn={(game, card) =>
                  void (card ? Promise.resolve(true) : agreed()).then(
                    (ok) => ok && setTurn({ game, card }),
                  )
                }
              />
            ) : tab === 'mine' ? (
              <MyRewards
                api={api}
                version={version}
                onOpen={(o) => setOrder({ o })}
                onShop={() => show('shop')}
              />
            ) : (
              <WalletTab home={home} />
            )}
          </>
        )}
      </div>
      {reward && home ? (
        <TakeDialog
          key={reward.rewardId}
          reward={home.rewards.find((r) => r.rewardId === reward.rewardId) ?? reward}
          colors={colorsOf(home, reward)}
          usable={home.wallet.usable}
          redeem={home.redeem}
          api={api}
          before={agreed}
          onClose={() => setReward(null)}
          onChanged={() => void reload()}
          onTaken={(t) => {
            setReward(null);
            setOrder({ o: t.order, fresh: true });
            changed();
          }}
        />
      ) : null}
      {order ? (
        <OrderDialog
          key={order.o.orderId}
          order={order.o}
          fresh={order.fresh}
          api={api}
          onClose={() => setOrder(null)}
          onChanged={changed}
        />
      ) : null}
      {turn && home ? (
        <TurnDialog
          // As it is now: points that come in while it is open count.
          game={home.games.find((g) => g.gameId === turn.game?.gameId) ?? turn.game}
          card={turn.card}
          closedPlaces={home.closedPlaces}
          api={api}
          onClose={() => setTurn(undefined)}
          onDone={changed}
          onOrder={(id) => {
            setTurn(undefined);
            void openOrder(id);
          }}
        />
      ) : null}
      {asking && home?.terms ? (
        <AgreeDialog
          terms={home.terms}
          api={api}
          onDone={(ok) => {
            asking(ok);
            setAsking(null);
            if (ok) void reload();
          }}
        />
      ) : null}
    </main>
  );
}

const colorsOf = (home: BenefitsHome, r: BenefitReward): [string, string] =>
  home.categories.find((c) => c.categoryId === r.categoryId)?.colors ?? LOOK;

function Hero({ home, onNext }: { home: BenefitsHome; onNext: () => void }) {
  const { wallet: w, next } = home;
  return (
    <header
      className="relative overflow-hidden rounded-3xl p-5 text-white shadow-lg sm:p-7"
      style={{ backgroundImage: `linear-gradient(120deg, ${LOOK[0]}, #86198F 55%, ${LOOK[1]})` }}
    >
      <span aria-hidden className="absolute -end-10 -top-16 size-52 rounded-full bg-white/10" />
      <span aria-hidden className="absolute -bottom-20 end-44 size-44 rounded-full bg-white/10" />
      <div className="relative flex flex-wrap items-center gap-4">
        <span aria-hidden className="sc-trophy text-6xl drop-shadow-lg">
          🎁
        </span>
        <div className="min-w-0 flex-1 basis-56">
          <h1 className="font-display text-h3 font-black">Rewards &amp; Benefits</h1>
          <p
            className="font-display text-[2.75rem] font-black leading-none"
            data-testid="benefit-usable"
          >
            <Counting n={w.usable} />
            <span className="ms-2 inline-block text-label font-bold">points to use</span>
          </p>
        </div>
        <PointsNote onColour about="all" />
      </div>
      {next ? (
        <button
          type="button"
          onClick={onNext}
          data-testid="benefit-next-reward"
          className="relative mt-4 grid w-full gap-1.5 rounded-2xl bg-black/25 p-3 text-start hover:bg-black/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <span className="flex flex-wrap justify-between gap-x-4 text-label">
            <b>Next: {next.title}</b>
            <span className="font-bold tabular-nums">Remaining: {pts(next.missing)}</span>
          </span>
          <Bar onColour done={w.usable} goal={next.points} label={`Points for ${next.title}`} />
        </button>
      ) : null}
    </header>
  );
}

function Shop({
  home,
  onReward,
  onTurn,
}: {
  home: BenefitsHome;
  onReward: (r: BenefitReward) => void;
  onTurn: (g: BenefitGame | null, card: BenefitPlay | null) => void;
}) {
  const [cat, setCat] = React.useState<string>('all');
  const cats = home.categories.filter((c) =>
    home.rewards.some((r) => r.categoryId === c.categoryId),
  );
  const at = cats.some((c) => c.categoryId === cat) ? cat : 'all';
  const shown = cats.filter((c) => at === 'all' || c.categoryId === at);
  const hasTurns = home.games.length + home.cards.length > 0;
  if (!home.rewards.length && !hasTurns)
    return (
      <StateView
        state="empty"
        title="New rewards are on their way"
        description={
          home.country
            ? 'There is nothing for your country yet. Your points keep adding up.'
            : 'Add your country in your profile: some rewards are only for some countries.'
        }
      />
    );
  return (
    <>
      {!home.redeem ? (
        <p role="note" className="rounded-2xl bg-surface-raised p-3 text-label text-text">
          Look around: points can be used soon.
        </p>
      ) : null}
      {hasTurns ? (
        <section aria-label="Scratch and spin" className="grid gap-3 sm:grid-cols-2">
          {home.cards.map((c) => (
            <TurnCard
              key={c.playId}
              colors={c.colors}
              title={c.title}
              text="Your card is waiting. Scratch it!"
              art={<span className="sc-trophy text-5xl">{c.emoji}</span>}
              button="Scratch it"
              onOpen={() => onTurn(null, c)}
            />
          ))}
          {home.games.map((g) => (
            <TurnCard
              key={g.gameId}
              colors={g.colors}
              title={g.title}
              text={g.description}
              art={
                g.kind === 'wheel' ? (
                  <Wheel parts={g.parts} to={null} moving={false} stopped={false} size={92} />
                ) : (
                  <Picture id={g.pictureId} emoji={g.emoji} />
                )
              }
              button={
                g.turns > 0 && !g.blocked
                  ? `${g.kind === 'wheel' ? 'Spin' : 'Scratch'}${g.turn === 'points' ? ` for ${pts(g.points)}` : g.turns > 1 ? ` (${num(g.turns)})` : ''}`
                  : 'See the prizes'
              }
              strong={g.turns > 0 && !g.blocked}
              onOpen={() => onTurn(g, null)}
            >
              {g.progress && g.turns < 1 ? (
                <span className="grid gap-1">
                  <Bar
                    onColour
                    done={g.progress.done}
                    goal={g.progress.goal}
                    label={`Points for ${g.title}`}
                  />
                  <span className="text-meta text-white">
                    Remaining: {pts(Math.max(0, g.progress.goal - g.progress.done))}. No points are
                    taken.
                  </span>
                </span>
              ) : null}
            </TurnCard>
          ))}
        </section>
      ) : null}
      {cats.length > 1 ? (
        <Pills
          label="Category"
          value={at}
          onChange={setCat}
          options={[
            { id: 'all', label: 'All' },
            ...cats.map((c) => ({ id: c.categoryId, label: `${c.emoji} ${c.name}` })),
          ]}
        />
      ) : null}
      {shown.map((c) => (
        <section key={c.categoryId} aria-label={c.name} className="grid gap-3">
          <Shelf c={c} />
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {home.rewards
              .filter((r) => r.categoryId === c.categoryId)
              .sort((a, b) => Number(b.featured) - Number(a.featured))
              .map((r, i) => (
                <RewardCard
                  key={r.rewardId}
                  r={r}
                  usable={home.wallet.usable}
                  colors={c.colors}
                  delay={Math.min(i, 8) * 40}
                  onOpen={() => onReward(r)}
                />
              ))}
          </ul>
        </section>
      ))}
      <p className="text-meta text-text-muted">
        Brands are shown because a voucher or an offer of theirs is here. They do not run
        SampConnect or its games.
      </p>
    </>
  );
}

function Picture({ id, emoji }: { id: string | null; emoji: string }) {
  const src = benefitPicture(id);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className="size-[92px] rounded-2xl object-cover" />
  ) : (
    <span className="sc-trophy text-5xl">{emoji}</span>
  );
}

function Shelf({ c }: { c: BenefitsHome['categories'][number] }) {
  const banner = benefitPicture(c.bannerId);
  const icon = benefitPicture(c.iconId);
  return (
    <div>
      {banner ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={banner} alt="" className="mb-3 max-h-40 w-full rounded-2xl object-cover" />
      ) : null}
      <h2 className="flex items-center gap-2 text-title font-black text-text">
        {icon ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={icon} alt="" className="size-7 rounded-lg object-contain" />
        ) : (
          <span aria-hidden>{c.emoji}</span>
        )}
        {c.name}
      </h2>
      {c.description ? <p className="text-meta text-text-muted">{c.description}</p> : null}
    </div>
  );
}

function TurnCard({
  colors,
  title,
  text,
  art,
  button,
  strong = true,
  onOpen,
  children,
}: {
  colors: [string, string];
  title: string;
  text: string;
  art: React.ReactNode;
  button: string;
  strong?: boolean;
  onOpen: () => void;
  children?: React.ReactNode;
}) {
  return (
    <div
      data-testid="benefit-turn-card"
      className="relative flex items-center gap-4 overflow-hidden rounded-3xl p-4 text-white shadow-md"
      // Darkened, so that white words can be read on any colour MADP chooses.
      style={{
        background: `linear-gradient(rgba(0,0,0,.45), rgba(0,0,0,.45)), linear-gradient(125deg, ${colors[0]}, ${colors[1]})`,
      }}
    >
      <span aria-hidden className="shrink-0">
        {art}
      </span>
      <div className="grid min-w-0 flex-1 gap-1.5">
        <h2 className="font-display text-title font-black leading-tight">{title}</h2>
        {text ? <p className="line-clamp-2 text-meta text-white">{text}</p> : null}
        {children}
        <button
          type="button"
          onClick={onOpen}
          className={cn(
            'mt-1 min-h-10 justify-self-start rounded-full px-5 text-label font-black transition hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
            strong ? 'bg-[#FDE047] text-[#422006]' : 'bg-black/40 text-white ring-1 ring-white/60',
          )}
        >
          {button}
          <span className="sr-only">: {title}</span>
        </button>
      </div>
    </div>
  );
}

function WalletTab({ home }: { home: BenefitsHome }) {
  const w = home.wallet;
  const boxes: [string, number, string?][] = [
    ['Earned in all', w.earned],
    ['Available', w.available],
    ['Used', w.redeemed],
    ['Pending', w.pending],
    ['Expired', w.expired],
    ...(w.locked
      ? ([['Only for looks and freezes', w.locked, 'From before Rewards & Benefits opened']] as [
          string,
          number,
          string,
        ][])
      : []),
  ];
  const most = Math.max(1, ...w.sources.map((s) => s.points));
  return (
    <section aria-label="Points Wallet" className="grid gap-4" data-testid="benefit-wallet">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {boxes.map(([label, n, hint]) => (
          <div key={label} className="rounded-2xl border border-border bg-surface p-3">
            <dt className="text-meta text-text-muted">{label}</dt>
            <dd className="font-display text-h3 font-black tabular-nums text-text">
              {num(n)}
              {hint ? (
                <span className="block font-sans text-[11px] font-normal text-text-muted">
                  {hint}
                </span>
              ) : null}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-meta text-text-muted">{w.expiry}</p>
      {w.sources.length ? (
        <div className="grid gap-2 rounded-2xl border border-border bg-surface p-4">
          <h2 className="text-label font-black text-text">Where your points come from</h2>
          <ul className="grid gap-2">
            {w.sources.map((s) => (
              <li key={s.id} className="grid gap-1 text-label text-text">
                <span className="flex justify-between">
                  <span className="font-normal">{BENEFIT_SOURCE_LABELS[s.id]}</span>
                  <b className="tabular-nums">{num(s.points)}</b>
                </span>
                <Bar
                  done={s.points}
                  goal={most}
                  label={`${BENEFIT_SOURCE_LABELS[s.id]}, beside the best one`}
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <History />
    </section>
  );
}

const KINDS = [
  { id: 'all', label: 'All' },
  { id: 'earned', label: 'Earned' },
  { id: 'redeemed', label: 'Used' },
  { id: 'pending', label: 'Pending' },
  { id: 'expired', label: 'Expired' },
] as const;
type Kind = (typeof KINDS)[number]['id'];
function History() {
  const api = useStreaksApi();
  const [type, setType] = React.useState<Kind>('all');
  const [list, setList] = React.useState<{ items: RewardTxn[]; next: string | null } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [more, setMore] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    setError(null);
    api.transactions({ type }).then(
      (r) => live && setList(r),
      (e) => live && setError((e as Error).message),
    );
    return () => {
      live = false;
    };
  }, [api, type]);
  const next = async () => {
    if (!list?.next) return;
    setMore(true);
    try {
      const r = await api.transactions({ type, before: list.next });
      setList({ items: [...list.items, ...r.items], next: r.next });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setMore(false);
    }
  };
  return (
    <div className="grid gap-3 rounded-2xl border border-border bg-surface p-4">
      <h2 className="text-label font-black text-text">History</h2>
      <Pills
        label="Which points"
        value={type}
        options={[...KINDS]}
        onChange={(t) => {
          setList(null);
          setType(t);
        }}
      />
      {error ? (
        <p role="alert" className="text-label text-danger">
          {error}
        </p>
      ) : !list ? (
        <div className="h-24 animate-pulse rounded-xl bg-surface-raised" />
      ) : !list.items.length ? (
        <p className="text-label font-normal text-text-muted">Nothing here yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {list.items.map((t) => {
            // The sign is the ledger's; the number is written like every other one here.
            const s = txnSigned(t).replace(/\d+/, num(t.amount));
            return (
              <li key={t.id} className="flex items-baseline gap-3 py-2" data-testid="wallet-row">
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-label text-text">{t.title}</b>
                  <span className="text-meta text-text-muted">
                    {day(t.at)}
                    {t.status !== 'completed' ? ` · ${t.status}` : ''}
                    {t.type === 'over_cap' ? ' · over the limit of the day, not added' : ''}
                  </span>
                </span>
                <b className="text-label tabular-nums text-text">{s}</b>
              </li>
            );
          })}
        </ul>
      )}
      {list?.next ? (
        <Button variant="secondary" size="sm" loading={more} onClick={() => void next()}>
          Show more
        </Button>
      ) : null}
    </div>
  );
}

function AgreeDialog({
  terms,
  api,
  onDone,
}: {
  terms: NonNullable<BenefitsHome['terms']>;
  api: BenefitsApi;
  onDone: (ok: boolean) => void;
}) {
  const [ok, setOk] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onDone(false)}>
      <DialogContent
        title="Before your first reward"
        className="max-w-lg"
        data-testid="benefit-terms"
      >
        <div className="grid gap-4">
          <p
            // A long text is scrolled with the keyboard too.
            tabIndex={0}
            className="max-h-64 overflow-y-auto whitespace-pre-line rounded-xl border border-border p-3 text-label font-normal text-text"
          >
            {terms.text}
          </p>
          <label className="flex items-start gap-2.5 text-label text-text">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-[var(--sc-accent)]"
              checked={ok}
              onChange={(e) => setOk(e.target.checked)}
            />
            I am 18 or older and I agree
          </label>
          {error ? (
            <p role="alert" className="text-label text-danger">
              {error}
            </p>
          ) : null}
          <Button
            disabled={!ok}
            loading={busy}
            data-testid="benefit-agree"
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await api.agree(terms.version);
                onDone(true);
              } catch (e) {
                setError((e as Error).message);
                setBusy(false);
              }
            }}
          >
            Agree and go on
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
