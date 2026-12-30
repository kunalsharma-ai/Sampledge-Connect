import {
  LOCKER_KINDS,
  lockerItem,
  type LockerItem,
  type LockerKind,
  type LockerView,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useStreaksApi } from '../../lib/streaks';
import { useDetailMaybe } from './Details';
import { useWorkspace } from '../../state/AppProvider';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';

const KIND_TITLE: Record<LockerKind, { title: string; hint: string }> = {
  frame: { title: 'Profile frames', hint: 'A ring around your profile photo' },
  flair: { title: 'Name flair', hint: 'A chip beside your name' },
  effect: { title: 'Celebration effects', hint: 'The colours of your milestone moments' },
};

/** A rewards-locker frame around anything round (a profile photo). docs/streaks.md */
export function FrameRing({
  id,
  size,
  children,
}: {
  id: string | null | undefined;
  size: number;
  children: ReactNode;
}) {
  const it = lockerItem(id);
  if (!it || it.kind !== 'frame') return <>{children}</>;
  const pad = Math.max(3, Math.round(size * 0.05));
  return (
    <LinearGradient
      testID="profile-frame"
      colors={[...it.colors, it.colors[0]!] as unknown as [string, string, ...string[]]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{
        width: size + pad * 2,
        height: size + pad * 2,
        borderRadius: (size + pad * 2) / 2,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {children}
    </LinearGradient>
  );
}

export function FlairChip({ id }: { id: string | null | undefined }) {
  const it = lockerItem(id);
  if (!it || it.kind !== 'flair') return null;
  return (
    <View
      testID="profile-flair"
      style={[
        styles.chip,
        { backgroundColor: `${it.colors[0]}26`, borderColor: `${it.colors[0]}66` },
      ]}
    >
      <Text variant="label">
        {it.emoji} {it.title}
      </Text>
    </View>
  );
}

function Preview({ it }: { it: LockerItem }) {
  const { theme } = useTheme();
  if (it.kind === 'frame')
    return (
      <FrameRing id={it.id} size={48}>
        <View
          style={{
            width: 48,
            height: 48,
            borderRadius: 24,
            backgroundColor: theme.colors.surface,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text variant="label">Me</Text>
        </View>
      </FrameRing>
    );
  if (it.kind === 'flair') return <FlairChip id={it.id} />;
  return (
    <View style={{ flexDirection: 'row', gap: 4, height: 54, alignItems: 'center' }}>
      {it.colors.slice(0, 5).map((c) => (
        <View
          key={c}
          style={{
            width: 10,
            height: 10,
            borderRadius: 2,
            backgroundColor: c,
            transform: [{ rotate: '15deg' }],
          }}
        />
      ))}
    </View>
  );
}

/** Rewards locker: frames, flair and celebration effects earned with levels and badges. */
export function LockerTab() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const api = useStreaksApi();
  const detail = useDetailMaybe();
  const [data, setData] = useState<LockerView | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(() => {
    api
      .locker()
      .then(setData)
      .catch(() => undefined);
  }, [api]);
  useEffect(() => {
    load();
    return engine.events.on('streaks', load);
  }, [engine, load]);
  const equip = async (it: LockerItem, on: boolean) => {
    setBusy(it.id);
    try {
      setData(
        await api.equip({
          [it.kind]: on ? it.id : it.kind === 'effect' ? 'effect-classic' : null,
        }),
      );
    } catch (e) {
      Alert.alert((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  if (!data) return <ActivityIndicator style={{ marginTop: 40 }} />;
  return (
    <View style={{ gap: space.lg }} testID="streaks-locker">
      <Text variant="meta" tone="muted">
        {data.unlockedCount} of {data.items.length} rewards unlocked. Unlock them with levels and
        badges, or unlock some with SampCoins. You keep them even if a streak ends.
      </Text>
      {LOCKER_KINDS.map((kind) => (
        <View key={kind} style={{ gap: space.sm }}>
          <View>
            <Text variant="heading">{KIND_TITLE[kind].title}</Text>
            <Text variant="meta" tone="muted">
              {KIND_TITLE[kind].hint}
            </Text>
          </View>
          <View style={styles.grid}>
            {data.items
              .filter((i) => i.kind === kind)
              .map((it) => {
                const on = data.equipped[kind] === it.id;
                return (
                  <View
                    key={it.id}
                    testID={`locker-${it.id}`}
                    style={[
                      styles.card,
                      {
                        backgroundColor: c.surfaceRaised,
                        borderColor: on ? c.accent : c.border,
                        opacity: it.unlocked ? 1 : 0.55,
                      },
                    ]}
                  >
                    <Preview it={it} />
                    {kind !== 'flair' || !it.unlocked ? (
                      <Text variant="label" style={{ textAlign: 'center' }}>
                        {it.unlocked ? '' : '🔒 '}
                        {kind === 'flair' ? '' : it.title}
                      </Text>
                    ) : null}
                    {it.unlocked ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy === it.id || (on && kind === 'effect')}
                        onPress={() => void equip(it, !on)}
                        style={[styles.btn, { backgroundColor: on ? c.surface : c.accent }]}
                      >
                        <Text variant="label" style={{ color: on ? c.text : c.onAccent }}>
                          {on ? (kind === 'effect' ? '✓ In use' : 'Take off') : 'Use'}
                        </Text>
                      </Pressable>
                    ) : it.cost ? (
                      <Pressable
                        accessibilityRole="button"
                        testID={`redeem-${it.id}`}
                        onPress={() =>
                          detail
                            ? detail.open({ kind: 'option', id: it.id })
                            : router.push({
                                pathname: '/streaks',
                                params: { tab: 'rewards' },
                              } as never)
                        }
                        style={[styles.btn, { backgroundColor: c.surface }]}
                      >
                        <Text variant="label" tone="accent">
                          Unlock · {it.cost} SC
                        </Text>
                      </Pressable>
                    ) : (
                      <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
                        {it.how}
                      </Text>
                    )}
                  </View>
                );
              })}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignSelf: 'center',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  card: {
    width: '48%',
    alignItems: 'center',
    gap: 6,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1.5,
  },
  btn: { borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 6 },
});
