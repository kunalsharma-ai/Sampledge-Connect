import { Ionicons } from '@expo/vector-icons';
import {
  VAULT_BACKUP_DAYS,
  VAULT_COLORS,
  vaultExpiryState,
  vaultPath,
  type FileKind,
  type MyStorage,
  type VaultBackup,
  type VaultBackupLinks,
  type VaultDeleteResult,
  type VaultFile,
  type VaultFileDetails,
  type VaultFilePage,
  type VaultFolder,
  type VaultOverview,
  type VaultView,
} from '@sampledge/contracts';
import * as DocumentPicker from 'expo-document-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Button } from '../components/Button';
import { formatBytes, iconFor } from '../components/Attachments';
import { Chips } from '../components/Chips';
import { DeleteConfirm } from '../components/DeleteConfirm';
import { relativeTime } from '../components/ConversationRow';
import { Glass } from '../components/Glass';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { openInAccount } from '../lib/accountSwitch';
import { tapFile } from '../lib/fileDownloads';
import { FILE_FILTERS } from '../lib/files';
import { useApp, useWorkspace } from '../state/AppProvider';
import { conversationTitle, useConversations, usePeople } from '../state/hooks';
import { useOtherAccount } from '../state/useOtherAccount';
import { useVault } from '../state/useVault';
import { alpha, fonts, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { useSectionLook, withSection } from '../ui/section';

type Icon = keyof typeof Ionicons.glyphMap;
const VIEWS: { key: VaultView; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'received', label: 'Received' },
  { key: 'mine', label: 'My uploads' },
  { key: 'sent', label: 'Sent' },
  { key: 'favourites', label: 'Starred' },
  { key: 'recent', label: 'Opened' },
  { key: 'trash', label: 'Trash' },
];
const EMPTY: Record<VaultView, string> = {
  all: 'Upload a file, or receive one in a chat, and it shows up here.',
  received: 'Files people send you in chats are listed here by themselves.',
  mine: 'Tap Upload to keep a file here.',
  sent: 'Files you send in chats are listed here.',
  favourites: 'Star a file to find it here.',
  recent: 'Files you open here are listed again.',
  trash: 'Trash is empty.',
};
const EVERY: Record<(typeof VAULT_BACKUP_DAYS)[number], string> = {
  0: 'Never',
  7: 'Weekly',
  30: 'Monthly',
  90: 'Every 3 months',
};
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const day = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
const from = (f: VaultFile) =>
  f.source === 'vault'
    ? 'Uploaded by you'
    : f.source === 'sent'
      ? `Sent in ${f.chatTitle ?? 'a chat'}`
      : f.chatTitle && f.chatTitle !== f.senderName
        ? `${f.senderName} · ${f.chatTitle}`
        : `From ${f.senderName}`;

type Sheet =
  | { kind: 'file'; file: VaultFile }
  | { kind: 'move'; files: VaultFile[]; copy: boolean }
  | { kind: 'share'; file: VaultFile }
  | { kind: 'folder'; folder: VaultFolder | null }
  | { kind: 'backup' }
  | null;

/**
 * Vault on the phone (docs/vault.md): your documents and every file sent or received in your
 * chats, with folders, stars, search, Trash, storage and backup. The last lists open offline;
 * changes need a connection. Each account has its own Vault.
 */
function VaultScreen() {
  const params = useLocalSearchParams<{ file?: string; backup?: string }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const look = useSectionLook('vault');
  const { engine } = useWorkspace();
  const { engineState, sessions, space: account } = useApp();
  const { other } = useOtherAccount(sessions, account);
  const online = !!engineState?.networkUp && !engine.serverActionBlocker();
  const [view, setView] = useState<VaultView>('all');
  const [kind, setKind] = useState<FileKind | 'all'>('all');
  const [folderId, setFolderId] = useState<string | null>(null);
  const [raw, setRaw] = useState('');
  const [q, setQ] = useState('');
  const [pages, setPages] = useState(1);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<{ text: string; bad?: boolean } | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [erase, setErase] = useState<{ ids?: string[]; check: VaultDeleteResult } | null>(null);
  const [busy, setBusy] = useState(false);
  const [storage, setStorage] = useState<MyStorage | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setQ(raw.trim()), 250);
    return () => clearTimeout(t);
  }, [raw]);
  useEffect(() => setPages(1), [view, kind, folderId, q]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4500);
    return () => clearTimeout(t);
  }, [notice]);

  const overview = useVault<VaultOverview>('/v1/vault');
  const path = useMemo(() => {
    const p = new URLSearchParams({ view, limit: String(Math.min(100, pages * 40)) });
    if (kind !== 'all') p.set('kind', kind);
    if (folderId) p.set('folder', folderId);
    if (q) p.set('q', q);
    return `/v1/vault/files?${p}`;
  }, [view, kind, folderId, q, pages]);
  const list = useVault<VaultFilePage>(path);
  // Beyond the first hundred, older pages are added underneath.
  const [older, setOlder] = useState<{ path: string; items: VaultFile[]; next: number | null }>();
  const o = overview.data;
  const folders = useMemo(() => o?.folders ?? [], [o]);
  const folder = folders.find((f) => f.folderId === folderId) ?? null;
  const files = useMemo(() => {
    const first = list.data?.items ?? [];
    if (older?.path !== path) return first;
    const seen = new Set(first.map((f) => f.attachmentId));
    return [...first, ...older.items.filter((f) => !seen.has(f.attachmentId))];
  }, [list.data, older, path]);
  const more = older?.path === path ? older.next : (list.data?.next ?? null);

  const loadStorage = useCallback(() => {
    engine
      .storageLoad<MyStorage>('/v1/storage/me')
      .then((s) => s && setStorage(s))
      .catch(() => undefined);
  }, [engine]);
  useEffect(() => {
    loadStorage();
    return engine.events.on('storage', loadStorage);
  }, [engine, loadStorage]);

  // Opened from a notification: that file, or the backup page.
  useEffect(() => {
    if (params.backup) setSheet({ kind: 'backup' });
    if (params.file)
      engine
        .vault<VaultFileDetails>('GET', `/v1/vault/files/${encodeURIComponent(params.file)}`)
        .then((file) => setSheet({ kind: 'file', file }))
        .catch((e) => setNotice({ text: msg(e), bad: true }));
  }, [engine, params.file, params.backup]);

  const act = async (run: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await run();
      setSelected(new Set());
      if (done) setNotice({ text: done });
      return true;
    } catch (e) {
      setNotice({ text: msg(e), bad: true });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const post = (p: string, body?: unknown) => engine.vault('POST', `/v1/vault${p}`, body);
  const n = (k: number) => `${k} file${k === 1 ? '' : 's'}`;

  const upload = async () => {
    const r = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
    if (r.canceled) return;
    let done = 0;
    for (const a of r.assets) {
      setUploading(`Uploading ${done + 1} of ${r.assets.length}: ${a.name}`);
      try {
        await engine.vaultUpload(
          {
            fileName: a.name,
            mimeType: a.mimeType ?? 'application/octet-stream',
            sizeBytes: a.size ?? 0,
            folderId,
          },
          a.uri,
        );
        done++;
      } catch (e) {
        setNotice({ text: `${a.name}: ${msg(e)}`, bad: true });
        break;
      }
    }
    setUploading(null);
    if (done === r.assets.length) setNotice({ text: `${n(done)} added to your Vault` });
  };
  const download = (f: VaultFile) =>
    tapFile(
      f,
      (id) => engine.attachmentUrl(id),
      (url) => globalThis.open?.(url, '_blank'),
    ).catch((e) => setNotice({ text: msg(e), bad: true }));
  const askErase = (ids?: string[]) =>
    engine
      .vault<VaultDeleteResult>('POST', '/v1/vault/files/delete', {
        ...(ids ? { attachmentIds: ids } : {}),
        dryRun: true,
      })
      .then((check) => setErase({ ids, check }))
      .catch((e) => setNotice({ text: msg(e), bad: true }));
  const chosen = files.filter((f) => selected.has(f.attachmentId));
  const ids = (l: VaultFile[]) => l.map((f) => f.attachmentId);
  const toggle = (id: string) =>
    setSelected((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const limit = storage?.me.limitBytes ?? storage?.workspace?.capacityBytes ?? null;
  const used =
    storage && storage.me.limitBytes === null && storage.workspace
      ? storage.workspace.usedBytes
      : (storage?.me.usedBytes ?? 0);
  const percent = limit ? Math.min(100, (used / limit) * 100) : 0;
  const full = !!storage?.blockedBy || percent >= 100;
  const plain = !q && kind === 'all';
  const shownFolders =
    view === 'trash'
      ? (o?.trashedFolders ?? [])
      : view === 'all' && plain
        ? folders
            .filter((f) => f.parentId === folderId)
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
        : [];

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.sm }}>
      {other ? (
        <Chips
          label="Whose Vault"
          options={[
            { key: 'work', label: 'Work Vault' },
            { key: 'network', label: 'Personal Vault' },
          ]}
          selected={[account === 'network' ? 'network' : 'work']}
          onToggle={(k) => k !== account && void openInAccount(sessions, k, '/vault')}
        />
      ) : null}
      {folder ? (
        <View style={styles.crumb}>
          <Pressable
            onPress={() => setFolderId(folder.parentId)}
            accessibilityRole="button"
            accessibilityLabel="Back to the folder above"
            hitSlop={8}
          >
            <Ionicons name="arrow-back" size={22} color={look.ink} />
          </Pressable>
          <Text variant="heading" style={{ flex: 1 }} numberOfLines={1}>
            {vaultPath(folder.folderId, folders).join(' / ')}
          </Text>
          {online ? (
            <Pressable
              onPress={() => setSheet({ kind: 'folder', folder })}
              accessibilityRole="button"
              accessibilityLabel={`Edit folder ${folder.name}`}
              hitSlop={8}
            >
              <Ionicons name="create-outline" size={21} color={look.ink} />
            </Pressable>
          ) : null}
        </View>
      ) : (
        <Pressable
          onPress={() => setSheet({ kind: 'backup' })}
          accessibilityRole="button"
          accessibilityLabel="Storage and backup"
        >
          <LinearGradient
            colors={[look.stops[0], look.stops[1]]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.hero}
          >
            <View style={styles.between}>
              <Text variant="heading" style={styles.white}>
                {o ? `${n(o.counts.all)} kept safe` : 'Your Vault'}
              </Text>
              <Ionicons name="chevron-forward" size={18} color="#fff" />
            </View>
            {storage ? (
              <>
                {limit ? (
                  <View style={styles.track}>
                    <View
                      style={{
                        width: `${Math.max(1, percent)}%`,
                        height: 8,
                        borderRadius: 4,
                        backgroundColor: look.stops[2],
                      }}
                    />
                  </View>
                ) : null}
                <Text variant="meta" style={styles.white}>
                  {formatBytes(used)} used
                  {limit ? ` · ${formatBytes(Math.max(0, limit - used))} free` : ''} · Storage and
                  backup
                </Text>
              </>
            ) : null}
          </LinearGradient>
        </Pressable>
      )}
      {full || percent >= 80 ? (
        <Note tone={full ? c.danger : c.warning} icon="warning-outline">
          {full
            ? 'Storage is full, so new files can’t be added. Nothing you have is deleted. Back up, then choose what to remove.'
            : `Storage is ${Math.floor(percent)}% full. Back up and clear what you don’t need. Nothing is deleted for you.`}
        </Note>
      ) : null}
      {o?.backup.due && !folder ? (
        <Note tone={look.ink} icon="cloud-download-outline">
          {o.backup.lastAt ? 'Time to back up your Vault again.' : 'You have no backup yet.'} Tap
          the card above.
        </Note>
      ) : null}
      {!online ? (
        <Note tone={c.warning} icon="cloud-offline-outline">
          You’re offline. This is your Vault as last seen on this phone.
        </Note>
      ) : null}
      {uploading ? (
        <Note tone={look.ink} icon="cloud-upload-outline">
          {uploading}
        </Note>
      ) : null}
      {notice ? (
        <Note
          tone={notice.bad ? c.danger : look.ink}
          icon={notice.bad ? 'alert-circle-outline' : 'checkmark-circle-outline'}
        >
          {notice.text}
        </Note>
      ) : null}
      {view === 'trash' && online && (files.length || shownFolders.length) ? (
        <Button
          title="Empty Trash"
          icon="trash-outline"
          kind="danger"
          onPress={() => void askErase()}
        />
      ) : null}
      {view === 'all' && plain && !folder && o?.expiring.length ? (
        <Section title="Ending soon">
          {o.expiring.map((f) => (
            <Row key={f.attachmentId} f={f} onPress={() => setSheet({ kind: 'file', file: f })} />
          ))}
        </Section>
      ) : null}
      {shownFolders.length ? (
        <View style={styles.folders}>
          {shownFolders.map((f) => (
            <Pressable
              key={f.folderId}
              testID="vault-folder"
              onPress={() =>
                view === 'trash'
                  ? void act(() => post(`/folders/${f.folderId}/restore`), `“${f.name}” restored`)
                  : setFolderId(f.folderId)
              }
              accessibilityRole="button"
              accessibilityLabel={
                view === 'trash' ? `Restore folder ${f.name}` : `Open folder ${f.name}`
              }
              style={[styles.folder, { backgroundColor: c.surface, borderColor: c.border }]}
            >
              <Ionicons name="folder" size={24} color={f.color} />
              <View style={{ flex: 1 }}>
                <Text variant="label" numberOfLines={1}>
                  {f.name}
                </Text>
                <Text variant="meta" tone="muted">
                  {view === 'trash' ? 'Tap to restore' : n(f.files)}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Vault' }} />
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.md }}>
        <View style={[styles.box, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}>
          <Ionicons name="search" size={18} color={c.textSubtle} />
          <TextInput
            value={raw}
            onChangeText={setRaw}
            placeholder={folder ? `Search in ${folder.name}` : 'Search your Vault'}
            placeholderTextColor={c.textSubtle}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Search your Vault"
            style={[styles.input, { color: c.text }]}
          />
          {raw ? (
            <Pressable
              onPress={() => setRaw('')}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              hitSlop={8}
            >
              <Ionicons name="close-circle" size={18} color={c.textSubtle} />
            </Pressable>
          ) : null}
        </View>
      </View>
      <Strip
        label="Show"
        options={VIEWS}
        value={view}
        ink={look.ink}
        inkFg={look.inkFg}
        onPick={(v) => {
          setView(v);
          setFolderId(null);
          setSelected(new Set());
        }}
      />
      <Strip
        label="Type"
        options={FILE_FILTERS}
        value={kind}
        ink={look.ink}
        inkFg={look.inkFg}
        soft
        onPick={setKind}
      />
      <FlatList
        data={files}
        keyExtractor={(f) => f.attachmentId}
        renderItem={({ item: f }) => (
          <Row
            f={f}
            selected={selected.has(f.attachmentId)}
            selecting={selected.size > 0}
            onPress={() =>
              selected.size ? toggle(f.attachmentId) : setSheet({ kind: 'file', file: f })
            }
            onLongPress={() => online && toggle(f.attachmentId)}
          />
        )}
        ListHeaderComponent={header}
        contentContainerStyle={{
          padding: space.lg,
          paddingTop: space.sm,
          gap: space.sm,
          paddingBottom: 120,
        }}
        refreshControl={
          <RefreshControl
            refreshing={list.loading && !!list.data}
            onRefresh={() => {
              void overview.reload();
              void list.reload();
              loadStorage();
            }}
            tintColor={c.accent}
          />
        }
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (more === null || !online || !list.data) return;
          if (files.length < 100) return setPages((p) => (p * 40 < files.length + 1 ? p + 1 : p));
          void engine
            .vault<VaultFilePage>(
              'GET',
              `${path.replace(/limit=\d+/, 'limit=40')}&offset=${files.length}`,
            )
            .then((r) =>
              setOlder((cur) => ({
                path,
                items: [...(cur?.path === path ? cur.items : []), ...r.items],
                next: r.next,
              })),
            )
            .catch(() => undefined);
        }}
        ListEmptyComponent={
          list.data ? (
            shownFolders.length ? undefined : (
              <View style={styles.empty}>
                <Ionicons name="lock-closed-outline" size={36} color={c.textSubtle} />
                <Text tone="muted" style={{ textAlign: 'center' }}>
                  {!plain ? 'No files match.' : folder ? 'This folder is empty.' : EMPTY[view]}
                </Text>
              </View>
            )
          ) : list.error || !online ? (
            <Text tone="muted" style={{ textAlign: 'center', marginTop: space.xl }}>
              {list.error ?? 'Open this list once while connected to see it offline.'}
            </Text>
          ) : (
            <ActivityIndicator color={c.accent} style={{ marginTop: space.xl }} />
          )
        }
      />
      {selected.size ? (
        <View style={[styles.footer, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Text variant="label" style={{ flex: 1 }}>
            {selected.size} selected
          </Text>
          {view === 'trash' ? (
            <>
              <Button
                title="Restore"
                kind="quiet"
                busy={busy}
                onPress={() =>
                  void act(() => post('/files/restore', { attachmentIds: ids(chosen) }), 'Restored')
                }
              />
              <Button title="Delete" kind="danger" onPress={() => void askErase(ids(chosen))} />
            </>
          ) : (
            <>
              <Button
                title="Move"
                kind="quiet"
                onPress={() => setSheet({ kind: 'move', files: chosen, copy: false })}
              />
              <Button
                title="Trash"
                kind="danger"
                busy={busy}
                onPress={() =>
                  void act(
                    () => post('/files/trash', { attachmentIds: ids(chosen) }),
                    `${n(chosen.length)} moved to Trash`,
                  )
                }
              />
            </>
          )}
          <Pressable
            onPress={() => setSelected(new Set())}
            accessibilityRole="button"
            accessibilityLabel="Clear selection"
            hitSlop={8}
          >
            <Ionicons name="close" size={22} color={c.textMuted} />
          </Pressable>
        </View>
      ) : online && view !== 'trash' ? (
        <View style={styles.fab}>
          <Button
            title="New folder"
            icon="folder-outline"
            onPress={() => setSheet({ kind: 'folder', folder: null })}
          />
          <Button
            title="Upload"
            icon="cloud-upload-outline"
            busy={!!uploading}
            onPress={() => void upload()}
          />
        </View>
      ) : null}

      {sheet ? (
        <SheetFrame onClose={() => setSheet(null)}>
          {sheet.kind === 'file' ? (
            <FileSheet
              key={sheet.file.attachmentId}
              file={sheet.file}
              folders={folders}
              online={online}
              onDownload={() => void download(sheet.file)}
              onChanged={(file) => setSheet({ kind: 'file', file })}
              onSheet={setSheet}
              onError={(e) => setNotice({ text: msg(e), bad: true })}
              onTrash={() => {
                setSheet(null);
                void act(
                  () => post('/files/trash', { attachmentIds: [sheet.file.attachmentId] }),
                  'Moved to Trash',
                );
              }}
              onRestore={() => {
                setSheet(null);
                void act(
                  () => post('/files/restore', { attachmentIds: [sheet.file.attachmentId] }),
                  'Restored',
                );
              }}
              onErase={() => {
                setSheet(null);
                void askErase([sheet.file.attachmentId]);
              }}
            />
          ) : sheet.kind === 'move' ? (
            <PickFolder
              title={`${sheet.copy ? 'Copy' : 'Move'} ${sheet.files.length === 1 ? sheet.files[0]!.fileName : n(sheet.files.length)} to`}
              folders={folders}
              onPick={(to) => {
                const { copy } = sheet;
                const body = { attachmentIds: ids(sheet.files), folderId: to };
                setSheet(null);
                void act(
                  () => post(copy ? '/files/copy' : '/files/move', body),
                  copy ? 'Copied' : 'Moved',
                );
              }}
            />
          ) : sheet.kind === 'share' ? (
            <PickChat
              file={sheet.file}
              onPick={async (conversationId) => {
                if (await act(() => engine.vaultSend(sheet.file.attachmentId, conversationId))) {
                  setSheet(null);
                  router.push({ pathname: '/conversation/[id]', params: { id: conversationId } });
                }
              }}
            />
          ) : sheet.kind === 'folder' ? (
            <FolderForm
              folder={sheet.folder}
              onSave={async (body) => {
                const f = sheet.folder;
                const ok = await act(
                  () =>
                    f
                      ? engine.vault('PATCH', `/v1/vault/folders/${f.folderId}`, body)
                      : post('/folders', { ...body, parentId: folderId }),
                  f ? 'Saved' : 'Folder created',
                );
                if (ok) setSheet(null);
              }}
              onCopy={
                sheet.folder
                  ? () => {
                      const f = sheet.folder!;
                      setSheet(null);
                      void act(
                        () => post(`/folders/${f.folderId}/copy`, { parentId: f.parentId }),
                        'Folder copied',
                      );
                    }
                  : undefined
              }
              onTrash={
                sheet.folder
                  ? () => {
                      const f = sheet.folder!;
                      setSheet(null);
                      setFolderId(f.parentId);
                      void act(
                        () => engine.vault('DELETE', `/v1/vault/folders/${f.folderId}`),
                        `“${f.name}” moved to Trash`,
                      );
                    }
                  : undefined
              }
            />
          ) : (
            <BackupSheet
              backup={o?.backup}
              used={used}
              limit={limit}
              online={online}
              onError={(e) => setNotice({ text: msg(e), bad: true })}
              onManage={() => {
                setSheet(null);
                router.push('/manage-storage');
              }}
            />
          )}
          {notice?.bad ? (
            <Note tone={c.danger} icon="alert-circle-outline">
              {notice.text}
            </Note>
          ) : null}
        </SheetFrame>
      ) : null}
      <DeleteConfirm
        visible={!!erase}
        action="permanent"
        count={erase?.check.files ?? 0}
        singular="file"
        title={erase && !erase.ids ? 'Empty Trash?' : undefined}
        confirmLabel="Delete for good"
        busy={busy}
        details={
          erase
            ? [
                `This frees ${formatBytes(erase.check.bytes)}.`,
                ...(erase.check.inChats
                  ? [
                      `${n(erase.check.inChats)} came from chats: they leave your Vault but stay in the chat.`,
                    ]
                  : []),
                ...(erase.check.held
                  ? [`${n(erase.check.held)} kept by your organization’s legal hold.`]
                  : []),
              ]
            : []
        }
        onCancel={() => setErase(null)}
        onConfirm={() => {
          const e = erase!;
          void act(
            () =>
              post('/files/delete', {
                ...(e.ids ? { attachmentIds: e.ids } : {}),
                dryRun: false,
              }),
            'Deleted for good',
          ).then(() => setErase(null));
        }}
      />
    </Screen>
  );
}

function Note({ tone, icon, children }: { tone: string; icon: Icon; children: ReactNode }) {
  return (
    <View style={[styles.note, { backgroundColor: alpha(tone, 0.12) }]}>
      <Ionicons name={icon} size={17} color={tone} />
      <Text variant="meta" style={{ flex: 1 }}>
        {children}
      </Text>
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      <Text variant="label" tone="muted">
        {title}
      </Text>
      {children}
    </View>
  );
}

/** One scrolling row of choices. */
function Strip<K extends string>({
  label,
  options,
  value,
  ink,
  inkFg,
  soft,
  onPick,
}: {
  label: string;
  options: { key: K; label: string }[];
  value: K;
  ink: string;
  inkFg: string;
  soft?: boolean;
  onPick: (k: K) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.strip}
        accessibilityRole="tablist"
        accessibilityLabel={label}
      >
        {options.map((x) => {
          const on = x.key === value;
          return (
            <Pressable
              key={x.key}
              onPress={() => onPick(x.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              aria-selected={on}
              style={[
                styles.chip,
                soft
                  ? {
                      borderColor: on ? ink : 'transparent',
                      backgroundColor: on ? alpha(ink, 0.12) : 'transparent',
                    }
                  : {
                      backgroundColor: on ? ink : alpha(c.text, 0.06),
                      borderColor: on ? ink : c.border,
                    },
              ]}
            >
              <Text
                variant={soft ? 'meta' : 'label'}
                style={{ color: on && !soft ? inkFg : on ? ink : soft ? c.textMuted : c.text }}
              >
                {x.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

function Thumb({ f, size = 46 }: { f: VaultFile; size?: number }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [broken, setBroken] = useState(false);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: 12,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: alpha(c.accent, 0.12),
      }}
    >
      {f.thumbUrl && !broken ? (
        <Image
          source={{ uri: engine.absoluteUrl(f.thumbUrl) }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          onError={() => setBroken(true)}
        />
      ) : (
        <Ionicons name={iconFor(f.mimeType)} size={size / 2.3} color={c.accent} />
      )}
    </View>
  );
}

function Row({
  f,
  selected,
  selecting,
  onPress,
  onLongPress,
}: {
  f: VaultFile;
  selected?: boolean;
  selecting?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const ends = vaultExpiryState(f.expiresOn, today());
  return (
    <Glass style={selected ? { borderColor: c.accent, borderWidth: 2 } : undefined}>
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        testID="vault-file"
        accessibilityRole={selecting ? 'checkbox' : 'button'}
        accessibilityState={selecting ? { checked: !!selected } : undefined}
        accessibilityLabel={`${f.fileName}, ${from(f)}, ${formatBytes(f.sizeBytes)}`}
        style={styles.row}
      >
        <Thumb f={f} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {f.fileName}
          </Text>
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {from(f)}
          </Text>
          <Text
            variant="meta"
            numberOfLines={1}
            style={{
              color: ends === 'expired' ? c.danger : ends === 'soon' ? c.warning : c.textMuted,
            }}
          >
            {ends === 'expired'
              ? 'Expired · '
              : ends === 'soon'
                ? `Ends ${day(f.expiresOn!)} · `
                : ''}
            {relativeTime(f.createdAt)} · {formatBytes(f.sizeBytes)}
          </Text>
        </View>
        {selecting ? (
          <Ionicons
            name={selected ? 'checkmark-circle' : 'ellipse-outline'}
            size={24}
            color={selected ? c.accent : c.textSubtle}
          />
        ) : f.favourite ? (
          <Ionicons name="star" size={18} color={c.warning} accessibilityLabel="Starred" />
        ) : null}
      </Pressable>
    </Glass>
  );
}

function SheetFrame({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { backgroundColor: c.surface, borderColor: c.border }]}>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={8}
          style={styles.close}
        >
          <Ionicons name="close" size={24} color={c.textMuted} />
        </Pressable>
        <ScrollView
          contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}

function FileSheet({
  file,
  folders,
  online,
  onDownload,
  onChanged,
  onSheet,
  onError,
  onTrash,
  onRestore,
  onErase,
}: {
  file: VaultFile;
  folders: VaultFolder[];
  online: boolean;
  onDownload: () => void;
  onChanged: (f: VaultFile) => void;
  onSheet: (s: Sheet) => void;
  onError: (e: unknown) => void;
  onTrash: () => void;
  onRestore: () => void;
  onErase: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [url, setUrl] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [ends, setEnds] = useState<string | null>(null);
  const [tag, setTag] = useState('');
  const id = file.attachmentId;
  const image = file.mimeType.startsWith('image/');
  useEffect(() => {
    if (!online) return;
    void engine.vault('POST', `/v1/vault/files/${id}/opened`).catch(() => undefined);
    if (image) engine.attachmentUrl(id).then(setUrl, () => undefined);
  }, [engine, id, image, online]);
  const save = (body: object) =>
    engine.vault<VaultFile>('PATCH', `/v1/vault/files/${id}`, body).then(onChanged).catch(onError);
  const where = vaultPath(file.folderId, folders).join(' / ') || 'None';
  const can = online && !file.trashedAt;
  const validDay = ends !== null && (ends === '' || /^\d{4}-\d{2}-\d{2}$/.test(ends));
  const fact = (k: string, v: string) => (
    <View key={k} style={{ flexDirection: 'row', gap: space.md }}>
      <Text variant="meta" tone="muted" style={{ width: 70 }}>
        {k}
      </Text>
      <Text variant="meta" style={{ flex: 1 }}>
        {v}
      </Text>
    </View>
  );
  const field = [
    styles.field,
    { color: c.text, borderColor: c.border, backgroundColor: c.surfaceSunken },
  ];
  return (
    <>
      <Text variant="heading" style={{ paddingRight: 36 }}>
        {file.fileName}
      </Text>
      {image && url ? (
        <Image
          source={{ uri: url }}
          accessibilityLabel={file.fileName}
          resizeMode="contain"
          style={{ height: 240, borderRadius: radius.md, backgroundColor: c.surfaceSunken }}
        />
      ) : null}
      <View style={styles.wrap}>
        <Button
          title={image || Platform.OS === 'web' ? 'Open' : 'Open or save'}
          icon="download-outline"
          disabled={!online}
          onPress={onDownload}
        />
        {can ? (
          <>
            <Button
              title="Share"
              icon="paper-plane-outline"
              kind="quiet"
              onPress={() => onSheet({ kind: 'share', file })}
            />
            <Button
              title={file.favourite ? 'Unstar' : 'Star'}
              icon={file.favourite ? 'star' : 'star-outline'}
              kind="quiet"
              onPress={() => void save({ favourite: !file.favourite })}
            />
            <Button
              title="Move"
              icon="folder-open-outline"
              kind="quiet"
              onPress={() => onSheet({ kind: 'move', files: [file], copy: false })}
            />
            <Button
              title="Copy"
              icon="copy-outline"
              kind="quiet"
              onPress={() => onSheet({ kind: 'move', files: [file], copy: true })}
            />
            <Button title="Trash" icon="trash-outline" kind="danger" onPress={onTrash} />
          </>
        ) : online ? (
          <>
            <Button title="Restore" icon="refresh" kind="quiet" onPress={onRestore} />
            <Button title="Delete for good" icon="trash-outline" kind="danger" onPress={onErase} />
          </>
        ) : null}
      </View>
      <View style={{ gap: 6 }}>
        {file.source === 'vault'
          ? fact('Added', 'Uploaded by you')
          : fact('From', file.source === 'sent' ? 'You' : file.senderName)}
        {file.chatTitle ? fact('Chat', file.chatTitle) : null}
        {fact(
          'Date',
          new Date(file.createdAt).toLocaleString(undefined, {
            dateStyle: 'medium',
            timeStyle: 'short',
          }),
        )}
        {fact(
          'Type',
          `${/\.([a-z0-9]{1,8})$/i.exec(file.fileName)?.[1]?.toUpperCase() ?? file.mimeType}`,
        )}
        {fact('Size', formatBytes(file.sizeBytes))}
        {fact('Folder', where)}
        {file.expiresOn ? fact('Ends on', day(file.expiresOn)) : null}
        {file.tags.length ? fact('Tags', file.tags.join(', ')) : null}
      </View>
      {file.source !== 'vault' ? (
        <Button
          title="Show in chat"
          icon="chatbubble-ellipses-outline"
          kind="quiet"
          onPress={() => {
            onSheet(null);
            router.push({
              pathname: '/conversation/[id]',
              params: {
                id: file.conversationId,
                ...(file.messageId ? { focus: file.messageId } : {}),
              },
            });
          }}
        />
      ) : null}
      {can ? (
        <View style={{ gap: space.sm }}>
          {file.source === 'vault' ? (
            <View style={styles.inline}>
              <TextInput
                value={name ?? file.fileName}
                onChangeText={setName}
                accessibilityLabel="File name"
                style={field}
              />
              <Button
                title="Rename"
                kind="quiet"
                disabled={!name?.trim() || name.trim() === file.fileName}
                onPress={() => void save({ fileName: name!.trim() })}
              />
            </View>
          ) : null}
          <View style={styles.inline}>
            <TextInput
              value={tag}
              onChangeText={setTag}
              placeholder="Add a tag"
              placeholderTextColor={c.textSubtle}
              maxLength={30}
              accessibilityLabel="Add a tag"
              style={field}
            />
            <Button
              title="Add"
              kind="quiet"
              disabled={!tag.trim() || file.tags.includes(tag.trim())}
              onPress={() => {
                void save({ tags: [...file.tags, tag.trim()] });
                setTag('');
              }}
            />
            {file.tags.length ? (
              <Button title="Clear" kind="quiet" onPress={() => void save({ tags: [] })} />
            ) : null}
          </View>
          <View style={styles.inline}>
            <TextInput
              value={ends ?? file.expiresOn ?? ''}
              onChangeText={setEnds}
              placeholder="Ends on (YYYY-MM-DD)"
              placeholderTextColor={c.textSubtle}
              accessibilityLabel="Ends on, year month day"
              style={field}
            />
            <Button
              title="Set"
              kind="quiet"
              disabled={!validDay}
              onPress={() => void save({ expiresOn: ends || null })}
            />
          </View>
          <Text variant="meta" tone="muted">
            You’re reminded a week before the end date and on the day. The file is never removed.
          </Text>
        </View>
      ) : null}
    </>
  );
}

function PickFolder({
  title,
  folders,
  onPick,
}: {
  title: string;
  folders: VaultFolder[];
  onPick: (folderId: string | null) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const rows = folders
    .map((f) => ({ f, path: vaultPath(f.folderId, folders).join(' / ') }))
    .sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
  const row = (id: string | null, label: string, color: string) => (
    <Pressable
      key={id ?? 'top'}
      onPress={() => onPick(id)}
      accessibilityRole="button"
      style={[styles.pick, { borderColor: c.border }]}
    >
      <Ionicons name={id ? 'folder' : 'lock-closed-outline'} size={20} color={color} />
      <Text style={{ flex: 1 }}>{label}</Text>
    </Pressable>
  );
  return (
    <>
      <Text variant="heading" style={{ paddingRight: 36 }}>
        {title}
      </Text>
      <View>
        {row(null, 'Vault (no folder)', c.textMuted)}
        {rows.map(({ f, path }) => row(f.folderId, path, f.color))}
      </View>
    </>
  );
}

function PickChat({ file, onPick }: { file: VaultFile; onPick: (id: string) => Promise<void> }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { selfId } = useWorkspace();
  const nameOf = usePeople();
  const { conversations } = useConversations();
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<{ id: string; title: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const rows = conversations
    .filter((x) => !x.archivedAt && x.myRole !== null)
    .map((x) => ({ id: x.conversationId, title: conversationTitle(x, nameOf, selfId) }))
    .filter((x) => x.title.toLowerCase().includes(q.trim().toLowerCase()))
    .slice(0, 60);
  if (picked)
    return (
      <>
        <Text variant="heading" style={{ paddingRight: 36 }}>
          Send “{file.fileName}” to {picked.title}?
        </Text>
        <View style={styles.wrap}>
          <Button title="Back" kind="quiet" disabled={busy} onPress={() => setPicked(null)} />
          <Button
            title="Send"
            icon="paper-plane-outline"
            busy={busy}
            onPress={() => {
              setBusy(true);
              void onPick(picked.id).finally(() => setBusy(false));
            }}
          />
        </View>
      </>
    );
  return (
    <>
      <Text variant="heading" style={{ paddingRight: 36 }}>
        Share in a chat
      </Text>
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder="Find a chat"
        placeholderTextColor={c.textSubtle}
        accessibilityLabel="Find a chat"
        style={[
          styles.field,
          {
            flex: undefined,
            color: c.text,
            borderColor: c.border,
            backgroundColor: c.surfaceSunken,
          },
        ]}
      />
      <View>
        {rows.map((x) => (
          <Pressable
            key={x.id}
            onPress={() => setPicked(x)}
            accessibilityRole="button"
            style={[styles.pick, { borderColor: c.border }]}
          >
            <Ionicons name="chatbubble-outline" size={18} color={c.textMuted} />
            <Text style={{ flex: 1 }} numberOfLines={1}>
              {x.title}
            </Text>
          </Pressable>
        ))}
      </View>
    </>
  );
}

function FolderForm({
  folder,
  onSave,
  onCopy,
  onTrash,
}: {
  folder: VaultFolder | null;
  onSave: (body: { name: string; color: string }) => Promise<void>;
  onCopy?: () => void;
  onTrash?: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [name, setName] = useState(folder?.name ?? '');
  const [color, setColor] = useState<string>(folder?.color ?? VAULT_COLORS[0]);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Text variant="heading">{folder ? 'Edit folder' : 'New folder'}</Text>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="Folder name"
        placeholderTextColor={c.textSubtle}
        accessibilityLabel="Folder name"
        maxLength={120}
        autoFocus={!folder}
        style={[
          styles.field,
          {
            flex: undefined,
            color: c.text,
            borderColor: c.border,
            backgroundColor: c.surfaceSunken,
          },
        ]}
      />
      <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel="Colour">
        {VAULT_COLORS.map((x, i) => (
          <Pressable
            key={x}
            onPress={() => setColor(x)}
            accessibilityRole="radio"
            accessibilityState={{ checked: x === color }}
            aria-checked={x === color}
            accessibilityLabel={`Colour ${i + 1}`}
            style={[styles.dot, { backgroundColor: x }]}
          >
            {x === color ? <Ionicons name="checkmark" size={18} color="#fff" /> : null}
          </Pressable>
        ))}
      </View>
      <View style={styles.wrap}>
        <Button
          title={folder ? 'Save' : 'Create folder'}
          busy={busy}
          disabled={!name.trim()}
          onPress={() => {
            setBusy(true);
            void onSave({ name: name.trim(), color }).finally(() => setBusy(false));
          }}
        />
        {onCopy ? (
          <Button title="Copy folder" icon="copy-outline" kind="quiet" onPress={onCopy} />
        ) : null}
        {onTrash ? (
          <Button title="Move to Trash" icon="trash-outline" kind="danger" onPress={onTrash} />
        ) : null}
      </View>
    </>
  );
}

function BackupSheet({
  backup,
  used,
  limit,
  online,
  onError,
  onManage,
}: {
  backup: VaultBackup | undefined;
  used: number;
  limit: number | null;
  online: boolean;
  onError: (e: unknown) => void;
  onManage: () => void;
}) {
  const { engine } = useWorkspace();
  const [links, setLinks] = useState<VaultBackupLinks | null>(null);
  const [busy, setBusy] = useState(false);
  // The phone's own browser downloads the ZIPs, so a big one carries on in the background.
  const open = (url: string) => {
    const full = engine.absoluteUrl(url);
    if (Platform.OS === 'web') globalThis.open?.(full, '_blank');
    else void Linking.openURL(full).catch(onError);
  };
  return (
    <>
      <Text variant="heading">Storage and backup</Text>
      <Text tone="muted">
        {formatBytes(used)} used
        {limit ? ` of ${formatBytes(limit)}, ${formatBytes(Math.max(0, limit - used))} free` : ''}.
        Nothing is ever deleted because storage is full.
      </Text>
      <Button
        title="Review and clear files"
        icon="pie-chart-outline"
        kind="quiet"
        onPress={onManage}
      />
      <Text variant="bodyStrong">Back up everything</Text>
      <Text variant="meta" tone="muted">
        {backup?.lastAt
          ? `Last backup ${new Date(backup.lastAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}.`
          : 'No backup yet.'}{' '}
        You get ZIP files with your folders inside.
      </Text>
      {links?.parts.length ? (
        links.parts.map((p) => (
          <Button
            key={p.fileName}
            title={`Download ${p.fileName} (${formatBytes(p.bytes)})`}
            icon="download-outline"
            onPress={() => open(p.url)}
          />
        ))
      ) : (
        <Button
          title={links ? 'Your Vault has no files yet' : 'Prepare backup'}
          icon="cloud-download-outline"
          busy={busy}
          disabled={!online || !!links}
          onPress={() => {
            setBusy(true);
            engine
              .vault<VaultBackupLinks>('POST', '/v1/vault/backup')
              .then(setLinks)
              .catch(onError)
              .finally(() => setBusy(false));
          }}
        />
      )}
      <Text variant="label">Remind me</Text>
      <Chips
        label="Remind me to back up"
        options={VAULT_BACKUP_DAYS.map((d) => ({ key: String(d), label: EVERY[d] }))}
        selected={[String(backup?.everyDays ?? 30)]}
        onToggle={(d) =>
          void engine.vault('PUT', '/v1/vault/backup', { everyDays: Number(d) }).catch(onError)
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  input: { flex: 1, fontFamily: fonts.regular, fontSize: 16, paddingVertical: 11 },
  strip: { gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.sm },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  hero: { padding: space.lg, borderRadius: radius.lg, gap: space.sm },
  white: { color: '#fff' },
  track: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  crumb: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  note: {
    flexDirection: 'row',
    gap: space.sm,
    alignItems: 'center',
    padding: space.md,
    borderRadius: radius.md,
  },
  folders: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  folder: {
    flexGrow: 1,
    flexBasis: '45%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  empty: {
    alignItems: 'center',
    gap: space.md,
    paddingTop: space.xxxl,
    paddingHorizontal: space.lg,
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
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  fab: {
    position: 'absolute',
    right: space.lg,
    bottom: space.xl,
    flexDirection: 'row',
    gap: space.sm,
  },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    maxHeight: '86%',
    padding: space.lg,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  close: { position: 'absolute', right: space.md, top: space.md, zIndex: 2, padding: 4 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  inline: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  field: {
    flex: 1,
    minWidth: 0,
    fontFamily: fonts.regular,
    fontSize: 16,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dot: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default withSection('vault', VaultScreen);
