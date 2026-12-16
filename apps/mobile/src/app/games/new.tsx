import {
  GAME_CATALOG,
  GAME_GROUPS,
  GAME_KINDS,
  gameOf,
  type GameKind,
  type GameStanding,
  type Message,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { PersonAvatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { gameStatusLine } from '../../components/games/GameCard';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import type { LocalConversation } from '../../db/store';
import { useWorkspace } from '../../state/AppProvider';
import { usePeople } from '../../state/hooks';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

/** Games for a chat (docs/games.md): pick a game to play, or see the chat's games and leaderboard. */
export default function NewGame() {
  const { conversationId } = useLocalSearchParams<{ conversationId: string }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine, store, selfId } = useWorkspace();
  const nameOf = usePeople();
  const [conv, setConv] = useState<LocalConversation | null>(null);
  const [tab, setTab] = useState<'play' | 'chat'>('play');
  const [kind, setKind] = useState<GameKind | null>(null);
  const [opponents, setOpponents] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [board, setBoard] = useState<{ games: Message[]; standings: GameStanding[] } | null>(null);

  useEffect(() => {
    void store.getConversation(conversationId).then((x) => setConv(x ?? null));
    void engine
      .listGames(conversationId)
      .then(setBoard)
      .catch(() => setBoard({ games: [], standings: [] }));
  }, [conversationId, engine, store]);

  const dm = conv?.kind === 'dm';
  const others = (conv?.memberIds ?? []).filter((u) => u !== selfId);
  const info = kind ? GAME_CATALOG[kind] : null;
  const tooMany = info ? opponents.length + 1 > info.maxPlayers : false;

  const start = async () => {
    if (!kind) return;
    setBusy(true);
    setError(null);
    try {
      await engine.createGame(conversationId, kind, { opponents: dm ? [] : opponents });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const live = (board?.games ?? []).filter((m) => {
    const g = gameOf(m);
    return g && (g.status === 'waiting' || g.status === 'active');
  });

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Games' }} />
      <View style={[styles.tabs, { backgroundColor: c.surfaceSunken }]}>
        {(
          [
            ['play', 'New game'],
            ['chat', `In this chat${live.length ? ` · ${live.length} live` : ''}`],
          ] as const
        ).map(([id, label]) => (
          <Pressable
            key={id}
            onPress={() => setTab(id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === id }}
            style={[styles.tab, tab === id && { backgroundColor: c.surfaceRaised }]}
          >
            <Text variant="label" tone={tab === id ? 'default' : 'muted'}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
      {tab === 'play' ? (
        <>
          <ScrollView
            contentContainerStyle={{ padding: space.md, gap: space.md, paddingBottom: 220 }}
          >
            {GAME_GROUPS.map((group) => (
              <View key={group.id} style={{ gap: space.sm }}>
                <Text variant="overline" tone="muted">
                  {group.title}
                </Text>
                <View style={styles.tiles}>
                  {GAME_KINDS.filter((k) => GAME_CATALOG[k].group === group.id).map((k) => {
                    const g = GAME_CATALOG[k];
                    const off = dm && g.minPlayers > 2;
                    return (
                      <Pressable
                        key={k}
                        disabled={off}
                        onPress={() => setKind(k)}
                        testID={`game-tile-${k}`}
                        accessibilityRole="button"
                        accessibilityState={{ selected: kind === k }}
                        style={[
                          styles.tileWrap,
                          kind === k && { borderColor: c.accent },
                          off && { opacity: 0.4 },
                        ]}
                      >
                        <LinearGradient
                          colors={g.colors}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 1 }}
                          style={styles.tile}
                        >
                          <Text style={styles.tileGhost}>{g.emoji}</Text>
                          <Text style={{ fontSize: 26 }}>{g.emoji}</Text>
                          <Text variant="bodyStrong" style={{ color: '#fff' }}>
                            {g.title}
                          </Text>
                          <Text
                            variant="meta"
                            style={{ color: 'rgba(255,255,255,0.85)' }}
                            numberOfLines={2}
                          >
                            {g.blurb}
                          </Text>
                          <Text variant="meta" style={{ color: 'rgba(255,255,255,0.8)' }}>
                            👥{' '}
                            {g.minPlayers === g.maxPlayers
                              ? g.minPlayers
                              : `${g.minPlayers}–${g.maxPlayers}`}{' '}
                            · {g.length}
                          </Text>
                        </LinearGradient>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </ScrollView>
          {info ? (
            <View
              style={[styles.sheet, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
            >
              <Text variant="bodyStrong">
                {info.emoji} {info.title}
              </Text>
              {info.howTo.map((l) => (
                <Text key={l} variant="meta" tone="muted">
                  • {l}
                </Text>
              ))}
              {!dm ? (
                <>
                  <Text variant="meta" tone="muted">
                    {opponents.length
                      ? `Challenge ${opponents.length}`
                      : 'Open to anyone here, or pick who to challenge:'}
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 6 }}
                  >
                    {others.map((u) => {
                      const on = opponents.includes(u);
                      return (
                        <Pressable
                          key={u}
                          onPress={() =>
                            setOpponents((o) => (on ? o.filter((x) => x !== u) : [...o, u]))
                          }
                          style={[
                            styles.person,
                            {
                              borderColor: on ? c.accent : c.border,
                              backgroundColor: on ? alpha(c.accent, 0.12) : 'transparent',
                            },
                          ]}
                        >
                          <PersonAvatar userId={u} name={nameOf(u)} size={20} presence={false} />
                          <Text variant="meta">{nameOf(u).split(' ')[0]}</Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </>
              ) : null}
              {tooMany ? (
                <Text variant="meta" style={{ color: c.danger }}>
                  {info.title} is for up to {info.maxPlayers} players.
                </Text>
              ) : null}
              {error ? (
                <Text variant="meta" style={{ color: c.danger }}>
                  {error}
                </Text>
              ) : null}
              <Button
                title={
                  dm ? 'Send challenge' : opponents.length ? 'Send challenge' : 'Invite the chat'
                }
                icon="game-controller"
                busy={busy}
                disabled={tooMany}
                onPress={() => void start()}
              />
            </View>
          ) : null}
        </>
      ) : (
        <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }}>
          <Text variant="heading">🏆 Leaderboard</Text>
          {board?.standings.length ? (
            board.standings.slice(0, 10).map((s, i) => (
              <View key={s.userId} style={[styles.row, { backgroundColor: c.surfaceSunken }]}>
                <Text variant="label" style={{ width: 26, textAlign: 'center' }}>
                  {['🥇', '🥈', '🥉'][i] ?? i + 1}
                </Text>
                <PersonAvatar
                  userId={s.userId}
                  name={nameOf(s.userId)}
                  size={30}
                  presence={false}
                />
                <Text variant="label" style={{ flex: 1 }}>
                  {s.userId === selfId ? 'You' : nameOf(s.userId)}
                </Text>
                <Text variant="meta" tone="muted">
                  <Text variant="meta" style={{ color: c.success }}>
                    {s.wins}W
                  </Text>{' '}
                  · {s.draws}D · {s.losses}L
                </Text>
              </View>
            ))
          ) : (
            <Text variant="meta" tone="muted">
              {board ? 'No finished games yet. Start one!' : 'Loading…'}
            </Text>
          )}
          {live.length ? <Text variant="heading">Playing now</Text> : null}
          {live.map((m) => {
            const g = gameOf(m)!;
            const gi = GAME_CATALOG[g.kind];
            return (
              <Pressable
                key={m.messageId}
                onPress={() => {
                  router.back();
                }}
                style={[styles.row, { backgroundColor: c.surfaceSunken }]}
              >
                <LinearGradient colors={gi.colors} style={styles.mini}>
                  <Text>{gi.emoji}</Text>
                </LinearGradient>
                <View style={{ flex: 1 }}>
                  <Text variant="label">{gi.title}</Text>
                  <Text variant="meta" tone="muted">
                    {gameStatusLine(g, selfId, nameOf)}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tabs: {
    flexDirection: 'row',
    margin: space.md,
    marginBottom: 0,
    padding: 4,
    borderRadius: radius.md,
  },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.sm },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tileWrap: {
    width: '48%',
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: 'transparent',
    overflow: 'hidden',
  },
  tile: { padding: space.md, gap: 4, minHeight: 150, overflow: 'hidden' },
  tileGhost: { position: 'absolute', right: -6, top: -10, fontSize: 60, opacity: 0.22 },
  sheet: {
    position: 'absolute',
    left: space.sm,
    right: space.sm,
    bottom: space.sm,
    padding: space.md,
    gap: 6,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderRadius: radius.pill,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.sm,
    borderRadius: radius.md,
  },
  mini: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
