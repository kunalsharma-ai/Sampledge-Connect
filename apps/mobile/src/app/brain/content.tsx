import { type PackSummary } from '@sampledge/contracts';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const STATUS = { draft: 'Draft', published: 'Published', archived: 'Unpublished' } as const;

/**
 * Owner's arena content on the phone (docs/brain-arena.md → Content packs): see every pack and
 * publish or unpublish it. Writing questions and passages is on the web.
 */
function BrainContent() {
  const { engine } = useWorkspace();
  const { theme } = useTheme();
  const c = theme.colors;
  const [list, setList] = useState<PackSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    engine
      .gamesHub<PackSummary[]>('GET', '/v1/brain/packs')
      .then(setList)
      .catch((e) => setError((e as Error).message));
  }, [engine]);
  useEffect(load, [load]);
  const act = async (id: string, what: 'publish' | 'unpublish') => {
    try {
      await engine.gamesHub('POST', `/v1/brain/packs/${id}/${what}`);
      setError(null);
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'Arena content' }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 96 }}>
        <Text tone="muted">
          Your workspace’s own quizzes and typing tests. People see a pack only after you publish
          it. Write and edit packs in SampConnect on the web.
        </Text>
        {error ? <Text tone="danger">{error}</Text> : null}
        {!list ? (
          <Text tone="muted">Loading…</Text>
        ) : !list.length ? (
          <Text tone="muted">No packs yet.</Text>
        ) : (
          list.map((p) => (
            <View
              key={p.id}
              style={[styles.row, { backgroundColor: c.surface, borderColor: c.border }]}
              testID="pack-row"
            >
              <Text style={{ fontSize: 26 }}>{p.kind === 'quiz' ? '🏢' : '⌨️'}</Text>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong">{p.title}</Text>
                <Text variant="meta" tone="muted">
                  {STATUS[p.status]} · {p.items} {p.kind === 'quiz' ? 'question' : 'passage'}
                  {p.items === 1 ? '' : 's'}
                  {p.version ? ` · v${p.version}` : ''} · {p.plays} plays
                </Text>
                {p.source === 'ai' ? (
                  <Text variant="meta" tone="danger">
                    AI draft: check every item before publishing
                  </Text>
                ) : null}
                {p.changed && p.status === 'published' ? (
                  <Text variant="meta" tone="muted">
                    Edited since it was published
                  </Text>
                ) : null}
              </View>
              {p.status !== 'published' || p.changed ? (
                <Button title="Publish" onPress={() => void act(p.id, 'publish')} />
              ) : (
                <Button
                  title="Unpublish"
                  kind="quiet"
                  onPress={() => void act(p.id, 'unpublish')}
                />
              )}
            </View>
          ))
        )}
      </ScrollView>
    </Screen>
  );
}
export default withSection('games', BrainContent);

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
