import { Ionicons } from '@expo/vector-icons';
import {
  CALL_INVITE_MAX,
  CALL_REACTIONS,
  DTMF_KEYS,
  DTMF_LETTERS,
  type Call,
} from '@sampledge/contracts';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { PersonAvatar } from '../components/Avatar';
import { Text } from '../components/Text';
import { useDirectory } from '../state/hooks';
import { radius, space } from '../theme/themes';
import type { CallBurst } from './useCallMedia';

const WHITE = '#FFFFFF';
const MUTED = 'rgba(255,255,255,0.65)';

/** Phone keypad: each key goes to everyone in the call. */
export function KeypadPanel({ onKey }: { onKey: (k: string) => void }) {
  const [typed, setTyped] = useState('');
  return (
    <View style={styles.panel} accessibilityLabel="Keypad">
      <Text
        variant="heading"
        style={{ color: WHITE, textAlign: 'center', letterSpacing: 4, minHeight: 28 }}
        accessibilityLiveRegion="polite"
      >
        {typed}
      </Text>
      <View style={styles.keys}>
        {DTMF_KEYS.map((k) => (
          <Pressable
            key={k}
            onPress={() => {
              void Haptics.selectionAsync();
              onKey(k);
              setTyped((t) => (t + k).slice(-20));
            }}
            accessibilityRole="button"
            accessibilityLabel={`Key ${k}`}
            style={({ pressed }) => [
              styles.key,
              { backgroundColor: pressed ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.12)' },
            ]}
          >
            <Text style={{ color: WHITE, fontSize: 26, lineHeight: 30 }}>{k}</Text>
            <Text style={{ color: MUTED, fontSize: 9, letterSpacing: 2, height: 12 }}>
              {DTMF_LETTERS[k]}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Pick people to ring into the call. */
export function AddPeoplePanel({
  call,
  onRing,
  onClose,
}: {
  call: Call;
  onRing: (userIds: string[]) => Promise<boolean>;
  onClose: () => void;
}) {
  const people = useDirectory();
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const state = new Map(call.participants.map((p) => [p.userId, p.state]));
  const shown = people
    .filter((p) => !q || p.displayName.toLowerCase().includes(q.toLowerCase()))
    .slice(0, 60);
  return (
    <View style={[styles.panel, { maxHeight: 420 }]} accessibilityLabel="Add people">
      <View style={styles.row}>
        <Text variant="label" style={{ color: WHITE, flex: 1 }}>
          Add people to this call
        </Text>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
          <Ionicons name="close" size={22} color={WHITE} />
        </Pressable>
      </View>
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder="Search people"
        placeholderTextColor="rgba(255,255,255,0.45)"
        accessibilityLabel="Search people"
        style={styles.search}
      />
      <ScrollView style={{ maxHeight: 250 }}>
        {shown.map((p) => {
          const s = state.get(p.userId);
          const busyHere = s === 'joined' || s === 'ringing';
          const on = picked.includes(p.userId);
          return (
            <Pressable
              key={p.userId}
              disabled={busyHere}
              onPress={() =>
                setPicked((x) =>
                  on
                    ? x.filter((y) => y !== p.userId)
                    : x.length < CALL_INVITE_MAX
                      ? [...x, p.userId]
                      : x,
                )
              }
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on, disabled: busyHere }}
              accessibilityLabel={p.displayName}
              style={[
                styles.row,
                styles.person,
                { opacity: busyHere ? 0.5 : 1 },
                on && { backgroundColor: 'rgba(16,185,129,0.25)' },
              ]}
            >
              <PersonAvatar userId={p.userId} name={p.displayName} size={34} />
              <Text variant="bodyStrong" numberOfLines={1} style={{ color: WHITE, flex: 1 }}>
                {p.displayName}
              </Text>
              <Text variant="meta" style={{ color: MUTED }}>
                {s === 'joined' ? 'In the call' : s === 'ringing' ? 'Ringing…' : on ? '✓' : ''}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Pressable
        disabled={!picked.length || busy}
        onPress={async () => {
          setBusy(true);
          const ok = await onRing(picked);
          setBusy(false);
          if (ok) onClose();
        }}
        accessibilityRole="button"
        style={[styles.ring, { opacity: picked.length && !busy ? 1 : 0.5 }]}
      >
        <Ionicons name="call" size={18} color={WHITE} />
        <Text variant="label" style={{ color: WHITE }}>
          {picked.length
            ? `Ring ${picked.length} ${picked.length === 1 ? 'person' : 'people'}`
            : 'Pick people to ring'}
        </Text>
      </Pressable>
    </View>
  );
}

export function ReactionsPanel({ onPick }: { onPick: (e: string) => void }) {
  return (
    <View style={[styles.panel, styles.reactions]} accessibilityLabel="Reactions">
      {CALL_REACTIONS.map((e) => (
        <Pressable
          key={e}
          onPress={() => onPick(e)}
          accessibilityRole="button"
          accessibilityLabel={`React ${e}`}
          style={styles.reaction}
        >
          <Text style={{ fontSize: 30 }}>{e}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Reactions and keypad presses from the last few seconds. */
export function BurstsRow({
  bursts,
  nameOf,
}: {
  bursts: CallBurst[];
  nameOf: (id: string) => string;
}) {
  const reactions = bursts.filter((b) => b.kind === 'reaction');
  const keys = bursts.filter((b) => b.kind === 'dtmf');
  if (!bursts.length) return null;
  return (
    <View style={styles.bursts} pointerEvents="none" accessibilityLiveRegion="polite">
      {keys.length ? (
        <Text variant="meta" style={styles.keyLine}>
          {nameOf(keys.at(-1)!.userId)} pressed {keys.map((k) => k.value).join('')}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10 }}>
        {reactions.map((r) => (
          <View key={r.id} style={{ alignItems: 'center' }}>
            <Text style={{ fontSize: 40 }}>{r.value}</Text>
            <Text variant="meta" style={{ color: WHITE }}>
              {nameOf(r.userId)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    marginHorizontal: space.md,
    padding: space.md,
    gap: space.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: 'rgba(10,20,30,0.96)',
  },
  keys: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },
  key: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  person: { paddingVertical: 6, paddingHorizontal: 6, borderRadius: radius.md },
  search: {
    height: 40,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    color: WHITE,
    paddingHorizontal: 12,
  },
  ring: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#10B981',
    borderRadius: radius.pill,
    paddingVertical: 12,
  },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  reaction: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  bursts: { alignItems: 'center', gap: 6, paddingVertical: space.sm },
  keyLine: {
    color: WHITE,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 3,
    overflow: 'hidden',
  },
});
