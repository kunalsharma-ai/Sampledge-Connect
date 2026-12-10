import { Ionicons } from '@expo/vector-icons';
import { CameraView, scanFromURLAsync, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from '../../components/Text';
import { useOpenScanned } from '../../components/scan/openScanned';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

const FRAME = 250;

/** Camera scanner: flashlight, front/back camera, a picture from the gallery, or a pasted link. */
export default function Scanner() {
  const { theme } = useTheme();
  const c = theme.colors;
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [facing, setFacing] = useState<'back' | 'front'>('back');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [paste, setPaste] = useState('');
  const handled = useRef(false);
  const open = useOpenScanned();
  const line = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(line, {
          toValue: 1,
          duration: 1600,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(line, {
          toValue: 0,
          duration: 1600,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [line]);

  const handle = async (data: string) => {
    if (handled.current) return;
    handled.current = true;
    setBusy(true);
    const err = await open(data);
    setBusy(false);
    if (err) {
      setError(err);
      setTimeout(() => (handled.current = false), 1500);
    }
  };

  const fromGallery = async () => {
    setError(null);
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (r.canceled || !r.assets[0]) return;
    setBusy(true);
    try {
      const found = await scanFromURLAsync(r.assets[0].uri, ['qr']);
      if (!found[0]) setError('No QR code found in that picture. Try a sharper or closer one.');
      else {
        handled.current = false;
        await handle(found[0].data);
      }
    } catch {
      setError('Could not read that picture.');
    } finally {
      setBusy(false);
    }
  };

  const granted = permission?.granted;
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <Stack.Screen options={{ headerShown: false }} />
      {granted ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing={facing}
          enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={busy ? undefined : (r) => void handle(r.data)}
        />
      ) : null}
      <View
        style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }]}
        pointerEvents="none"
      />
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <View style={styles.top}>
          <RoundButton icon="close" label="Close" onPress={() => router.back()} />
          <Text variant="heading" style={{ color: '#fff' }}>
            Scan a QR code
          </Text>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <RoundButton
              icon={torch ? 'flashlight' : 'flashlight-outline'}
              label={torch ? 'Flashlight off' : 'Flashlight on'}
              onPress={() => setTorch((v) => !v)}
              active={torch}
              disabled={!granted || facing === 'front'}
            />
            <RoundButton
              icon="camera-reverse-outline"
              label="Switch camera"
              onPress={() => setFacing((f) => (f === 'back' ? 'front' : 'back'))}
              disabled={!granted}
            />
          </View>
        </View>

        <View style={styles.middle}>
          <View style={styles.frame}>
            {(['tl', 'tr', 'bl', 'br'] as const).map((k) => (
              <View key={k} style={[styles.corner, styles[k], { borderColor: '#fff' }]} />
            ))}
            {granted ? (
              <Animated.View
                style={[
                  styles.line,
                  {
                    backgroundColor: c.accent,
                    shadowColor: c.accent,
                    transform: [
                      {
                        translateY: line.interpolate({
                          inputRange: [0, 1],
                          outputRange: [12, FRAME - 12],
                        }),
                      },
                    ],
                  },
                ]}
              />
            ) : (
              <View style={styles.ask}>
                <Ionicons name="camera-outline" size={34} color="#fff" />
                <Text variant="label" style={{ color: '#fff', textAlign: 'center' }}>
                  {permission && !permission.canAskAgain
                    ? 'Camera access is off. Turn it on in Settings, or pick a picture.'
                    : 'Allow the camera to scan codes'}
                </Text>
                <Pressable
                  onPress={() =>
                    permission && !permission.canAskAgain
                      ? void Linking.openSettings()
                      : void requestPermission()
                  }
                  accessibilityRole="button"
                  style={[styles.pill, { backgroundColor: c.accent }]}
                >
                  <Text variant="label" tone="onAccent">
                    {permission && !permission.canAskAgain ? 'Open Settings' : 'Allow camera'}
                  </Text>
                </Pressable>
              </View>
            )}
          </View>
          <Text variant="label" style={{ color: '#fff', marginTop: space.lg, textAlign: 'center' }}>
            {busy ? 'Opening…' : 'Point at a SampConnect QR code. It opens by itself.'}
          </Text>
          {busy ? <ActivityIndicator color="#fff" style={{ marginTop: space.sm }} /> : null}
          {error ? (
            <View
              style={[styles.error, { backgroundColor: alpha(c.danger, 0.9) }]}
              accessibilityLiveRegion="polite"
            >
              <Ionicons name="alert-circle" size={16} color="#fff" />
              <Text variant="label" style={{ color: '#fff', flex: 1 }}>
                {error}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.bottom}>
          <Pressable
            onPress={() => void fromGallery()}
            accessibilityRole="button"
            style={[styles.pill, styles.gallery]}
          >
            <Ionicons name="images-outline" size={18} color="#fff" />
            <Text variant="label" style={{ color: '#fff' }}>
              {Platform.OS === 'web' ? 'Upload a picture' : 'From gallery'}
            </Text>
          </Pressable>
          <View style={styles.pasteRow}>
            <TextInput
              value={paste}
              onChangeText={setPaste}
              placeholder="Or paste a profile link"
              placeholderTextColor="rgba(255,255,255,0.6)"
              autoCapitalize="none"
              autoCorrect={false}
              onSubmitEditing={() => {
                handled.current = false;
                void handle(paste);
              }}
              style={styles.paste}
              accessibilityLabel="Profile link"
            />
            <Pressable
              onPress={() => {
                handled.current = false;
                void handle(paste);
              }}
              disabled={!paste.trim()}
              accessibilityRole="button"
              style={[styles.pill, { backgroundColor: c.accent, opacity: paste.trim() ? 1 : 0.5 }]}
            >
              <Text variant="label" tone="onAccent">
                Open
              </Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}

function RoundButton({
  icon,
  label,
  onPress,
  active,
  disabled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[
        styles.round,
        {
          backgroundColor: active ? '#FACC15' : 'rgba(255,255,255,0.16)',
          opacity: disabled ? 0.4 : 1,
        },
      ]}
    >
      <Ionicons name={icon} size={20} color={active ? '#000' : '#fff'} />
    </Pressable>
  );
}

const C = 34;
const styles = StyleSheet.create({
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
  },
  round: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl },
  frame: { width: FRAME, height: FRAME },
  corner: { position: 'absolute', width: C, height: C },
  tl: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 18 },
  tr: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 18 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 18 },
  br: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: 18,
  },
  line: {
    position: 'absolute',
    left: 14,
    right: 14,
    height: 3,
    borderRadius: 2,
    shadowOpacity: 0.9,
    shadowRadius: 8,
  },
  ask: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
    padding: space.lg,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  error: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.md,
    padding: space.md,
    marginTop: space.lg,
  },
  bottom: { padding: space.lg, gap: space.md },
  gallery: { alignSelf: 'center', backgroundColor: 'rgba(255,255,255,0.16)' },
  pasteRow: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  paste: {
    flex: 1,
    color: '#fff',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 15,
  },
});
