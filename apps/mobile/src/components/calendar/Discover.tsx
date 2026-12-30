import { Ionicons } from '@expo/vector-icons';
import {
  WORLD_CATEGORIES,
  WORLD_REGIONS,
  addDaysYmd,
  addMonthsYmd,
  countriesOfRegion,
  countryFlag,
  countryName,
  type WorldCategory,
  type WorldEvent,
  type WorldHoliday,
  type WorldList,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, G, RadialGradient, Stop } from 'react-native-svg';
import { calendarFormat, dayText, todayYmd } from '../../state/useCalendy';
import { useHolidays, useWorldHome, useWorldList, type WorldActions } from '../../state/useWorld';
import { alpha, weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Text } from '../Text';
import { EventCard } from './EventBits';
import { ChoiceButton, COUNTRIES, CountriesField } from './Fields';

export interface DiscoverFilters {
  q: string;
  category: WorldCategory | '';
  region: string;
  country: string;
  when: string;
  sort: string;
  list: WorldList;
  organizer: { userId: string; name: string } | null;
}
export const NO_FILTERS: DiscoverFilters = {
  q: '',
  category: '',
  region: '',
  country: '',
  when: 'upcoming',
  sort: 'soon',
  list: 'all',
  organizer: null,
};
const of = (...l: [string, string][]) => l.map(([id, label]) => ({ id, label }));
const WHENS = of(
  ['now', 'On now'],
  ['today', 'Today'],
  ['week', 'This week'],
  ['month', 'This month'],
  ['upcoming', 'Any time ahead'],
  ['past', 'Past'],
);
const LISTS = of(
  ['all', 'Everything'],
  ['public', 'Public'],
  ['organization', 'My organization'],
  ['team', 'My teams'],
  ['shared', 'Shared with me'],
  ['invited', 'Invitations'],
  ['going', 'I’m going'],
  ['saved', 'Saved'],
  ['following', 'People I follow'],
  ['mine', 'Published by me'],
);
const SORTS = of(['soon', 'Soonest first'], ['trending', 'Trending'], ['new', 'Newest first']);

/** The world turning, drawn with lines so it stays sharp and light. */
function Globe() {
  const { reducedMotion } = useTheme();
  const turn = useSharedValue(0);
  useEffect(() => {
    if (!reducedMotion)
      turn.value = withRepeat(withTiming(360, { duration: 26_000, easing: Easing.linear }), -1);
  }, [reducedMotion, turn]);
  const orbit = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  return (
    <View style={styles.globe} pointerEvents="none" aria-hidden>
      <Svg viewBox="0 0 220 220" width="100%" height="100%">
        <Defs>
          <RadialGradient id="ev-sea" cx="35%" cy="30%" r="75%">
            <Stop offset="0" stopColor="#5eead4" stopOpacity="0.55" />
            <Stop offset="1" stopColor="#0f172a" stopOpacity="0.1" />
          </RadialGradient>
        </Defs>
        <Circle cx="110" cy="110" r="92" fill="url(#ev-sea)" stroke="#fff" strokeOpacity="0.5" />
        <G fill="none" stroke="#fff" strokeOpacity="0.35">
          {[24, 52, 78].map((rx) => (
            <Ellipse key={rx} cx="110" cy="110" rx={rx} ry="92" />
          ))}
          {[-55, -28, 0, 28, 55].map((y) => (
            <Ellipse
              key={y}
              cx="110"
              cy={110 + y}
              rx={Math.sqrt(92 * 92 - y * y)}
              ry={Math.sqrt(92 * 92 - y * y) * 0.13}
            />
          ))}
        </G>
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, orbit]}>
        <Svg viewBox="0 0 220 220" width="100%" height="100%">
          <Ellipse
            cx="110"
            cy="110"
            rx="106"
            ry="40"
            fill="none"
            stroke="#fcd34d"
            strokeOpacity="0.7"
            strokeDasharray="3 7"
          />
          <Circle cx="216" cy="110" r="5" fill="#fcd34d" />
        </Svg>
      </Animated.View>
    </View>
  );
}

/** "What's Happening Worldwide?": public events, and what other countries celebrate. */
export function Discover({
  filters: f,
  onFilters,
  onOpen,
  actions,
  countries,
  onRemember,
  onPublish,
}: {
  filters: DiscoverFilters;
  onFilters: (f: DiscoverFilters) => void;
  onOpen: (e: WorldEvent) => void;
  actions: WorldActions;
  countries: string[];
  onRemember: (h: WorldHoliday) => void;
  onPublish?: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const set = (p: Partial<DiscoverFilters>) => onFilters({ ...f, ...p });
  const [typed, setTyped] = useState(f.q);
  useEffect(() => setTyped(f.q), [f.q]);
  const latest = useRef(f);
  latest.current = f;
  useEffect(() => {
    if (typed === latest.current.q) return;
    const t = setTimeout(() => onFilters({ ...latest.current, q: typed }), 350);
    return () => clearTimeout(t);
  }, [typed, onFilters]);
  const filtered =
    !!(f.q || f.category || f.region || f.country || f.organizer) ||
    f.when !== 'upcoming' ||
    f.sort !== 'soon' ||
    f.list !== 'all';
  const home = useWorldHome();
  const query = [
    ['when', f.organizer && f.when === 'upcoming' ? 'any' : f.when],
    ['sort', f.sort],
    ['list', f.list],
    ['tz', calendarFormat.zone],
    ['q', f.q],
    ['category', f.category],
    ['region', f.region],
    ['country', f.country],
    ['organizer', f.organizer?.userId ?? ''],
  ]
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${encodeURIComponent(v!)}`)
    .join('&');
  const list = useWorldList<WorldEvent>(filtered ? `/discover?${query}` : null);
  const h = home.data;
  const empty = h && !h.featured.length && !h.now.length && !h.soon.length;
  const inRegion = f.region ? new Set<string>(countriesOfRegion(f.region)) : null;
  const card = (e: WorldEvent, width?: number) => (
    <EventCard
      key={e.eventId}
      e={e}
      onOpen={() => onOpen(e)}
      onSave={() => void actions.mine(e, { saved: !e.mine.saved })}
      style={width ? { width } : undefined}
    />
  );
  const shelf = (
    title: string,
    icon: ComponentProps<typeof Ionicons>['name'],
    events: WorldEvent[],
    o: { width?: number; onAll?: () => void } = {},
  ) =>
    events.length ? (
      <View style={{ gap: space.md }}>
        <View style={styles.row}>
          <Ionicons name={icon} size={19} color={c.accent} />
          <Text variant="heading" style={{ flex: 1 }} accessibilityRole="header">
            {title}
          </Text>
          {o.onAll ? (
            <Pressable
              onPress={o.onAll}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`${title}: see all`}
            >
              <Text variant="label" tone="accent">
                See all
              </Text>
            </Pressable>
          ) : null}
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: space.md }}
        >
          {events.map((e) => card(e, o.width ?? 250))}
        </ScrollView>
      </View>
    ) : null;
  const say = (title: string, text?: string | null) => (
    <View style={{ alignItems: 'center', gap: 6, paddingVertical: 30 }}>
      <Ionicons name="earth-outline" size={34} color={c.textMuted} />
      <Text variant="bodyStrong" style={{ textAlign: 'center' }}>
        {title}
      </Text>
      {text ? (
        <Text tone="muted" style={{ textAlign: 'center' }}>
          {text}
        </Text>
      ) : null}
    </View>
  );
  return (
    <ScrollView
      contentContainerStyle={{ paddingBottom: 120 }}
      keyboardShouldPersistTaps="handled"
      testID="world-discover"
    >
      <LinearGradient
        colors={['#064E3B', '#0F766E', '#1E3A8A']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
      >
        <Globe />
        <Text style={styles.title} accessibilityRole="header">
          What’s Happening Worldwide?
        </Text>
        <Text style={{ color: 'rgba(255,255,255,0.92)', maxWidth: 290 }}>
          {h?.total
            ? `${h.total.toLocaleString()} public ${h.total === 1 ? 'event' : 'events'} coming up${h.countries.length ? ` in ${h.countries.length} ${h.countries.length === 1 ? 'country' : 'countries'}` : ''}, in your own time.`
            : 'Festivals, launches, meetups and holidays, in your own time.'}
        </Text>
        <View style={styles.search}>
          <Ionicons name="search" size={18} color="#64748B" />
          <TextInput
            value={typed}
            onChangeText={setTyped}
            placeholder="Search events, cities or organizers"
            placeholderTextColor="#64748B"
            accessibilityLabel="Search events"
            autoCorrect={false}
            returnKeyType="search"
            testID="world-search"
            style={styles.searchInput}
          />
          {typed ? (
            <Pressable
              onPress={() => setTyped('')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Clear the search"
            >
              <Ionicons name="close-circle" size={18} color="#64748B" />
            </Pressable>
          ) : null}
        </View>
        {onPublish ? (
          <Pressable
            onPress={onPublish}
            accessibilityRole="button"
            testID="world-publish"
            style={styles.publish}
          >
            <Ionicons name="megaphone" size={16} color="#451A03" />
            <Text variant="bodyStrong" style={{ color: '#451A03' }}>
              Publish an event
            </Text>
          </Pressable>
        ) : null}
      </LinearGradient>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
      >
        {WORLD_CATEGORIES.map((x) => {
          const on = f.category === x.id;
          return (
            <Pressable
              key={x.id}
              onPress={() => set({ category: on ? '' : x.id })}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={[
                styles.chip,
                {
                  borderColor: on ? c.accent : c.border,
                  backgroundColor: on ? c.accent : c.surface,
                },
              ]}
            >
              <Text variant="label" tone={on ? 'onAccent' : 'default'}>
                {x.emoji} {x.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.chips, { paddingTop: 0 }]}
      >
        {filtered ? (
          <Pressable
            onPress={() => onFilters(NO_FILTERS)}
            accessibilityRole="button"
            style={[styles.chip, { borderColor: c.border }]}
          >
            <Text variant="label" tone="accent">
              Clear
            </Text>
          </Pressable>
        ) : null}
        {f.organizer ? (
          <Pressable
            onPress={() => set({ organizer: null })}
            accessibilityRole="button"
            accessibilityLabel={`Stop showing only ${f.organizer.name}`}
            style={[styles.chip, { borderColor: c.accent, backgroundColor: alpha(c.accent, 0.14) }]}
          >
            <Text variant="label">By {f.organizer.name} ✕</Text>
          </Pressable>
        ) : null}
        <ChoiceButton
          title="Which events"
          options={LISTS}
          value={f.list}
          active={f.list !== 'all'}
          onPick={(x) => set({ list: x as WorldList })}
        />
        <ChoiceButton
          title="When"
          options={WHENS}
          value={f.when}
          active={f.when !== 'upcoming'}
          onPick={(when) => set({ when })}
        />
        <ChoiceButton
          title="Region"
          options={[
            { id: '', label: 'All regions' },
            ...WORLD_REGIONS.map((r) => ({ id: r.id as string, label: r.label })),
          ]}
          value={f.region}
          active={!!f.region}
          onPick={(region) => set({ region, country: '' })}
        />
        <ChoiceButton
          title="Country"
          options={[
            { id: '', label: 'All countries' },
            ...COUNTRIES.filter((x) => !inRegion || inRegion.has(x.id)),
          ]}
          value={f.country}
          active={!!f.country}
          testID="world-country"
          onPick={(country) => set({ country })}
        />
        <ChoiceButton
          title="Order"
          options={SORTS}
          value={f.sort}
          active={f.sort !== 'soon'}
          onPick={(sort) => set({ sort })}
        />
      </ScrollView>

      <View style={{ padding: space.lg, gap: 28 }}>
        {filtered ? (
          list.items?.length ? (
            <View style={{ gap: space.md }}>
              {list.items.map((e) => card(e))}
              {list.next ? (
                <Button
                  title="Show more"
                  kind="quiet"
                  busy={list.busy}
                  onPress={() => void list.more()}
                />
              ) : null}
            </View>
          ) : list.busy ? (
            <ActivityIndicator color={c.accent} />
          ) : list.error || !list.online ? (
            say('Couldn’t load events', list.error ?? 'You are offline.')
          ) : (
            say('Nothing here with these filters', 'Try another country or a longer period.')
          )
        ) : !h ? (
          home.error || !home.online ? (
            say('Couldn’t load events', home.error ?? 'You are offline.')
          ) : (
            <ActivityIndicator color={c.accent} />
          )
        ) : empty ? (
          say(
            'No public events yet',
            onPublish
              ? 'Be the first: publish something for everyone.'
              : 'They appear here as soon as someone publishes one.',
          )
        ) : (
          <>
            {shelf('Featured', 'sparkles', h.featured, { width: 310 })}
            {shelf('Happening now', 'radio-outline', h.now)}
            {/* One or two events are not a trend: they are in "Coming up" anyway. */}
            {shelf('Trending', 'flame-outline', h.trending.length > 2 ? h.trending : [], {
              onAll: () => set({ sort: 'trending' }),
            })}
            {shelf('Coming up', 'calendar-outline', h.soon, {
              onAll: () => set({ list: 'public' }),
            })}
            {h.countries.length ? (
              <View style={{ gap: space.md }}>
                <Text variant="heading" accessibilityRole="header">
                  Around the world
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                  {h.countries.map((x) => (
                    <Pressable
                      key={x.code}
                      onPress={() => set({ country: x.code })}
                      accessibilityRole="button"
                      accessibilityLabel={`${countryName(x.code)}, ${x.count}`}
                      style={[
                        styles.chip,
                        { borderColor: c.border, backgroundColor: c.surface, paddingVertical: 9 },
                      ]}
                    >
                      <Text variant="label">
                        {countryFlag(x.code)} {countryName(x.code)}{' '}
                        <Text variant="meta" tone="muted">
                          {x.count}
                        </Text>
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}
          </>
        )}
        <Holidays
          key={f.country || countries.join()}
          start={f.country ? [f.country] : countries}
          onRemember={onRemember}
        />
      </View>
    </ScrollView>
  );
}

const TYPE: Record<WorldHoliday['type'], string> = {
  public: 'Public holiday',
  bank: 'Bank holiday',
  school: 'School holiday',
  optional: 'Optional holiday',
  observance: 'Observance',
};

/** Each country's own holidays, a month at a time. */
function Holidays({
  start,
  onRemember,
}: {
  start: string[];
  onRemember: (h: WorldHoliday) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [picked, setPicked] = useState(start.slice(0, 5));
  const [month, setMonth] = useState(`${todayYmd(new Date()).slice(0, 7)}-01`);
  const q = useHolidays(picked, month, addDaysYmd(addMonthsYmd(month, 1), -1));
  const data = q.data ?? (q.loading ? q.last : undefined);
  const items = useMemo(
    () => [...(data?.items ?? [])].sort((a, b) => a.date.localeCompare(b.date)),
    [data],
  );
  if (data?.off) return null;
  const arrow = (n: number, label: string) => (
    <Pressable
      onPress={() => setMonth(addMonthsYmd(month, n))}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Ionicons name={n < 0 ? 'chevron-back' : 'chevron-forward'} size={22} color={c.accent} />
    </Pressable>
  );
  return (
    <View
      style={[styles.panel, { borderColor: c.border, backgroundColor: c.surface }]}
      testID="world-holidays"
    >
      <Text variant="heading" accessibilityRole="header">
        Holidays by country
      </Text>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        {arrow(-1, 'Previous month')}
        <Text variant="bodyStrong">{dayText(month, { month: 'long', year: 'numeric' })}</Text>
        {arrow(1, 'Next month')}
      </View>
      <CountriesField label="Countries" value={picked} onChange={setPicked} max={5} />
      {items.length ? (
        items.map((x, i) => (
          <View
            key={`${x.date}${x.country}${x.name}`}
            style={[styles.holiday, { borderColor: c.border }]}
          >
            <View style={{ width: 40, alignItems: 'center' }}>
              {items[i - 1]?.date === x.date ? null : (
                <>
                  <Text variant="heading">{Number(x.date.slice(8))}</Text>
                  <Text variant="meta" tone="muted">
                    {dayText(x.date, { weekday: 'short' })}
                  </Text>
                </>
              )}
            </View>
            <Text style={{ fontSize: 20 }}>{countryFlag(x.country)}</Text>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{x.name}</Text>
              <Text variant="meta" tone="muted">
                {TYPE[x.type]} · {countryName(x.country)}
                {x.days > 1 ? ` · ${x.days} days` : ''}
              </Text>
            </View>
            <Pressable
              onPress={() => onRemember(x)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Remind me of ${x.name}`}
            >
              <Ionicons name="notifications-outline" size={20} color={c.accent} />
            </Pressable>
          </View>
        ))
      ) : (
        <Text tone="muted">
          {!picked.length
            ? 'Add a country to see its holidays.'
            : !q.online
              ? 'You are offline.'
              : q.error
                ? 'Holidays couldn’t be loaded. Try again in a moment.'
                : q.loading
                  ? 'Loading holidays…'
                  : 'No holidays this month.'}
        </Text>
      )}
      {data?.source ? (
        <Text variant="meta" tone="subtle">
          {data.source} Dates that follow the moon can move by a day.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    margin: space.lg,
    marginBottom: 0,
    padding: space.lg,
    gap: space.sm,
    borderRadius: radius.xl,
    overflow: 'hidden',
  },
  globe: { position: 'absolute', right: -54, top: -34, width: 210, height: 210, opacity: 0.65 },
  title: {
    color: '#fff',
    fontWeight: weights.bold,
    fontSize: 27,
    lineHeight: 33,
    maxWidth: 290,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.sm,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    backgroundColor: '#fff',
  },
  searchInput: { flex: 1, color: '#0F172A', fontSize: 15, paddingVertical: 11, minWidth: 0 },
  publish: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
    borderRadius: radius.pill,
    paddingHorizontal: space.lg,
    paddingVertical: 10,
    backgroundColor: '#FCD34D',
  },
  chips: { gap: 7, paddingHorizontal: space.lg, paddingVertical: space.md },
  chip: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  panel: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.xl,
    padding: space.lg,
    gap: space.md,
  },
  holiday: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
