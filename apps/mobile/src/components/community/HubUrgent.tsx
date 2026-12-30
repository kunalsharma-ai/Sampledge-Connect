import { Ionicons } from '@expo/vector-icons';
import type { HubPost } from '@sampledge/contracts';
import { usePathname } from 'expo-router';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFeatureShown } from '../../lib/features';
import { useApp } from '../../state/AppProvider';
import { useHubActions, useHubUrgent } from '../../state/useCommunityHub';
import { weights, radius, space } from '../../theme/themes';
import { Text } from '../Text';
import { openPost, tryTo } from './HubBits';

interface Shown {
  items: HubPost[];
  done: (p: HubPost) => Promise<void>;
}
const Urgent = createContext<Shown | null>(null);

/** Reads the company's urgent notices once for the whole app; every screen shows the first one. */
export function HubUrgentProvider({ children }: { children: ReactNode }) {
  const { workspace } = useApp();
  const [shown, setShown] = useState<Shown | null>(null);
  return (
    <Urgent.Provider value={shown}>
      {workspace ? <Reader onChange={setShown} /> : null}
      {children}
    </Urgent.Provider>
  );
}

function Reader({ onChange }: { onChange: (s: Shown | null) => void }) {
  const act = useHubActions();
  const on = useFeatureShown('community.hub');
  const { data, reload } = useHubUrgent(on);
  const [gone, setGone] = useState<string[]>([]);
  useEffect(() => {
    const items = (on && data?.items.filter((p) => !gone.includes(p.postId))) || [];
    const done = async (p: HubPost) => {
      const work = p.announcement?.mustAck
        ? act.engage(p.postId, { ack: true })
        : act.seen([p.postId]);
      if (!(await tryTo(work, 'Couldn’t confirm it'))) return;
      setGone((l) => [...l, p.postId]);
      void reload();
    };
    onChange(items.length ? { items, done } : null);
    return () => onChange(null);
  }, [act, on, data, gone, reload, onChange]);
  return null;
}

/**
 * An urgent notice at the top of every screen until it is read. One that asks to be confirmed has
 * no close button: only "I have read this" takes it away.
 */
export function HubUrgentBar() {
  const urgent = useContext(Urgent);
  const [busy, setBusy] = useState(false);
  const calling = usePathname().startsWith('/call/');
  const p = urgent?.items[0];
  if (!p || calling) return null;
  const mustAck = !!p.announcement?.mustAck;
  const done = async () => {
    setBusy(true);
    await urgent.done(p);
    setBusy(false);
  };
  return (
    <View
      style={styles.bar}
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
      testID="hub-urgent"
    >
      <Pressable
        onPress={() => openPost(p.postId)}
        accessibilityRole="button"
        accessibilityLabel={`Urgent notice: ${p.title || p.text}. Read it`}
        style={styles.words}
      >
        <Ionicons name="alert-circle" size={22} color="#fff" />
        <View style={{ flex: 1 }}>
          <Text
            variant="label"
            numberOfLines={1}
            style={{ color: '#fff', fontWeight: weights.semibold }}
          >
            {p.title || p.text || 'Urgent notice'}
          </Text>
          <Text variant="meta" numberOfLines={1} style={{ color: 'rgba(255,255,255,0.9)' }}>
            {p.author.name} · {p.channel.name}
            {urgent.items.length > 1 ? ` · 1 of ${urgent.items.length}` : ''}
          </Text>
        </View>
      </Pressable>
      {mustAck ? (
        <Pressable
          onPress={() => void done()}
          disabled={busy}
          accessibilityRole="button"
          style={[styles.ack, { opacity: busy ? 0.6 : 1 }]}
        >
          <Text variant="label" style={{ color: '#7F1D1D', fontWeight: weights.semibold }}>
            I have read this
          </Text>
        </Pressable>
      ) : (
        <Pressable
          onPress={() => void done()}
          disabled={busy}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Close"
          style={styles.close}
        >
          <Ionicons name="close" size={22} color="#fff" />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: '#B91C1C',
    paddingHorizontal: space.md,
    paddingVertical: 6,
  },
  words: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
  ack: {
    minHeight: 40,
    justifyContent: 'center',
    backgroundColor: '#fff',
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
  },
  close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
});
