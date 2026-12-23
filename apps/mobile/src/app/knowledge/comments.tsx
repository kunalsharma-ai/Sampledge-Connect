import { khRoleAtLeast, type KhComment, type KhRole } from '@sampledge/contracts';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Avatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import { useKh, useKhDraft } from '../../state/useKnowledge';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

/** What people say about a note or page. New ones need a connection; the text is kept until then. */
function KnowledgeComments() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const { id, title, role } = useLocalSearchParams<{ id: string; title?: string; role?: string }>();
  const path = `/v1/knowledge/items/${id}/comments`;
  const { data, loading, error, reload } = useKh<KhComment[]>(path);
  const [text, setText] = useKhDraft(`comment|${id}`);
  const [replyTo, setReplyTo] = useState<KhComment | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(null);
    try {
      await fn();
      await reload();
      return true;
    } catch (e) {
      setProblem((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const send = async () => {
    const body = { text: text.trim(), parentId: replyTo?.commentId ?? null };
    if (await run(() => engine.khSend('POST', path, body))) {
      setText('');
      setReplyTo(null);
    }
  };

  const all = data ?? [];
  const threads = all
    .filter((x) => !x.parentId)
    .map((x) => [x, ...all.filter((r) => r.parentId === x.commentId)]);
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Comments' }} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={{ padding: space.lg, gap: space.md }}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void reload()} />}
          keyboardShouldPersistTaps="handled"
        >
          <Text variant="heading">{title || 'Untitled'}</Text>
          {threads.map((t) => (
            <Glass key={t[0]!.commentId}>
              {t.map((x, i) => (
                <View
                  key={x.commentId}
                  style={[styles.row, i > 0 && { paddingLeft: space.lg + space.md }]}
                >
                  <Avatar name={x.name} uri={x.avatarUrl} size={32} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="label">
                      {x.name}
                      {x.resolvedAt ? ' · Resolved' : ''}
                    </Text>
                    {x.quote ? (
                      <Text variant="meta" tone="subtle" numberOfLines={2}>
                        “{x.quote}”
                      </Text>
                    ) : null}
                    <Text variant="body" selectable>
                      {x.text}
                    </Text>
                    <Text variant="meta" tone="subtle">
                      {new Date(x.createdAt).toLocaleString(undefined, {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </Text>
                  </View>
                </View>
              ))}
              {khRoleAtLeast((role ?? 'viewer') as KhRole, 'commenter') ? (
                <View style={styles.actions}>
                  <Button title="Reply" kind="quiet" onPress={() => setReplyTo(t[0]!)} />
                  <Button
                    title={t[0]!.resolvedAt ? 'Open again' : 'Resolve'}
                    kind="quiet"
                    disabled={busy}
                    onPress={() =>
                      void run(() =>
                        engine.khSend('PUT', `${path}/${t[0]!.commentId}`, {
                          resolved: !t[0]!.resolvedAt,
                        }),
                      )
                    }
                  />
                </View>
              ) : null}
            </Glass>
          ))}
          {!threads.length ? (
            <Text variant="meta" tone="subtle">
              {loading && !data ? 'Loading…' : (error ?? 'No comments yet.')}
            </Text>
          ) : null}
        </ScrollView>
        {khRoleAtLeast((role ?? 'viewer') as KhRole, 'commenter') ? (
          <View style={[styles.box, { borderColor: c.border, backgroundColor: c.surfaceRaised }]}>
            {problem ? (
              <Text variant="meta" tone="danger" accessibilityRole="alert">
                {problem}
              </Text>
            ) : null}
            {replyTo ? (
              <Text variant="meta" tone="subtle" onPress={() => setReplyTo(null)}>
                Replying to {replyTo.name} · tap to cancel
              </Text>
            ) : null}
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Write a comment"
              placeholderTextColor={c.textSubtle}
              accessibilityLabel="Write a comment"
              multiline
              maxLength={5000}
              style={[styles.input, { color: c.text, borderColor: c.border }]}
            />
            <Button
              title={replyTo ? 'Reply' : 'Comment'}
              busy={busy}
              disabled={!text.trim()}
              onPress={() => void send()}
            />
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md, padding: space.md },
  actions: { flexDirection: 'row', gap: space.sm, padding: space.md, paddingTop: 0 },
  box: { borderTopWidth: StyleSheet.hairlineWidth, padding: space.md, gap: space.sm },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: space.md,
    fontSize: 16,
    maxHeight: 120,
  },
});

export default withSection('knowledge', KnowledgeComments);
