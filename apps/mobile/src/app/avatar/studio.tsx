import { Stack, router, useLocalSearchParams, useNavigation, usePreventRemove } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import { AvatarPage } from '../../components/avatar/AvatarPage';
import type { AvatarNote, AvatarPageHandle } from '../../components/avatar/avatarPageTypes';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { useAvatarApi } from '../../lib/avatar';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { withSection } from '../../ui/section';

/**
 * The 3D studio on the phone: the same live person, wardrobe and moves as the web
 * (docs/avatar-studio.md → The phone). The page asks, the app saves.
 */
function AvatarStudio3d() {
  const { theme } = useTheme();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const api = useAvatarApi();
  const navigation = useNavigation();
  const page = useRef<AvatarPageHandle>(null);
  const [state, setState] = useState<'loading' | 'open' | 'failed'>('loading');
  const [dirty, setDirty] = useState(false);

  usePreventRemove(dirty, ({ data }) =>
    Alert.alert('Leave without saving?', 'The changes to your avatar will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]),
  );

  const hear = async (n: AvatarNote) => {
    const tell = page.current?.tell;
    if (n.leave) return router.back();
    if (n.dirty !== undefined) return setDirty(n.dirty);
    try {
      if (n.ready) {
        const s = await api.me();
        setState('open');
        return tell?.({
          to: 'open',
          spec: s.avatar,
          looks: s.looks.length,
          moving: s.privacy.animate !== false,
          ...(tab ? { tab } : {}),
        });
      }
      if (n.save) {
        const s = await api.save(n.save);
        if (s.usedAsPhoto && s.privacy.syncPhoto && n.photo) await api.useAsPhoto(n.photo);
        tell?.({ to: 'saved', what: 'Avatar saved', looks: s.looks.length });
      } else if (n.look) {
        const s = await api.addLook(n.look.name, n.look.spec);
        tell?.({ to: 'saved', what: `Saved “${n.look.name}”`, looks: s.looks.length });
      }
    } catch (e) {
      if (n.ready) setState('failed');
      else tell?.({ to: 'failed', message: (e as Error).message });
    }
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: '3D Avatar Studio', gestureEnabled: !dirty }} />
      {state === 'failed' ? (
        <EmptyState
          icon="body-outline"
          title="The 3D studio could not be loaded"
          body="It needs a connection. Check it and try again."
        >
          <Button title="Try again" onPress={() => setState('loading')} />
        </EmptyState>
      ) : (
        <>
          <AvatarPage
            ref={page}
            query={`?studio=1&mode=${theme.dark ? 'dark' : 'light'}`}
            onNote={(n) => void hear(n)}
            onFail={() => setState('failed')}
          />
          {state === 'loading' ? (
            <View
              style={[
                StyleSheet.absoluteFill,
                { justifyContent: 'center', backgroundColor: theme.colors.background },
              ]}
            >
              <ActivityIndicator color={theme.colors.accent} accessibilityLabel="Loading" />
            </View>
          ) : null}
        </>
      )}
    </Screen>
  );
}

export default withSection('avatar', AvatarStudio3d);
