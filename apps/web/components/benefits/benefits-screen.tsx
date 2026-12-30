'use client';
import * as React from 'react';
import { ArrowLeft, Gift, Ticket, Wallet } from 'lucide-react';
import {
  BENEFIT_SOURCE_LABELS,
  txnSigned,
  type BenefitArt,
  type BenefitCampaign,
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
  type OrdersView,
} from '@/lib/benefits';
import { useStreaksApi } from '@/lib/streaks';
import { Counting } from '../rankings/kit';
import { PointsNote } from '../rewards/policy';
import { MyRewards, OrderDialog, OrderList, Pills, TakeDialog } from './orders';
import { Art, Bar, RewardList, day, ends, kindOf, num, paint, pts, type Kind } from './parts';
import { TurnDialog, canTurn, turnsText, wayToTurn } from './turn';
import { Wheel } from './wheel';

/**
 * Rewards & Benefits (docs/rewards-benefits.md): what the points of SampConnect can be used for.
 * Everything here is set in MADP; this screen only shows it.
 */
type Tab = 'shop' | 'mine' | 'wallet';
const TABS = [
  { id: 'shop', label: 'Rewards', icon: Gift },
  { id: 'mine', label: 'My Rewards', icon: Ticket },
  { id: 'wallet', label: 'SampCoins Wallet', icon: Wallet },
] as const;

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
  const [view, setView] = React.useState<OrdersView>('ready');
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
              ? 'Your SampCoins are safe and keep adding up.'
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
            <Head
              home={home}
              onMine={(v) => {
                setView(v);
                show('mine');
              }}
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
                    'relative flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-2xl border px-2 text-label font-bold transition',
                    tab === t.id
                      ? 'border-accent bg-accent text-accent-fg shadow-md'
                      : 'border-border bg-surface text-text hover:border-accent',
                  )}
                >
                  <t.icon aria-hidden className="size-4 max-sm:hidden" />
                  {t.label}
                  {t.id === 'mine' && home.mine.ready ? (
                    <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[#FDE047] px-1 text-[11px] font-black text-[#422006] max-sm:absolute max-sm:-top-1.5 max-sm:end-1">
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
                onOrder={(o) => setOrder({ o })}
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
                view={view}
                onView={setView}
                waiting={home.mine.waiting}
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

/** The balance and what is mine, each a way in. */
function Head({
  home,
  onMine,
  onNext,
}: {
  home: BenefitsHome;
  onMine: (v: OrdersView) => void;
  onNext: () => void;
}) {
  const { wallet: w, next, mine, expiring } = home;
  const minis: { id: OrdersView; n: number; text: string }[] = [
    {
      id: 'gift_cards',
      n: mine.giftCards,
      text: mine.giftCards === 1 ? 'gift card' : 'gift cards',
    },
    { id: 'vouchers', n: mine.vouchers, text: mine.vouchers === 1 ? 'voucher' : 'vouchers' },
    { id: 'ready', n: expiring.length, text: expiring.length === 1 ? 'ends soon' : 'end soon' },
  ];
  return (
    <header className="rb-head relative overflow-hidden rounded-[28px] p-5 text-white shadow-lg sm:p-7">
      <div className="relative flex flex-wrap items-start justify-between gap-3">
        <h1 className="font-display text-h3 font-black">Rewards &amp; Benefits</h1>
        <PointsNote onColour about="all" />
      </div>
      <div className="mt-2 grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
        <p className="flex items-center gap-3">
          <Art art="coin" className="w-14 shrink-0 sm:w-16" />
          <span
            className="font-display text-[2.75rem] font-black leading-none tabular-nums sm:text-[3.4rem]"
            data-testid="benefit-usable"
          >
            <Counting n={w.usable} />
            <span className="mt-1 block font-sans text-label font-bold">SampCoins to use</span>
          </span>
        </p>
        <ul className="grid grid-cols-3 gap-2 md:w-[380px]">
          {minis.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => onMine(m.id)}
                className="size-full rounded-2xl bg-white/15 px-3 py-2.5 text-start text-meta font-semibold hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <b className="block font-display text-h3 font-black leading-tight tabular-nums">
                  {num(m.n)}
                </b>
                {m.text}
              </button>
            </li>
          ))}
        </ul>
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
          <Bar onColour done={w.usable} goal={next.points} label={`SampCoins for ${next.title}`} />
        </button>
      ) : null}
    </header>
  );
}

/** What of the shop is open: everything, one kind, one category or one campaign. */
type Filter = { kind: Kind | 'cat' | 'camp' | 'soon'; id: string; title: string; text: string };
const KINDS_OF: { kind: Kind; title: string; short: string; text: string; art: BenefitArt }[] = [
  { kind: 'gift', title: 'Gift cards', short: 'Gift cards', text: '', art: 'gift' },
  { kind: 'voucher', title: 'Exclusive vouchers', short: 'Vouchers', text: '', art: 'ticket' },
  {
    kind: 'deal',
    title: 'Partner deals',
    short: 'Deals',
    text: 'Offers of partners. A deal that leaves SampConnect says so.',
    art: 'bag',
  },
];
/** The usual categories have a drawing; another one takes that of its first reward. */
const CAT_ART: Record<string, BenefitArt> = {
  '🎁': 'gift',
  '🛍️': 'bag',
  '🍽️': 'food',
  '✈️': 'fly',
  '🎬': 'film',
  '🛋️': 'home',
  '🎓': 'book',
};

function Shop({
  home,
  onReward,
  onTurn,
  onOrder,
}: {
  home: BenefitsHome;
  onReward: (r: BenefitReward) => void;
  onTurn: (g: BenefitGame | null, card: BenefitPlay | null) => void;
  onOrder: (o: BenefitOrder) => void;
}) {
  const [filter, setFilter] = React.useState<Filter | null>(null);
  const [wheel, ...more] = [...home.games].sort(
    (a, b) =>
      Number(canTurn(b)) - Number(canTurn(a)) ||
      Number(!a.parts.length) - Number(!b.parts.length) ||
      Number(b.kind === 'wheel') - Number(a.kind === 'wheel'),
  );
  const hasTurns = home.games.length + home.cards.length > 0;
  if (!home.rewards.length && !hasTurns)
    return (
      <StateView
        state="empty"
        title="New rewards are on their way"
        description={
          home.country
            ? 'There is nothing for your country yet. Your SampCoins keep adding up.'
            : 'Add your country in your profile: some rewards are only for some countries.'
        }
      />
    );
  const first = (r: BenefitReward) => Number(r.out) * 4 - Number(r.featured) * 2 - Number(r.fresh);
  const all = [...home.rewards].sort((a, b) => first(a) - first(b));
  const soon = all.filter((r) => r.opensAt);
  const open = all.filter((r) => !r.opensAt);
  const usable = home.wallet.usable;
  const list = (kind: Kind, items: BenefitReward[], row = false) => (
    <RewardList kind={kind} items={items} usable={usable} onReward={onReward} row={row} />
  );
  const cats = home.categories.filter((c) => all.some((r) => r.categoryId === c.categoryId));
  if (filter) {
    const items = all.filter((r) =>
      filter.kind === 'cat'
        ? r.categoryId === filter.id
        : filter.kind === 'camp'
          ? r.campaignId === filter.id
          : filter.kind === 'soon'
            ? r.opensAt
            : kindOf(r) === filter.kind,
    );
    const games =
      filter.kind === 'camp' ? home.games.filter((g) => g.campaignId === filter.id) : [];
    return (
      <section aria-label={filter.title} className="grid gap-4" data-testid="benefit-filter">
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="All rewards"
            onClick={() => setFilter(null)}
            className="grid size-11 shrink-0 place-items-center rounded-full border border-border bg-surface text-text hover:border-accent"
          >
            <ArrowLeft className="size-5 rtl:-scale-x-100" />
          </button>
          <div className="min-w-0">
            <h2 className="font-display text-h3 font-black text-text">{filter.title}</h2>
            {filter.text ? <p className="text-label text-text-muted">{filter.text}</p> : null}
          </div>
        </div>
        {games.map((g) => (
          <SpinHero key={g.gameId} g={g} onOpen={() => onTurn(g, null)} />
        ))}
        {KINDS_OF.map((k) => {
          const some = items.filter((r) => kindOf(r) === k.kind);
          return some.length ? <div key={k.kind}>{list(k.kind, some)}</div> : null;
        })}
        {!items.length && !games.length ? (
          <StateView state="empty" title="Nothing here right now" />
        ) : null}
      </section>
    );
  }
  return (
    <>
      {!home.redeem ? (
        <p role="note" className="rounded-2xl bg-surface-raised p-3 text-label text-text">
          Look around: SampCoins can be used soon.
        </p>
      ) : null}
      {home.campaigns.length ? (
        <ul className="rb-row -mx-3 flex snap-x scroll-px-3 gap-3 overflow-x-auto px-3 sm:mx-0 sm:px-0">
          {home.campaigns.map((c) => (
            <CampaignBanner
              key={c.campaignId}
              c={c}
              wide={home.campaigns.length === 1}
              onOpen={() =>
                setFilter({
                  kind: 'camp',
                  id: c.campaignId,
                  title: c.title,
                  text: c.description,
                })
              }
            />
          ))}
        </ul>
      ) : null}
      {hasTurns ? (
        <section aria-label="Spin and win" className="grid gap-3">
          {wheel ? <SpinHero g={wheel} onOpen={() => onTurn(wheel, null)} /> : null}
          {home.cards.length + more.length ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {home.cards.map((c) => (
                <TurnCard
                  key={c.playId}
                  colors={c.colors}
                  title={c.title}
                  text="Your card is waiting. Scratch it!"
                  button="Scratch it"
                  onOpen={() => onTurn(null, c)}
                />
              ))}
              {more.map((g) => (
                <TurnCard
                  key={g.gameId}
                  colors={g.colors}
                  title={g.title}
                  text={turnsText(g)}
                  parts={g.kind === 'wheel' ? g.parts : undefined}
                  pictureId={g.pictureId}
                  button={goWord(g)}
                  strong={canTurn(g)}
                  progress={wayToTurn(g)}
                  onOpen={() => onTurn(g, null)}
                />
              ))}
            </div>
          ) : null}
        </section>
      ) : null}
      <nav aria-label="Categories">
        <ul className="rb-row -mx-3 flex gap-2.5 overflow-x-auto px-3 py-1 sm:mx-0 sm:flex-wrap sm:px-0">
          {KINDS_OF.filter((k) => all.some((r) => kindOf(r) === k.kind)).map((k) => (
            <Tile
              key={k.kind}
              label={k.short}
              art={k.art}
              color="#8A19B5"
              onOpen={() => setFilter({ kind: k.kind, id: '', title: k.title, text: k.text })}
            />
          ))}
          {cats.map((c) => (
            <Tile
              key={c.categoryId}
              label={c.name}
              picture={benefitPicture(c.iconId)}
              art={CAT_ART[c.emoji] ?? all.find((r) => r.categoryId === c.categoryId)!.art}
              color={c.colors[0]}
              onOpen={() =>
                setFilter({ kind: 'cat', id: c.categoryId, title: c.name, text: c.description })
              }
            />
          ))}
        </ul>
      </nav>
      {KINDS_OF.map((k) => {
        const some = open.filter((r) => kindOf(r) === k.kind);
        const few = some.slice(0, 6);
        return some.length ? (
          <Section
            key={k.kind}
            title={k.title}
            onAll={
              some.length > few.length
                ? () => setFilter({ kind: k.kind, id: '', title: k.title, text: k.text })
                : undefined
            }
          >
            {list(k.kind, few, true)}
          </Section>
        ) : null;
      })}
      {soon.length ? (
        <Section title="Coming soon">
          {KINDS_OF.map((k) => {
            const some = soon.filter((r) => kindOf(r) === k.kind);
            return some.length ? (
              <React.Fragment key={k.kind}>{list(k.kind, some, true)}</React.Fragment>
            ) : null;
          })}
        </Section>
      ) : null}
      {home.expiring.length ? (
        <Section title="Use these soon">
          <OrderList items={home.expiring} onOpen={onOrder} />
        </Section>
      ) : home.recent.length ? (
        <Section title="Your latest rewards">
          <OrderList items={home.recent.slice(0, 4)} onOpen={onOrder} />
        </Section>
      ) : null}
      <p className="text-meta text-text-muted">
        Brands are shown because a voucher or an offer of theirs is here. They do not run
        SampConnect or its games.
      </p>
    </>
  );
}

function Section({
  title,
  onAll,
  children,
}: {
  title: string;
  onAll?: () => void;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="grid gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-h3 font-black text-text">{title}</h2>
        {onAll ? (
          <button
            type="button"
            onClick={onAll}
            className="min-h-9 text-label font-bold text-text underline underline-offset-4"
          >
            See all<span className="sr-only">: {title}</span>
          </button>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function Tile({
  label,
  art,
  picture,
  color,
  onOpen,
}: {
  label: string;
  art: BenefitArt;
  picture?: string | null;
  color: string;
  onOpen: () => void;
}) {
  return (
    <li className="w-[76px] shrink-0">
      <button
        type="button"
        onClick={onOpen}
        className="grid w-full justify-items-center gap-1.5 rounded-2xl text-center text-meta font-semibold leading-tight text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span
          className="grid size-[62px] place-items-center rounded-[20px] p-2.5"
          style={{ background: `color-mix(in srgb, ${color} 20%, var(--sc-color-surface))` }}
        >
          {picture ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={picture} alt="" className="size-full object-contain" />
          ) : (
            <Art art={art} className="w-full" />
          )}
        </span>
        {label}
      </button>
    </li>
  );
}

function CampaignBanner({
  c,
  wide,
  onOpen,
}: {
  c: BenefitCampaign;
  wide: boolean;
  onOpen: () => void;
}) {
  const picture = benefitPicture(c.pictureId);
  return (
    <li className={cn('shrink-0 snap-start', wide ? 'w-full' : 'w-[88%] sm:w-[48%]')}>
      <button
        type="button"
        data-testid="benefit-campaign"
        onClick={onOpen}
        className="relative flex min-h-[104px] w-full items-center overflow-hidden rounded-[24px] p-4 pe-28 text-start text-white shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        style={paint(c.colors)}
      >
        {picture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={picture} alt="" className="absolute inset-y-0 end-0 h-full w-28 object-cover" />
        ) : (
          <Art art={c.art} className="absolute -bottom-2 end-3 w-24" />
        )}
        <span className="grid gap-1">
          <b className="font-display text-title font-black leading-tight">{c.title}</b>
          {c.description ? <span className="line-clamp-2 text-label">{c.description}</span> : null}
          {c.until ? <span className="text-meta font-bold">{ends(c.until).text}</span> : null}
        </span>
      </button>
    </li>
  );
}

const goWord = (g: BenefitGame) =>
  canTurn(g)
    ? `${g.kind === 'wheel' ? 'Spin now' : 'Get a card'}${g.turn === 'points' ? ` for ${pts(g.points)}` : ''}`
    : 'See the prizes';

/** The first wheel, large. */
function SpinHero({ g, onOpen }: { g: BenefitGame; onOpen: () => void }) {
  const ready = canTurn(g);
  const way = wayToTurn(g);
  const picture = benefitPicture(g.pictureId);
  return (
    <div
      data-testid="benefit-turn-card"
      className="rb-hero relative min-h-[190px] overflow-hidden rounded-[26px] text-white sm:min-h-[230px]"
    >
      <span
        aria-hidden
        className="absolute -end-14 -top-3 w-[230px] sm:end-6 sm:top-3 sm:w-[260px] lg:end-16"
      >
        {g.kind === 'wheel' ? (
          <Wheel parts={g.parts} />
        ) : picture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={picture} alt="" className="mt-6 w-40 rounded-2xl" />
        ) : (
          <Art art="gift" className="mt-6 w-40" />
        )}
      </span>
      <div className="relative grid w-[56%] content-start gap-2 p-5 sm:w-[60%] sm:p-7">
        <h2 className="font-display text-[1.65rem] font-black leading-[1.05] sm:text-h1">
          {g.title}
        </h2>
        <p className="text-label sm:text-body">{turnsText(g)}</p>
        {way ? (
          <Bar
            onColour
            done={way.done}
            goal={way.goal}
            label={`Towards your next turn, ${g.title}`}
          />
        ) : null}
        <button
          type="button"
          onClick={onOpen}
          className={cn(
            'mt-1 min-h-11 justify-self-start rounded-full px-5 text-label font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
            ready ? 'rb-gold' : 'bg-black/40 ring-1 ring-white/60',
          )}
        >
          {goWord(g)}
          <span className="sr-only">: {g.title}</span>
        </button>
      </div>
    </div>
  );
}

function TurnCard({
  colors,
  title,
  text,
  parts,
  pictureId,
  button,
  strong = true,
  progress,
  onOpen,
}: {
  colors: [string, string];
  title: string;
  text: string;
  /** A wheel shows itself; else a card. */
  parts?: BenefitGame['parts'];
  pictureId?: string | null;
  button: string;
  strong?: boolean;
  progress?: BenefitGame['progress'];
  onOpen: () => void;
}) {
  const picture = benefitPicture(pictureId ?? null);
  return (
    <div
      data-testid="benefit-turn-card"
      className="relative flex items-center gap-4 overflow-hidden rounded-[24px] p-4 text-white shadow-md"
      style={paint(colors, 'all')}
    >
      <span aria-hidden className="w-24 shrink-0">
        {parts ? (
          <Wheel parts={parts} />
        ) : picture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={picture} alt="" className="aspect-square w-full rounded-2xl object-cover" />
        ) : (
          <Art art="gift" className="sc-trophy w-full" />
        )}
      </span>
      <div className="grid min-w-0 flex-1 gap-1.5">
        <h2 className="font-display text-title font-black leading-tight">{title}</h2>
        {text ? <p className="line-clamp-2 text-label">{text}</p> : null}
        {progress ? (
          <Bar
            onColour
            done={progress.done}
            goal={progress.goal}
            label={`Towards your next turn, ${title}`}
          />
        ) : null}
        <button
          type="button"
          onClick={onOpen}
          className={cn(
            'mt-1 min-h-10 justify-self-start rounded-full px-5 text-label font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
            strong ? 'rb-gold' : 'bg-black/40 ring-1 ring-white/60',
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
    <section aria-label="SampCoins Wallet" className="grid gap-4" data-testid="benefit-wallet">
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
          <h2 className="text-label font-black text-text">Where your SampCoins come from</h2>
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

const WHICH = [
  { id: 'all', label: 'All' },
  { id: 'earned', label: 'Earned' },
  { id: 'redeemed', label: 'Used' },
  { id: 'pending', label: 'Pending' },
  { id: 'expired', label: 'Expired' },
] as const;
type Which = (typeof WHICH)[number]['id'];
function History() {
  const api = useStreaksApi();
  const [type, setType] = React.useState<Which>('all');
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
        label="Which SampCoins"
        value={type}
        options={[...WHICH]}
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
