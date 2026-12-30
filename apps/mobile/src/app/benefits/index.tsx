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
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import {
  AgreeBody,
  MyRewards,
  OrderBody,
  TakeBody,
  usePages,
} from '../../components/benefits/Orders';
import {
  Art,
  Bar,
  OrderList,
  Paint,
  RewardList,
  day,
  ends,
  kindOf,
  num,
  pts,
  type Kind,
} from '../../components/benefits/Parts';
import { Gold, TurnBody, canTurn, turnsText, wayToTurn } from '../../components/benefits/Turn';
import { Wheel } from '../../components/benefits/Wheel';
import { Button } from '../../components/Button';
import { BottomSheet } from '../../components/network/Connect';
import { PointsNote } from '../../components/rewards/Policy';
import { Screen } from '../../components/Screen';
import { Panel, PillRow } from '../../components/streaks/SphereBits';
import { Text } from '../../components/Text';
import { benefitReason, useBenefitPicture, useBenefits, type OrdersView } from '../../lib/benefits';
import { Ionicons } from '@expo/vector-icons';
import { useStreaksApi } from '../../lib/streaks';
import { alpha, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { withSection } from '../../ui/section';

type Tab = 'shop' | 'mine' | 'wallet';
type Sheet =
  | { kind: 'take'; reward: BenefitReward }
  | { kind: 'order'; order: BenefitOrder; fresh?: boolean }
  | { kind: 'turn'; game: BenefitGame | null; card: BenefitPlay | null };

/**
 * Rewards & Benefits on the phone (docs/rewards-benefits.md): what the points of SampConnect can
 * be used for. Everything here is set in MADP; this screen only shows it.
 */
function Benefits() {
  const { order: wanted } = useLocalSearchParams<{ order?: string }>();
  const { home, error, reload, api } = useBenefits();
  const [tab, setTab] = useState<Tab>('shop');
  const [view, setView] = useState<OrdersView>('ready');
  const [version, setVersion] = useState(0);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [asking, setAsking] = useState<((ok: boolean) => void) | null>(null);
  const [title, setTitle] = useState('');
  const [askTitle, setAskTitle] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [lost, setLost] = useState<string | null>(null);
  const locked = useRef(false);
  const lock = useCallback((on: boolean) => {
    locked.current = on;
  }, []);
  const changed = () => {
    setVersion((n) => n + 1);
    void reload();
  };
  const openOrder = useCallback(
    async (id: string) => {
      setTab('mine');
      setLost(null);
      try {
        for (let before: string | undefined, i = 0; i < 5; i++) {
          const r = await api.mine('all', before);
          const order = r.items.find((x) => x.orderId === id);
          if (order) return setSheet({ kind: 'order', order });
          if (!r.next) return;
          before = r.next;
        }
      } catch (e) {
        setLost((e as Error).message);
      }
    },
    [api],
  );
  useEffect(() => {
    if (!wanted) return;
    router.setParams({ order: undefined });
    void openOrder(wanted);
  }, [wanted, openOrder]);
  /** Goes on once the terms were agreed to; asks for them the first time. */
  const agreed = () =>
    home?.terms ? new Promise<boolean>((done) => setAsking(() => done)) : Promise.resolve(true);
  const answer = (ok: boolean) => {
    asking?.(ok);
    setAsking(null);
    if (ok) void reload();
  };
  const why = error && !home ? benefitReason(error) : null;
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'Rewards & Benefits' }} />
      <ScrollView
        testID="benefits"
        contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 96 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              setVersion((n) => n + 1);
              void reload().finally(() => setRefreshing(false));
            }}
          />
        }
      >
        {error && !home ? (
          <EmptyState
            icon={why ? 'gift' : 'cloud-offline'}
            title={
              why === 'benefits_off'
                ? 'Rewards & Benefits opens soon'
                : why
                  ? 'For adult members'
                  : 'Rewards & Benefits didn’t load'
            }
            body={
              why === 'benefits_off'
                ? 'Your SampCoins are safe and keep adding up.'
                : (error as Error).message
            }
          >
            {why ? null : <Button title="Try again" onPress={() => void reload()} />}
          </EmptyState>
        ) : !home ? (
          <Text tone="muted">Loading…</Text>
        ) : (
          <>
            <Head
              home={home}
              onMine={(v) => {
                setView(v);
                setTab('mine');
              }}
              onNext={() => {
                const reward = home.rewards.find((x) => x.rewardId === home.next?.rewardId);
                if (reward) setSheet({ kind: 'take', reward });
              }}
            />
            <PillRow
              label="Rewards & Benefits"
              value={tab}
              onChange={setTab}
              options={[
                ['shop', 'Rewards'],
                ['mine', `My Rewards${home.mine.ready ? ` (${num(home.mine.ready)})` : ''}`],
                ['wallet', 'SampCoins Wallet'],
              ]}
            />
            {lost ? <Text accessibilityRole="alert">{lost}</Text> : null}
            {tab === 'shop' ? (
              <Shop
                home={home}
                onReward={(reward) => setSheet({ kind: 'take', reward })}
                onOrder={(order) => setSheet({ kind: 'order', order })}
                onTurn={(game, card) =>
                  void (card ? Promise.resolve(true) : agreed()).then(
                    (ok) => ok && setSheet({ kind: 'turn', game, card }),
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
                onOpen={(order) => setSheet({ kind: 'order', order })}
                onShop={() => setTab('shop')}
              />
            ) : (
              <Wallet home={home} version={version} />
            )}
          </>
        )}
      </ScrollView>
      {home && (sheet || (asking && home.terms)) ? (
        <BottomSheet
          title={asking ? askTitle : title}
          full={!asking && sheet?.kind === 'turn'}
          onClose={() => {
            if (locked.current) return;
            if (asking) answer(false);
            else setSheet(null);
          }}
        >
          {asking && home.terms ? (
            <AgreeBody
              terms={home.terms}
              api={api}
              onTitle={setAskTitle}
              lock={lock}
              onDone={() => answer(true)}
            />
          ) : null}
          {/* Kept while the terms are read: it goes on where it was. */}
          <View
            style={
              asking
                ? { display: 'none' }
                : sheet?.kind === 'turn'
                  ? { flex: 1 }
                  : { flexShrink: 1 }
            }
          >
            {sheet?.kind === 'take' ? (
              <TakeBody
                key={sheet.reward.rewardId}
                reward={
                  home.rewards.find((r) => r.rewardId === sheet.reward.rewardId) ?? sheet.reward
                }
                usable={home.wallet.usable}
                redeem={home.redeem}
                api={api}
                before={agreed}
                onTitle={setTitle}
                lock={lock}
                onClose={() => setSheet(null)}
                onChanged={() => void reload()}
                onTaken={(t) => {
                  setSheet({ kind: 'order', order: t.order, fresh: true });
                  changed();
                }}
              />
            ) : sheet?.kind === 'order' ? (
              <OrderBody
                key={sheet.order.orderId}
                order={sheet.order}
                fresh={sheet.fresh}
                api={api}
                onTitle={setTitle}
                onClose={() => setSheet(null)}
                onChanged={changed}
              />
            ) : sheet?.kind === 'turn' ? (
              <TurnBody
                // As it is now: points that come in while it is open count.
                game={home.games.find((g) => g.gameId === sheet.game?.gameId) ?? sheet.game}
                card={sheet.card}
                closedPlaces={home.closedPlaces}
                api={api}
                onTitle={setTitle}
                lock={lock}
                onClose={() => setSheet(null)}
                onDone={changed}
                onOrder={(id) => void openOrder(id)}
              />
            ) : null}
          </View>
        </BottomSheet>
      ) : null}
    </Screen>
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
  const minis: [OrdersView, number, string][] = [
    ['gift_cards', mine.giftCards, mine.giftCards === 1 ? 'gift card' : 'gift cards'],
    ['vouchers', mine.vouchers, mine.vouchers === 1 ? 'voucher' : 'vouchers'],
    ['ready', expiring.length, expiring.length === 1 ? 'ends soon' : 'end soon'],
  ];
  return (
    <LinearGradient
      colors={['#B01F98', '#6B21C8', '#2E1065']}
      locations={[0, 0.42, 1]}
      start={{ x: 1, y: 0 }}
      end={{ x: 0.2, y: 1 }}
      style={styles.head}
    >
      <View style={styles.line}>
        <Art art="coin" size={56} />
        <View style={{ flex: 1 }}>
          <Text testID="benefit-usable" style={styles.big}>
            {num(w.usable)}
          </Text>
          <Text variant="label" style={[styles.white, { fontWeight: '800' }]}>
            SampCoins to use
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {minis.map(([id, n, text]) => (
          <Pressable
            key={id}
            onPress={() => onMine(id)}
            accessibilityRole="button"
            accessibilityLabel={`${num(n)} ${text}`}
            style={styles.mini}
          >
            <Text variant="heading" style={[styles.white, { fontWeight: '900' }]}>
              {num(n)}
            </Text>
            <Text variant="meta" style={[styles.white, { fontWeight: '600' }]}>
              {text}
            </Text>
          </Pressable>
        ))}
      </View>
      {next ? (
        <Pressable
          onPress={onNext}
          accessibilityRole="button"
          testID="benefit-next-reward"
          style={styles.next}
        >
          <Text variant="label" style={[styles.white, { fontWeight: '900' }]}>
            Next: {next.title}
          </Text>
          <Bar onColour done={w.usable} goal={next.points} label={`SampCoins for ${next.title}`} />
          <Text variant="meta" style={styles.white}>
            Remaining: {pts(next.missing)}
          </Text>
        </Pressable>
      ) : null}
      <PointsNote onColour about="all" />
    </LinearGradient>
  );
}

/** What of the shop is open: everything, one kind, one category or one campaign. */
type Filter = { kind: Kind | 'cat' | 'camp'; id: string; title: string; text: string };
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
  const c = useTheme().theme.colors;
  const picture = useBenefitPicture();
  const [filter, setFilter] = useState<Filter | null>(null);
  if (!home.rewards.length && !home.games.length && !home.cards.length)
    return (
      <EmptyState
        icon="gift"
        title="New rewards are on their way"
        body={
          home.country
            ? 'There is nothing for your country yet. Your SampCoins keep adding up.'
            : 'Add your country in your profile: some rewards are only for some countries.'
        }
      />
    );
  const [first, ...more] = [...home.games].sort(
    (a, b) =>
      Number(canTurn(b)) - Number(canTurn(a)) ||
      Number(!a.parts.length) - Number(!b.parts.length) ||
      Number(b.kind === 'wheel') - Number(a.kind === 'wheel'),
  );
  const rank = (r: BenefitReward) => Number(r.out) * 4 - Number(r.featured) * 2 - Number(r.fresh);
  const all = [...home.rewards].sort((a, b) => rank(a) - rank(b));
  const soon = all.filter((r) => r.opensAt);
  const open = all.filter((r) => !r.opensAt);
  const list = (kind: Kind, items: BenefitReward[], row = false) =>
    items.length ? (
      <RewardList
        key={kind}
        kind={kind}
        items={items}
        usable={home.wallet.usable}
        onReward={onReward}
        row={row}
      />
    ) : null;
  const cats = home.categories.filter((x) => all.some((r) => r.categoryId === x.categoryId));
  if (filter) {
    const items = all.filter((r) =>
      filter.kind === 'cat'
        ? r.categoryId === filter.id
        : filter.kind === 'camp'
          ? r.campaignId === filter.id
          : kindOf(r) === filter.kind,
    );
    const games =
      filter.kind === 'camp' ? home.games.filter((g) => g.campaignId === filter.id) : [];
    return (
      <View style={{ gap: space.md }} testID="benefit-filter">
        <View style={styles.line}>
          <Pressable
            onPress={() => setFilter(null)}
            accessibilityRole="button"
            accessibilityLabel="All rewards"
            style={[styles.back, { borderColor: c.border, backgroundColor: c.surface }]}
          >
            <Ionicons name="arrow-back" size={20} color={c.text} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text variant="heading" accessibilityRole="header" style={{ fontWeight: '900' }}>
              {filter.title}
            </Text>
            {filter.text ? (
              <Text variant="meta" tone="muted">
                {filter.text}
              </Text>
            ) : null}
          </View>
        </View>
        {games.map((g) => (
          <SpinHero key={g.gameId} g={g} onOpen={() => onTurn(g, null)} />
        ))}
        {KINDS_OF.map((k) =>
          list(
            k.kind,
            items.filter((r) => kindOf(r) === k.kind),
          ),
        )}
        {!items.length && !games.length ? (
          <EmptyState icon="gift" title="Nothing here right now" />
        ) : null}
      </View>
    );
  }
  return (
    <>
      {!home.redeem ? (
        <Panel>
          <Text variant="label">Look around: SampCoins can be used soon.</Text>
        </Panel>
      ) : null}
      {home.campaigns.map((x) => (
        <CampaignBanner
          key={x.campaignId}
          x={x}
          onOpen={() =>
            setFilter({ kind: 'camp', id: x.campaignId, title: x.title, text: x.description })
          }
        />
      ))}
      {first ? <SpinHero g={first} onOpen={() => onTurn(first, null)} /> : null}
      {home.cards.map((x) => (
        <TurnCard
          key={x.playId}
          colors={x.colors}
          title={x.title}
          text="Your card is waiting. Scratch it!"
          button="Scratch it"
          strong
          onOpen={() => onTurn(null, x)}
        />
      ))}
      {more.map((g) => (
        <TurnCard
          key={g.gameId}
          colors={g.colors}
          title={g.title}
          text={turnsText(g)}
          parts={g.kind === 'wheel' ? g.parts : undefined}
          uri={picture(g.pictureId)}
          button={goWord(g)}
          strong={canTurn(g)}
          progress={wayToTurn(g)}
          onOpen={() => onTurn(g, null)}
        />
      ))}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -space.lg }}
        contentContainerStyle={{ gap: 10, paddingHorizontal: space.lg }}
        accessibilityLabel="Categories"
      >
        {KINDS_OF.filter((k) => all.some((r) => kindOf(r) === k.kind)).map((k) => (
          <Tile
            key={k.kind}
            label={k.short}
            art={k.art}
            color="#8A19B5"
            onOpen={() => setFilter({ kind: k.kind, id: '', title: k.title, text: k.text })}
          />
        ))}
        {cats.map((x) => (
          <Tile
            key={x.categoryId}
            label={x.name}
            uri={picture(x.iconId)}
            art={CAT_ART[x.emoji] ?? all.find((r) => r.categoryId === x.categoryId)!.art}
            color={x.colors[0]}
            onOpen={() =>
              setFilter({ kind: 'cat', id: x.categoryId, title: x.name, text: x.description })
            }
          />
        ))}
      </ScrollView>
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
          {KINDS_OF.map((k) =>
            list(
              k.kind,
              soon.filter((r) => kindOf(r) === k.kind),
              true,
            ),
          )}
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
      <Text variant="meta" tone="muted">
        Brands are shown because a voucher or an offer of theirs is here. They do not run
        SampConnect or its games.
      </Text>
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
  children: ReactNode;
}) {
  return (
    <View style={{ gap: space.md, marginTop: space.sm }}>
      <View style={styles.line}>
        <Text variant="heading" accessibilityRole="header" style={{ flex: 1, fontWeight: '900' }}>
          {title}
        </Text>
        {onAll ? (
          <Pressable
            onPress={onAll}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={`See all: ${title}`}
          >
            <Text variant="label" style={{ fontWeight: '800', textDecorationLine: 'underline' }}>
              See all
            </Text>
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

function Tile({
  label,
  art,
  uri,
  color,
  onOpen,
}: {
  label: string;
  art: BenefitArt;
  uri?: string | null;
  color: string;
  onOpen: () => void;
}) {
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{ width: 76, alignItems: 'center', gap: 6 }}
    >
      <View style={[styles.tile, { backgroundColor: alpha(color, 0.18) }]}>
        {uri ? (
          <Image source={{ uri }} style={{ width: 42, height: 42 }} resizeMode="contain" />
        ) : (
          <Art art={art} size={42} />
        )}
      </View>
      <Text variant="meta" numberOfLines={2} style={{ textAlign: 'center', fontWeight: '700' }}>
        {label}
      </Text>
    </Pressable>
  );
}

function CampaignBanner({ x, onOpen }: { x: BenefitCampaign; onOpen: () => void }) {
  const uri = useBenefitPicture()(x.pictureId);
  return (
    <Pressable
      testID="benefit-campaign"
      onPress={onOpen}
      accessibilityRole="button"
      style={styles.banner}
    >
      <Paint colors={x.colors} />
      {uri ? (
        <Image source={{ uri }} style={styles.bannerPicture} resizeMode="cover" />
      ) : (
        <Art art={x.art} size={92} style={{ position: 'absolute', right: 10, bottom: -6 }} />
      )}
      <View style={{ gap: 3, paddingRight: 104 }}>
        <Text variant="heading" style={[styles.white, { fontWeight: '900' }]}>
          {x.title}
        </Text>
        {x.description ? (
          <Text variant="label" numberOfLines={2} style={styles.white}>
            {x.description}
          </Text>
        ) : null}
        {x.until ? (
          <Text variant="meta" style={[styles.white, { fontWeight: '800' }]}>
            {ends(x.until).text}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const goWord = (g: BenefitGame) =>
  canTurn(g)
    ? `${g.kind === 'wheel' ? 'Spin now' : 'Get a card'}${g.turn === 'points' ? ` for ${pts(g.points)}` : ''}`
    : 'See the prizes';
const Go = ({
  g,
  title,
  strong,
  onOpen,
}: {
  g: string;
  title: string;
  strong: boolean;
  onOpen: () => void;
}) =>
  strong ? (
    <View style={{ alignSelf: 'flex-start' }}>
      <Gold title={g} label={`${g}: ${title}`} onPress={onOpen} />
    </View>
  ) : (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`${g}: ${title}`}
      style={styles.see}
    >
      <Text variant="label" style={[styles.white, { fontWeight: '900' }]}>
        {g}
      </Text>
    </Pressable>
  );

/** The first wheel, large. */
function SpinHero({ g, onOpen }: { g: BenefitGame; onOpen: () => void }) {
  const uri = useBenefitPicture()(g.pictureId);
  const way = wayToTurn(g);
  return (
    <LinearGradient
      colors={['#7D0C57', '#CF1F4E', '#D9641A']}
      locations={[0, 0.6, 1]}
      start={{ x: 0, y: 0.3 }}
      end={{ x: 1, y: 0.6 }}
      style={styles.hero}
      testID="benefit-turn-card"
    >
      <View
        style={{ position: 'absolute', right: -54, top: -8 }}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {g.kind === 'wheel' ? (
          <Wheel parts={g.parts} width={224} />
        ) : uri ? (
          <Image
            source={{ uri }}
            style={{ width: 150, height: 150, borderRadius: 20, marginTop: 28, marginRight: 70 }}
          />
        ) : (
          <Art art="gift" size={150} style={{ marginTop: 28, marginRight: 66 }} />
        )}
      </View>
      <View style={{ width: '54%', gap: 8 }}>
        <Text
          accessibilityRole="header"
          style={{ color: '#fff', fontSize: 26, lineHeight: 29, fontWeight: '900' }}
        >
          {g.title}
        </Text>
        <Text variant="label" style={styles.white}>
          {turnsText(g)}
        </Text>
        {way ? (
          <Bar
            onColour
            done={way.done}
            goal={way.goal}
            label={`Towards your next turn, ${g.title}`}
          />
        ) : null}
        <Go g={goWord(g)} title={g.title} strong={canTurn(g)} onOpen={onOpen} />
      </View>
    </LinearGradient>
  );
}

function TurnCard({
  colors,
  title,
  text,
  parts,
  uri,
  button,
  strong,
  progress,
  onOpen,
}: {
  colors: [string, string];
  title: string;
  text: string;
  /** A wheel shows itself; else a card. */
  parts?: BenefitGame['parts'];
  uri?: string | null;
  button: string;
  strong: boolean;
  progress?: BenefitGame['progress'];
  onOpen: () => void;
}) {
  return (
    <View style={styles.turn} testID="benefit-turn-card">
      <Paint colors={colors} all />
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {parts ? (
          <Wheel parts={parts} width={96} />
        ) : uri ? (
          <Image source={{ uri }} style={styles.picture} />
        ) : (
          <Art art="gift" size={92} />
        )}
      </View>
      <View style={{ flex: 1, gap: 6 }}>
        <Text variant="heading" style={[styles.white, { fontWeight: '900' }]}>
          {title}
        </Text>
        {text ? (
          <Text variant="label" numberOfLines={2} style={styles.white}>
            {text}
          </Text>
        ) : null}
        {progress ? (
          <Bar
            onColour
            done={progress.done}
            goal={progress.goal}
            label={`Towards your next turn, ${title}`}
          />
        ) : null}
        <Go g={button} title={title} strong={strong} onOpen={onOpen} />
      </View>
    </View>
  );
}

function Wallet({ home, version }: { home: BenefitsHome; version: number }) {
  const w = home.wallet;
  const boxes: [string, number, string?][] = [
    ['Earned in all', w.earned],
    ['Available', w.available],
    ['Used', w.redeemed],
    ['Pending', w.pending],
    ['Expired', w.expired],
  ];
  if (w.locked)
    boxes.push(['Only for looks and freezes', w.locked, 'From before Rewards & Benefits opened']);
  const most = Math.max(1, ...w.sources.map((s) => s.points));
  return (
    <View style={{ gap: space.md }} testID="benefit-wallet">
      <View style={styles.grid}>
        {boxes.map(([label, n, hint]) => (
          <View key={label} style={{ width: '48.5%' }}>
            <Panel>
              <Text variant="meta" tone="muted">
                {label}
              </Text>
              <Text variant="title" style={{ fontWeight: '900' }}>
                {num(n)}
              </Text>
              {hint ? (
                <Text variant="meta" tone="muted">
                  {hint}
                </Text>
              ) : null}
            </Panel>
          </View>
        ))}
      </View>
      <Text variant="meta" tone="muted">
        {w.expiry}
      </Text>
      {w.sources.length ? (
        <Panel>
          <Text variant="heading">Where your SampCoins come from</Text>
          {w.sources.map((s) => (
            <View key={s.id} style={{ gap: 4 }}>
              <View style={styles.line}>
                <Text variant="label" style={{ flex: 1 }}>
                  {BENEFIT_SOURCE_LABELS[s.id]}
                </Text>
                <Text variant="label" style={{ fontWeight: '900' }}>
                  {num(s.points)}
                </Text>
              </View>
              <Bar
                done={s.points}
                goal={most}
                label={`${BENEFIT_SOURCE_LABELS[s.id]}, beside the best one`}
              />
            </View>
          ))}
        </Panel>
      ) : null}
      <History version={version} />
    </View>
  );
}

type Which = 'all' | 'earned' | 'redeemed' | 'pending' | 'expired';
const WHICH: [Which, string][] = [
  ['all', 'All'],
  ['earned', 'Earned'],
  ['redeemed', 'Used'],
  ['pending', 'Pending'],
  ['expired', 'Expired'],
];
function History({ version }: { version: number }) {
  const c = useTheme().theme.colors;
  const api = useStreaksApi();
  const [type, setType] = useState<Which>('all');
  const { list, error, more, next, reset } = usePages(
    (before) => api.transactions({ type, ...(before ? { before } : {}) }),
    [api, type, version],
  );
  return (
    <Panel>
      <Text variant="heading">History</Text>
      <PillRow
        label="Which SampCoins"
        value={type}
        options={WHICH}
        onChange={(t) => {
          if (t !== type) reset();
          setType(t);
        }}
      />
      {error ? <Text accessibilityRole="alert">{error}</Text> : null}
      {!list ? (
        error ? null : (
          <Text tone="muted">Loading…</Text>
        )
      ) : !list.items.length ? (
        <Text tone="muted">Nothing here yet.</Text>
      ) : (
        list.items.map((t) => (
          <View key={t.id} testID="wallet-row" style={[styles.txn, { borderColor: c.border }]}>
            <View style={{ flex: 1 }}>
              <Text variant="label" style={{ fontWeight: '800' }}>
                {t.title}
              </Text>
              <Text variant="meta" tone="muted">
                {day(t.at)}
                {t.status !== 'completed' ? ` · ${t.status}` : ''}
                {t.type === 'over_cap' ? ' · over the limit of the day, not added' : ''}
              </Text>
            </View>
            {/* The sign is the ledger's; the number is written like every other one here. */}
            <Text variant="label" style={{ fontWeight: '900' }}>
              {txnSigned(t).replace(/\d+/, num(t.amount))}
            </Text>
          </View>
        ))
      )}
      {list?.next ? (
        <Button title="Show more" kind="quiet" busy={more} onPress={() => void next()} />
      ) : null}
    </Panel>
  );
}

const styles = StyleSheet.create({
  head: { borderRadius: 28, padding: space.lg, gap: space.md },
  white: { color: '#fff' },
  big: { color: '#fff', fontSize: 44, lineHeight: 50, fontWeight: '900' },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  mini: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,.15)',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  next: { backgroundColor: 'rgba(0,0,0,.28)', borderRadius: 18, padding: 12, gap: 8 },
  picture: { width: 92, height: 92, borderRadius: 18 },
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tile: { width: 62, height: 62, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  banner: {
    borderRadius: 24,
    overflow: 'hidden',
    padding: 16,
    minHeight: 104,
    justifyContent: 'center',
  },
  bannerPicture: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 108 },
  hero: {
    borderRadius: 26,
    overflow: 'hidden',
    padding: 18,
    minHeight: 190,
    justifyContent: 'center',
  },
  turn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: 24,
    overflow: 'hidden',
  },
  see: {
    alignSelf: 'flex-start',
    minHeight: 44,
    borderRadius: 22,
    paddingHorizontal: 20,
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,.4)',
    borderWidth: 1,
    borderColor: '#fff9',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: '3%', rowGap: 12 },
  txn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});

export default withSection('benefits', Benefits);
