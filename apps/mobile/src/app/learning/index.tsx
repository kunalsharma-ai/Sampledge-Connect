import { Stack, router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState, type ElementRef } from 'react';
import { BackHandler } from 'react-native';
import { WebView } from 'react-native-webview';
import { RankCard } from '../../components/rankings/RankCard';
import { Screen } from '../../components/Screen';
import { useFeatureShown } from '../../lib/features';
import { learnAnswer, readLearnAsk } from '../../lib/learnBridge';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../../components/Button';
import { EmptyState } from '../../ui/EmptyState';
import { withSection } from '../../ui/section';
import { openAddress } from '../../lib/openAddress';

/** The explorers' own night, also behind the phone's status bar. */
const SPACE = '#030817';

const HUBS = {
  knowledge: { name: 'Knowledge Hub', icon: 'book' },
  notes: { name: 'My Notes', icon: 'bookmarks' },
  discovery: { name: 'Discovery Hub', icon: 'earth' },
  languages: { name: 'Language Universe', icon: 'language' },
} as const;

/**
 * My Library (docs/learning-hub.md → The phone), one of its sections: the web app's own globe and country pages, so
 * the map, the facts and the gestures are the same everywhere. For what is personal (saved things,
 * quizzes) the page asks the app, and the app makes the request: the page never gets a token.
 */
function LearningHub() {
  const asked = useLocalSearchParams<{ hub?: string }>().hub;
  const hub =
    asked === 'knowledge' || asked === 'notes' || asked === 'languages' ? asked : 'discovery';
  const { name, icon } = HUBS[hub];
  const web = useRef<ElementRef<typeof WebView>>(null);
  const { theme } = useTheme();
  const { engine } = useWorkspace();
  const base = (useApp().session?.serverUrl ?? '').replace(/\/+$/, '').replace(/\/api$/, '');
  const globe = useFeatureShown('learning.globe');
  const games = useFeatureShown('brain.arena');
  const quiz = useFeatureShown('learning.quiz');
  const [failed, setFailed] = useState(false);
  /** World Explorer or Solar Explorer is open: they get the whole screen. */
  const [full, setFull] = useState(false);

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

  // The console changed the hub: the page asks again.
  useEffect(
    () =>
      engine.events.on('learning', () =>
        web.current?.injectJavaScript(`window.dispatchEvent(new Event('learning:changed'));true;`),
      ),
    [engine],
  );
  const answer = async (text: string) => {
    const ask = readLearnAsk(text);
    if (!ask) return;
    const script = await engine.learning(ask.method, ask.path, ask.body).then(
      (data) => learnAnswer(ask.id, true, data),
      (e: Error) => learnAnswer(ask.id, false, e.message),
    );
    web.current?.injectJavaScript(script);
  };

  if (failed || !base)
    return (
      <Screen edges={['bottom']}>
        <EmptyState
          icon={icon}
          title={`${name} could not be loaded`}
          body="Check your connection and try again."
        >
          <Button title="Try again" onPress={() => setFailed(false)} />
        </EmptyState>
      </Screen>
    );
  return (
    <Screen
      edges={full ? ['top', 'bottom', 'left', 'right'] : ['bottom']}
      style={full ? { backgroundColor: SPACE } : undefined}
    >
      <Stack.Screen options={{ headerShown: !full, title: name }} />
      {full ? (
        <StatusBar style="light" />
      ) : hub !== 'discovery' ? null : (
        <RankCard board="learning" slim />
      )}
      <WebView
        ref={web}
        source={{
          uri: `${base}/world?hub=${hub}&mode=${theme.dark ? 'dark' : 'light'}&globe=${globe ? 1 : 0}&games=${games ? 1 : 0}&quiz=${quiz ? 1 : 0}&me=1`,
        }}
        onMessage={(e) => {
          if (e.nativeEvent.data === 'full') setFull(true);
          else if (e.nativeEvent.data === 'window') setFull(false);
          else if (e.nativeEvent.data === 'games') router.push('/brain' as Href);
          else if (e.nativeEvent.data === 'leave') router.back();
          else if (e.nativeEvent.url.startsWith(`${base}/world`)) void answer(e.nativeEvent.data);
        }}
        // Sources open in the phone's browser; the hub itself never leaves this server.
        onShouldStartLoadWithRequest={(r) => {
          if (r.url.startsWith(`${base}/`) || r.url === 'about:blank') return true;
          if (r.url.startsWith('https://')) void openAddress(r.url);
          return false;
        }}
        setSupportMultipleWindows={false}
        onError={() => setFailed(true)}
        onHttpError={(e) => e.nativeEvent.statusCode >= 400 && setFailed(true)}
        // A page that starts again always starts with the app's bar.
        onLoadStart={() => setFull(false)}
        startInLoadingState
        style={{ flex: 1, backgroundColor: full ? SPACE : theme.colors.background }}
      />
    </Screen>
  );
}

export default withSection('learning', LearningHub);
