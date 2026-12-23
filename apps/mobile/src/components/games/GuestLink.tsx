/** Guests in a game room on the phone: the host's link and the room's chat (docs/game-guests.md). */
import { Ionicons } from '@expo/vector-icons';
import {
  GUEST_LINK_HOURS,
  GUEST_MESSAGE_MAX,
  type GuestLinkInfo,
  type RoomView,
} from '@sampledge/contracts';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useGamesApi } from '../../lib/gamesHub';
import { useWorkspace } from '../../state/AppProvider';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Text } from '../Text';
import { ShareRow } from './ShareRow';

/** The host makes, shares, renews and switches off the room's guest link. */
export function GuestLinkPanel({ room }: { room: RoomView }) {
  const api = useGamesApi();
  const { theme } = useTheme();
  const c = theme.colors;
  const [link, setLink] = useState<GuestLinkInfo | null>(null);
  const [hours, setHours] = useState<number>(24);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const on = !!room.guestLink && room.guestLink.expiresAt > Date.now();
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await f();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const get = (renew: boolean) =>
    run(async () => setLink(await api.guestLink(room.roomId, { hours, renew })));
  // Back in the room: show the link it already has.
  useEffect(() => {
    if (!on || link) return;
    let live = true;
    api
      .guestLink(room.roomId, {})
      .then((l) => live && setLink(l))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [on, link, api, room.roomId]);
  return (
    <View
      style={[styles.card, { borderColor: c.accent, backgroundColor: alpha(c.accent, 0.08) }]}
      testID="guest-link-panel"
    >
      <Text variant="bodyStrong">🔗 Invite friends outside SampConnect</Text>
      <Text variant="meta" tone="muted">
        They open the link, type a name and play in their browser. No account needed.
      </Text>
      {on && link ? (
        <>
          <ShareRow url={link.url} text={link.text} title="Join my game" />
          <Text variant="meta" tone="muted">
            Opens this game only, until{' '}
            {new Date(link.expiresAt).toLocaleString([], {
              weekday: 'short',
              hour: 'numeric',
              minute: '2-digit',
            })}
          </Text>
          <View style={styles.row}>
            <Button
              title="New link"
              icon="refresh"
              kind="quiet"
              busy={busy}
              onPress={() => void get(true)}
            />
            <Button
              title="Switch off"
              icon="close"
              kind="quiet"
              busy={busy}
              onPress={() =>
                void run(async () => {
                  await api.revokeGuestLink(room.roomId);
                  setLink(null);
                })
              }
            />
          </View>
        </>
      ) : (
        <>
          <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Works for">
            {GUEST_LINK_HOURS.map((h) => (
              <Pressable
                key={h}
                accessibilityRole="radio"
                accessibilityState={{ checked: hours === h }}
                onPress={() => setHours(h)}
                style={[styles.chip, { borderColor: hours === h ? c.accent : c.border }]}
              >
                <Text variant="label">{h === 1 ? '1 hour' : `${h} hours`}</Text>
              </Pressable>
            ))}
          </View>
          <Button
            title="Create guest link"
            icon="link"
            busy={busy}
            onPress={() => void get(!!room.guestLink)}
          />
        </>
      )}
      {error ? <Text tone="danger">{error}</Text> : null}
    </View>
  );
}

/** Messages in a room with guests. Everyone in the room sees them; they go when the room does. */
export function GuestChat({ room, onRoom }: { room: RoomView; onRoom: (r: RoomView) => void }) {
  const api = useGamesApi();
  const { selfId } = useWorkspace();
  const { theme } = useTheme();
  const c = theme.colors;
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messages = room.guestChat ?? [];
  const send = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    setError(null);
    try {
      onRoom(await api.guestChat(room.roomId, t));
      setText('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View
      style={[styles.card, { borderColor: c.border, backgroundColor: c.surfaceRaised }]}
      testID="guest-chat"
    >
      <Text variant="bodyStrong">💬 Game chat</Text>
      {messages.length ? null : (
        <Text variant="meta" tone="muted">
          Say hello to the other players
        </Text>
      )}
      {messages.slice(-20).map((m) => {
        const mine = m.by === selfId;
        return (
          <View
            key={m.id}
            style={[
              styles.bubble,
              {
                alignSelf: mine ? 'flex-end' : 'flex-start',
                backgroundColor: mine ? c.accent : alpha(c.text, 0.08),
              },
            ]}
          >
            {mine ? null : (
              <Text variant="meta" tone="muted">
                {m.name}
              </Text>
            )}
            <Text style={{ color: mine ? c.onAccent : c.text }}>{m.text}</Text>
          </View>
        );
      })}
      <View style={[styles.row, { alignItems: 'center', flexWrap: 'nowrap' }]}>
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => void send()}
          maxLength={GUEST_MESSAGE_MAX}
          placeholder="Message the players"
          placeholderTextColor={c.textMuted}
          accessibilityLabel="Message the players"
          style={[styles.input, { color: c.text, borderColor: c.border }]}
        />
        <Pressable accessibilityLabel="Send" onPress={() => void send()} hitSlop={8}>
          <Ionicons name="send" size={22} color={text.trim() ? c.accent : c.textMuted} />
        </Pressable>
      </View>
      {error ? <Text tone="danger">{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 2, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  bubble: { maxWidth: '85%', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  input: { flex: 1, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
});
