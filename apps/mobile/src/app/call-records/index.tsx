import { Ionicons } from '@expo/vector-icons';
import {
  CALL_NOTE_KIND_LABEL,
  CALL_RECORD_STATUS_LABEL,
  formatCallDuration,
  type CallNote,
  type CallNoteList,
  type CallRecord,
  type CallRecordList,
  type CallRecordTab,
} from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';
import { statusColor } from '../../lib/callRecords';

const TABS: { key: CallRecordTab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'all', label: 'All recordings', icon: 'albums-outline' },
  { key: 'audio', label: 'Audio', icon: 'mic-outline' },
  { key: 'video', label: 'Video', icon: 'videocam-outline' },
  { key: 'transcripts', label: 'Transcripts', icon: 'document-text-outline' },
  { key: 'notes', label: 'Meeting notes', icon: 'create-outline' },
];

const when = (iso: string) =>
  new Date(iso).toLocaleString([], {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

/**
 * Calls → Recordings & transcripts (docs/call-records.md): every call you recorded, transcribed
 * or wrote notes about, in five tabs, with search over names, words said and notes.
 */
function CallRecordsList() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const { engineState } = useApp();
  const [tab, setTab] = useState<CallRecordTab>('all');
  const [q, setQ] = useState('');
  // Filters (docs/call-records.md → Finding calls): voice/video, what was kept, how recent.
  const [media, setMedia] = useState<'audio' | 'video' | null>(null);
  const [has, setHas] = useState<'recording' | 'transcript' | 'notes' | null>(null);
  const [days, setDays] = useState<number | null>(null);
  const [items, setItems] = useState<CallRecord[] | null>(null);
  const [notes, setNotes] = useState<CallNote[] | null>(null);
  const [configured, setConfigured] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const gen = useRef(0);
  const blocked = engine.serverActionBlocker();

  const load = useCallback(async () => {
    const g = ++gen.current;
    setLoading(true);
    try {
      const p = new URLSearchParams({ tab });
      if (q.trim()) p.set('q', q.trim());
      if (media) p.set('media', media);
      if (has) p.set('has', has);
      if (days) p.set('from', new Date(Date.now() - days * 86_400_000).toISOString());
      const [list, n] = await Promise.all([
        engine.callRecords<CallRecordList>('GET', `/v1/call-records?${p}`),
        tab === 'notes'
          ? engine.callRecords<CallNoteList>(
              'GET',
              `/v1/call-notes${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`,
            )
          : Promise.resolve(null),
      ]);
      if (g !== gen.current) return;
      setItems(list.items);
      setConfigured(list.transcriptionConfigured);
      setNotes(n?.items ?? null);
      setError(null);
    } catch (e) {
      if (g === gen.current) setError((e as Error).message);
    } finally {
      if (g === gen.current) setLoading(false);
    }
  }, [engine, tab, q, media, has, days]);

  useEffect(() => {
    const t = setTimeout(() => void load(), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, q, engineState?.networkUp]);
  useEffect(() => engine.events.on('callRecord', () => void load()), [engine, load]);
  // Something is recording or being transcribed: re-read now and then.
  const busy = (items ?? []).some((r) => r.status === 'recording' || r.status === 'processing');
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => void load(), 8000);
    return () => clearInterval(t);
  }, [busy, load]);

  const open = (recordId: string) =>
    router.push({ pathname: '/call-records/[id]', params: { id: recordId } });

  const renderRecord = ({ item: r }: { item: CallRecord }) => {
    const color = statusColor(r.status, c);
    const files = r.files.filter((f) => !f.hidden && f.status !== 'deleted');
    return (
      <Pressable onPress={() => open(r.recordId)} accessibilityRole="button" testID="record-row">
        <Glass style={styles.card}>
          <View style={styles.row}>
            <View style={[styles.icon, { backgroundColor: alpha(c.accent, 0.12) }]}>
              <Ionicons
                name={r.media === 'video' ? 'videocam' : 'call'}
                size={18}
                color={c.accent}
              />
            </View>
            <View style={{ flex: 1, gap: 1 }}>
              <Text variant="bodyStrong" numberOfLines={1}>
                {r.title}
              </Text>
              <Text variant="meta" tone="muted" numberOfLines={1}>
                {when(r.callStartedAt)} · {formatCallDuration(Math.round(r.durationMs / 1000))} ·{' '}
                {r.participants.map((p) => p.name).join(', ')}
              </Text>
            </View>
            <View style={[styles.status, { backgroundColor: alpha(color, 0.14) }]}>
              <Text variant="meta" style={{ color, fontWeight: '600' }}>
                {CALL_RECORD_STATUS_LABEL[r.status]}
              </Text>
            </View>
          </View>
          <View style={[styles.row, { flexWrap: 'wrap', gap: 6 }]}>
            {files.some((f) => f.kind === 'audio') ? <Tag icon="mic" text="Audio" /> : null}
            {files.some((f) => f.kind === 'video') ? <Tag icon="videocam" text="Video" /> : null}
            {r.transcript.status !== 'off' ? (
              <Tag
                icon="document-text"
                text={
                  r.transcript.status === 'ready'
                    ? `Transcript · ${r.transcript.segmentCount} lines`
                    : r.transcript.status === 'not_configured'
                      ? 'Transcript waiting for speech-to-text'
                      : `Transcript ${r.transcript.status.replace('_', ' ')}`
                }
              />
            ) : null}
            {r.notesCount ? <Tag icon="create" text={`${r.notesCount} notes`} /> : null}
            {r.nextFollowUpAt ? (
              <Tag
                icon="alarm"
                text={`Follow up ${new Date(r.nextFollowUpAt).toLocaleDateString()}`}
              />
            ) : null}
          </View>
          {r.match || r.transcript.preview ? (
            <Text variant="meta" tone="subtle" numberOfLines={2}>
              {r.match ?? `“${r.transcript.preview}”`}
            </Text>
          ) : null}
        </Glass>
      </Pressable>
    );
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Recordings & transcripts' }} />
      <View style={styles.header}>
        <Text variant="title">Recordings & transcripts</Text>
        <View style={[styles.search, { borderColor: c.border, backgroundColor: c.surface }]}>
          <Ionicons name="search" size={16} color={c.textMuted} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search names, words said, notes"
            placeholderTextColor={c.textSubtle}
            style={{ flex: 1, color: c.text, paddingVertical: 8 }}
            accessibilityLabel="Search recordings, transcripts and notes"
          />
        </View>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={styles.tabs}
      >
        {TABS.map((t) => {
          const on = tab === t.key;
          return (
            <Pressable
              key={t.key}
              onPress={() => setTab(t.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={[
                styles.chip,
                {
                  borderColor: on ? c.accent : c.border,
                  backgroundColor: on ? c.accent : 'transparent',
                },
              ]}
            >
              <Ionicons name={t.icon} size={14} color={on ? c.onAccent : c.textMuted} />
              <Text variant="label" style={{ color: on ? c.onAccent : c.textMuted }}>
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {tab !== 'notes' ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0 }}
          contentContainerStyle={styles.tabs}
          accessibilityLabel="Filters"
        >
          {(
            [
              ['Voice', media === 'audio', () => setMedia((m) => (m === 'audio' ? null : 'audio'))],
              ['Video', media === 'video', () => setMedia((m) => (m === 'video' ? null : 'video'))],
              [
                'Has recording',
                has === 'recording',
                () => setHas((h) => (h === 'recording' ? null : 'recording')),
              ],
              [
                'Has transcript',
                has === 'transcript',
                () => setHas((h) => (h === 'transcript' ? null : 'transcript')),
              ],
              ['Has notes', has === 'notes', () => setHas((h) => (h === 'notes' ? null : 'notes'))],
              ['Last 7 days', days === 7, () => setDays((d) => (d === 7 ? null : 7))],
              ['Last 30 days', days === 30, () => setDays((d) => (d === 30 ? null : 30))],
            ] as const
          ).map(([label, on, toggle]) => (
            <Pressable
              key={label}
              onPress={toggle}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              style={[
                styles.chip,
                {
                  borderColor: on ? c.accent : c.border,
                  backgroundColor: on ? alpha(c.accent, 0.14) : 'transparent',
                },
              ]}
            >
              <Text variant="meta" style={{ color: on ? c.accent : c.textMuted }}>
                {label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      {tab === 'notes' && notes ? (
        <FlatList
          data={notes}
          keyExtractor={(n) => n.noteId}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={() => void load()}
              tintColor={c.accent}
            />
          }
          renderItem={({ item: n }) => (
            <Pressable onPress={() => open(n.recordId)} accessibilityRole="button">
              <Glass style={styles.card}>
                <Text variant="meta" tone="accent" style={{ fontWeight: '600' }}>
                  {CALL_NOTE_KIND_LABEL[n.kind]} · {n.callTitle}
                  {n.shared ? ' · shared' : ''}
                </Text>
                <Text variant="body">{n.text}</Text>
                <Text variant="meta" tone="subtle">
                  {when(n.createdAt)}
                  {n.followUpAt
                    ? ` · follow up ${new Date(n.followUpAt).toLocaleDateString()}`
                    : ''}
                  {n.contact ? ` · ${n.contact.name}` : ''}
                  {n.done ? ' · done' : ''}
                </Text>
              </Glass>
            </Pressable>
          )}
          ListEmptyComponent={
            <Empty text="No notes yet. Tap Notes during a call, or open a recording to add some." />
          }
        />
      ) : (
        <FlatList
          data={items ?? []}
          keyExtractor={(r) => r.recordId}
          renderItem={renderRecord}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={loading && !!items}
              onRefresh={() => void load()}
              tintColor={c.accent}
            />
          }
          ListHeaderComponent={
            blocked || error || !configured ? (
              <View
                style={[
                  styles.note,
                  { backgroundColor: alpha(error ? c.danger : c.warning, 0.12) },
                ]}
              >
                <Text variant="meta" style={{ color: error ? c.danger : c.warning }}>
                  {error ??
                    (blocked
                      ? `${blocked} Recordings play from the server.`
                      : 'Speech-to-text isn’t set up yet, so transcripts wait. Your admin adds it in Settings → Integrations; waiting transcripts are made then.')}
                </Text>
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            items && !loading ? (
              <Empty
                text={
                  q
                    ? 'Nothing matches that search.'
                    : 'No recordings yet. In a call, tap Record to keep audio, video and a transcript, or Notes to write down what matters.'
                }
              />
            ) : !blocked ? (
              <ActivityIndicator color={c.accent} style={{ marginTop: space.xl }} />
            ) : undefined
          }
        />
      )}
    </Screen>
  );
}

function Tag({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={[styles.tag, { backgroundColor: alpha(c.text, 0.06) }]}>
      <Ionicons name={icon} size={12} color={c.textMuted} />
      <Text variant="meta" tone="muted">
        {text}
      </Text>
    </View>
  );
}

function Empty({ text }: { text: string }) {
  const { theme } = useTheme();
  return (
    <View style={styles.empty}>
      <Ionicons name="recording-outline" size={36} color={theme.colors.textSubtle} />
      <Text tone="muted" style={{ textAlign: 'center' }}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  tabs: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  list: { padding: space.lg, paddingTop: space.sm, gap: space.md, paddingBottom: 80 },
  card: { padding: space.md, gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  icon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  status: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  note: { padding: space.md, borderRadius: radius.md, marginBottom: space.sm },
  empty: {
    alignItems: 'center',
    gap: space.md,
    paddingTop: space.xxxl,
    paddingHorizontal: space.lg,
  },
});

export default withSection('calls', CallRecordsList);
