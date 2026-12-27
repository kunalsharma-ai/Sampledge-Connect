import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useRef, useState, type ElementRef } from 'react';
import { BackHandler, Linking } from 'react-native';
import { WebView } from 'react-native-webview';
import { Screen } from '../../components/Screen';
import { useFeatureShown } from '../../lib/features';
import { useApp } from '../../state/AppProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../../components/Button';
import { EmptyState } from '../../ui/EmptyState';
import { withSection } from '../../ui/section';

/**
 * Learning Hub (docs/learning-hub.md → The phone): the web app's own globe and country pages, so
 * the map, the facts and the gestures are the same everywhere. Facts are public; nothing private
 * is sent to the page.
 */
function LearningHub() {
  const web = useRef<ElementRef<typeof WebView>>(null);
  const { theme } = useTheme();
  const base = (useApp().session?.serverUrl ?? '').replace(/\/+$/, '').replace(/\/api$/, '');
  const globe = useFeatureShown('learning.globe');
  const games = useFeatureShown('brain.arena');
  const [failed, setFailed] = useState(false);

  // Android's Back goes back inside the hub first; the page says when there is nothing left.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (!web.current) return false;
        web.current.injectJavaScript(`window.dispatchEvent(new Event('learn:back'));true;`);
        return true;
      });
      return () => sub.remove();
    }, []),
  );

  if (failed || !base)
    return (
      <Screen edges={['bottom']}>
        <EmptyState
          icon="earth"
          title="Learning Hub could not be loaded"
          body="Check your connection and try again."
        >
          <Button title="Try again" onPress={() => setFailed(false)} />
        </EmptyState>
      </Screen>
    );
  return (
    <Screen edges={['bottom']}>
      <WebView
        ref={web}
        source={{
          uri: `${base}/world?mode=${theme.dark ? 'dark' : 'light'}&globe=${globe ? 1 : 0}&games=${games ? 1 : 0}`,
        }}
        onMessage={(e) => {
          if (e.nativeEvent.data === 'games') router.push('/brain' as Href);
          else if (e.nativeEvent.data === 'leave') router.back();
        }}
        // Sources open in the phone's browser; the hub itself never leaves this server.
        onShouldStartLoadWithRequest={(r) => {
          if (r.url.startsWith(`${base}/`) || r.url === 'about:blank') return true;
          if (r.url.startsWith('https://')) void Linking.openURL(r.url);
          return false;
        }}
        setSupportMultipleWindows={false}
        onError={() => setFailed(true)}
        onHttpError={(e) => e.nativeEvent.statusCode >= 400 && setFailed(true)}
        startInLoadingState
        style={{ flex: 1, backgroundColor: theme.colors.background }}
      />
    </Screen>
  );
}

export default withSection('learning', LearningHub);
