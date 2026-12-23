import { Ionicons } from '@expo/vector-icons';
import {
  KH_ROLE_LABEL,
  KH_SHARE_ROLES,
  type KhShareRole,
  type KhShares,
  type KhShareTarget,
  type SetKhSharesRequest,
} from '@sampledge/contracts';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Avatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { Chips } from '../../components/Chips';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import { useKh } from '../../state/useKnowledge';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const ROLES = KH_SHARE_ROLES.map((key) => ({ key, label: KH_ROLE_LABEL[key].name }));
const keyOf = (t: { type: string; id: string }) => `${t.type}:${t.id}`;

/** Who may open a note, page or notebook, and what they may do (needs a connection). */
function ShareKnowledge() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const path = `/v1/knowledge/items/${id}/shares`;
  const { data, loading, error, setData } = useKh<KhShares>(path);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<KhShareTarget[]>([]);
  const [picked, setPicked] = useState<KhShareTarget[]>([]);
  const [role, setRole] = useState<KhShareRole>('editor');
  const [changing, setChanging] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const manage = !!data?.canManage;

  useEffect(() => {
    if (!manage) return;
    let off = false;
    const t = setTimeout(
      () =>
        void engine
          .khServer<KhShareTarget[]>(
            `/v1/knowledge/share-targets?q=${encodeURIComponent(q.trim())}`,
          )
          .then(
            (l) => !off && setFound(l),
            (e: Error) => !off && setProblem(e.message),
          ),
      250,
    );
    return () => {
      off = true;
      clearTimeout(t);
    };
  }, [engine, q, manage]);

  const change = async (body: SetKhSharesRequest) => {
    setBusy(true);
    setProblem(null);
    try {
      const next = await engine.khSend<KhShares>('PUT', path, body);
      await engine.khSetCached(path, next);
      setData(next);
      setPicked([]);
      setQ('');
      void engine.refreshKnowledge([id]);
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const has = new Set((data?.shares ?? []).map(keyOf));
  const options = found.filter(
    (t) => !has.has(keyOf(t)) && !picked.some((p) => keyOf(p) === keyOf(t)),
  );
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Share' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, paddingBottom: 120, gap: space.md }}
        keyboardShouldPersistTaps="handled"
      >
        <Text variant="heading">{title || 'Untitled'}</Text>
        <Text variant="meta" tone="muted">
          Only the people here can open it. Workspace admins can’t.
        </Text>
        {problem || (error && !data) ? (
          <Text variant="meta" tone="danger" accessibilityRole="alert">
            {problem ?? error}
          </Text>
        ) : null}
        {manage ? (
          <>
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder="Add people, groups or chats"
              placeholderTextColor={c.textSubtle}
              accessibilityLabel="Add people, groups or chats"
              style={[styles.input, { color: c.text, borderColor: c.border }]}
            />
            {picked.length ? (
              <Chips
                options={picked.map((p) => ({ key: keyOf(p), label: `${p.name}  ✕` }))}
                selected={picked.map(keyOf)}
                multi
                label="Chosen. Tap to remove"
                onToggle={(k) => setPicked((l) => l.filter((p) => keyOf(p) !== k))}
              />
            ) : null}
            <Glass>
              {options.slice(0, 6).map((t) => (
                <Row
                  key={keyOf(t)}
                  name={t.name}
                  sub={t.detail}
                  uri={t.avatarUrl}
                  icon="add-circle-outline"
                  onPress={() => setPicked((l) => [...l, t])}
                />
              ))}
              {!options.length ? (
                <Text variant="meta" tone="subtle" style={{ padding: space.md }}>
                  Nobody else matches.
                </Text>
              ) : null}
            </Glass>
            {picked.length ? (
              <>
                <Chips
                  options={ROLES}
                  selected={[role]}
                  onToggle={setRole}
                  label="What they may do"
                />
                <Text variant="meta" tone="muted">
                  {KH_ROLE_LABEL[role].can}. They get a notification.
                </Text>
                <Button
                  title="Share"
                  icon="people-outline"
                  busy={busy}
                  onPress={() =>
                    void change({ set: picked.map((p) => ({ type: p.type, id: p.id, role })) })
                  }
                />
              </>
            ) : null}
          </>
        ) : null}
        <Text variant="overline" tone="subtle">
          Who has access
        </Text>
        <Glass>
          {data ? (
            <>
              <Row name={data.owner.name} sub="Owner" uri={data.owner.avatarUrl} />
              {data.inherited.map((s) => (
                <Row
                  key={`i-${keyOf(s)}`}
                  name={s.name}
                  sub={`${KH_ROLE_LABEL[s.role].name} · from ${s.from}`}
                  uri={s.avatarUrl}
                />
              ))}
              {data.shares.map((s) => (
                <View key={keyOf(s)}>
                  <Row
                    name={s.name}
                    sub={KH_ROLE_LABEL[s.role].name}
                    uri={s.avatarUrl}
                    icon={manage ? 'ellipsis-horizontal' : undefined}
                    onPress={
                      manage
                        ? () => setChanging((k) => (k === keyOf(s) ? null : keyOf(s)))
                        : undefined
                    }
                  />
                  {changing === keyOf(s) ? (
                    <View style={{ padding: space.md, gap: space.sm }}>
                      <Chips
                        options={ROLES}
                        selected={[s.role]}
                        label={`What ${s.name} may do`}
                        onToggle={(r) =>
                          void change({ set: [{ type: s.type, id: s.id, role: r }], notify: false })
                        }
                      />
                      <Button
                        title="Take access away"
                        kind="danger"
                        busy={busy}
                        onPress={() => void change({ remove: [{ type: s.type, id: s.id }] })}
                      />
                    </View>
                  ) : null}
                </View>
              ))}
            </>
          ) : (
            <Text variant="meta" tone="subtle" style={{ padding: space.md }}>
              {loading ? 'Loading…' : 'Connect to see who has access.'}
            </Text>
          )}
        </Glass>
      </ScrollView>
    </Screen>
  );
}

function Row({
  name,
  sub,
  uri,
  icon,
  onPress,
}: {
  name: string;
  sub: string;
  uri?: string | null;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress?: () => void;
}) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${name}. ${sub}`}
      style={styles.row}
    >
      <Avatar name={name} uri={uri} size={36} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="label" numberOfLines={1}>
          {name}
        </Text>
        <Text variant="meta" tone="subtle" numberOfLines={1}>
          {sub}
        </Text>
      </View>
      {icon ? <Ionicons name={icon} size={22} color={theme.colors.accent} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: space.md,
    fontSize: 16,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
});

export default withSection('knowledge', ShareKnowledge);
