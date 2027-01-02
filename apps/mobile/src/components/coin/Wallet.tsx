import {
  COIN_PERIODS,
  COIN_STATUS_LABELS,
  REWARD_CATEGORIES,
  REWARD_TXN_LABELS,
  coinPeriodFrom,
  rewardCategoryInfo,
  sc,
  txnSigned,
  walletOfRewards,
  type CoinPeriod,
  type CoinWallet,
  type RewardCategory,
  type RewardTxn,
} from '@sampledge/contracts';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useRewards, useStreaksApi } from '../../lib/streaks';
import { alpha, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { usePages } from '../benefits/Orders';
import { Bar, moment, num } from '../benefits/Parts';
import { Button } from '../Button';
import { BottomSheet } from '../network/Connect';
import { PointsNote } from '../rewards/Policy';
import { Panel, PillRow } from '../streaks/SphereBits';
import { Text } from '../Text';
import { SampCoin, TurningCoin } from './SampCoin';

/**
 * The one SampCoin wallet on the phone (docs/sampcoin.md → The wallet), the same as on the web:
 * Games, Brain Arena, Streaks and Rewards & Benefits all open this.
 */
export function WalletBody({ wallet: w, version = 0 }: { wallet: CoinWallet; version?: number }) {
  const boxes: [string, number][] = [
    ['Earned in all', w.earned],
    ['Used', w.redeemed],
    ['Pending', w.pending],
    ['Expired', w.expired],
  ];
  const most = Math.max(1, ...w.sources.map((s) => s.n));
  return (
    <View style={{ gap: space.md }} testID="coin-wallet">
      <LinearGradient
        colors={['#213A30', '#036C45']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.head}
      >
        <TurningCoin size={104} />
        <View style={{ flex: 1, gap: 6 }}>
          <Text variant="label" style={{ color: '#C5E6DF', fontWeight: '800' }}>
            SampCoins to use
          </Text>
          <Text testID="coin-balance" style={styles.big} adjustsFontSizeToFit numberOfLines={1}>
            {num(w.usable)} SC
          </Text>
          {w.locked ? (
            <Text variant="meta" style={{ color: '#C5E6DF' }}>
              And {sc(w.locked)} from before Rewards & Benefits opened, for looks and freezes.
            </Text>
          ) : null}
          <PointsNote onColour about="all" />
        </View>
      </LinearGradient>
      <View style={styles.grid}>
        {boxes.map(([label, n]) => (
          <View key={label} style={{ width: '48.5%' }}>
            <Panel>
              <Text variant="meta" tone="muted">
                {label}
              </Text>
              <Text variant="title" style={{ fontWeight: '900' }}>
                {num(n)}
              </Text>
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
                  {s.label}
                </Text>
                <Text variant="label" style={{ fontWeight: '900' }}>
                  {num(s.n)}
                </Text>
              </View>
              <Bar done={s.n} goal={most} label={`${s.label}, beside the best one`} />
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
const FOR: [RewardCategory | 'any', string][] = [
  ['any', 'Everything'],
  ...REWARD_CATEGORIES.map((c): [RewardCategory, string] => [c.id, c.title]),
];
const WHEN = COIN_PERIODS.map((p): [CoinPeriod, string] => [p.id, p.label]);

/** Today on this phone, as 2026-12-30. */
const today = () => {
  const d = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};

function History({ version }: { version: number }) {
  const api = useStreaksApi();
  const [type, setType] = useState<Which>('all');
  const [category, setCategory] = useState<RewardCategory | 'any'>('any');
  const [period, setPeriod] = useState<CoinPeriod>('all');
  const { list, error, more, next, reset } = usePages(
    (before) =>
      api.transactions({
        type,
        category: category === 'any' ? undefined : category,
        from: coinPeriodFrom(period, today()),
        before,
      }),
    [api, type, category, period, version],
  );
  /** Changes one filter and empties the list, unless it is the one already chosen. */
  const pick =
    <T,>(now: T, set: (v: T) => void) =>
    (v: T) => {
      if (v !== now) reset();
      set(v);
    };
  return (
    <Panel>
      <Text variant="heading">History</Text>
      <PillRow
        label="Which SampCoins"
        value={type}
        options={WHICH}
        onChange={pick(type, setType)}
      />
      <PillRow
        label="What for"
        value={category}
        options={FOR}
        onChange={pick(category, setCategory)}
      />
      <PillRow label="When" value={period} options={WHEN} onChange={pick(period, setPeriod)} />
      {error ? <Text accessibilityRole="alert">{error}</Text> : null}
      {!list ? (
        error ? null : (
          <Text tone="muted">Loading…</Text>
        )
      ) : !list.items.length ? (
        <Text tone="muted">Nothing here yet.</Text>
      ) : (
        list.items.map((t) => <Row key={t.id} t={t} />)
      )}
      {list?.next ? (
        <Button title="Show more" kind="quiet" busy={more} onPress={() => void next()} />
      ) : null}
    </Panel>
  );
}

function Row({ t }: { t: RewardTxn }) {
  const c = useTheme().theme.colors;
  const [open, setOpen] = useState(false);
  const over = t.type === 'over_cap';
  const signed = txnSigned(t).replace(/\d+/, num(t.amount));
  const facts: [string, string][] = [
    ['Transaction ID', t.id],
    ['Type', REWARD_TXN_LABELS[t.type]],
    ['For', t.category === 'redeem' ? 'Used' : rewardCategoryInfo(t.category).title],
    ['Status', COIN_STATUS_LABELS[t.status]],
  ];
  if (t.balance) facts.push(['Balance after', sc(t.balance.after)]);
  return (
    <View testID="wallet-row" style={{ borderBottomWidth: 1, borderColor: c.border }}>
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={[styles.line, { minHeight: 56, paddingVertical: 8 }]}
      >
        <SampCoin
          size={30}
          finish={
            t.status !== 'completed' || over ? 'silver' : signed.startsWith('−') ? 'rose' : 'gold'
          }
        />
        <View style={{ flex: 1 }}>
          <Text variant="label" style={{ fontWeight: '800' }}>
            {t.title}
          </Text>
          <Text variant="meta" tone="muted">
            {moment(t.at)}
            {t.status !== 'completed' ? ` · ${COIN_STATUS_LABELS[t.status]}` : ''}
            {over ? ' · over the limit of the day, not added' : ''}
          </Text>
        </View>
        <Text variant="label" style={{ fontWeight: '900' }}>
          {signed} SC
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={c.textMuted} />
      </Pressable>
      {open ? (
        <View style={[styles.facts, { backgroundColor: alpha(c.text, 0.06) }]}>
          <Text variant="meta">{t.detail}</Text>
          {t.reason ? <Text variant="meta">{t.reason}</Text> : null}
          {facts.map(([k, v]) => (
            <View key={k} style={styles.line}>
              <Text variant="meta" tone="muted" style={{ width: 104 }}>
                {k}
              </Text>
              <Text variant="meta" selectable style={{ flex: 1 }}>
                {v}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** The wallet outside Rewards & Benefits, and while that is closed. */
export function MyWallet({ version }: { version?: number }) {
  const { data, error, reload } = useRewards();
  if (data) return <WalletBody wallet={walletOfRewards(data)} version={version} />;
  return error ? (
    <EmptyState icon="cloud-offline" title="Your wallet didn’t load" body={String(error)}>
      <Button title="Try again" onPress={() => void reload()} />
    </EmptyState>
  ) : (
    <Text tone="muted">Loading…</Text>
  );
}

/** Opens the wallet from a coloured header. */
export function WalletButton({ style }: { style?: StyleProp<ViewStyle> }) {
  const [open, setOpen] = useState(false);
  const { height } = useWindowDimensions();
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        testID="open-wallet"
        style={[styles.button, style]}
      >
        <SampCoin size={28} />
        <Text variant="label" style={{ color: '#fff', fontWeight: '800' }}>
          My SampCoins
        </Text>
      </Pressable>
      {open ? (
        <BottomSheet title="SampCoin wallet" onClose={() => setOpen(false)}>
          <ScrollView style={{ maxHeight: height * 0.75 }}>
            <MyWallet />
          </ScrollView>
        </BottomSheet>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    padding: 18,
    borderRadius: 24,
    overflow: 'hidden',
  },
  big: { color: '#fff', fontSize: 34, lineHeight: 42, fontWeight: '900' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: '3%', rowGap: 12 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  facts: { gap: 4, padding: 12, borderRadius: 12, marginBottom: 10 },
  button: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 40,
    paddingStart: 6,
    paddingEnd: 16,
    borderRadius: 20,
    backgroundColor: '#213A30',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
  },
});
