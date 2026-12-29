import { isJitsiLeftEvent } from '@sampledge/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { Text } from '../components/Text';
import {
  JITSI_BRIDGE_SCRIPT,
  bridgeCamera,
  bridgeEvent,
  bridgeVoice,
  pageMessageScript,
  type JitsiCamera,
} from './jitsiBridge';
import { useJitsiCamera } from './useJitsiCamera';
import { attachJitsiVoice, jitsiVoiceFailed } from './voiceEffects';

/**
 * The organization's Jitsi Meet server (branded as SampConnect) in a WebView. Camera and
 * microphone are granted to the page because the app already holds those permissions for
 * calls; Jitsi's own hang-up button ends the call screen.
 */
export function JitsiCallView({
  url,
  onLeft,
  onCamera,
}: {
  url: string;
  onLeft: () => void;
  onCamera?: (camera: JitsiCamera) => void;
}) {
  const [loading, setLoading] = useState(true);
  const left = useRef(false);
  const web = useRef<{ injectJavaScript: (script: string) => void } | null>(null);
  const detach = useRef<(() => void) | null>(null);
  useEffect(() => () => detach.current?.(), []);
  const post = useCallback((m: object) => web.current?.injectJavaScript(pageMessageScript(m)), []);
  const [camera, setCamera] = useState<JitsiCamera | null>(null);
  useJitsiCamera(!!camera?.ready, post);
  const heard = useRef(onCamera);
  heard.current = onCamera;
  useEffect(() => {
    if (camera) heard.current?.(camera);
  }, [camera]);
  return (
    <View style={styles.fill}>
      <WebView
        ref={(w: { injectJavaScript: (script: string) => void } | null) => {
          web.current = w;
        }}
        source={{ uri: url }}
        style={styles.fill}
        originWhitelist={['https://*', 'http://*']}
        javaScriptEnabled
        domStorageEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grant"
        allowsFullscreenVideo
        injectedJavaScriptBeforeContentLoaded={JITSI_BRIDGE_SCRIPT}
        onLoadEnd={() => setLoading(false)}
        onPermissionRequest={(e: { grant?: (r?: string[]) => void; resources?: string[] }) =>
          e.grant?.(e.resources)
        }
        onMessage={(e) => {
          const voice = bridgeVoice(e.nativeEvent.data);
          if (voice === 'ready') {
            detach.current?.();
            detach.current = attachJitsiVoice(post);
          } else if (voice === 'failed') jitsiVoiceFailed();
          const cam = bridgeCamera(e.nativeEvent.data);
          if (cam) setCamera(cam);
          const name = bridgeEvent(e.nativeEvent.data);
          if (isJitsiLeftEvent(name) && !left.current) {
            left.current = true;
            onLeft();
          }
        }}
        // Links in the page (help, terms) must not replace the call.
        setSupportMultipleWindows={false}
        testID="jitsi-webview"
      />
      {loading ? (
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          <ActivityIndicator color="#FFFFFF" />
          <Text variant="meta" style={{ color: 'rgba(255,255,255,0.7)' }}>
            Connecting to your call server…
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#080F1F' },
  center: { alignItems: 'center', justifyContent: 'center', gap: 8 },
});
