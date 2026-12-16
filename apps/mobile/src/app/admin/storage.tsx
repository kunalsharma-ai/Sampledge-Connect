import {
  STORAGE_KINDS,
  STORAGE_KIND_INFO,
  STORAGE_RETENTION_MIN_DAYS,
  formatBytes,
  type AdminStorage,
  type StorageKind,
  type StorageMemberRow,
} from '@sampledge/contracts';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { PersonAvatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { Glass } from '../../components/Glass';
import { OwnerOnly } from '../../components/OwnerOnly';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const MB = 1024 * 1024;
const GB = 1024 * MB;
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** "1.5" GB/MB text → bytes; empty = null (no limit). */
function parseSize(text: string, unit: 'GB' | 'MB'): number | null | 'bad' {
  const t = text.trim();
  if (!t) return null;
  const n = Number(t.replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return 'bad';
  return Math.round(n * (unit === 'GB' ? GB : MB));
}
function toText(bytes: number | null): { text: string; unit: 'GB' | 'MB' } {
  if (bytes == null) return { text: '', unit: 'GB' };
  if (bytes >= GB) return { text: String(Math.round((bytes / GB) * 100) / 100), unit: 'GB' };
  return { text: String(Math.round((bytes / MB) * 10) / 10), unit: 'MB' };
}

/**
 * Storage for the workspace owner and super admins with storage.manage: the capacity SampConnect
 * gave this workspace, everyone's share, each person's own share and optional auto-delete.
 * Same rules as the web Administration → Storage tab (docs/storage-quotas.md).
 */
function AdminStorageScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [data, setData] = useState<AdminStorage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [share, setShare] = useState(toText(null));
  const [retention, setRetention] = useState({
    enabled: false,
    days: '365',
    kinds: [] as StorageKind[],
  });
  const [editing, setEditing] = useState<StorageMemberRow | null>(null);
  const [memberShare, setMemberShare] = useState(toText(null));

  const load = useCallback(async () => {
    try {
      const d = await engine.storageLoad<AdminStorage>('/v1/admin/storage');
      if (!d) return;
      setData(d);
      setShare(toText(d.memberDefaultBytes));
      setRetention({
        enabled: d.retention.enabled,
        days: String(d.retention.days),
        kinds: d.retention.kinds,
      });
      setError(null);
    } catch (e) {
      setError(msg(e));
    }
  }, [engine]);

  useEffect(() => {
    void load();
    return engine.events.on('storage', () => void load());
  }, [engine, load]);

  const savePolicy = async () => {
    const bytes = parseSize(share.text, share.unit);
    const days = Number(retention.days);
    if (bytes === 'bad') return Alert.alert('Storage', 'Type a size such as 2 or 500.');
    if (!Number.isInteger(days) || days < STORAGE_RETENTION_MIN_DAYS)
      return Alert.alert('Storage', `Keep files at least ${STORAGE_RETENTION_MIN_DAYS} days.`);
    const run = async () => {
      setBusy(true);
      try {
        await engine.storageAct('PUT', '/v1/admin/storage/policy', {
          memberDefaultBytes: bytes,
          retention: { enabled: retention.enabled, days, kinds: retention.kinds },
        });
        await load();
      } catch (e) {
        Alert.alert('Storage', msg(e));
      } finally {
        setBusy(false);
      }
    };
    if (retention.enabled && !data?.retention.enabled) {
      Alert.alert(
        'Turn on auto-delete?',
        `Files older than ${days} days will be deleted for everyone. Files under a legal hold are kept.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Turn on', style: 'destructive', onPress: () => void run() },
        ],
      );
    } else await run();
  };

  const splitEvenly = () =>
    Alert.alert('Share equally?', 'Every active member gets the same share of the capacity.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Share equally',
        onPress: async () => {
          try {
            await engine.storageAct('POST', '/v1/admin/storage/split-evenly');
            await load();
          } catch (e) {
            Alert.alert('Storage', msg(e));
          }
        },
      },
    ]);

  const saveMember = async (bytes: number | null) => {
    if (!editing) return;
    try {
      await engine.storageAct('PUT', `/v1/admin/storage/members/${editing.userId}`, { bytes });
      setEditing(null);
      await load();
    } catch (e) {
      Alert.alert('Storage', msg(e));
    }
  };

  if (!data) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Storage' }} />
        <View style={styles.center}>
          {error ? <Text tone="danger">{error}</Text> : <ActivityIndicator />}
        </View>
      </Screen>
    );
  }

  const cap = data.capacity;
  const pct = cap.capacityBytes ? Math.min(100, (cap.usedBytes / cap.capacityBytes) * 100) : 0;
  const unitToggle = (v: { text: string; unit: 'GB' | 'MB' }, set: (x: typeof v) => void) => (
    <Pressable
      onPress={() => set({ ...v, unit: v.unit === 'GB' ? 'MB' : 'GB' })}
      style={[styles.unit, { borderColor: c.border }]}
      accessibilityRole="button"
      accessibilityLabel={`Unit ${v.unit}, tap to change`}
    >
      <Text variant="bodyStrong">{v.unit}</Text>
    </Pressable>
  );

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Storage' }} />
      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        <Glass style={styles.card}>
          <Text variant="meta" tone="muted">
            WORKSPACE CAPACITY{cap.source === 'default' ? ' · SampConnect default' : ''}
          </Text>
          <Text variant="title">
            {formatBytes(cap.usedBytes)}
            <Text tone="muted">
              {' '}
              of {cap.capacityBytes == null ? 'no limit' : formatBytes(cap.capacityBytes)}
            </Text>
          </Text>
          {cap.capacityBytes != null && (
            <View style={[styles.bar, { backgroundColor: c.surfaceSunken }]}>
              <View
                style={{
                  width: `${pct}%`,
                  height: '100%',
                  borderRadius: radius.pill,
                  backgroundColor: pct >= 95 ? c.danger : pct >= 80 ? c.warning : c.accent,
                }}
              />
            </View>
          )}
          <Text tone="muted">
            {cap.files} files · {cap.members} members · {formatBytes(cap.allocatedBytes)} given out
            {data.unallocatedBytes != null
              ? ` · ${formatBytes(data.unallocatedBytes)} left to give`
              : ''}
          </Text>
          <Text variant="meta" tone="muted">
            SampConnect sets the capacity. Ask your SampConnect contact for more.
          </Text>
        </Glass>

        <Glass style={styles.card}>
          <Text variant="bodyStrong">Everyone’s share</Text>
          <Text tone="muted">
            What each member may store unless you give them their own share. Leave empty to let
            everyone use the shared capacity.
          </Text>
          <View style={styles.row}>
            <TextInput
              value={share.text}
              onChangeText={(text) => setShare({ ...share, text })}
              placeholder="No limit"
              placeholderTextColor={c.textMuted}
              keyboardType="decimal-pad"
              style={[styles.input, { borderColor: c.border, color: c.text }]}
              accessibilityLabel="Everyone's share"
            />
            {unitToggle(share, setShare)}
          </View>
          {cap.capacityBytes != null && (
            <Button kind="quiet" title="Share capacity equally" onPress={splitEvenly} />
          )}
        </Glass>

        <Glass style={styles.card}>
          <View style={styles.between}>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">Auto-delete old files</Text>
              <Text tone="muted">Off by default. Files under a legal hold are always kept.</Text>
            </View>
            <Switch
              value={retention.enabled}
              onValueChange={(enabled) => setRetention({ ...retention, enabled })}
              accessibilityLabel="Auto-delete old files"
            />
          </View>
          {retention.enabled && (
            <>
              <View style={styles.row}>
                <Text>Delete after</Text>
                <TextInput
                  value={retention.days}
                  onChangeText={(days) => setRetention({ ...retention, days })}
                  keyboardType="number-pad"
                  style={[styles.input, styles.days, { borderColor: c.border, color: c.text }]}
                  accessibilityLabel="Days"
                />
                <Text>days</Text>
              </View>
              <Text variant="meta" tone="muted">
                Which files (none picked = all)
              </Text>
              <View style={styles.chips}>
                {STORAGE_KINDS.map((k) => {
                  const on = retention.kinds.includes(k);
                  return (
                    <Pressable
                      key={k}
                      onPress={() =>
                        setRetention({
                          ...retention,
                          kinds: on
                            ? retention.kinds.filter((x) => x !== k)
                            : [...retention.kinds, k],
                        })
                      }
                      style={[
                        styles.chip,
                        {
                          borderColor: on ? c.accent : c.border,
                          backgroundColor: on ? alpha(c.accent, 0.14) : 'transparent',
                        },
                      ]}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                    >
                      <Text>{STORAGE_KIND_INFO[k].label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}
          {data.holdActive && (
            <Text variant="meta" tone="muted">
              A legal hold is active: held files are never auto-deleted.
            </Text>
          )}
        </Glass>

        <Button
          title={busy ? 'Saving…' : 'Save'}
          onPress={() => void savePolicy()}
          disabled={busy}
        />

        <Text variant="meta" tone="muted" style={{ marginTop: space.md }}>
          MEMBERS
        </Text>
        {data.members.map((m) => {
          const p = m.limitBytes ? Math.min(100, (m.usedBytes / m.limitBytes) * 100) : 0;
          return (
            <Pressable
              key={m.userId}
              onPress={() => {
                setEditing(m);
                setMemberShare(toText(m.allocationBytes));
              }}
              accessibilityRole="button"
              accessibilityLabel={`${m.displayName}, change share`}
            >
              <Glass style={styles.member}>
                <PersonAvatar userId={m.userId} name={m.displayName} uri={m.avatarUrl} size={36} />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {m.displayName}
                  </Text>
                  <Text variant="meta" tone="muted">
                    {formatBytes(m.usedBytes)} of{' '}
                    {m.limitBytes == null ? 'shared' : formatBytes(m.limitBytes)}
                    {m.allocationBytes != null ? ' · own share' : ''}
                  </Text>
                  {m.limitBytes != null && (
                    <View style={[styles.thin, { backgroundColor: c.surfaceSunken }]}>
                      <View
                        style={{
                          width: `${p}%`,
                          height: '100%',
                          backgroundColor:
                            m.level === 'full'
                              ? c.danger
                              : m.level === 'near'
                                ? c.warning
                                : c.accent,
                        }}
                      />
                    </View>
                  )}
                </View>
              </Glass>
            </Pressable>
          );
        })}
      </ScrollView>

      <Modal
        visible={!!editing}
        transparent
        animationType="fade"
        onRequestClose={() => setEditing(null)}
      >
        <View style={[styles.scrim, { backgroundColor: 'rgba(0,0,0,0.45)' }]}>
          <Glass style={[styles.card, styles.sheet]}>
            <Text variant="bodyStrong">{editing?.displayName}</Text>
            <Text tone="muted">
              Uses {formatBytes(editing?.usedBytes ?? 0)}. Give them their own share, or leave empty
              to use everyone’s share.
            </Text>
            <View style={styles.row}>
              <TextInput
                value={memberShare.text}
                onChangeText={(text) => setMemberShare({ ...memberShare, text })}
                placeholder="Everyone's share"
                placeholderTextColor={c.textMuted}
                keyboardType="decimal-pad"
                style={[styles.input, { borderColor: c.border, color: c.text }]}
                accessibilityLabel="Own share"
              />
              {unitToggle(memberShare, setMemberShare)}
            </View>
            <View style={styles.row}>
              <Button kind="quiet" title="Cancel" onPress={() => setEditing(null)} />
              <Button
                title="Save"
                onPress={() => {
                  const b = parseSize(memberShare.text, memberShare.unit);
                  if (b === 'bad') Alert.alert('Storage', 'Type a size such as 2 or 500.');
                  else void saveMember(b);
                }}
              />
            </View>
          </Glass>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  body: { padding: space.lg, gap: space.md, paddingBottom: space.xxxl },
  card: { padding: space.lg, gap: space.sm, borderRadius: radius.lg },
  bar: { height: 10, borderRadius: radius.pill, overflow: 'hidden' },
  thin: { height: 4, borderRadius: radius.pill, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  between: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  input: {
    flex: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    fontSize: 16,
  },
  days: { flex: 0, width: 80, textAlign: 'center' },
  unit: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  chip: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  member: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
  },
  scrim: { flex: 1, justifyContent: 'center', padding: space.lg },
  sheet: { gap: space.md },
});

function AdminStoragePage() {
  return (
    <OwnerOnly needs={['storage.manage']}>
      <AdminStorageScreen />
    </OwnerOnly>
  );
}

export default withSection('settings', AdminStoragePage);
