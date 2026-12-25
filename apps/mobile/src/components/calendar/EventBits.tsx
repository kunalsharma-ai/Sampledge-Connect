import { Ionicons } from '@expo/vector-icons';
import {
  addDaysYmd,
  calendyDate,
  countryFlag,
  eventCountdown,
  eventCover,
  nextWorldOccurrence,
  worldAudience,
  worldCategory,
  type CalendySchedule,
  type WorldEvent,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useState, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import { useNow } from '../../state/hooks';
import { calendarFormat, dayText, timeText } from '../../state/useCalendy';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';

/** Shared events drawn: banner, countdown and card (docs/global-calendar.md). */

function Motif({ motif }: { motif: ReturnType<typeof eventCover>['motif'] }) {
  return (
    <Svg
      viewBox="0 0 400 200"
      preserveAspectRatio="xMidYMid slice"
      width="100%"
      height="100%"
      style={[StyleSheet.absoluteFill, { opacity: 0.34 }]}
    >
      {motif === 'waves'
        ? [0, 1, 2, 3].map((i) => (
            <Path
              key={i}
              d={`M-20 ${90 + i * 28} C 70 ${40 + i * 28}, 150 ${150 + i * 28}, 230 ${95 + i * 28} S 370 ${50 + i * 28}, 430 ${110 + i * 28}`}
              fill="none"
              stroke="#fff"
              strokeWidth={14 - i * 3}
              strokeOpacity={0.35 - i * 0.05}
            />
          ))
        : motif === 'stars'
          ? Array.from({ length: 30 }, (_, i) => (
              <Circle
                key={i}
                cx={(i * 73) % 400}
                cy={(i * 47) % 200}
                r={i % 7 ? 1.4 + (i % 3) : 4.5}
                fill="#fff"
                fillOpacity={0.4 + (i % 5) * 0.12}
              />
            ))
          : motif === 'petals'
            ? Array.from({ length: 12 }, (_, i) => (
                <Ellipse
                  key={i}
                  cx="315"
                  cy="44"
                  rx="17"
                  ry="62"
                  fill="#fff"
                  fillOpacity="0.25"
                  rotation={i * 30}
                  origin="315, 100"
                />
              ))
            : motif === 'confetti'
              ? Array.from({ length: 36 }, (_, i) => (
                  <Rect
                    key={i}
                    x={(i * 61) % 400}
                    y={(i * 37) % 200}
                    width={i % 2 ? 11 : 6}
                    height={i % 2 ? 5 : 12}
                    rx="2"
                    fill={['#FDE68A', '#A7F3D0', '#FBCFE8', '#fff'][i % 4]}
                  />
                ))
              : [30, 62, 96, 132, 170].map((r) => (
                  <Circle
                    key={r}
                    cx="330"
                    cy="40"
                    r={r}
                    fill="none"
                    stroke="#fff"
                    strokeOpacity={0.6 - r / 420}
                    strokeWidth="7"
                  />
                ))}
    </Svg>
  );
}

export function Cover({
  cover,
  coverUrl,
  style,
  children,
}: {
  cover: string;
  coverUrl: string | null;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const [bad, setBad] = useState<string | null>(null);
  const k = eventCover(cover);
  return (
    <LinearGradient
      colors={k.colors}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[{ overflow: 'hidden' }, style]}
    >
      {coverUrl && bad !== coverUrl ? (
        <Image
          source={{ uri: coverUrl }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          onError={() => setBad(coverUrl)}
        />
      ) : (
        <Motif motif={k.motif} />
      )}
      {/* White text stays readable on any picture. */}
      <LinearGradient
        colors={['rgba(0,0,0,0.08)', 'rgba(0,0,0,0.68)']}
        style={StyleSheet.absoluteFill}
      />
      {children}
    </LinearGradient>
  );
}

type Timed = CalendySchedule & { nextDate: string | null };
/** The day and time it is on next (or was), as the reader reads them. */
export function whenText(e: Timed, long = false): string {
  const next = nextWorldOccurrence(e, new Date());
  const opts: Intl.DateTimeFormatOptions = long
    ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
    : { weekday: 'short', day: 'numeric', month: 'short' };
  if (e.allDay) {
    const from = next?.date ?? e.date;
    return e.days < 2
      ? dayText(from, opts)
      : `${dayText(from, opts)} to ${dayText(addDaysYmd(from, e.days - 1), opts)}`;
  }
  const start =
    next?.start ??
    nextWorldOccurrence({ ...e, repeat: null }, new Date(0))?.start ??
    new Date(`${e.date}T00:00:00Z`);
  return `${dayText(calendyDate(start, calendarFormat.zone), opts)}, ${timeText(start)}`;
}

export function CountdownPill({ e }: { e: Timed & { status?: string } }) {
  const first = eventCountdown(e, new Date(), calendarFormat.zone);
  const now = new Date(useNow(first.state === 'before' && !first.days ? 1000 : 60_000));
  const c = eventCountdown(e, now, calendarFormat.zone);
  const two = (n: number) => String(n).padStart(2, '0');
  const [text, bg, fg] =
    e.status === 'cancelled'
      ? ['Cancelled', '#B91C1C', '#fff']
      : c.state === 'over'
        ? ['Over', 'rgba(0,0,0,0.5)', '#fff']
        : c.state === 'live'
          ? ['● On now', 'rgba(0,0,0,0.6)', '#FCA5A5']
          : [
              c.days > 1
                ? `In ${c.days} days`
                : c.days === 1
                  ? `In 1 day ${c.hours} h`
                  : `In ${two(c.hours)}:${two(c.minutes)}:${two(c.seconds)}`,
              'rgba(255,255,255,0.92)',
              '#0F172A',
            ];
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      <Text variant="meta" style={{ color: fg, fontWeight: '700' }}>
        {text}
      </Text>
    </View>
  );
}

export const flagsOf = (codes: string[], max = 3) =>
  codes.length
    ? codes.slice(0, max).map(countryFlag).join(' ') +
      (codes.length > max ? ` +${codes.length - max}` : '')
    : '🌍';

export const audienceText = (e: WorldEvent) =>
  e.audience.names.length ? e.audience.names.join(', ') : worldAudience(e.audience.kind).short;

/** A shared event as a card. */
export function EventCard({
  e,
  onOpen,
  onSave,
  style,
}: {
  e: WorldEvent;
  onOpen: () => void;
  onSave?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const cat = worldCategory(e.category);
  const people = e.counts.going + e.counts.interested;
  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }, style]}>
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`${e.title}, ${whenText(e)}`}
        testID="world-card"
      >
        <Cover cover={e.cover} coverUrl={e.coverUrl} style={styles.cover}>
          <CountdownPill e={e} />
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            <Text style={{ fontSize: 24, lineHeight: 30 }}>{cat.emoji}</Text>
            <Text variant="heading" style={{ color: '#fff', flex: 1 }} numberOfLines={2}>
              {e.title}
            </Text>
          </View>
        </Cover>
        <View style={{ padding: space.md, gap: 3 }}>
          <Text variant="label">{whenText(e)}</Text>
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {[e.location, e.city].filter(Boolean).join(', ') || cat.label}
            {e.audience.kind === 'public' ? `  ${flagsOf(e.countries)}` : ''}
          </Text>
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {e.organizer.organization ?? e.organizer.name}
            {people ? ` · ${people} ${people === 1 ? 'person' : 'people'}` : ''}
            {e.audience.kind !== 'public' ? ` · ${audienceText(e)}` : ''}
          </Text>
        </View>
      </Pressable>
      {onSave ? (
        <Pressable
          onPress={onSave}
          accessibilityRole="button"
          accessibilityState={{ selected: e.mine.saved }}
          accessibilityLabel={e.mine.saved ? `Remove ${e.title} from saved` : `Save ${e.title}`}
          hitSlop={6}
          style={styles.save}
        >
          <Ionicons
            name={e.mine.saved ? 'bookmark' : 'bookmark-outline'}
            size={17}
            color={e.mine.saved ? '#FCD34D' : '#fff'}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  cover: { height: 132, padding: space.md, justifyContent: 'space-between' },
  save: {
    position: 'absolute',
    right: 10,
    top: 10,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
});
