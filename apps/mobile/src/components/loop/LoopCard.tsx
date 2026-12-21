import { Ionicons } from '@expo/vector-icons';
import {
  LOOP_BULLETS,
  LOOP_COMPONENTS,
  LOOP_PERMISSION_LABELS,
  canDoLoopOp,
  loopClosedAt,
  loopOf,
  loopPlainText,
  type LoopConflict,
  type LoopOp,
  type LoopPermissionMode,
} from '@sampledge/contracts';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { LocalMessage } from '../../db/store';
import { useWorkspace } from '../../state/AppProvider';
import { usePeople } from '../../state/hooks';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PersonAvatar } from '../Avatar';
import { Text } from '../Text';
import { LoopEditor, type LoopPerson } from './LoopEditor';
import { LoopInput, LoopMark, LoopSheet, loopIcon, type SheetOption } from './LoopParts';

const ago = (iso: string) => {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' });
};

const PERMS = Object.entries(LOOP_PERMISSION_LABELS) as [
  LoopPermissionMode,
  { label: string; hint: string },
][];

/** People in the chat, for assignees, editors and names. */
export function useLoopPeople(conversationId: string): LoopPerson[] {
  const { store } = useWorkspace();
  const nameOf = usePeople();
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    void store.getConversation(conversationId).then((x) => alive && setIds(x?.memberIds ?? []));
    return () => {
      alive = false;
    };
  }, [conversationId, store]);
  return ids.map((userId) => ({ userId, displayName: nameOf(userId, { asWritten: true }) }));
}

/**
 * A sent Loop component inside its message: everyone edits it in place, changes show at once
 * (queued offline) and arrive live from others (docs/loop-components.md).
 */
export function LoopCard({ message }: { message: LocalMessage }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine, selfId: me } = useWorkspace();
  const people = useLoopPeople(message.conversationId);
  const view = loopOf(message);
  const messageId = message.messageId;
  const [sheet, setSheet] = useState<{ title: string; options: SheetOption[] } | null>(null);
  const [history, setHistory] = useState(false);
  const [conflicts, setConflicts] = useState(() =>
    messageId ? engine.loopConflicts(messageId) : [],
  );
  const [mine, setMine] = useState<{
    vote: string[];
    answers: Record<string, string> | null;
  } | null>(null);
  const [answers, setAnswers] = useState<
    { userId: string; answers: Record<string, string> }[] | null
  >(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!messageId) return;
    setConflicts(engine.loopConflicts(messageId));
    return engine.events.on('loopConflict', (e) => {
      if (e.messageId === messageId) setConflicts([...engine.loopConflicts(messageId)]);
    });
  }, [engine, messageId]);

  // Anonymous votes and form answers aren't in the shared view: ask for my own.
  const needMine = !!view && ((view.voting?.anonymous ?? false) || !!view.form);
  const version = view?.version ?? 0;
  useEffect(() => {
    if (!messageId || !needMine) return;
    let alive = true;
    engine
      .loopMine(messageId)
      .then((r) => alive && setMine(r))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [engine, messageId, needMine, version]);

  if (!view) return null;
  const info = LOOP_COMPONENTS[view.type];
  const creator = view.createdBy === me;
  const sent = !!messageId;
  const nameOf = (u: string) =>
    u === me ? 'you' : (people.find((p) => p.userId === u)?.displayName ?? 'someone');

  const send = (ops: LoopOp[]) => {
    if (!messageId) return;
    setError(null);
    engine
      .loopOps(messageId, ops)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  };

  const closedAt = loopClosedAt(view);
  const closesAt = view.voting?.deadline ?? view.form?.deadline ?? null;
  const meta = [
    info.title,
    `Edited by ${nameOf(view.updatedBy)} · ${ago(view.updatedAt)}`,
    view.permissions.mode === 'view'
      ? 'View only'
      : view.permissions.mode === 'creator'
        ? 'Only the creator edits'
        : null,
    closedAt
      ? 'Closed'
      : closesAt
        ? `Closes ${new Date(closesAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`
        : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const openMenu = () => {
    const opts: SheetOption[] = [];
    if (creator && sent)
      opts.push({
        key: 'perm',
        label: 'Who can edit',
        icon: 'people-outline',
        onPress: () =>
          setTimeout(
            () =>
              setSheet({
                title: 'Who can edit',
                options: PERMS.map(([mode, p]) => ({
                  key: mode,
                  label: `${p.label}: ${p.hint}`,
                  selected: view.permissions.mode === mode,
                  onPress: () =>
                    send([
                      {
                        op: 'perm',
                        mode,
                        editors: mode === 'selected' ? view.permissions.editors : [],
                      },
                    ]),
                })),
              }),
            350,
          ),
      });
    if (creator && sent && view.permissions.mode === 'selected') {
      const pickEditors = (editors: string[]) =>
        setSheet({
          title: 'Who can edit',
          options: people
            .filter((p) => p.userId !== me)
            .map((p) => ({
              key: p.userId,
              label: p.displayName,
              icon: 'person-outline' as const,
              selected: editors.includes(p.userId),
              onPress: () => {
                const next = editors.includes(p.userId)
                  ? editors.filter((x) => x !== p.userId)
                  : [...editors, p.userId];
                send([{ op: 'perm', mode: 'selected', editors: next }]);
                setTimeout(() => pickEditors(next), 350);
              },
            })),
        });
      opts.push({
        key: 'editors',
        label: `Choose editors (${view.permissions.editors.length})`,
        icon: 'person-add-outline',
        onPress: () => setTimeout(() => pickEditors(view.permissions.editors), 350),
      });
    }
    if (view.type === 'bulleted' && canDoLoopOp(view, me, { op: 'bullet', value: 'disc' }))
      opts.push({
        key: 'bullet',
        label: 'Change bullet style',
        icon: 'ellipse-outline',
        onPress: () =>
          send([
            {
              op: 'bullet',
              value: LOOP_BULLETS[(LOOP_BULLETS.indexOf(view.bullet) + 1) % LOOP_BULLETS.length]!,
            },
          ]),
      });
    if ((view.voting || view.form) && creator && sent)
      opts.push(
        closedAt
          ? {
              key: 'reopen',
              label: view.voting ? 'Reopen voting' : 'Reopen the form',
              icon: 'lock-open-outline',
              onPress: () => send([{ op: 'reopen' }]),
            }
          : {
              key: 'close',
              label: view.voting ? 'Close voting now' : 'Close the form',
              icon: 'lock-closed-outline',
              onPress: () => send([{ op: 'close' }]),
            },
      );
    if (view.form && creator && sent && view.form.responses === null)
      opts.push({
        key: 'answers',
        label: 'See answers',
        icon: 'document-text-outline',
        onPress: () =>
          void engine
            .loopResponses(messageId)
            .then((r) => setAnswers(r.responses))
            .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e))),
      });
    if (sent)
      opts.push({
        key: 'history',
        label: 'Version history',
        icon: 'time-outline',
        onPress: () => setHistory(true),
      });
    opts.push({
      key: 'copy',
      label: 'Copy as text',
      icon: 'copy-outline',
      onPress: () => void Clipboard.setStringAsync(loopPlainText(view)),
    });
    setSheet({ title: view.title || info.title, options: opts });
  };

  return (
    <View
      style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
      testID="loop-card"
      accessibilityLabel={`${info.title}: ${view.title || 'untitled'}`}
    >
      <View style={styles.head}>
        <LoopMark />
        <View style={{ flex: 1 }}>
          <LoopInput
            label="Title"
            value={view.title}
            version={view.titleV}
            readOnly={!sent || !canDoLoopOp(view, me, { op: 'title', value: '' })}
            placeholder={info.title}
            onCommit={(v, base) => send([{ op: 'title', value: v, base }])}
            style={{ fontSize: 17, fontWeight: '700', paddingVertical: 0 }}
          />
          <View style={styles.metaRow}>
            <Ionicons name={loopIcon(info.icon)} size={13} color={c.textSubtle} />
            <Text variant="meta" tone="subtle" style={{ flex: 1 }} numberOfLines={2}>
              {meta}
            </Text>
          </View>
        </View>
        <View style={styles.avatars}>
          {view.contributors.slice(0, 3).map((u, i) => (
            <View
              key={u}
              style={{
                marginLeft: i ? -6 : 0,
                borderRadius: 14,
                borderWidth: 2,
                borderColor: c.surfaceRaised,
              }}
            >
              <PersonAvatar
                userId={u}
                name={people.find((p) => p.userId === u)?.displayName ?? 'Someone'}
                size={22}
                presence={false}
              />
            </View>
          ))}
        </View>
        <Pressable
          onPress={openMenu}
          accessibilityRole="button"
          accessibilityLabel="Component options"
          hitSlop={8}
          style={styles.iconBtn}
          testID="loop-menu"
        >
          <Ionicons name="ellipsis-horizontal" size={18} color={c.textMuted} />
        </Pressable>
      </View>
      {conflicts.map((f) => (
        <View
          key={f.id}
          style={[
            styles.notice,
            { backgroundColor: alpha(c.warning, 0.12), borderColor: alpha(c.warning, 0.4) },
          ]}
        >
          <Text variant="label">{conflictText(f.conflict, f.ops, nameOf)}</Text>
          <View style={styles.row}>
            <Pressable
              onPress={() => void engine.resolveLoopConflict(messageId!, f.id, true)}
              accessibilityRole="button"
              style={[styles.smallBtn, { backgroundColor: c.accent }]}
            >
              <Text variant="label" tone="onAccent">
                Use mine
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void engine.resolveLoopConflict(messageId!, f.id, false)}
              accessibilityRole="button"
              style={[styles.smallBtn, { borderColor: c.border, borderWidth: 1 }]}
            >
              <Text variant="label">Keep theirs</Text>
            </Pressable>
          </View>
        </View>
      ))}
      <LoopEditor
        view={view}
        me={me}
        people={people}
        onOps={send}
        mode="live"
        myVote={view.voting?.anonymous ? mine?.vote : undefined}
        myAnswers={mine?.answers ?? null}
        answers={answers}
      />
      {error ? (
        <Text variant="meta" tone="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : !sent || message.actionPending ? (
        <Text variant="meta" tone="subtle">
          {!sent
            ? 'Sending… you can keep editing once it’s sent'
            : 'Saving… changes go out when you’re online'}
        </Text>
      ) : null}
      {sheet ? (
        <LoopSheet title={sheet.title} options={sheet.options} onClose={() => setSheet(null)} />
      ) : null}
      {history && messageId ? (
        <LoopHistory
          messageId={messageId}
          deleted={view.deleted}
          nameOf={nameOf}
          onRestore={(id) => send([{ op: 'restore', item: id }])}
          onClose={() => setHistory(false)}
        />
      ) : null}
    </View>
  );
}

function conflictText(f: LoopConflict, ops: LoopOp[], nameOf: (u: string) => string): string {
  const op = ops.find(
    (o) =>
      (o.op === 'set' && o.item === f.item && o.key === f.key) || (o.op === 'title' && !f.item),
  );
  const yours = op && 'value' in op ? String(op.value ?? '') : '';
  const theirs = String(f.value ?? '');
  return `${nameOf(f.by)} changed this just before you, to “${theirs.slice(0, 60)}”. Yours: “${yours.slice(0, 60)}”.`;
}

/** Recently removed items and who changed what (newest first). */
function LoopHistory({
  messageId,
  deleted,
  nameOf,
  onRestore,
  onClose,
}: {
  messageId: string;
  deleted: { id: string; label: string; deletedBy: string; deletedAt: string }[];
  nameOf: (u: string) => string;
  onRestore: (id: string) => void;
  onClose: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [revs, setRevs] = useState<
    Awaited<ReturnType<typeof engine.loopHistory>>['revisions'] | null
  >(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    engine
      .loopHistory(messageId)
      .then((r) => setRevs(r.revisions))
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
  }, [engine, messageId]);
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: c.background }}>
        <View style={[styles.histHead, { borderColor: c.border }]}>
          <Text variant="heading" style={{ flex: 1 }}>
            Version history
          </Text>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
            hitSlop={8}
          >
            <Ionicons name="close" size={24} color={c.text} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }}>
          {deleted.length ? (
            <View style={{ gap: space.xs }}>
              <Text variant="overline" tone="muted">
                Recently removed
              </Text>
              {deleted.map((d) => (
                <View key={d.id} style={[styles.histRow, { borderColor: c.border }]}>
                  <Text variant="body" style={{ flex: 1 }} numberOfLines={2}>
                    “{d.label || 'Untitled'}” · removed by {nameOf(d.deletedBy)}
                  </Text>
                  <Pressable
                    onPress={() => onRestore(d.id)}
                    accessibilityRole="button"
                    style={[styles.smallBtn, { borderColor: c.border, borderWidth: 1 }]}
                  >
                    <Text variant="label">Restore</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}
          <Text variant="overline" tone="muted">
            Changes
          </Text>
          {err ? <Text tone="danger">{err}</Text> : null}
          {!revs && !err ? <ActivityIndicator color={c.accent} /> : null}
          {revs?.map((r) => (
            <View
              key={r.version}
              style={[styles.histRow, { borderColor: c.border, alignItems: 'flex-start' }]}
            >
              <PersonAvatar userId={r.userId} name={nameOf(r.userId)} size={28} presence={false} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="label">
                  {nameOf(r.userId)} · {ago(r.at)}
                </Text>
                {r.changes.slice(0, 6).map((ch, i) => (
                  <Text key={i} variant="meta" tone="muted">
                    {ch.label}
                    {ch.subject ? ` “${ch.subject}”` : ''}
                  </Text>
                ))}
              </View>
            </View>
          ))}
          {revs && !revs.length ? <Text tone="muted">No changes yet.</Text> : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    minWidth: 280,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.md,
    gap: space.sm,
  },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  avatars: { flexDirection: 'row', paddingTop: 2 },
  iconBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  notice: { borderRadius: radius.md, borderWidth: 1, padding: space.sm, gap: space.sm },
  row: { flexDirection: 'row', gap: space.sm },
  smallBtn: {
    minHeight: 34,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  histHead: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  histRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: space.sm,
  },
});
