import {
  EMOJI_GROUPS,
  GROUP_ICON_COLORS,
  GROUP_ICON_EMOJI_SUGGESTIONS,
  GROUP_PICTURES,
  type GroupIconColorId,
} from '@sampledge/contracts';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as RNText,
  View,
} from 'react-native';
import { prepareAvatar } from '../lib/avatarImage';
import { GROUP_PICTURE_SOURCES } from '../lib/groupPictures';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Button } from './Button';
import { GroupIconView, type GroupIconDraft } from './GroupIcon';
import { Text } from './Text';

type Tab = 'photo' | 'pictures' | 'emoji';

/**
 * Choose a group icon: take or pick a photo (any picture on the phone), one of SampConnect's
 * pictures, or an emoji on a colour (docs/groups.md). `onPick(null)` removes it.
 */
export function GroupIconSheet({
  visible,
  current,
  name,
  onPick,
  onClose,
}: {
  visible: boolean;
  current: Parameters<typeof GroupIconView>[0]['icon'];
  name: string;
  onPick: (icon: GroupIconDraft) => void;
  onClose: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [tab, setTab] = useState<Tab>('emoji');
  const [emoji, setEmoji] = useState(current?.kind === 'emoji' ? current.emoji : '🎉');
  const [color, setColor] = useState<GroupIconColorId>(
    current?.kind === 'emoji' ? (current.color as GroupIconColorId) : 'emerald',
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const usePhoto = async (camera: boolean) => {
    setError(null);
    const opts: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
    };
    if (camera) {
      const p = await ImagePicker.requestCameraPermissionsAsync();
      if (!p.granted) return setError('Allow the camera in Settings to take a photo.');
    }
    const r = camera
      ? await ImagePicker.launchCameraAsync(opts)
      : await ImagePicker.launchImageLibraryAsync(opts);
    const a = r.canceled ? null : r.assets[0];
    if (!a) return;
    setBusy(true);
    try {
      onPick({ kind: 'image', image: await prepareAvatar(a.uri, a.width, a.height) });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const usePicture = async (id: keyof typeof GROUP_PICTURE_SOURCES) => {
    setBusy(true);
    setError(null);
    try {
      const src = Image.resolveAssetSource(GROUP_PICTURE_SOURCES[id]);
      if (!src) throw new Error('This picture couldn’t be opened.');
      onPick({
        kind: 'image',
        image: await prepareAvatar(src.uri, src.width ?? 320, src.height ?? 320),
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const tabs: { id: Tab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { id: 'photo', label: 'Photo', icon: 'camera-outline' },
    { id: 'pictures', label: 'Pictures', icon: 'images-outline' },
    { id: 'emoji', label: 'Emoji', icon: 'happy-outline' },
  ];
  const allEmoji = [
    ...GROUP_ICON_EMOJI_SUGGESTIONS,
    ...EMOJI_GROUPS.flatMap((g) => g.emojis).filter(
      (e) => !(GROUP_ICON_EMOJI_SUGGESTIONS as readonly string[]).includes(e),
    ),
  ];

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { backgroundColor: c.surface, borderColor: c.border }]}>
        <View style={styles.head}>
          <Text variant="heading">Group icon</Text>
          <Pressable
            onPress={onClose}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <Ionicons name="close" size={24} color={c.textMuted} />
          </Pressable>
        </View>
        <View style={{ alignItems: 'center', paddingVertical: space.sm }}>
          <GroupIconView
            icon={tab === 'emoji' ? { kind: 'emoji', emoji, color } : current}
            name={name}
            size={84}
          />
        </View>
        <View style={[styles.tabs, { backgroundColor: c.surfaceSunken }]}>
          {tabs.map((t) => (
            <Pressable
              key={t.id}
              onPress={() => setTab(t.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === t.id }}
              testID={`icon-tab-${t.id}`}
              style={[styles.tab, tab === t.id && { backgroundColor: c.surfaceRaised }]}
            >
              <Ionicons name={t.icon} size={16} color={tab === t.id ? c.accent : c.textMuted} />
              <Text variant="label" style={{ color: tab === t.id ? c.text : c.textMuted }}>
                {t.label}
              </Text>
            </Pressable>
          ))}
        </View>
        {error ? (
          <Text variant="meta" tone="danger" style={{ marginTop: space.sm }}>
            {error}
          </Text>
        ) : null}
        <ScrollView
          style={{ maxHeight: 340 }}
          contentContainerStyle={{ paddingVertical: space.md }}
        >
          {busy ? <ActivityIndicator color={c.accent} /> : null}
          {tab === 'photo' ? (
            <View style={{ gap: space.sm }}>
              <Button
                title="Take a photo"
                icon="camera-outline"
                onPress={() => void usePhoto(true)}
              />
              <Button
                title="Choose from photos"
                icon="image-outline"
                kind="quiet"
                onPress={() => void usePhoto(false)}
              />
              <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
                Any picture on your phone works. You can crop it next.
              </Text>
            </View>
          ) : null}
          {tab === 'pictures' ? (
            <View style={styles.grid}>
              {GROUP_PICTURES.map((p) => (
                <Pressable
                  key={p.id}
                  onPress={() => void usePicture(p.id)}
                  accessibilityRole="button"
                  accessibilityLabel={p.name}
                  style={styles.pic}
                >
                  <Image source={GROUP_PICTURE_SOURCES[p.id]} style={styles.picImg} />
                </Pressable>
              ))}
            </View>
          ) : null}
          {tab === 'emoji' ? (
            <View style={{ gap: space.md }}>
              <View style={styles.colors}>
                {GROUP_ICON_COLORS.map((g) => (
                  <Pressable
                    key={g.id}
                    onPress={() => setColor(g.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`Colour ${g.id}`}
                    accessibilityState={{ selected: color === g.id }}
                    style={[styles.swatchWrap, color === g.id && { borderColor: c.accent }]}
                  >
                    <LinearGradient
                      colors={[g.from, g.to]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.swatch}
                    />
                  </Pressable>
                ))}
              </View>
              <View style={styles.emojiGrid}>
                {allEmoji.slice(0, 240).map((e) => (
                  <Pressable
                    key={e}
                    onPress={() => setEmoji(e)}
                    accessibilityRole="button"
                    accessibilityLabel={e}
                    style={[
                      styles.emoji,
                      emoji === e && { backgroundColor: alpha(c.accent, 0.18) },
                    ]}
                  >
                    <RNText style={{ fontSize: 24 }}>{e}</RNText>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
        </ScrollView>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {current ? (
            <Button
              title="Remove"
              kind="quiet"
              icon="trash-outline"
              onPress={() => {
                onPick(null);
                onClose();
              }}
              style={{ flex: 1 }}
            />
          ) : null}
          {tab === 'emoji' ? (
            <Button
              title="Use this icon"
              onPress={() => {
                onPick({ kind: 'emoji', emoji, color });
                onClose();
              }}
              style={{ flex: 1 }}
            />
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    padding: space.lg,
    paddingBottom: space.xl,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  tabs: { flexDirection: 'row', borderRadius: radius.md, padding: 3, gap: 3 },
  tab: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: radius.sm,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  pic: { width: 68, height: 68, borderRadius: 34, overflow: 'hidden' },
  picImg: { width: 68, height: 68 },
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  swatchWrap: { padding: 2, borderRadius: 20, borderWidth: 2, borderColor: 'transparent' },
  swatch: { width: 30, height: 30, borderRadius: 15 },
  emojiGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  emoji: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
});
