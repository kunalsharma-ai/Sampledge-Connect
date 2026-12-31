import { Ionicons } from '@expo/vector-icons';
import {
  CENTER_PLAYERS,
  CENTER_SHOW,
  CENTER_SORTS,
  CENTER_TIMES,
  NO_CENTER_FILTER,
  brainGame,
  categoriesOf,
  centerCategories,
  filterCenter,
  genresIn,
  isFiltering,
  newestGames,
  recommendedGames,
  type CenterFacts,
  type CenterFilter,
  type Division,
  type GamesDiscover,
  type HubGame,
} from '@sampledge/contracts';
import { router } from 'expo-router';
import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useGamesApi } from '../../../lib/gamesHub';
import { space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { Button } from '../../Button';
import { PillRow } from '../../streaks/SphereBits';
import { Text } from '../../Text';
import { GameCard } from '../GameArt';

const PAGE = 20;
/** What was searched for stays while a game is open. */
const kept: Partial<Record<Division, CenterFilter>> = {};
const LEVELS = [
  { id: 'all', title: 'Any difficulty' },
  { id: 'levels', title: 'Six levels' },
  { id: 'one', title: 'One level for all' },
] as const;
const pills = <T extends string>(list: readonly { id: T; title: string }[]) =>
  list.map((x) => [x.id, x.title] as [T, string]);

/** A game's own screen; Brain Arena's games have theirs. */
export const openCenterGame = (g: Pick<HubGame, 'id'>) =>
  brainGame(g.id)
    ? router.push({ pathname: '/brain/game', params: { id: g.id } })
    : router.push({ pathname: '/games/game/[id]', params: { id: g.id } });

/** Search, filters that work together and shelves: the web's Play page on the phone. */
export function Browse({
  division,
  games,
  discover,
  best,
  children,
}: {
  division: Division;
  games: HubGame[];
  discover: GamesDiscover | null | undefined;
  /** Your best result by game. */
  best?: (id: string) => string | undefined;
  children?: ReactNode;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useGamesApi();
  const [f, setFilter] = useState<CenterFilter>(kept[division] ?? NO_CENTER_FILTER);
  const [more, setMore] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const set = (p: Partial<CenterFilter>) => {
    setFilter((x) => (kept[division] = { ...x, ...p }));
    setShown(PAGE);
  };
  const [favs, setFavs] = useState<ReadonlySet<string>>(() => new Set(discover?.favourites ?? []));
  useEffect(() => setFavs(new Set(discover?.favourites ?? [])), [discover?.favourites]);
  const star = (g: HubGame, on: boolean) => {
    const put = (yes: boolean) =>
      setFavs((s) => {
        const n = new Set(s);
        if (yes) n.add(g.id);
        else n.delete(g.id);
        return n;
      });
    put(on);
    void api.setFavourite(g.id, on).catch(() => put(!on));
  };
  const facts: CenterFacts = useMemo(
    () => ({
      plays: new Map((discover?.popular ?? []).map((p) => [p.game, p.plays])),
      recent: discover?.recent ?? [],
      favourites: favs,
    }),
    [discover, favs],
  );
  const q = useDeferredValue(f.q);
  const results = useMemo(() => filterCenter(games, { ...f, q }, facts), [games, f, q, facts]);
  const newIds = useMemo(() => new Set(newestGames(games).map((g) => g.id)), [games]);
  const filtering = isFiltering(f);
  const inMore = (['players', 'time', 'levels', 'kind', 'sort'] as const).filter(
    (k) => f[k] !== NO_CENTER_FILTER[k],
  ).length;
  const by = (ids: readonly string[]) => ids.flatMap((id) => games.find((g) => g.id === id) ?? []);
  const card = (g: HubGame, wide: boolean, badge?: string) => (
    <GameCard
      key={g.id}
      game={g}
      width={wide ? 190 : '48%'}
      onPress={() => openCenterGame(g)}
      favourite={favs.has(g.id)}
      onFavourite={(on) => star(g, on)}
      badge={badge ?? (newIds.has(g.id) ? 'New' : undefined)}
      sub={best?.(g.id) ? `Best: ${best(g.id)}` : undefined}
    />
  );
  const shelf = (title: string, list: HubGame[], sub?: string, ranks = false) =>
    list.length ? (
      <View style={{ gap: space.sm }}>
        <ShelfTitle title={title} sub={sub} />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 10 }}
        >
          {list.map((g, i) => card(g, true, ranks && i < 3 ? `#${i + 1}` : undefined))}
        </ScrollView>
      </View>
    ) : null;
  return (
    <View style={{ gap: space.lg }} testID="center-browse">
      <View style={[styles.box, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}>
        <View style={styles.line}>
          <View style={[styles.search, { backgroundColor: c.background, borderColor: c.border }]}>
            <Ionicons name="search" size={17} color={c.textSubtle} />
            <TextInput
              value={f.q}
              onChangeText={(t) => set({ q: t })}
              placeholder={`Search ${games.length} games`}
              placeholderTextColor={c.textSubtle}
              accessibilityLabel="Search games"
              style={{ flex: 1, minWidth: 0, color: c.text, paddingVertical: 11 }}
              testID="games-search"
            />
            {f.q ? (
              <Pressable
                onPress={() => set({ q: '' })}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Clear the search"
              >
                <Ionicons name="close-circle" size={18} color={c.textSubtle} />
              </Pressable>
            ) : null}
          </View>
          <Pressable
            onPress={() => setMore((x) => !x)}
            accessibilityRole="button"
            accessibilityState={{ expanded: more }}
            accessibilityLabel={inMore ? `Filters, ${inMore} on` : 'Filters'}
            style={[
              styles.filters,
              {
                backgroundColor: more || inMore ? c.accent : c.background,
                borderColor: more || inMore ? c.accent : c.border,
              },
            ]}
            testID="center-filters"
          >
            <Ionicons name="options" size={19} color={more || inMore ? c.onAccent : c.text} />
          </Pressable>
        </View>
        <PillRow
          label="Category"
          options={[
            ['all', 'All games'],
            ...centerCategories(division)
              .filter((x) => games.some((g) => categoriesOf(g).includes(x.id)))
              .map((x) => [x.id, `${x.emoji} ${x.title}`] as [string, string]),
          ]}
          value={f.category}
          onChange={(category) => set({ category })}
        />
        <PillRow
          label="Show"
          options={pills(CENTER_SHOW)}
          value={f.show}
          onChange={(show) => set({ show })}
        />
        {more ? (
          <>
            <PillRow
              label="Players"
              options={pills(CENTER_PLAYERS)}
              value={f.players}
              onChange={(players) => set({ players })}
            />
            <PillRow
              label="Length"
              options={pills(CENTER_TIMES)}
              value={f.time}
              onChange={(time) => set({ time })}
            />
            <PillRow
              label="Difficulty"
              options={pills(LEVELS)}
              value={f.levels}
              onChange={(levels) => set({ levels })}
            />
            {division === 'games' ? (
              <PillRow
                label="Kind"
                options={[
                  ['all', 'Any kind'],
                  ...genresIn(games).map((k) => [k.id, k.title] as [CenterFilter['kind'], string]),
                ]}
                value={f.kind}
                onChange={(kind) => set({ kind })}
              />
            ) : null}
            <PillRow
              label="Order"
              options={pills(CENTER_SORTS)}
              value={f.sort}
              onChange={(sort) => set({ sort })}
            />
          </>
        ) : null}
        {filtering ? (
          <View style={[styles.line, { justifyContent: 'space-between' }]}>
            <Text variant="label" testID="games-count">
              {results.length} {results.length === 1 ? 'game' : 'games'} found
            </Text>
            <Pressable
              onPress={() => set(NO_CENTER_FILTER)}
              hitSlop={8}
              accessibilityRole="button"
              testID="games-reset"
            >
              <Text variant="label" tone="accent">
                Reset filters
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>
      {filtering ? null : (
        <>
          {children}
          {shelf('Favourites', by([...favs]))}
          {shelf('Recently played', by(facts.recent))}
          {shelf(
            'Recommended for you',
            recommendedGames(games, facts).slice(0, 12),
            'From the kinds of game you play',
          )}
          {shelf(
            'Most played',
            by((discover?.popular ?? []).map((p) => p.game)).slice(0, 12),
            'In the last 30 days',
            true,
          )}
          <ShelfTitle title="All games" sub={`${games.length} to play`} />
        </>
      )}
      {results.length ? (
        <View style={styles.grid} testID="games-grid">
          {results.slice(0, shown).map((g) => card(g, false))}
        </View>
      ) : (
        <Text tone="muted">
          {f.show === 'favourites' && !favs.size
            ? 'Tap the star on a game and it is kept here.'
            : f.show === 'popular' && !facts.plays.size
              ? 'Nothing was played in the last 30 days yet. Be the first.'
              : 'No game matches. Try another word, or take a filter away.'}
        </Text>
      )}
      {results.length > shown ? (
        <Button
          title={`Show ${Math.min(PAGE, results.length - shown)} more`}
          kind="quiet"
          onPress={() => setShown((n) => n + PAGE)}
        />
      ) : null}
    </View>
  );
}

export function ShelfTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 }}>
      <Text variant="heading">{title}</Text>
      {sub ? (
        <Text variant="meta" tone="muted">
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 20, borderWidth: 1, padding: 12, gap: 10 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
  },
  filters: {
    width: 46,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});
