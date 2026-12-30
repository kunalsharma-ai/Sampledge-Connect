import {
  BENEFIT_SOURCE_LABELS,
  txnSigned,
  type BenefitGame,
  type BenefitOrder,
  type BenefitPlay,
  type BenefitReward,
  type BenefitsHome,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  AgreeBody,
  MyRewards,
  OrderBody,
  TakeBody,
  usePages,
} from '../../components/benefits/Orders';
import { Bar, RewardCard, day, num, pts } from '../../components/benefits/Parts';
import { TurnBody, Wheel } from '../../components/benefits/Turn';
import { Button } from '../../components/Button';
import { BottomSheet } from '../../components/network/Connect';
import { PointsNote } from '../../components/rewards/Policy';
import { Screen } from '../../components/Screen';
import { Panel, PillRow } from '../../components/streaks/SphereBits';
import { Text } from '../../components/Text';
import { benefitReason, useBenefitPicture, useBenefits } from '../../lib/benefits';
import { useStreaksApi } from '../../lib/streaks';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { withSection } from '../../ui/section';

type Tab = 'shop' | 'mine' | 'wallet';
type Sheet =
  | { kind: 'take'; reward: BenefitReward }
  | { kind: 'order'; order: BenefitOrder; fresh?: boolean }
  | { kind: 'turn'; game: BenefitGame | null; card: BenefitPlay | null };
const LOOK: [string, string] = ['#4C1D95', '#BE185D'];
const colorsOf = (home: BenefitsHome, r: BenefitReward): [string, string] =>
  home.categories.find((c) => c.categoryId === r.categoryId)?.colors ?? LOOK;

/**
 * Rewards & Benefits on the phone (docs/rewards-benefits.md): what the points of SampConnect can
 * be used for. Everything here is set in MADP; this screen only shows it.
 */
function Benefits() {
  const { order: wanted } = useLocalSearchParams<{ order?: string }>();
  const { home, error, reload, api } = useBenefits();
  const [tab, setTab] = useState<Tab>('shop');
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
                ? 'Your points are safe and keep adding up.'
                : (error as Error).message
            }
          >
            {why ? null : <Button title="Try again" onPress={() => void reload()} />}
          </EmptyState>
        ) : !home ? (
          <Text tone="muted">Loading…</Text>
        ) : (
          <>
            <Hero
              home={home}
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
                ['shop', '🎁 Rewards'],
                ['mine', `🎟️ My Rewards${home.mine.ready ? ` (${num(home.mine.ready)})` : ''}`],
                ['wallet', '👛 Points Wallet'],
              ]}
            />
            {lost ? <Text accessibilityRole="alert">{lost}</Text> : null}
            {tab === 'shop' ? (
              <Shop
                home={home}
                onReward={(reward) => setSheet({ kind: 'take', reward })}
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
          <View style={asking ? { display: 'none' } : { flexShrink: 1 }}>
            {sheet?.kind === 'take' ? (
              <TakeBody
                key={sheet.reward.rewardId}
                reward={
                  home.rewards.find((r) => r.rewardId === sheet.reward.rewardId) ?? sheet.reward
                }
                colors={colorsOf(home, sheet.reward)}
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

function Hero({ home, onNext }: { home: BenefitsHome; onNext: () => void }) {
  const { wallet: w, next } = home;
  return (
    <LinearGradient
      colors={[LOOK[0], '#86198F', LOOK[1]]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.hero}
    >
      <View style={styles.line}>
        <Text style={{ fontSize: 48, lineHeight: 60 }}>🎁</Text>
        <View style={{ flex: 1 }}>
          <Text variant="label" style={styles.white}>
            Points to use
          </Text>
          <Text testID="benefit-usable" style={styles.big}>
            {num(w.usable)}
          </Text>
        </View>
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
          <Bar onColour done={w.usable} goal={next.points} label={`Points for ${next.title}`} />
          <Text variant="meta" style={styles.white}>
            Remaining: {pts(next.missing)}
          </Text>
        </Pressable>
      ) : null}
      <PointsNote onColour about="all" />
    </LinearGradient>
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
  const picture = useBenefitPicture();
  const wide = useWindowDimensions().width >= 700;
  const [cat, setCat] = useState('all');
  const cats = home.categories.filter((c) =>
    home.rewards.some((r) => r.categoryId === c.categoryId),
  );
  const at = cats.some((c) => c.categoryId === cat) ? cat : 'all';
  if (!home.rewards.length && !home.games.length && !home.cards.length)
    return (
      <EmptyState
        icon="gift"
        title="New rewards are on their way"
        body={
          home.country
            ? 'There is nothing for your country yet. Your points keep adding up.'
            : 'Add your country in your profile: some rewards are only for some countries.'
        }
      />
    );
  return (
    <>
      {!home.redeem ? (
        <Panel>
          <Text variant="label">Look around: points can be used soon.</Text>
        </Panel>
      ) : null}
      {home.cards.map((c) => (
        <TurnCard
          key={c.playId}
          colors={c.colors}
          title={c.title}
          text="Your card is waiting. Scratch it!"
          art={<Text style={styles.emoji}>{c.emoji}</Text>}
          button="Scratch it"
          strong
          onOpen={() => onTurn(null, c)}
        />
      ))}
      {home.games.map((g) => {
        const open = g.turns > 0 && !g.blocked;
        const uri = picture(g.pictureId);
        return (
          <TurnCard
            key={g.gameId}
            colors={g.colors}
            title={g.title}
            text={g.description}
            art={
              g.kind === 'wheel' ? (
                <Wheel parts={g.parts} to={null} moving={false} stopped={false} size={92} />
              ) : uri ? (
                <Image source={{ uri }} style={styles.picture} />
              ) : (
                <Text style={styles.emoji}>{g.emoji}</Text>
              )
            }
            button={
              open
                ? `${g.kind === 'wheel' ? 'Spin' : 'Scratch'}${g.turn === 'points' ? ` for ${pts(g.points)}` : g.turns > 1 ? ` (${num(g.turns)})` : ''}`
                : 'See the prizes'
            }
            strong={open}
            onOpen={() => onTurn(g, null)}
          >
            {g.progress && g.turns < 1 ? (
              <View style={{ gap: 4 }}>
                <Bar
                  onColour
                  done={g.progress.done}
                  goal={g.progress.goal}
                  label={`Points for ${g.title}`}
                />
                <Text variant="meta" style={styles.white}>
                  Remaining: {pts(Math.max(0, g.progress.goal - g.progress.done))}. No points are
                  taken.
                </Text>
              </View>
            ) : null}
          </TurnCard>
        );
      })}
      {cats.length > 1 ? (
        <PillRow
          label="Category"
          value={at}
          onChange={setCat}
          options={[
            ['all', 'All'],
            ...cats.map((c): [string, string] => [c.categoryId, `${c.emoji} ${c.name}`]),
          ]}
        />
      ) : null}
      {cats
        .filter((c) => at === 'all' || c.categoryId === at)
        .map((c) => {
          const banner = picture(c.bannerId);
          const icon = picture(c.iconId);
          return (
            <View key={c.categoryId} style={{ gap: space.sm }}>
              {banner ? <Image source={{ uri: banner }} style={styles.banner} /> : null}
              <View style={styles.line}>
                {icon ? <Image source={{ uri: icon }} style={styles.icon} /> : null}
                <Text variant="heading" accessibilityRole="header" style={{ flex: 1 }}>
                  {icon ? c.name : `${c.emoji} ${c.name}`}
                </Text>
              </View>
              {c.description ? (
                <Text variant="meta" tone="muted">
                  {c.description}
                </Text>
              ) : null}
              <View style={styles.grid}>
                {home.rewards
                  .filter((r) => r.categoryId === c.categoryId)
                  .sort((a, b) => Number(b.featured) - Number(a.featured))
                  .map((r) => (
                    <View key={r.rewardId} style={{ width: wide ? '32%' : '48.5%' }}>
                      <RewardCard
                        r={r}
                        usable={home.wallet.usable}
                        colors={c.colors}
                        onPress={() => onReward(r)}
                      />
                    </View>
                  ))}
              </View>
            </View>
          );
        })}
      <Text variant="meta" tone="muted">
        Brands are shown because a voucher or an offer of theirs is here. They do not run
        SampConnect or its games.
      </Text>
    </>
  );
}

function TurnCard({
  colors,
  title,
  text,
  art,
  button,
  strong,
  onOpen,
  children,
}: {
  colors: [string, string];
  title: string;
  text: string;
  art: ReactNode;
  button: string;
  strong: boolean;
  onOpen: () => void;
  children?: ReactNode;
}) {
  return (
    <LinearGradient
      colors={colors}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{ borderRadius: 22, overflow: 'hidden' }}
    >
      {/* Darkened, so that white words can be read on any colour MADP chooses. */}
      <View style={styles.turn} testID="benefit-turn-card">
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {art}
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <Text variant="heading" style={[styles.white, { fontWeight: '900' }]}>
            {title}
          </Text>
          {text ? (
            <Text variant="meta" numberOfLines={2} style={styles.white}>
              {text}
            </Text>
          ) : null}
          {children}
          <Pressable
            onPress={onOpen}
            accessibilityRole="button"
            accessibilityLabel={`${button}: ${title}`}
            style={[
              styles.go,
              strong
                ? { backgroundColor: '#FDE047' }
                : { backgroundColor: 'rgba(0,0,0,.4)', borderWidth: 1, borderColor: '#fff9' },
            ]}
          >
            <Text variant="label" style={{ color: strong ? '#422006' : '#fff', fontWeight: '900' }}>
              {button}
            </Text>
          </Pressable>
        </View>
      </View>
    </LinearGradient>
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
          <Text variant="heading">Where your points come from</Text>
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

type Kind = 'all' | 'earned' | 'redeemed' | 'pending' | 'expired';
const KINDS: [Kind, string][] = [
  ['all', 'All'],
  ['earned', 'Earned'],
  ['redeemed', 'Used'],
  ['pending', 'Pending'],
  ['expired', 'Expired'],
];
function History({ version }: { version: number }) {
  const c = useTheme().theme.colors;
  const api = useStreaksApi();
  const [type, setType] = useState<Kind>('all');
  const { list, error, more, next, reset } = usePages(
    (before) => api.transactions({ type, ...(before ? { before } : {}) }),
    [api, type, version],
  );
  return (
    <Panel>
      <Text variant="heading">History</Text>
      <PillRow
        label="Which points"
        value={type}
        options={KINDS}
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
  hero: { borderRadius: 26, padding: space.lg, gap: space.md },
  white: { color: '#fff' },
  big: { color: '#fff', fontSize: 40, lineHeight: 46, fontWeight: '900' },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  next: { backgroundColor: 'rgba(0,0,0,.28)', borderRadius: 18, padding: 12, gap: 8 },
  emoji: { fontSize: 48, lineHeight: 62 },
  picture: { width: 92, height: 92, borderRadius: 18 },
  banner: { width: '100%', height: 120, borderRadius: 18 },
  icon: { width: 28, height: 28, borderRadius: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: '3%', rowGap: 12 },
  turn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    backgroundColor: 'rgba(0,0,0,.45)',
  },
  go: {
    alignSelf: 'flex-start',
    minHeight: 44,
    borderRadius: 22,
    paddingHorizontal: 20,
    justifyContent: 'center',
  },
  txn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});

export default withSection('benefits', Benefits);
