import { Ionicons } from '@expo/vector-icons';
import {
  STORAGE_KIND_INFO,
  formatBytes,
  type ChatUsage,
  type ClearStorageResult,
  type MyStorage,
  type StorageExportLink,
  type StorageExportRequest,
  type StorageFile,
  type StorageFilePage,
  type StorageKind,
  type StorageSelection,
} from '@sampledge/contracts';
import { Image } from 'react-native';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Button } from '../components/Button';
import { Glass } from '../components/Glass';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { tapFile } from '../lib/fileDownloads';
import { useWorkspace } from '../state/AppProvider';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { withSection } from '../ui/section';

export const KIND_COLOR: Record<StorageKind, string> = {
  photos: '#22c55e',
  videos: '#8b5cf6',
  audio: '#f59e0b',
  voice: '#14b8a6',
  documents: '#3b82f6',
  recordings: '#ef4444',
  status: '#ec4899',
  posts: '#f97316',
  other: '#94a3b8',
};
const KIND_ICON: Record<StorageKind, keyof typeof Ionicons.glyphMap> = {
  photos: 'image-outline',
  videos: 'film-outline',
  audio: 'musical-notes-outline',
  voice: 'mic-outline',
  documents: 'document-text-outline',
  recordings: 'videocam-outline',
  status: 'radio-outline',
  posts: 'newspaper-outline',
  other: 'document-outline',
};
const BIG = 5 * 1024 * 1024;
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const pct = (used: number, limit: number | null) =>
  limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;

/**
 * Manage storage on the phone (docs/storage-quotas.md), like WhatsApp's: usage by type and by
 * chat, the biggest files, download files or a chat export (ZIP), then delete to free space.
 * Both accounts. Deleting a file you sent removes it for everyone in that chat.
 */
function ManageStorageScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [data, setData] = useState<MyStorage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<StorageKind | null>(null);
  const [chat, setChat] = useState<ChatUsage | null>(null);
  const [bigOnly, setBigOnly] = useState(false);
  const [page, setPage] = useState<StorageFilePage | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await engine.storageLoad<MyStorage>('/v1/storage/me');
      if (d) setData(d);
      setError(null);
    } catch (e) {
      setError(msg(e));
    }
  }, [engine]);
  const loadFiles = useCallback(async () => {
    const q = new URLSearchParams({ sort: 'largest', limit: '60' });
    if (kind) q.set('kind', kind);
    if (chat) q.set('conversationId', chat.conversationId);
    if (bigOnly) q.set('minBytes', String(BIG));
    try {
      const p = await engine.storageLoad<StorageFilePage>(`/v1/storage/me/files?${q}`);
      if (p) setPage(p);
    } catch (e) {
      setError(msg(e));
    }
  }, [engine, kind, chat, bigOnly]);
  useEffect(() => void load(), [load]);
  useEffect(() => void loadFiles(), [loadFiles]);
  useEffect(
    () =>
      engine.events.on('storage', () => {
        void load();
        void loadFiles();
      }),
    [engine, load, loadFiles],
  );
  useEffect(
    () => engine.events.on('tenant', (e) => (e.area === 'storage' ? void load() : undefined)),
    [engine, load],
  );

  const filter: StorageSelection | null =
    kind || chat || bigOnly
      ? {
          ...(kind ? { kinds: [kind] } : {}),
          ...(chat ? { conversationId: chat.conversationId } : {}),
          ...(bigOnly ? { minBytes: BIG } : {}),
        }
      : null;

  const download = async (body: StorageExportRequest) => {
    setBusy(true);
    try {
      const link = await engine.storageAct<StorageExportLink>('POST', '/v1/storage/me/export', {
        ...body,
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      const url = engine.absoluteUrl(link.url);
      await tapFile(
        {
          attachmentId: `export-${Date.now()}`,
          fileName: link.fileName,
          mimeType: 'application/zip',
          sizeBytes: link.bytes,
        },
        async () => url,
        (u) => globalThis.open?.(u, '_blank'),
      );
    } catch (e) {
      Alert.alert('Couldn’t start the download', msg(e));
    } finally {
      setBusy(false);
    }
  };

  const askDelete = async (selection: StorageSelection, label: string) => {
    setBusy(true);
    let preview: ClearStorageResult;
    try {
      preview = await engine.storageAct<ClearStorageResult>('POST', '/v1/storage/me/clear', {
        selection,
        dryRun: true,
      });
    } catch (e) {
      setBusy(false);
      return Alert.alert('Couldn’t check those files', msg(e));
    }
    setBusy(false);
    if (!preview.files)
      return Alert.alert(
        'Nothing to delete',
        preview.held ? 'These files are kept by your organization’s legal hold.' : undefined,
      );
    Alert.alert(
      `Delete ${preview.files} file${preview.files === 1 ? '' : 's'}?`,
      `This frees ${formatBytes(preview.bytes)} from ${label}. Files you sent are removed for everyone in those chats and can’t be brought back.${
        preview.held ? `\n\n${preview.held} file(s) are kept by a legal hold.` : ''
      }`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Download first', onPress: () => void download({ selection }) },
        {
          text: `Delete ${formatBytes(preview.bytes)}`,
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              const r = await engine.storageAct<ClearStorageResult>(
                'POST',
                '/v1/storage/me/clear',
                {
                  selection,
                  dryRun: false,
                },
              );
              setSelected(new Set());
              Alert.alert(`Freed ${formatBytes(r.bytes)}`, `${r.files} files deleted.`);
            } catch (e) {
              Alert.alert('Couldn’t delete', msg(e));
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  if (!data)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Manage storage' }} />
        <View style={styles.center}>
          {error ? <Text tone="muted">{error}</Text> : <ActivityIndicator />}
        </View>
      </Screen>
    );

  const me = data.me;
  const total = data.byKind.reduce((n, k) => n + k.bytes, 0) || 1;
  const sel = [...selected];

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Manage storage' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 140 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await Promise.all([load(), loadFiles()]);
              setRefreshing(false);
            }}
          />
        }
      >
        {data.blockedBy ? (
          <View
            style={[
              styles.banner,
              { backgroundColor: alpha(c.danger, 0.12), borderColor: c.danger },
            ]}
          >
            <Ionicons name="warning-outline" size={20} color={c.danger} />
            <View style={{ flex: 1 }}>
              <Text variant="label">
                {data.blockedBy === 'me'
                  ? 'Your storage is full'
                  : 'Your workspace’s storage is full'}
              </Text>
              <Text variant="meta" tone="muted">
                New files can’t be sent until you free space. Download what you want to keep, then
                delete it below.
              </Text>
            </View>
          </View>
        ) : me.level === 'near' ? (
          <View
            style={[
              styles.banner,
              { backgroundColor: alpha(c.warning, 0.12), borderColor: c.warning },
            ]}
          >
            <Ionicons name="alert-circle-outline" size={20} color={c.warning} />
            <Text variant="meta" style={{ flex: 1 }}>
              You’ve used {pct(me.usedBytes, me.limitBytes)}% of your storage.
            </Text>
          </View>
        ) : null}

        <Glass style={{ padding: space.lg, gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <View style={[styles.tile, { backgroundColor: '#10b981' }]}>
              <Ionicons name="server-outline" size={22} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="title">{formatBytes(me.usedBytes)}</Text>
              <Text variant="meta" tone="muted">
                {me.limitBytes === null
                  ? `used · ${me.files} files · no personal limit`
                  : `of ${formatBytes(me.limitBytes)} used · ${me.files} files`}
              </Text>
            </View>
            {me.limitBytes !== null ? (
              <Text variant="label">
                {formatBytes(Math.max(0, me.limitBytes - me.usedBytes))} free
              </Text>
            ) : null}
          </View>
          <View style={[styles.bar, { backgroundColor: c.surfaceSunken }]}>
            {data.byKind.map((k) => (
              <View
                key={k.kind}
                style={{
                  width: `${me.limitBytes ? (k.bytes / me.limitBytes) * 100 : (k.bytes / total) * 100}%`,
                  backgroundColor: KIND_COLOR[k.kind],
                }}
              />
            ))}
          </View>
          <View style={styles.chips}>
            {data.byKind.map((k) => {
              const on = kind === k.kind;
              return (
                <Pressable
                  key={k.kind}
                  onPress={() => setKind(on ? null : k.kind)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={[
                    styles.chip,
                    {
                      borderColor: on ? c.accent : c.border,
                      backgroundColor: on ? alpha(c.accent, 0.12) : 'transparent',
                    },
                  ]}
                >
                  <View style={[styles.dot, { backgroundColor: KIND_COLOR[k.kind] }]} />
                  <Text variant="meta">
                    {STORAGE_KIND_INFO[k.kind].label} {formatBytes(k.bytes)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {data.workspace ? (
            <View
              style={{
                gap: 6,
                paddingTop: space.sm,
                borderTopWidth: StyleSheet.hairlineWidth,
                borderColor: c.border,
              }}
            >
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Text variant="meta" numberOfLines={1} style={{ flex: 1 }}>
                  {data.workspace.name} workspace
                </Text>
                <Text variant="meta" tone="muted">
                  {formatBytes(data.workspace.usedBytes)} of{' '}
                  {data.workspace.capacityBytes === null
                    ? 'unlimited'
                    : formatBytes(data.workspace.capacityBytes)}
                </Text>
              </View>
              <View style={[styles.thin, { backgroundColor: c.surfaceSunken }]}>
                <View
                  style={{
                    width: `${pct(data.workspace.usedBytes, data.workspace.capacityBytes)}%`,
                    backgroundColor: data.workspace.level === 'full' ? c.danger : c.accent,
                    borderRadius: 4,
                  }}
                />
              </View>
            </View>
          ) : null}
        </Glass>

        <Pressable
          onPress={() => setBigOnly((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ selected: bigOnly }}
        >
          <Glass style={[styles.row, bigOnly && { borderColor: c.accent, borderWidth: 1 }]}>
            <View style={[styles.tile, { backgroundColor: '#8b5cf6' }]}>
              <Ionicons name="film-outline" size={20} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="label">Larger than 5 MB</Text>
              <Text variant="meta" tone="muted">
                Review your biggest files first
              </Text>
            </View>
            <Ionicons
              name={bigOnly ? 'checkmark-circle' : 'chevron-forward'}
              size={20}
              color={c.textMuted}
            />
          </Glass>
        </Pressable>

        <Text variant="overline" tone="muted">
          Chats
        </Text>
        <Glass style={{ paddingVertical: 4 }}>
          {data.byChat.length ? (
            data.byChat.slice(0, 20).map((ch) => {
              const on = chat?.conversationId === ch.conversationId;
              return (
                <Pressable
                  key={ch.conversationId}
                  onPress={() => setChat(on ? null : ch)}
                  style={[styles.chatRow, on && { backgroundColor: alpha(c.accent, 0.1) }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  <Ionicons
                    name={
                      ch.kind === 'status'
                        ? 'radio-outline'
                        : ch.kind === 'posts'
                          ? 'newspaper-outline'
                          : 'chatbubble-outline'
                    }
                    size={18}
                    color={c.textMuted}
                  />
                  <View style={{ flex: 1 }}>
                    <Text variant="label" numberOfLines={1}>
                      {ch.title}
                    </Text>
                    <Text variant="meta" tone="muted">
                      {ch.files} files
                    </Text>
                  </View>
                  <Text variant="label">{formatBytes(ch.bytes)}</Text>
                </Pressable>
              );
            })
          ) : (
            <Text tone="muted" style={{ padding: space.md }}>
              No chats use your storage yet.
            </Text>
          )}
        </Glass>

        {chat && !chat.conversationId.includes(':') ? (
          <View style={styles.actions}>
            <Button
              title="Export chat (ZIP)"
              icon="download-outline"
              kind="quiet"
              busy={busy}
              onPress={() => void download({ chatId: chat.conversationId, includeMedia: true })}
            />
            <Button
              title="Clear my media"
              icon="trash-outline"
              kind="danger"
              disabled={busy}
              onPress={() =>
                void askDelete(
                  { conversationId: chat.conversationId },
                  `your files in ${chat.title}`,
                )
              }
            />
          </View>
        ) : filter ? (
          <View style={styles.actions}>
            <Button
              title="Download these"
              icon="download-outline"
              kind="quiet"
              busy={busy}
              onPress={() => void download({ selection: filter })}
            />
            <Button
              title="Delete these"
              icon="trash-outline"
              kind="danger"
              disabled={busy}
              onPress={() => void askDelete(filter, 'these files')}
            />
          </View>
        ) : null}

        <Text variant="overline" tone="muted">
          {chat
            ? chat.title
            : kind
              ? STORAGE_KIND_INFO[kind].label
              : bigOnly
                ? 'Large files'
                : 'Largest files'}
          {page ? ` · ${page.total} · ${formatBytes(page.totalBytes)}` : ''}
        </Text>
        <View style={styles.grid}>
          {page?.items.map((f) => (
            <FileCell
              key={f.attachmentId}
              f={f}
              checked={selected.has(f.attachmentId)}
              onPress={() =>
                setSelected((s) => {
                  const n = new Set(s);
                  if (n.has(f.attachmentId)) n.delete(f.attachmentId);
                  else n.add(f.attachmentId);
                  return n;
                })
              }
            />
          ))}
        </View>
      </ScrollView>
      {sel.length ? (
        <View style={[styles.footer, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Text variant="label" style={{ flex: 1 }}>
            {sel.length} selected
          </Text>
          <Button
            title="Download"
            icon="download-outline"
            kind="quiet"
            busy={busy}
            onPress={() => void download({ selection: { attachmentIds: sel } })}
          />
          <Button
            title="Delete"
            icon="trash-outline"
            kind="danger"
            disabled={busy}
            onPress={() => void askDelete({ attachmentIds: sel }, `${sel.length} selected files`)}
          />
        </View>
      ) : null}
    </Screen>
  );
}

function FileCell({
  f,
  checked,
  onPress,
}: {
  f: StorageFile;
  checked: boolean;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={`${f.fileName}, ${formatBytes(f.sizeBytes)}`}
      style={[
        styles.cell,
        { borderColor: checked ? c.accent : c.border, backgroundColor: c.surface },
      ]}
    >
      <View style={[styles.thumb, { backgroundColor: alpha(KIND_COLOR[f.kind], 0.15) }]}>
        {f.thumbUrl ? (
          <Image source={{ uri: f.thumbUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <Ionicons name={KIND_ICON[f.kind]} size={28} color={KIND_COLOR[f.kind]} />
        )}
        <View style={[styles.check, { backgroundColor: checked ? c.accent : 'rgba(0,0,0,0.35)' }]}>
          {checked ? <Ionicons name="checkmark" size={14} color={c.onAccent} /> : null}
        </View>
        {f.held ? (
          <View style={styles.held}>
            <Ionicons name="lock-closed" size={10} color="#fff" />
          </View>
        ) : null}
        <View style={styles.size}>
          <Text variant="meta" style={{ color: '#fff', fontSize: 11 }}>
            {formatBytes(f.sizeBytes)}
          </Text>
        </View>
      </View>
      <Text variant="meta" numberOfLines={1} style={{ paddingHorizontal: 6, paddingVertical: 4 }}>
        {f.fileName}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  banner: {
    flexDirection: 'row',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  tile: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  bar: { height: 12, borderRadius: 6, overflow: 'hidden', flexDirection: 'row' },
  thin: { height: 8, borderRadius: 4, overflow: 'hidden', flexDirection: 'row' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  chatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
    paddingVertical: 10,
  },
  actions: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: { width: '31.5%', borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
  thumb: { aspectRatio: 1, alignItems: 'center', justifyContent: 'center' },
  check: {
    position: 'absolute',
    top: 6,
    left: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  held: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 8,
    padding: 3,
  },
  size: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  footer: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    bottom: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
});

export default withSection('settings', ManageStorageScreen);
