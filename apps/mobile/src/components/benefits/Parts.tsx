import {
  BENEFIT_OFFER_LABELS,
  BENEFIT_ORDER_LABELS,
  BENEFIT_TAG_LABELS,
  benefitArtSvg,
  offerBig,
  offerSmall,
  worthText,
  type BenefitArt,
  type BenefitBrand,
  type BenefitOrder,
  type BenefitReward,
} from '@sampledge/contracts';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useId, useState, type ReactNode } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useBenefitPicture } from '../../lib/benefits';
import { alpha, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';

/** Shared pieces of Rewards & Benefits on the phone (docs/rewards-benefits.md → Look). */
export const num = (n: number) => n.toLocaleString();
export const pts = (n: number) => `${num(n)} ${n === 1 ? 'point' : 'points'}`;
export const price = (n: number) => (n ? pts(n) : 'Free');
export const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
export const moment = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
/** "Ends in 5 days" while it matters, else the day. */
export function ends(iso: string, before = 'Until'): { text: string; soon: boolean } {
  const days = Math.ceil((Date.parse(iso) - Date.now()) / 86_400_000);
  if (days <= 0) return { text: 'Ended', soon: false };
  if (days > 7) return { text: `${before} ${day(iso)}`, soon: false };
  return { text: days === 1 ? 'Ends today' : `Ends in ${days} days`, soon: true };
}

/** A name for the colours inside one drawing: two drawings on a screen never share them. */
export const useArtId = () => `rb${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
/** One of our own drawings (contracts, benefit-art.ts). */
export const Art = memo(function Art({
  art,
  size,
  style,
}: {
  art: BenefitArt;
  size: number;
  style?: StyleProp<ViewStyle>;
}) {
  const id = useArtId();
  return (
    <View
      style={[{ width: size, height: size }, style]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <SvgXml xml={benefitArtSvg(art, id)} width={size} height={size} />
    </View>
  );
});

/** The colours of an offer, darker where white words stand: readable on any colour MADP chooses. */
export function Paint({ colors, all }: { colors: [string, string]; all?: boolean }) {
  return (
    <>
      <LinearGradient
        colors={colors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={
          all
            ? ['rgba(0,0,0,.32)', 'rgba(0,0,0,.32)']
            : ['rgba(0,0,0,.5)', 'rgba(0,0,0,.32)', 'rgba(0,0,0,0)']
        }
        locations={all ? [0, 1] : [0, 0.45, 0.85]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.6 }}
        style={StyleSheet.absoluteFill}
      />
    </>
  );
}
const Gloss = () => (
  <LinearGradient
    pointerEvents="none"
    colors={['rgba(255,255,255,.26)', 'rgba(255,255,255,0)', 'rgba(255,255,255,0)']}
    locations={[0, 0.32, 1]}
    start={{ x: 0, y: 0.1 }}
    end={{ x: 1, y: 0.6 }}
    style={StyleSheet.absoluteFill}
  />
);

/** The one strong colour of a button here. */
export const PINK = '#D3125A';

/** The logo only where the brand allowed it; else its first letter. */
export function BrandMark({ brand, size = 26 }: { brand: BenefitBrand; size?: number }) {
  const logo = useBenefitPicture()(brand.logoId);
  return (
    <View style={[styles.mark, { width: size, height: size, borderRadius: size * 0.3 }]}>
      {logo ? (
        <Image
          source={{ uri: logo }}
          style={{ width: size - 4, height: size - 4 }}
          resizeMode="contain"
        />
      ) : (
        <Text style={{ color: '#1c1233', fontWeight: '900', fontSize: size * 0.55 }}>
          {[...brand.name][0]?.toUpperCase()}
        </Text>
      )}
    </View>
  );
}

type Look = Pick<
  BenefitReward,
  'brand' | 'pictureId' | 'worth' | 'offer' | 'percent' | 'art' | 'colors'
>;
/** "₹500", "20%", else the kind of offer: something big to read on every card. */
export const bigOf = (r: Pick<Look, 'offer' | 'percent' | 'worth'>) =>
  offerBig(r, r.worth) || BENEFIT_OFFER_LABELS[r.offer];
const longBig = (v: string) => v.length > 8;

/** The card itself. `small` leaves only the picture and the amount. */
export function GiftFace({
  r,
  width,
  small,
  dim,
}: {
  r: Look;
  width: number;
  small?: boolean;
  /** No longer to be had, or over. */
  dim?: boolean;
}) {
  const picture = useBenefitPicture()(r.pictureId);
  const height = width / 1.586;
  const big = bigOf(r);
  const size = small ? (longBig(big) ? 13 : 19) : longBig(big) ? 21 : 33;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.shadow,
        { width, height, borderRadius: small ? 12 : 18, opacity: dim ? 0.45 : 1 },
      ]}
    >
      <View style={[StyleSheet.absoluteFill, styles.clip, { borderRadius: small ? 12 : 18 }]}>
        <Paint colors={r.colors} />
        {picture ? (
          <Image source={{ uri: picture }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <>
            {[0.92, 0.58].map((k) => (
              <View
                key={k}
                style={{
                  position: 'absolute',
                  right: -width * k * 0.5,
                  bottom: -width * k * 0.56,
                  width: width * k,
                  height: width * k,
                  borderRadius: width,
                  backgroundColor: 'rgba(255,255,255,.12)',
                }}
              />
            ))}
            <Art
              art={r.art}
              size={width * (small ? 0.52 : 0.56)}
              style={{ position: 'absolute', right: -width * 0.05, bottom: -height * 0.1 }}
            />
            {!small && r.brand ? (
              <View style={styles.brand}>
                <BrandMark brand={r.brand} />
                <Text variant="label" numberOfLines={1} style={styles.brandName}>
                  {r.brand.name}
                </Text>
              </View>
            ) : null}
            <View
              style={{
                position: 'absolute',
                left: small ? 9 : 14,
                bottom: small ? 7 : 12,
                right: '36%',
              }}
            >
              {!small && offerBig(r, r.worth) ? (
                <Text variant="meta" style={{ color: '#fff', fontWeight: '700' }}>
                  {BENEFIT_OFFER_LABELS[r.offer]}
                </Text>
              ) : null}
              <Text
                style={{
                  color: '#fff',
                  fontWeight: '900',
                  fontSize: size,
                  lineHeight: size * 1.15,
                }}
              >
                {big}
              </Text>
            </View>
          </>
        )}
        <Gloss />
      </View>
    </View>
  );
}

/** What stands on every card: why it is special, and why not now. */
function Tags({ r }: { r: BenefitReward }) {
  const end = r.until ? ends(r.until) : null;
  return (
    <View style={styles.tags}>
      {r.opensAt ? <Tag tone="blue">Opens {day(r.opensAt)}</Tag> : null}
      {r.out ? <Tag tone="grey">Out of stock</Tag> : null}
      {r.fresh && !r.opensAt && !r.out ? <Tag tone="green">New</Tag> : null}
      {r.featured ? <Tag tone="gold">★ Featured</Tag> : null}
      {r.tag !== 'none' ? <Tag tone="blue">{BENEFIT_TAG_LABELS[r.tag]}</Tag> : null}
      {r.left !== null && !r.out ? <Tag tone="red">Only {num(r.left)} left</Tag> : null}
      {end?.soon && !r.out ? <Tag tone="red">{end.text}</Tag> : null}
      {r.affiliate ? <Tag tone="grey">Affiliate</Tag> : null}
    </View>
  );
}
interface CardProps {
  r: BenefitReward;
  usable: number;
  onPress: () => void;
  width: number;
}
/** Not a button of its own: the whole card is one. */
function Press({ r, usable, word }: { r: BenefitReward; usable: number; word: string }) {
  const c = useTheme().theme.colors;
  const mine = r.blocked?.why === 'limit' && r.mine > 0;
  const now = !r.blocked && usable >= r.points;
  return (
    <View style={[styles.press, { backgroundColor: now ? PINK : alpha(c.text, 0.08) }]}>
      <Text variant="label" style={{ color: now ? '#fff' : c.text, fontWeight: '800' }}>
        {now ? word : mine ? 'You have it' : 'See details'}
      </Text>
      {now && r.delivery === 'link' ? (
        <Ionicons name="open-outline" size={14} color="#fff" />
      ) : null}
    </View>
  );
}
const Missing = ({ r, usable }: { r: BenefitReward; usable: number }) =>
  r.points > usable && !r.out && !r.opensAt ? (
    <View style={{ gap: 4 }}>
      <Bar done={usable} goal={r.points} label={`Points for ${r.title}`} />
      <Text variant="meta" tone="muted">
        Remaining: {pts(r.points - usable)}
      </Text>
    </View>
  ) : null;
/** The words below the picture, and the price with its button. */
function Words({
  r,
  usable,
  small,
  word,
}: {
  r: BenefitReward;
  usable: number;
  small?: string;
  word: string;
}) {
  return (
    <>
      <Tags r={r} />
      <Text style={{ fontWeight: '800' }} numberOfLines={2}>
        {r.title}
      </Text>
      {small ? (
        <Text variant="meta" tone="muted" numberOfLines={3}>
          {small}
        </Text>
      ) : null}
      <Missing r={r} usable={usable} />
      <View style={{ flex: 1 }} />
      <View style={styles.buy}>
        <Text variant="label" style={{ fontWeight: '900', flexShrink: 1 }}>
          {price(r.points)}
        </Text>
        <Press r={r} usable={usable} word={word} />
      </View>
    </>
  );
}
const say = (r: BenefitReward, usable: number) =>
  [
    r.title,
    r.brand?.name,
    offerBig(r, r.worth),
    offerSmall(r),
    price(r.points),
    r.opensAt
      ? `Opens ${day(r.opensAt)}`
      : r.out
        ? 'Out of stock'
        : r.points > usable
          ? `Remaining: ${pts(r.points - usable)}`
          : null,
  ]
    .filter(Boolean)
    .join('. ');

function GiftCard({ r, usable, onPress, width }: CardProps) {
  return (
    <Pressable
      testID="benefit-card"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={say(r, usable)}
      style={({ pressed }) => ({ width, gap: 10, opacity: pressed ? 0.85 : 1 })}
    >
      <GiftFace r={r} width={width} dim={r.out} />
      <View style={{ flex: 1, gap: 5, paddingHorizontal: 2 }}>
        <Words r={r} usable={usable} small={r.brand?.name} word="Redeem now" />
      </View>
    </Pressable>
  );
}

function TicketCard({ r, usable, onPress, width }: CardProps) {
  const c = useTheme().theme.colors;
  const picture = useBenefitPicture()(r.pictureId);
  const big = bigOf(r);
  return (
    <Pressable
      testID="benefit-card"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={say(r, usable)}
      style={({ pressed }) => [
        styles.ticket,
        { width, backgroundColor: c.surface, borderColor: c.border, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <View style={[styles.stub, r.out ? { opacity: 0.45 } : null]}>
        <Paint colors={r.colors} all />
        {picture ? (
          <Image source={{ uri: picture }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <>
            <Art art={r.art} size={56} />
            <Text
              style={{
                color: '#fff',
                fontWeight: '900',
                fontSize: longBig(big) ? 14 : 23,
                lineHeight: longBig(big) ? 18 : 28,
                textAlign: 'center',
              }}
            >
              {big}
            </Text>
            {r.offer === 'percent' || r.offer === 'fixed' || r.offer === 'cashback' ? (
              <Text variant="meta" style={{ color: '#fff', fontWeight: '800' }}>
                {r.offer === 'cashback' ? 'CASHBACK' : 'OFF'}
              </Text>
            ) : null}
          </>
        )}
      </View>
      <View style={[styles.tear, { borderColor: c.border }]} />
      <View style={{ flex: 1, gap: 5, padding: 13 }}>
        <Words
          r={r}
          usable={usable}
          small={[r.brand?.name, offerSmall(r), r.until ? ends(r.until).text : '']
            .filter(Boolean)
            .join('. ')}
          word="Redeem"
        />
      </View>
      {/* The bite out of both edges, in the colour of the page behind it. */}
      {[{ top: -11 }, { bottom: -11 }].map((edge, i) => (
        <View
          key={i}
          style={[styles.bite, edge, { backgroundColor: c.background, borderColor: c.border }]}
        />
      ))}
    </Pressable>
  );
}

function DealCard({ r, usable, onPress, width }: CardProps) {
  const c = useTheme().theme.colors;
  const picture = useBenefitPicture()(r.pictureId);
  return (
    <Pressable
      testID="benefit-card"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={say(r, usable)}
      style={({ pressed }) => [
        styles.deal,
        { width, backgroundColor: c.surface, borderColor: c.border, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <View style={[{ height: 138, overflow: 'hidden' }, r.out ? { opacity: 0.45 } : null]}>
        <Paint colors={r.colors} />
        {picture ? (
          <Image source={{ uri: picture }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <>
            <Art art={r.art} size={148} style={{ position: 'absolute', right: 4, bottom: -12 }} />
            <Text numberOfLines={3} style={styles.dealBig}>
              {offerBig(r, r.worth) || r.title}
            </Text>
          </>
        )}
        <Gloss />
      </View>
      <View style={{ flex: 1, gap: 5, padding: 14 }}>
        <Words
          r={r}
          usable={usable}
          small={[r.brand?.name, r.delivery === 'link' ? 'Opens the partner’s own site' : '']
            .filter(Boolean)
            .join('. ')}
          word={r.delivery === 'link' ? 'View offer' : 'Get it'}
        />
      </View>
    </Pressable>
  );
}

export type Kind = 'gift' | 'voucher' | 'deal';
export const kindOf = (r: Pick<BenefitReward, 'offer'>): Kind =>
  r.offer === 'gift_card' ? 'gift' : r.offer === 'deal' ? 'deal' : 'voucher';
/** Rewards of one kind, in the look of that kind. */
export function RewardList({
  kind,
  items,
  usable,
  onReward,
  row,
}: {
  kind: Kind;
  items: BenefitReward[];
  usable: number;
  onReward: (r: BenefitReward) => void;
  /** Moved sideways. */
  row?: boolean;
}) {
  const room = useWindowDimensions().width - space.lg * 2;
  const Card = { gift: GiftCard, voucher: TicketCard, deal: DealCard }[kind];
  const side = kind === 'gift' && row;
  const width = side ? 250 : room >= 700 ? (room - 14) / 2 : room;
  const cards = items.map((r) => (
    <Card key={r.rewardId} r={r} usable={usable} width={width} onPress={() => onReward(r)} />
  ));
  return side ? (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -space.lg }}
      contentContainerStyle={{ gap: 14, paddingHorizontal: space.lg, paddingBottom: 14 }}
      snapToInterval={264}
      decelerationRate="fast"
    >
      {cards}
    </ScrollView>
  ) : (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>{cards}</View>
  );
}

/** Rewards that are mine, small. */
export function OrderList({
  items,
  onOpen,
}: {
  items: BenefitOrder[];
  onOpen: (o: BenefitOrder) => void;
}) {
  const c = useTheme().theme.colors;
  return (
    <View style={{ gap: 12 }}>
      {items.map((o) => {
        const end = o.until && o.state === 'ready' ? ends(o.until) : null;
        return (
          <Pressable
            key={o.orderId}
            testID="my-reward"
            onPress={() => onOpen(o)}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.mine,
              { backgroundColor: c.surface, borderColor: c.border, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <GiftFace r={o} small width={116} dim={o.state === 'expired' || o.state === 'failed'} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text variant="label" numberOfLines={2} style={{ fontWeight: '800' }}>
                {o.title}
              </Text>
              <Text variant="meta" tone="muted">
                {end && !end.soon ? end.text : day(o.at)}
              </Text>
              <View style={styles.tags}>
                <StateTag o={o} />
                {end?.soon ? <Tag tone="red">{end.text}</Tag> : null}
                {o.source === 'scratch' || o.source === 'wheel' ? <Tag tone="gold">Won</Tag> : null}
                {o.help && !o.help.answer ? <Tag tone="blue">Question sent</Tag> : null}
              </View>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
export const orderLine = (o: BenefitOrder) =>
  [o.brand?.name, worthText(o.worth)].filter(Boolean).join(' · ');

const TAG = {
  gold: ['#FEF3C7', '#78350F'],
  red: ['#FEE2E2', '#991B1B'],
  green: ['#DCFCE7', '#14532D'],
  blue: ['#DBEAFE', '#1E3A8A'],
  grey: ['#E2E8F0', '#1E293B'],
} as const;
export const Tag = ({ tone, children }: { tone: keyof typeof TAG; children: ReactNode }) => (
  <View style={[styles.tag, { backgroundColor: TAG[tone][0] }]}>
    <Text style={{ color: TAG[tone][1], fontSize: 11, lineHeight: 15, fontWeight: '800' }}>
      {children}
    </Text>
  </View>
);
const STATE_TONE = {
  pending: 'blue',
  waiting: 'gold',
  ready: 'green',
  used: 'grey',
  expired: 'grey',
  failed: 'red',
} as const;
export const StateTag = ({ o }: { o: Pick<BenefitOrder, 'state'> }) => (
  <Tag tone={STATE_TONE[o.state]}>{BENEFIT_ORDER_LABELS[o.state]}</Tag>
);

export function Bar({
  done,
  goal,
  label,
  onColour,
}: {
  done: number;
  goal: number;
  label: string;
  onColour?: boolean;
}) {
  const c = useTheme().theme.colors;
  const p = Math.min(100, Math.floor((done / Math.max(1, goal)) * 100));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: p }}
      style={[
        styles.bar,
        { backgroundColor: onColour ? 'rgba(255,255,255,.25)' : alpha(c.text, 0.12) },
      ]}
    >
      <View
        style={{
          width: `${p}%`,
          height: '100%',
          borderRadius: 4,
          backgroundColor: onColour ? '#FDE047' : c.accent,
        }}
      />
    </View>
  );
}

/** "Price … 2,500 points" */
export function Fact({ label, children }: { label: string; children: ReactNode }) {
  const c = useTheme().theme.colors;
  return (
    <View style={[styles.fact, { borderColor: c.border }]}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <Text variant="label" selectable style={{ fontWeight: '800', flexShrink: 1 }}>
        {children}
      </Text>
    </View>
  );
}

/** A heading that opens its text. */
export function Fold({
  title,
  children,
  testID,
}: {
  title: string;
  children: ReactNode;
  testID?: string;
}) {
  const c = useTheme().theme.colors;
  const [open, setOpen] = useState(false);
  return (
    <View style={[styles.fold, { borderColor: c.border }]} testID={testID}>
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={styles.foldHead}
      >
        <Text variant="label" style={{ flex: 1, fontWeight: '800' }}>
          {title}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={c.textMuted} />
      </Pressable>
      {open ? <View style={{ paddingBottom: 12, gap: 6 }}>{children}</View> : null}
    </View>
  );
}
export const Terms = ({ title, text }: { title: string; text: string }) =>
  text ? (
    <Fold title={title}>
      <Text variant="meta" tone="muted">
        {text}
      </Text>
    </Fold>
  ) : null;

/** A tick with its words; the whole line can be pressed. */
export function Tick({
  on,
  onChange,
  children,
  testID,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  children: string;
  testID?: string;
}) {
  const c = useTheme().theme.colors;
  return (
    <Pressable
      testID={testID}
      onPress={() => onChange(!on)}
      accessibilityRole="checkbox"
      accessibilityLabel={children}
      accessibilityState={{ checked: on }}
      style={styles.tick}
    >
      <Ionicons
        name={on ? 'checkbox' : 'square-outline'}
        size={24}
        color={on ? c.accent : c.textMuted}
      />
      <Text variant="label" style={{ flex: 1 }}>
        {children}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  mark: {
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  shadow: {
    shadowColor: '#1c1233',
    shadowOpacity: 0.28,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
    backgroundColor: '#1c1233',
  },
  clip: { overflow: 'hidden' },
  brand: {
    position: 'absolute',
    left: 14,
    top: 12,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandName: { color: '#fff', fontWeight: '800', flexShrink: 1 },
  press: {
    minHeight: 38,
    borderRadius: 19,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  buy: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 4,
  },
  ticket: { flexDirection: 'row', borderRadius: 20, borderWidth: 1, overflow: 'hidden' },
  stub: {
    width: 112,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: 14,
    paddingHorizontal: 6,
    overflow: 'hidden',
  },
  tear: { width: 0, borderLeftWidth: 2, borderStyle: 'dashed' },
  bite: {
    position: 'absolute',
    left: 102,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
  },
  deal: { borderRadius: 22, borderWidth: 1, overflow: 'hidden' },
  dealBig: {
    position: 'absolute',
    left: 16,
    top: 20,
    width: '52%',
    color: '#fff',
    fontWeight: '900',
    fontSize: 25,
    lineHeight: 28,
  },
  mine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    borderWidth: 1,
    borderRadius: 20,
    padding: 12,
  },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  tag: { borderRadius: 99, paddingHorizontal: 8, paddingVertical: 2 },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fact: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 8,
  },
  fold: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 12 },
  foldHead: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  tick: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
});
