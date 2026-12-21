import { Ionicons } from '@expo/vector-icons';
import {
  LOOP_COMPONENTS,
  LOOP_MAIN_TYPES,
  LOOP_MAX_TITLE,
  LOOP_MORE_TYPES,
  LOOP_PERMISSION_LABELS,
  LOOP_TEMPLATES,
  LoopDraftSchema,
  applyLoopOps,
  loopDraftFromLines,
  loopDraftFromRecord,
  loopDraftFromText,
  loopHasContent,
  loopRecordFromDraft,
  newLoopDraft,
  publicLoop,
  type LoopDraft,
  type LoopOp,
  type LoopPermissionMode,
  type LoopRecord,
  type LoopType,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LoopEditor } from '../../components/loop/LoopEditor';
import { useLoopPeople } from '../../components/loop/LoopCard';
import { LoopMark, LoopSheet, loopIcon, type SheetOption } from '../../components/loop/LoopParts';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { dueChoices } from '../../lib/work';
import { useWorkspace } from '../../state/AppProvider';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

const draftKey = (conversationId: string) => `loopDraft.${conversationId}`;

/**
 * The Loop composer on the phone (docs/loop-components.md): pick a component or start typing,
 * shape it, choose who can edit, and send it as its own message. The draft is kept per chat on
 * this device until it's sent or deleted; sending works offline like any message.
 */
export default function NewLoop() {
  const {
    conversationId,
    replyTo,
    type: initialType,
  } = useLocalSearchParams<{
    conversationId: string;
    replyTo?: string;
    type?: LoopType;
  }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const { engine, store, selfId: me } = useWorkspace();
  const people = useLoopPeople(conversationId);
  const [record, setRecord] = useState<LoopRecord | null>(null);
  const [title, setTitle] = useState('');
  const [freeText, setFreeText] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [sheet, setSheet] = useState<{ title: string; options: SheetOption[] } | null>(null);
  const [switchTo, setSwitchTo] = useState<{ type: LoopType; draft?: LoopDraft } | null>(null);
  const [settings, setSettings] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(record);
  latest.current = record;

  const toRecord = (d: LoopDraft) =>
    loopRecordFromDraft(d, { componentId: 'draft', userId: me, now: new Date() });

  // A saved draft comes back; otherwise the type picked in the menu starts fresh.
  useEffect(() => {
    void store.getSetting(draftKey(conversationId)).then((raw) => {
      try {
        const saved = raw ? LoopDraftSchema.parse(JSON.parse(raw)) : null;
        const d = saved ?? (initialType ? newLoopDraft(initialType) : null);
        if (d) {
          setRecord(toRecord(d));
          setTitle(d.title);
        }
      } catch {
        /* a broken saved draft starts fresh */
      }
      setLoaded(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  useEffect(() => {
    if (!loaded) return;
    const d = record ? loopDraftFromRecord({ ...record, title }) : null;
    void store.setSetting(draftKey(conversationId), d ? JSON.stringify(d) : '');
  }, [record, title, loaded, conversationId, store]);

  const apply = (ops: LoopOp[]) => {
    const cur = latest.current;
    if (!cur) return;
    try {
      const next = applyLoopOps(cur, ops, me, new Date()).record;
      latest.current = next;
      setRecord(next);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const start = (d: LoopDraft) => {
    setRecord(toRecord(d));
    if (!title && d.title) setTitle(d.title);
    setFreeText('');
    setSwitchTo(null);
    setError(null);
  };

  /** Straight in when the box is free; a friendly choice when it already holds something. */
  const insert = (type: LoopType, draft?: LoopDraft) => {
    if (record && loopHasContent({ ...record, title }) && (record.type !== type || draft)) {
      setSwitchTo({ type, draft });
      return;
    }
    start(draft ?? loopDraftFromLines(type, freeText, title));
  };

  const send = async (then?: { type: LoopType; draft?: LoopDraft }) => {
    if (busy) return;
    const d = record
      ? loopDraftFromRecord({ ...record, title: title.trim().slice(0, LOOP_MAX_TITLE) })
      : freeText.trim()
        ? { ...loopDraftFromText(freeText), title: title.trim() }
        : null;
    if (!d) return;
    setBusy(true);
    try {
      await engine.send(conversationId, '', { loop: d, replyTo: replyTo ?? null });
      await store.setSetting(draftKey(conversationId), '');
      setTitle('');
      setFreeText('');
      setSwitchTo(null);
      if (then) setRecord(toRecord(then.draft ?? newLoopDraft(then.type)));
      else {
        setRecord(null);
        router.back();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const discard = () => {
    void store.setSetting(draftKey(conversationId), '');
    setRecord(null);
    setTitle('');
    setFreeText('');
    router.back();
  };

  const view = record ? publicLoop({ ...record, title }) : null;
  const info = record ? LOOP_COMPONENTS[record.type] : null;
  const canSend = !busy && (!!record || !!freeText.trim());

  const moreSheet = () =>
    setSheet({
      title: 'More components',
      options: LOOP_MORE_TYPES.map((t) => ({
        key: t,
        label: `${LOOP_COMPONENTS[t].title} · ${LOOP_COMPONENTS[t].description}`,
        icon: loopIcon(LOOP_COMPONENTS[t].icon),
        color: c.accent,
        onPress: () => insert(t),
      })),
    });
  const templatesSheet = () =>
    setSheet({
      title: 'Templates',
      options: LOOP_TEMPLATES.map((tpl) => ({
        key: tpl.id,
        label: `${tpl.title} · ${tpl.description}`,
        icon: loopIcon(LOOP_COMPONENTS[tpl.type].icon),
        color: c.accent,
        onPress: () => insert(tpl.type, tpl.build()),
      })),
    });

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Loop component' }} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={insets.top + 44}
      >
        <View style={[styles.head, { borderColor: c.border }]}>
          <LoopMark size={30} />
          <View style={{ flex: 1 }}>
            <Text variant="overline" tone="accent">
              Loop component
            </Text>
            <Text variant="meta" tone="muted" numberOfLines={1}>
              {info
                ? `${info.title} · everyone in this chat edits it live`
                : 'Live content everyone in this chat can edit'}
            </Text>
          </View>
          {record ? (
            <Pressable
              onPress={() => setSettings((x) => !x)}
              accessibilityRole="button"
              accessibilityLabel="Component settings"
              accessibilityState={{ expanded: settings }}
              hitSlop={8}
              style={[styles.iconBtn, settings && { backgroundColor: c.surfaceSunken }]}
              testID="loop-settings"
            >
              <Ionicons name="options-outline" size={20} color={c.textMuted} />
            </Pressable>
          ) : null}
          <Pressable
            onPress={discard}
            accessibilityRole="button"
            accessibilityLabel="Delete component"
            hitSlop={8}
            style={styles.iconBtn}
            testID="loop-discard"
          >
            <Ionicons name="trash-outline" size={20} color={c.textMuted} />
          </Pressable>
        </View>
        <ScrollView
          contentContainerStyle={{ padding: space.md, gap: space.md, paddingBottom: space.xxl }}
          keyboardShouldPersistTaps="handled"
        >
          <TextInput
            value={title}
            onChangeText={setTitle}
            maxLength={LOOP_MAX_TITLE}
            placeholder={record?.type === 'voting' ? 'Ask a question' : 'Title'}
            placeholderTextColor={c.textSubtle}
            accessibilityLabel="Title"
            testID="loop-title"
            style={[styles.title, { color: c.text }]}
          />
          {settings && view ? (
            <LoopDraftSettings view={view} people={people} me={me} onOps={apply} />
          ) : null}
          {switchTo ? (
            <View
              style={[
                styles.notice,
                { borderColor: alpha(c.accent, 0.4), backgroundColor: alpha(c.accent, 0.08) },
              ]}
              accessibilityRole="alert"
              testID="loop-occupied"
            >
              <Text variant="body">
                This message already holds a {info?.title.toLowerCase()}. Each message carries one
                component, and you can send as many component messages as you like.
              </Text>
              <Pressable
                onPress={() => void send(switchTo)}
                accessibilityRole="button"
                style={[styles.btn, { backgroundColor: c.accent }]}
              >
                <Text variant="label" tone="onAccent">
                  Send this, then start a {LOOP_COMPONENTS[switchTo.type].title.toLowerCase()}
                </Text>
              </Pressable>
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Pressable
                  onPress={() => start(switchTo.draft ?? newLoopDraft(switchTo.type))}
                  accessibilityRole="button"
                  style={[styles.btn, { flex: 1, borderWidth: 1, borderColor: c.border }]}
                >
                  <Text variant="label">Replace it</Text>
                </Pressable>
                <Pressable
                  onPress={() => setSwitchTo(null)}
                  accessibilityRole="button"
                  style={[styles.btn, { flex: 1 }]}
                >
                  <Text variant="label" tone="muted">
                    Keep editing
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}
          {view ? (
            <LoopEditor view={view} me={me} people={people} onOps={apply} mode="draft" />
          ) : (
            <TextInput
              value={freeText}
              onChangeText={setFreeText}
              multiline
              autoFocus
              placeholder="Share your ideas. Start typing or insert a template."
              placeholderTextColor={c.textSubtle}
              accessibilityLabel="Loop content"
              testID="loop-free-text"
              style={[styles.free, { color: c.text }]}
            />
          )}
          {error ? (
            <Text variant="meta" tone="danger" accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
        </ScrollView>
        <View style={[styles.bar, { borderColor: c.border, backgroundColor: c.surface }]}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.types}
            keyboardShouldPersistTaps="handled"
          >
            {LOOP_MAIN_TYPES.map((t) => {
              const on = record?.type === t;
              return (
                <Pressable
                  key={t}
                  onPress={() => insert(t)}
                  accessibilityRole="button"
                  accessibilityLabel={`Insert ${LOOP_COMPONENTS[t].title}`}
                  accessibilityState={{ selected: on }}
                  testID={`loop-insert-${t}`}
                  style={[styles.type, on && { backgroundColor: alpha(c.accent, 0.14) }]}
                >
                  <Ionicons
                    name={loopIcon(LOOP_COMPONENTS[t].icon)}
                    size={18}
                    color={on ? c.accent : c.textMuted}
                  />
                  <Text variant="label" style={{ color: on ? c.text : c.textMuted }}>
                    {LOOP_COMPONENTS[t].title}
                  </Text>
                </Pressable>
              );
            })}
            <Pressable
              onPress={moreSheet}
              accessibilityRole="button"
              accessibilityLabel="More components"
              testID="loop-more"
              style={styles.type}
            >
              <Ionicons name="ellipsis-horizontal" size={18} color={c.textMuted} />
            </Pressable>
            <Pressable
              onPress={templatesSheet}
              accessibilityRole="button"
              accessibilityLabel="Templates"
              testID="loop-templates"
              style={styles.type}
            >
              <Ionicons name="albums-outline" size={18} color={c.textMuted} />
              <Text variant="label" tone="muted">
                Templates
              </Text>
            </Pressable>
          </ScrollView>
          <Pressable
            onPress={() => void send()}
            disabled={!canSend}
            accessibilityRole="button"
            accessibilityLabel="Send component"
            testID="loop-send"
            style={[styles.send, { backgroundColor: c.accent, opacity: canSend ? 1 : 0.4 }]}
          >
            <Ionicons name="send" size={18} color={c.onAccent} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
      {sheet ? (
        <LoopSheet title={sheet.title} options={sheet.options} onClose={() => setSheet(null)} />
      ) : null}
    </Screen>
  );
}

/** Who can edit, and voting or form rules, before sending. */
function LoopDraftSettings({
  view,
  people,
  me,
  onOps,
}: {
  view: ReturnType<typeof publicLoop>;
  people: { userId: string; displayName: string }[];
  me: string;
  onOps: (ops: LoopOp[]) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const perm = view.permissions;
  const setPerm = (mode: LoopPermissionMode, editors = perm.editors) =>
    onOps([{ op: 'perm', mode, editors: mode === 'selected' ? editors : [] }]);
  const deadline = view.voting?.deadline ?? view.form?.deadline ?? null;
  const setDeadline = (at: string | null) =>
    onOps([
      view.voting
        ? { op: 'vote_rules', rules: { deadline: at } }
        : { op: 'form_rules', rules: { deadline: at } },
    ]);
  const toggle = (label: string, on: boolean, set: (v: boolean) => void) => (
    <View style={styles.switchRow} key={label}>
      <Text variant="body" style={{ flex: 1 }}>
        {label}
      </Text>
      <Switch value={on} onValueChange={set} accessibilityLabel={label} />
    </View>
  );
  return (
    <View
      style={[styles.settings, { borderColor: c.border, backgroundColor: c.surfaceSunken }]}
      testID="loop-settings-panel"
    >
      <Text variant="overline" tone="muted">
        Who can edit
      </Text>
      {(Object.keys(LOOP_PERMISSION_LABELS) as LoopPermissionMode[]).map((m) => (
        <Pressable
          key={m}
          onPress={() => setPerm(m)}
          accessibilityRole="radio"
          accessibilityState={{ checked: perm.mode === m }}
          style={styles.radioRow}
        >
          <Ionicons
            name={perm.mode === m ? 'radio-button-on' : 'radio-button-off'}
            size={20}
            color={perm.mode === m ? c.accent : c.textSubtle}
          />
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{LOOP_PERMISSION_LABELS[m].label}</Text>
            <Text variant="meta" tone="muted">
              {LOOP_PERMISSION_LABELS[m].hint}
            </Text>
          </View>
        </Pressable>
      ))}
      {perm.mode === 'selected' ? (
        <View style={styles.people}>
          {people
            .filter((p) => p.userId !== me)
            .map((p) => {
              const on = perm.editors.includes(p.userId);
              return (
                <Pressable
                  key={p.userId}
                  onPress={() =>
                    setPerm(
                      'selected',
                      on ? perm.editors.filter((x) => x !== p.userId) : [...perm.editors, p.userId],
                    )
                  }
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  style={[
                    styles.person,
                    {
                      borderColor: on ? c.accent : c.border,
                      backgroundColor: on ? alpha(c.accent, 0.12) : 'transparent',
                    },
                  ]}
                >
                  <Text variant="label">{p.displayName}</Text>
                </Pressable>
              );
            })}
        </View>
      ) : null}
      {view.voting ? (
        <>
          <Text variant="overline" tone="muted">
            Voting
          </Text>
          {toggle('People can pick more than one', view.voting.multiple, (v) =>
            onOps([{ op: 'vote_rules', rules: { multiple: v } }]),
          )}
          {toggle('Anonymous votes', view.voting.anonymous, (v) =>
            onOps([{ op: 'vote_rules', rules: { anonymous: v } }]),
          )}
          {toggle('People can change their vote', view.voting.allowChange, (v) =>
            onOps([{ op: 'vote_rules', rules: { allowChange: v } }]),
          )}
          {toggle(
            'Show results only after voting closes',
            view.voting.showResults === 'after_close',
            (v) =>
              onOps([
                { op: 'vote_rules', rules: { showResults: v ? 'after_close' : 'after_vote' } },
              ]),
          )}
          {toggle('Anyone can add options', view.voting.addOptions === 'everyone', (v) =>
            onOps([{ op: 'vote_rules', rules: { addOptions: v ? 'everyone' : 'creator' } }]),
          )}
        </>
      ) : null}
      {view.form ? (
        <>
          <Text variant="overline" tone="muted">
            Form
          </Text>
          {toggle('Everyone can see the answers', view.form.results === 'everyone', (v) =>
            onOps([{ op: 'form_rules', rules: { results: v ? 'everyone' : 'creator' } }]),
          )}
          {toggle('People can change their answers', view.form.allowChange, (v) =>
            onOps([{ op: 'form_rules', rules: { allowChange: v } }]),
          )}
        </>
      ) : null}
      {view.voting || view.form ? (
        <>
          <Text variant="overline" tone="muted">
            Closes
          </Text>
          <View style={styles.people}>
            {dueChoices(new Date()).map((ch) => {
              const iso = ch.at?.toISOString() ?? null;
              const on = iso ? deadline === iso : !deadline;
              return (
                <Pressable
                  key={ch.key}
                  onPress={() => setDeadline(iso)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  style={[
                    styles.person,
                    {
                      borderColor: on ? c.accent : c.border,
                      backgroundColor: on ? alpha(c.accent, 0.12) : 'transparent',
                    },
                  ]}
                >
                  <Text variant="label">{ch.at ? ch.label : 'Never'}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 20, fontWeight: '700', paddingVertical: 4 },
  free: { fontSize: 16, minHeight: 120, textAlignVertical: 'top' },
  notice: { borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: space.sm },
  btn: {
    minHeight: 42,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.md,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.sm,
    paddingVertical: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  types: { gap: 2, alignItems: 'center' },
  type: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: space.sm,
    borderRadius: radius.md,
  },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  settings: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.sm,
  },
  radioRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
  people: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  person: {
    minHeight: 34,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    justifyContent: 'center',
  },
});
