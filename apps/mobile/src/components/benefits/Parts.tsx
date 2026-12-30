import {
  BENEFIT_ORDER_LABELS,
  worthText,
  type BenefitBrand,
  type BenefitOrder,
  type BenefitReward,
} from '@sampledge/contracts';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useState, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useBenefitPicture } from '../../lib/benefits';
import { alpha, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';

/** Shared pieces of Rewards & Benefits on the phone (docs/rewards-benefits.md). */
export const num = (n: number) => n.toLocaleString();
export const pts = (n: number) => `${num(n)} ${n === 1 ? 'point' : 'points'}`;
export const price = (n: number) => (n ? pts(n) : 'Free');
export const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** The logo only where the brand allowed it; else its first letter. */
export function BrandMark({ brand, size = 40 }: { brand: BenefitBrand; size?: number }) {
  const logo = useBenefitPicture()(brand.logoId);
  return (
    <View
      style={[
        styles.mark,
        { width: size, height: size, backgroundColor: logo ? '#fff' : brand.color },
      ]}
    >
      {logo ? (
        <Image
          source={{ uri: logo }}
          style={{ width: size - 8, height: size - 8 }}
          resizeMode="contain"
        />
      ) : (
        <View style={styles.letter}>
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: size * 0.45 }}>
            {[...brand.name][0]?.toUpperCase()}
          </Text>
        </View>
      )}
    </View>
  );
}

export function VoucherArt({
  r,
  colors,
  height = 96,
  rounded = 0,
}: {
  r: Pick<BenefitReward, 'brand' | 'pictureId' | 'worth' | 'delivery'>;
  colors: [string, string];
  height?: number;
  rounded?: number;
}) {
  const picture = useBenefitPicture()(r.pictureId);
  return (
    <LinearGradient
      colors={colors}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.art, { height, borderRadius: rounded }]}
    >
      {picture ? (
        <Image source={{ uri: picture }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <Ionicons
          name={r.delivery === 'link' ? 'open-outline' : 'ticket-outline'}
          size={28}
          color="rgba(255,255,255,.75)"
          style={styles.corner}
        />
      )}
      {r.brand ? <BrandMark brand={r.brand} size={34} /> : null}
      {r.worth && !picture ? (
        <View style={styles.worth}>
          <Text variant="heading" style={{ color: '#fff', fontWeight: '900' }}>
            {worthText(r.worth)}
          </Text>
        </View>
      ) : null}
    </LinearGradient>
  );
}

export function RewardCard({
  r,
  usable,
  colors,
  onPress,
}: {
  r: BenefitReward;
  usable: number;
  colors: [string, string];
  onPress: () => void;
}) {
  const c = useTheme().theme.colors;
  const missing = Math.max(0, r.points - usable);
  return (
    <Pressable
      testID="benefit-card"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[
        r.title,
        r.brand?.name,
        price(r.points),
        r.out ? 'Out of stock' : missing ? `Remaining: ${pts(missing)}` : null,
      ]
        .filter(Boolean)
        .join('. ')}
      style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}
    >
      <View style={r.out ? { opacity: 0.45 } : null}>
        <VoucherArt r={r} colors={colors} />
      </View>
      <View style={{ padding: 10, gap: 4, flex: 1 }}>
        <View style={styles.tags}>
          {r.featured ? <Tag tone="gold">★ Featured</Tag> : null}
          {r.out ? <Tag tone="grey">Out of stock</Tag> : null}
          {r.left !== null && !r.out ? <Tag tone="red">Only {num(r.left)} left</Tag> : null}
          {r.affiliate ? <Tag tone="grey">Affiliate link</Tag> : null}
        </View>
        <Text variant="label" style={{ fontWeight: '800' }}>
          {r.title}
        </Text>
        {r.brand ? (
          <Text variant="meta" tone="muted">
            {r.brand.name}
          </Text>
        ) : null}
        <View style={{ flex: 1 }} />
        <Text variant="label" style={{ fontWeight: '900' }}>
          {price(r.points)}
        </Text>
        {missing && !r.out ? (
          <>
            <Bar done={usable} goal={r.points} label={`Points for ${r.title}`} />
            <Text variant="meta" tone="muted">
              Remaining: {pts(missing)}
            </Text>
          </>
        ) : null}
      </View>
    </Pressable>
  );
}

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
  mark: { borderRadius: 12, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  letter: { backgroundColor: 'rgba(0,0,0,.25)', borderRadius: 6, paddingHorizontal: 6 },
  art: { overflow: 'hidden', flexDirection: 'row', alignItems: 'flex-end', padding: 10, gap: 8 },
  corner: { position: 'absolute', top: 10, right: 12 },
  worth: {
    marginLeft: 'auto',
    backgroundColor: 'rgba(0,0,0,.35)',
    borderRadius: 8,
    paddingHorizontal: 8,
  },
  card: { flex: 1, borderRadius: 18, borderWidth: 1, overflow: 'hidden' },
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
