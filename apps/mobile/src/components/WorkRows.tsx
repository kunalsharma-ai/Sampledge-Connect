import { Ionicons } from '@expo/vector-icons';
import {
  WORK_CARD_LOOK,
  taskProgress,
  workCardSays,
  type Approval,
  type Task,
  type WorkCardKind,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import type { LocalApproval, LocalTask, LocalWork } from '../db/work';
import { workHref } from '../lib/notification-routes';
import { useWorkspace } from '../state/AppProvider';
import { Button } from './Button';
import { router } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import {
  APPROVAL_CATEGORY_LABEL,
  APPROVAL_STATUS_LABEL,
  approvalProgress,
  formatMoney,
  isMyTurn,
  isOverdue,
  TASK_KIND_LABEL,
  TASK_PRIORITY_LABEL,
  TASK_STATUS_LABEL,
  type WorkCardMeta,
} from '../lib/work';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Glass } from './Glass';
import { Text } from './Text';

export function dueLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const days = Math.round(
    (new Date(d).setHours(0, 0, 0, 0) - new Date(today).setHours(0, 0, 0, 0)) / 86_400_000,
  );
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  if (days === -1) return 'Due yesterday';
  return `Due ${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}`;
}

export function Pill({ label, color }: { label: string; color: string }) {
  return (
    <View style={[styles.pill, { backgroundColor: alpha(color, 0.14) }]}>
      <Text variant="meta" style={{ color }}>
        {label}
      </Text>
    </View>
  );
}

export function useStatusColor() {
  const { theme } = useTheme();
  const c = theme.colors;
  return (status: string): string =>
    status === 'done' || status === 'approved'
      ? c.success
      : status === 'blocked' || status === 'rejected'
        ? c.danger
        : status === 'cancelled'
          ? c.textSubtle
          : status === 'in_progress'
            ? c.accent
            : status === 'review'
              ? '#BD6236'
              : status === 'open'
                ? c.textMuted
                : c.warning;
}

/**
 * Shows that a change made on this phone is waiting to reach the server, or that the server
 * refused something you created (it is kept until you retry or discard it).
 */
export function SyncTag({ item }: { item: LocalWork }) {
  const { theme } = useTheme();
  const c = theme.colors;
  if (item.syncError)
    return (
      <View style={styles.sync} accessibilityLabel={`Not sent: ${item.syncError}`}>
        <Ionicons name="alert-circle" size={13} color={c.danger} />
        <Text variant="meta" style={{ color: c.danger, flexShrink: 1 }} numberOfLines={2}>
          Not sent: {item.syncError}
        </Text>
      </View>
    );
  if (!item.pending) return null;
  return (
    <View style={styles.sync} accessibilityLabel="Waiting to sync">
      <Ionicons name="cloud-upload-outline" size={13} color={c.warning} />
      <Text variant="meta" style={{ color: c.warning }}>
        Waiting to sync
      </Text>
    </View>
  );
}

/** One task in a list: tick it done, or tap for details. */
export function TaskRow({
  task: t,
  context,
  busy,
  onOpen,
  onToggleDone,
}: {
  task: Task & LocalWork;
  /** Who it is for, or where it came from. */
  context: string;
  busy?: boolean;
  onOpen: () => void;
  onToggleDone?: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const color = useStatusColor();
  const done = t.status === 'done';
  const overdue = isOverdue(t);
  return (
    <Glass>
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`${t.title}. ${TASK_STATUS_LABEL[t.status]}, ${TASK_PRIORITY_LABEL[t.priority]} priority${t.dueAt ? `, ${dueLabel(t.dueAt)}` : ''}. Open task`}
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: alpha(c.accent, 0.06) }]}
      >
        {onToggleDone ? (
          <Pressable
            onPress={onToggleDone}
            disabled={busy}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: done }}
            accessibilityLabel={done ? `Reopen ${t.title}` : `Mark ${t.title} done`}
            hitSlop={8}
          >
            {busy ? (
              <ActivityIndicator size="small" color={c.accent} />
            ) : (
              <Ionicons
                name={done ? 'checkmark-circle' : 'ellipse-outline'}
                size={24}
                color={done ? c.success : c.textSubtle}
              />
            )}
          </Pressable>
        ) : (
          <Ionicons name="checkbox-outline" size={22} color={c.accent} />
        )}
        <View style={{ flex: 1, gap: 3 }}>
          <Text
            variant="bodyStrong"
            numberOfLines={2}
            style={done ? { textDecorationLine: 'line-through', opacity: 0.6 } : undefined}
          >
            {t.title}
          </Text>
          <View style={styles.pills}>
            <Pill label={TASK_STATUS_LABEL[t.status]} color={color(t.status)} />
            {t.kind !== 'task' ? <Pill label={TASK_KIND_LABEL[t.kind]} color={c.accent} /> : null}
            {t.priority === 'high' || t.priority === 'urgent' ? (
              <Pill label={TASK_PRIORITY_LABEL[t.priority]} color={c.danger} />
            ) : null}
            {t.dueAt ? (
              <Text variant="meta" style={{ color: overdue ? c.danger : c.textMuted }}>
                {dueLabel(t.dueAt)}
              </Text>
            ) : null}
          </View>
          {(t.labels ?? []).length || (t.checklist ?? []).length || t.commentCount ? (
            <View style={styles.pills}>
              {(t.labels ?? []).slice(0, 3).map((l) => (
                <Pill key={l} label={l} color={labelHue(l)} />
              ))}
              {(t.checklist ?? []).length ? (
                <Text variant="meta" tone="muted">
                  ☑ {t.checklist.filter((i) => i.done).length}/{t.checklist.length}
                </Text>
              ) : null}
              {t.commentCount ? (
                <Text variant="meta" tone="muted">
                  💬 {t.commentCount}
                </Text>
              ) : null}
            </View>
          ) : null}
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {context}
          </Text>
          {!done && taskProgress(t) > 0 ? (
            <View style={[styles.track, { backgroundColor: alpha(c.text, 0.08) }]}>
              <View
                style={{
                  width: `${taskProgress(t)}%`,
                  height: '100%',
                  borderRadius: 2,
                  backgroundColor: color(t.status),
                }}
              />
            </View>
          ) : null}
          <SyncTag item={t} />
        </View>
        <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
      </Pressable>
    </Glass>
  );
}

/** One approval in a list, flagged when it waits for you. */
export function ApprovalRow({
  approval: a,
  selfId,
  context,
  onOpen,
}: {
  approval: Approval & LocalWork;
  selfId: string;
  context: string;
  onOpen: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const color = useStatusColor();
  const turn = isMyTurn(a, selfId);
  return (
    <Glass>
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`${a.title}. ${APPROVAL_STATUS_LABEL[a.status]}${a.amount ? `, ${formatMoney(a.amount)}` : ''}${turn ? '. Waiting for your decision' : ''}. Open approval`}
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: alpha(c.accent, 0.06) }]}
      >
        <Ionicons
          name={turn ? 'hand-left-outline' : 'shield-checkmark-outline'}
          size={22}
          color={turn ? c.warning : c.accent}
        />
        <View style={{ flex: 1, gap: 3 }}>
          <Text variant="bodyStrong" numberOfLines={2}>
            {a.title}
          </Text>
          <View style={styles.pills}>
            <Pill label={APPROVAL_STATUS_LABEL[a.status]} color={color(a.status)} />
            <Pill label={APPROVAL_CATEGORY_LABEL[a.category]} color={c.accent} />
            {a.amount ? (
              <Text variant="label" tone="muted">
                {formatMoney(a.amount)}
              </Text>
            ) : null}
          </View>
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {turn ? 'Your decision · ' : ''}
            {context} · {approvalProgress(a)}
          </Text>
          <SyncTag item={a} />
        </View>
        <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
      </Pressable>
    </Glass>
  );
}

/** Icon of each Work section, on cards, pop-ups and Activity (colours: contracts). */
export const WORK_KIND_ICON: Record<WorkCardKind, keyof typeof Ionicons.glyphMap> = {
  task: 'checkbox',
  approval: 'shield-checkmark',
  project: 'briefcase',
  board: 'albums',
  knowledge: 'library',
  recording: 'mic',
  app: 'apps',
};

/** The live task or approval of a card, while there is still something to do with it. */
function useCardItem(w: WorkCardMeta): { task?: LocalTask; approval?: LocalApproval } {
  const { engine } = useWorkspace();
  const [item, setItem] = useState<{ task?: LocalTask; approval?: LocalApproval }>({});
  const live =
    (w.kind === 'task' || w.kind === 'approval') &&
    !['done', 'cancelled', 'approved', 'rejected'].includes(w.status);
  useEffect(() => {
    if (!live) return setItem({});
    let on = true;
    const run = (fresh: boolean) =>
      void (
        w.kind === 'task'
          ? engine.getTask(w.id, { fresh }).then((task) => on && setItem({ task }))
          : engine.getApproval(w.id, { fresh }).then((approval) => on && setItem({ approval }))
      ).catch(() => undefined);
    run(true);
    const off = engine.store.work.events.on('changed', (e) => e.kind === w.kind && run(false));
    return () => {
      on = false;
      off();
    };
  }, [engine, live, w.kind, w.id, w.status]);
  return item;
}

/**
 * A work card in a chat: a task or approval made there, or something from a Work section that
 * someone gave you (docs/notifications.md → Work sections). Decide, finish or open it from here.
 */
export function WorkCard({
  work: w,
  time,
  own,
  senderName,
}: {
  work: WorkCardMeta;
  time: string;
  own: boolean;
  senderName: string;
}) {
  const { theme } = useTheme();
  const { engine, selfId } = useWorkspace();
  const c = theme.colors;
  const color = useStatusColor();
  const { task, approval } = useCardItem(w);
  const [error, setError] = useState<string | null>(null);
  const look = WORK_CARD_LOOK[w.kind];
  const shown = task?.status ?? approval?.status ?? w.status;
  const status =
    w.kind === 'task'
      ? TASK_STATUS_LABEL[shown as Task['status']]
      : w.kind === 'approval'
        ? APPROVAL_STATUS_LABEL[shown as Approval['status']]
        : undefined;
  const says = `${own ? 'You' : senderName} ${workCardSays(w, own)}`;
  const run = (p: Promise<unknown>) => {
    setError(null);
    p.catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  };
  const canFinish =
    !!task &&
    shown !== 'done' &&
    shown !== 'cancelled' &&
    (task.assigneeIds.includes(selfId) || task.createdBy === selfId);
  return (
    <View
      style={[styles.card, { backgroundColor: c.surface, borderColor: alpha(look.from, 0.45) }]}
      testID="work-card"
    >
      <Pressable
        onPress={() => router.push(workHref(w.kind, w.id))}
        accessibilityRole="button"
        accessibilityLabel={`${says}: ${w.title}. ${status ? `${status}. ` : ''}${w.summary}. Open ${look.label.toLowerCase()}`}
      >
        <View style={[styles.cardHead, { backgroundColor: alpha(look.from, 0.14) }]}>
          <LinearGradient
            colors={[look.from, look.to]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.cardIcon}
          >
            <Ionicons name={WORK_KIND_ICON[w.kind]} size={17} color="#fff" />
          </LinearGradient>
          <Text style={{ flex: 1 }} numberOfLines={2}>
            <Text variant="bodyStrong">{own ? 'You' : senderName}</Text> {workCardSays(w, own)}
          </Text>
          <Text variant="meta" tone="muted">
            {time}
          </Text>
        </View>
        <View style={styles.cardBody}>
          <Text variant="heading" numberOfLines={3}>
            {task?.title ?? approval?.title ?? w.title}
          </Text>
          <View style={styles.pills}>
            {status ? <Pill label={status} color={color(shown)} /> : null}
            {task?.dueAt && canFinish ? (
              <Pill label={dueLabel(task.dueAt)} color={isOverdue(task) ? c.danger : c.textMuted} />
            ) : null}
            {w.summary ? (
              <Text variant="meta" tone="muted" style={{ flexShrink: 1 }}>
                {w.summary}
              </Text>
            ) : null}
          </View>
          {w.note ? (
            <View style={[styles.cardNote, { borderColor: look.from }]}>
              <Text>{w.note}</Text>
            </View>
          ) : null}
        </View>
      </Pressable>
      {approval && isMyTurn(approval, selfId) && !approval.pending ? (
        <View style={styles.cardActions}>
          <Button
            title="Reject"
            icon="close"
            kind="quiet"
            style={{ flex: 1 }}
            onPress={() =>
              run(engine.decideApproval(approval.approvalId, { decision: 'reject', comment: '' }))
            }
          />
          <Button
            title="Approve"
            icon="checkmark"
            style={{ flex: 1 }}
            onPress={() =>
              run(engine.decideApproval(approval.approvalId, { decision: 'approve', comment: '' }))
            }
          />
        </View>
      ) : canFinish ? (
        <View style={styles.cardActions}>
          <Button
            title="Mark done"
            icon="checkmark"
            kind="quiet"
            style={{ flex: 1 }}
            onPress={() => run(engine.updateTask(task.taskId, { status: 'done' }))}
          />
        </View>
      ) : null}
      {error ? (
        <Text variant="meta" style={{ color: c.danger, padding: space.md, paddingTop: 0 }}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const LABEL_HUES = ['#63AB89', '#BD6236', '#10B981', '#F59E0B', '#F43F5E', '#14B8A6', '#189060'];
export const BOARD_HEX: Record<string, string> = {
  emerald: '#10B981',
  teal: '#14B8A6',
  sky: '#63AB89',
  indigo: '#189060',
  violet: '#BD6236',
  rose: '#F43F5E',
  amber: '#F59E0B',
  slate: '#0D8658',
};
/** A steady colour per label name (the same one on web and phone). */
export function labelHue(name: string): string {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return LABEL_HUES[h % LABEL_HUES.length]!;
}

const styles = StyleSheet.create({
  track: { height: 4, borderRadius: 2, overflow: 'hidden', marginTop: 2 },
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
    width: '100%',
    maxWidth: 420,
    overflow: 'hidden',
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
    paddingVertical: 10,
  },
  cardBody: { padding: space.md, gap: 6 },
  cardNote: { borderStartWidth: 3, paddingStart: 10, marginTop: 4 },
  cardActions: {
    flexDirection: 'row',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingBottom: space.md,
  },
  cardIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
  },
  pills: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  sync: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  pill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill },
});
