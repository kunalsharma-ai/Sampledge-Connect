import type { GroupInvitePreview } from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Button } from '../../components/Button';
import { GroupIconView } from '../../components/GroupIcon';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

/** Opening a group invite link: see the group, then join it (docs/groups.md). */
export default function JoinGroup() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { theme } = useTheme();
  const { engine } = useWorkspace();
  const [p, setP] = useState<GroupInvitePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    engine
      .previewGroupInvite(code)
      .then(setP, (e: unknown) =>
        setError(
          e instanceof Error && /not found/i.test(e.message)
            ? 'This invite link is no longer valid. Ask a group admin for a new one.'
            : e instanceof Error
              ? e.message
              : String(e),
        ),
      );
  }, [engine, code]);
  const open = (id: string) => {
    router.dismissAll();
    router.push({ pathname: '/conversation/[id]', params: { id } });
  };
  const others = p ? p.memberCount - p.memberNames.length : 0;
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Join group' }} />
      <View style={{ padding: space.xl, gap: space.md, alignItems: 'center' }}>
        {error ? (
          <Text tone="danger">{error}</Text>
        ) : !p ? (
          <ActivityIndicator color={theme.colors.accent} />
        ) : (
          <>
            <GroupIconView icon={p.icon ?? undefined} name={p.name ?? 'Group'} size={96} />
            <Text variant="title">{p.name ?? 'Group'}</Text>
            <Text variant="meta" tone="muted">
              Group · {p.memberCount} member{p.memberCount === 1 ? '' : 's'}
            </Text>
            {p.topic ? (
              <Text tone="muted" style={{ textAlign: 'center' }}>
                {p.topic}
              </Text>
            ) : null}
            <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
              {p.memberNames.join(', ')}
              {others > 0 ? ` and ${others} other${others === 1 ? '' : 's'}` : ''}
            </Text>
            <Button
              title={p.alreadyMember ? 'Open group' : 'Join group'}
              busy={busy}
              onPress={() => {
                if (p.alreadyMember) return open(p.conversationId);
                setBusy(true);
                engine
                  .joinGroupInvite(code)
                  .then((c) => open(c.conversationId))
                  .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
                  .finally(() => setBusy(false));
              }}
              style={{ alignSelf: 'stretch' }}
            />
          </>
        )}
      </View>
    </Screen>
  );
}
