import { Ionicons } from '@expo/vector-icons';
import {
  approvalStages,
  type Approval,
  type ChecklistItem,
  type Task,
  type WorkActivity,
  type WorkComment,
} from '@sampledge/contracts';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useApp, useWorkspace } from '../state/AppProvider';
import { alpha, radius, space, type as typeScale } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Glass } from './Glass';
import { Text } from './Text';
import { openAddress } from '../lib/openAddress';

export function ProgressBar({ value, color }: { value: number; color?: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View
      style={[styles.track, { backgroundColor: alpha(c.text, 0.08) }]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: value }}
    >
      <View
        style={{
          width: `${Math.min(100, value)}%`,
          height: '100%',
          borderRadius: 4,
          backgroundColor: color ?? (value >= 100 ? c.success : c.accent),
        }}
      />
    </View>
  );
}

export function SectionTitle({
  icon,
  title,
  right,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  right?: React.ReactNode;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={styles.sectionTitle}>
      <Ionicons name={icon} size={16} color={c.accent} />
      <Text variant="label" tone="muted" style={{ flex: 1, letterSpacing: 0.6 }}>
        {title.toUpperCase()}
      </Text>
      {right}
    </View>
  );
}

/** The checklist of a task: tick, add and remove items. Works offline (queued like any edit). */
export function ChecklistSection({
  task: t,
  canEdit,
  onChange,
}: {
  task: Task;
  canEdit: boolean;
  onChange: (items: ChecklistItem[]) => Promise<void>;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [draft, setDraft] = useState('');
  const items = t.checklist ?? [];
  const done = items.filter((i) => i.done).length;
  const add = () => {
    const v = draft.trim();
    if (!v) return;
    setDraft('');
    void onChange([
      ...items,
      {
        itemId: Math.random().toString(36).slice(2, 12),
        text: v.slice(0, 300),
        done: false,
        assigneeId: null,
        dueAt: null,
      },
    ]);
  };
  if (!items.length && !canEdit) return null;
  return (
    <View style={{ gap: space.sm }}>
      <SectionTitle
        icon="list-outline"
        title="Checklist"
        right={
          items.length ? (
            <Text variant="meta" tone="muted">
              {done}/{items.length}
            </Text>
          ) : null
        }
      />
      {items.length ? <ProgressBar value={(done / items.length) * 100} /> : null}
      <Glass style={{ paddingVertical: 4 }}>
        {items.map((i) => (
          <View key={i.itemId} style={styles.checkRow}>
            <Pressable
              onPress={() =>
                canEdit &&
                void onChange(
                  items.map((x) => (x.itemId === i.itemId ? { ...x, done: !x.done } : x)),
                )
              }
              disabled={!canEdit}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: i.done }}
              aria-checked={i.done}
              accessibilityLabel={i.text}
              hitSlop={6}
              style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flex: 1 }}
            >
              <Ionicons
                name={i.done ? 'checkbox' : 'square-outline'}
                size={22}
                color={i.done ? c.success : c.textSubtle}
              />
              <Text
                style={[
                  { flex: 1 },
                  i.done && { textDecorationLine: 'line-through', opacity: 0.55 },
                ]}
              >
                {i.text}
              </Text>
            </Pressable>
            {canEdit ? (
              <Pressable
                onPress={() => void onChange(items.filter((x) => x.itemId !== i.itemId))}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${i.text}`}
                hitSlop={8}
              >
                <Ionicons name="close" size={18} color={c.textSubtle} />
              </Pressable>
            ) : null}
          </View>
        ))}
        {canEdit ? (
          <View style={styles.checkRow}>
            <Ionicons name="add" size={22} color={c.accent} />
            <TextInput
              value={draft}
              onChangeText={setDraft}
              onSubmitEditing={add}
              placeholder="Add an item"
              placeholderTextColor={c.textSubtle}
              returnKeyType="done"
              accessibilityLabel="Add a checklist item"
              style={[typeScale.body, { flex: 1, color: c.text, paddingVertical: 6 }]}
            />
          </View>
        ) : null}
      </Glass>
    </View>
  );
}

/** Attached files of a task or approval, opened in the browser or a viewer. */
export function FilesSection({ files }: { files: Task['attachments'] }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const serverUrl = useApp().session?.serverUrl ?? '';
  if (!files?.length) return null;
  return (
    <View style={{ gap: space.sm }}>
      <SectionTitle icon="attach" title={`Files (${files.length})`} />
      <Glass style={{ paddingVertical: 4 }}>
        {files.map((f) => (
          <Pressable
            key={f.attachmentId}
            onPress={() => {
              if (!f.url) return;
              const url = /^https?:/i.test(f.url)
                ? f.url
                : `${serverUrl.replace(/\/+$/, '')}/api${f.url}`;
              void openAddress(url);
            }}
            accessibilityRole="link"
            accessibilityLabel={`Open ${f.fileName}`}
            style={styles.checkRow}
          >
            <Ionicons name="document-outline" size={20} color={c.accent} />
            <Text style={{ flex: 1 }} numberOfLines={1}>
              {f.fileName}
            </Text>
            <Text variant="meta" tone="muted">
              {f.sizeBytes > 1_048_576
                ? `${(f.sizeBytes / 1_048_576).toFixed(1)} MB`
                : `${Math.max(1, Math.round(f.sizeBytes / 1024))} KB`}
            </Text>
          </Pressable>
        ))}
      </Glass>
    </View>
  );
}

/** Who decides, step by step, with each person's decision in the current round. */
export function StageList({
  approval: a,
  nameOf,
  selfId,
}: {
  approval: Approval;
  nameOf: (id: string) => string;
  selfId: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const stages = approvalStages(a);
  const round = a.round ?? 0;
  return (
    <View style={{ gap: space.sm }}>
      <SectionTitle icon="git-network-outline" title="Approval route" />
      {stages.map((s, i) => {
        const current = a.status === 'pending' && i === (a.currentStage ?? 0);
        const past = i < (a.currentStage ?? 0) || a.status === 'approved';
        const decisions = a.decisions.filter(
          (d) => (d.stage ?? 0) === i && (d.round ?? 0) === round,
        );
        return (
          <Glass
            key={s.stageId}
            style={[styles.stage, current && { borderColor: c.warning, borderWidth: 1.5 }]}
          >
            <Ionicons
              name={past ? 'checkmark-circle' : current ? 'radio-button-on' : 'ellipse-outline'}
              size={22}
              color={past ? c.success : current ? c.warning : c.textSubtle}
            />
            <View style={{ flex: 1, gap: 4 }}>
              <Text variant="bodyStrong">
                Step {i + 1} · {s.name}
              </Text>
              <Text variant="meta" tone="muted">
                {s.policy === 'all' ? 'Everyone must approve' : 'Any one approves'}
              </Text>
              {s.approverIds.map((u) => {
                const d = decisions.find((x) => x.userId === u);
                const waiting = current && (a.waitingOn ?? []).includes(u);
                return (
                  <View key={u} style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                    <Text variant="label">{u === selfId ? 'You' : nameOf(u)}</Text>
                    <Text
                      variant="meta"
                      style={{
                        color: d
                          ? d.decision === 'approve'
                            ? c.success
                            : d.decision === 'reject'
                              ? c.danger
                              : c.warning
                          : waiting
                            ? c.warning
                            : c.textSubtle,
                      }}
                    >
                      {d
                        ? d.decision === 'approve'
                          ? 'approved'
                          : d.decision === 'reject'
                            ? 'rejected'
                            : 'asked for changes'
                        : waiting
                          ? 'waiting'
                          : ''}
                    </Text>
                  </View>
                );
              })}
              {decisions
                .filter((d) => d.comment)
                .map((d) => (
                  <Text key={`${d.userId}${d.at}`} variant="meta" style={{ fontStyle: 'italic' }}>
                    “{d.comment}” · {d.userId === selfId ? 'You' : nameOf(d.userId)}
                  </Text>
                ))}
            </View>
          </Glass>
        );
      })}
    </View>
  );
}

/** Comments (with a box to add one) and the full history of a task or approval. */
export function WorkThread({
  kind,
  id,
  nameOf,
  selfId,
}: {
  kind: 'task' | 'approval';
  id: string;
  nameOf: (id: string) => string;
  selfId: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [tab, setTab] = useState<'comments' | 'activity'>('comments');
  const [comments, setComments] = useState<WorkComment[] | null>(null);
  const [activity, setActivity] = useState<WorkActivity[] | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const [cm, ac] = await Promise.all([
        engine.workLoad<WorkComment[]>(`/v1/${kind}s/${id}/comments`),
        engine.workLoad<WorkActivity[]>(`/v1/${kind}s/${id}/activity`),
      ]);
      setComments(cm ?? []);
      setActivity(ac ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setComments((x) => x ?? []);
      setActivity((x) => x ?? []);
    }
  }, [engine, kind, id]);
  useEffect(() => {
    if (id.startsWith('local_')) return;
    void load();
    return engine.events.on('work', () => void load());
  }, [engine, id, load]);
  if (id.startsWith('local_')) return null;

  const send = async () => {
    const text = draft.trim();
    if (!text) return;
    setBusy(true);
    setError(null);
    try {
      await engine.workServer('POST', `/v1/${kind}s/${id}/comments`, {
        text,
        clientRequestId: makeUuid(),
      });
      setDraft('');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const visible = (comments ?? []).filter((x) => !x.deletedAt);
  const when = (iso: string) =>
    new Date(iso).toLocaleString([], {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });

  return (
    <View style={{ gap: space.sm }}>
      <View style={styles.tabs} accessibilityRole="tablist">
        {(['comments', 'activity'] as const).map((k) => {
          const on = tab === k;
          return (
            <Pressable
              key={k}
              onPress={() => setTab(k)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={[styles.tab, { backgroundColor: on ? alpha(c.accent, 0.16) : 'transparent' }]}
            >
              <Text variant="label" style={{ color: on ? c.accent : c.textMuted }}>
                {k === 'comments'
                  ? `Comments${visible.length ? ` (${visible.length})` : ''}`
                  : 'Activity'}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {comments === null ? (
        <ActivityIndicator color={c.accent} />
      ) : tab === 'comments' ? (
        <View style={{ gap: space.sm }}>
          {visible.length === 0 ? (
            <Text variant="meta" tone="muted">
              No comments yet. Ask a question or share an update; people on it are notified.
            </Text>
          ) : (
            visible.map((m) => (
              <Glass key={m.commentId} style={{ padding: space.md, gap: 4 }}>
                <View style={{ flexDirection: 'row', gap: 6, alignItems: 'baseline' }}>
                  <Text variant="label">{m.authorId === selfId ? 'You' : nameOf(m.authorId)}</Text>
                  <Text variant="meta" tone="muted">
                    {when(m.createdAt)}
                    {m.editedAt ? ' · edited' : ''}
                  </Text>
                </View>
                <Text>{m.text}</Text>
              </Glass>
            ))
          )}
          <View
            style={[styles.composer, { backgroundColor: c.surfaceSunken, borderColor: c.border }]}
          >
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="Write a comment… use @Name to mention"
              placeholderTextColor={c.textSubtle}
              multiline
              maxLength={4000}
              accessibilityLabel="Comment"
              style={[typeScale.body, { flex: 1, color: c.text, maxHeight: 120 }]}
            />
            <Pressable
              onPress={() => void send()}
              disabled={busy || !draft.trim()}
              accessibilityRole="button"
              accessibilityLabel="Send comment"
              hitSlop={8}
            >
              {busy ? (
                <ActivityIndicator color={c.accent} />
              ) : (
                <Ionicons name="send" size={22} color={draft.trim() ? c.accent : c.textSubtle} />
              )}
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={{ gap: 2 }}>
          {(activity ?? []).map((x) => (
            <View key={x.activityId} style={styles.activity}>
              <View style={[styles.dot, { backgroundColor: c.accent }]} />
              <View style={{ flex: 1 }}>
                <Text variant="meta">
                  <Text variant="label">{x.actorId === selfId ? 'You' : nameOf(x.actorId)}</Text>{' '}
                  {x.detail}
                </Text>
                <Text variant="meta" tone="muted">
                  {when(x.at)}
                </Text>
              </View>
            </View>
          ))}
        </View>
      )}
      {error ? (
        <Text variant="meta" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function makeUuid(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  const h = '0123456789abcdef';
  let s = '';
  for (let i = 0; i < 36; i++)
    s +=
      i === 8 || i === 13 || i === 18 || i === 23
        ? '-'
        : i === 14
          ? '4'
          : i === 19
            ? h[(Math.random() * 4) | 8]
            : h[(Math.random() * 16) | 0];
  return s;
}

const styles = StyleSheet.create({
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: 8,
  },
  stage: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.lg },
  tabs: { flexDirection: 'row', gap: 6 },
  tab: { paddingHorizontal: space.md, paddingVertical: 6, borderRadius: radius.pill },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.sm,
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: space.md,
    paddingVertical: 10,
  },
  activity: { flexDirection: 'row', gap: space.sm, paddingVertical: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
});
