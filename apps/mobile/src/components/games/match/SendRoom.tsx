import { Ionicons } from '@expo/vector-icons';
import { sectionOfGame, type OnlinePlayers, type RoomView } from '@sampledge/contracts';
import { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useGamesApi } from '../../../lib/gamesHub';
import { useMatchFinder } from '../../../lib/matchFinder';
import { radius, space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { Button } from '../../Button';
import { Text } from '../../Text';
import { DOT, doing } from './Online';
import { PlayerFace } from './PlayerFace';

const EVERY_MS = 8_000;
const SHOW = 4;

/**
 * The room straight to a player (docs/multiplayer.md → Send the room): friends and who is online
 * now, each with one Send button. They press Join and are in the room.
 */
export function SendRoom({ room }: { room: RoomView }) {
  const api = useGamesApi();
  const f = useMatchFinder();
  const { theme } = useTheme();
  const c = theme.colors;
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [list, setList] = useState<OnlinePlayers | null>(null);
  const word = q.trim();
  const section = sectionOfGame(room.game);
  useEffect(() => {
    let live = true;
    const load = () =>
      void api.match
        .players(section, word, true)
        .then((l) => live && setList(l))
        .catch(() => undefined);
    // Typing: only the last word is asked for.
    const first = setTimeout(load, word ? 300 : 0);
    const id = setInterval(() => {
      if (AppState.currentState === 'active') load();
    }, EVERY_MS);
    return () => {
      live = false;
      clearTimeout(first);
      clearInterval(id);
    };
  }, [api, section, word]);
  if (!f || !list) return null;
  const sent = f.sent.filter((x) => x.roomId === room.roomId);
  // Who can be asked, and who was. Somebody looked for by name shows also while they can't be.
  const people = list.players.filter((p) => word || p.open || sent.some((x) => x.key === p.key));
  const show = all || word ? people : people.slice(0, SHOW);
  return (
    <View
      style={[styles.card, { backgroundColor: c.surface, borderColor: c.accent }]}
      testID="send-room"
    >
      <Text variant="heading">Send this room to a player</Text>
      <Text variant="meta" tone="muted">
        Press Send. They press Join and are in your room, without typing a code.
      </Text>
      <TextInput
        value={q}
        onChangeText={(t) => setQ(t.slice(0, 40))}
        placeholder="Name or Player ID"
        placeholderTextColor={c.textSubtle}
        accessibilityLabel="Find a player by name or Player ID"
        autoCorrect={false}
        style={[
          styles.search,
          { color: c.text, borderColor: c.border, backgroundColor: c.background },
        ]}
        testID="send-room-search"
      />
      {show.map((p) => {
        const mine = sent.find((x) => x.key === p.key);
        const waiting = mine?.status === 'open';
        const name = p.friend ?? p.name;
        return (
          <View
            key={p.key}
            style={[styles.row, { borderColor: c.border, backgroundColor: c.background }]}
            testID="send-room-player"
          >
            <View>
              <PlayerFace avatar={p.avatar} name={name} size={40} />
              <View
                style={[styles.state, { backgroundColor: DOT[p.state], borderColor: c.background }]}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong" numberOfLines={1}>
                {name}
              </Text>
              <Text variant="meta" tone="muted" numberOfLines={1} accessibilityLiveRegion="polite">
                {waiting
                  ? 'Waiting for them to join'
                  : mine?.status === 'declined'
                    ? 'Can’t play now'
                    : mine?.status === 'expired'
                      ? 'Didn’t answer'
                      : `${p.friend ? 'Friend · ' : ''}${doing(p)}`}
              </Text>
            </View>
            {waiting ? (
              <Text variant="label" tone="accent" testID="send-room-sent">
                ✓ Sent
              </Text>
            ) : !p.open ? (
              <Text variant="meta" tone="muted">
                {p.state === 'playing' ? 'In a game' : 'Not now'}
              </Text>
            ) : (
              <Pressable
                onPress={() => {
                  setBusy(p.key);
                  void f.sendRoom(room.roomId, p).finally(() => setBusy(null));
                }}
                disabled={busy === p.key || mine?.status === 'accepted'}
                accessibilityRole="button"
                accessibilityLabel={`Send the room to ${name}`}
                hitSlop={6}
                style={[
                  styles.send,
                  { backgroundColor: c.accent, opacity: busy === p.key ? 0.6 : 1 },
                ]}
                testID="send-room-send"
              >
                <Ionicons name="send" size={14} color={c.onAccent} />
                <Text variant="label" style={{ color: c.onAccent }}>
                  Send
                </Text>
              </Pressable>
            )}
          </View>
        );
      })}
      {!show.length ? (
        <Text tone="muted">
          {word
            ? 'No player with this name or Player ID.'
            : 'Nobody is online at this moment. Search a player, or share the code below.'}
        </Text>
      ) : null}
      {!word && people.length > SHOW ? (
        <Button
          title={all ? 'Show less' : `Show all ${people.length}`}
          kind="quiet"
          onPress={() => setAll((x) => !x)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 2, borderRadius: radius.lg, padding: space.lg, gap: 10 },
  search: { height: 46, borderWidth: 1, borderRadius: 999, paddingHorizontal: 16, fontSize: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  state: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 13,
    height: 13,
    borderRadius: 7,
    borderWidth: 2,
  },
  send: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 14,
    minHeight: 40,
  },
});
