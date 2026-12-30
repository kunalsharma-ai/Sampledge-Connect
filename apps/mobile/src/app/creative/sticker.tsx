import {
  CREATIVE_IMAGE_MAX_BYTES,
  EMOJI_EFFECTS,
  STICKER_BACKS,
  STICKER_CAPTION_MAX,
  STICKER_COLORS,
  STICKER_PALETTE,
  STICKER_SHAPES,
  STICKER_TEXT_STYLES,
  StickerSpecSchema,
  stickerArtText,
  type EmojiArtItem,
  type StickerSpec,
} from '@sampledge/contracts';
import { emojiInCategory, searchEmojiLibrary } from '@sampledge/contracts/emoji-library';
import { LinearGradient } from 'expo-linear-gradient';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Button } from '../../components/Button';
import { EmojiArt } from '../../components/creative/EmojiArt';
import { StudioSticker } from '../../components/creative/StudioSticker';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { localFileSize } from '../../lib/localFiles';
import { useWorkspace } from '../../state/AppProvider';
import { weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

const NEW: StickerSpec = {
  art: { e: '🥳', s: 'anim' },
  around: [{ e: '✨', s: '3d' }],
  caption: 'Your words',
  style: 'pop',
  color: 'grape',
  back: 'burst',
  motion: 'bounce',
};
const STYLES = { pop: 'Pop', plate: 'Label', bubble: 'Speech', neon: 'Neon', ribbon: 'Ribbon' };
const BACKS = {
  none: 'Nothing',
  circle: 'Circle',
  burst: 'Burst',
  rays: 'Rays',
  blob: 'Splash',
  heart: 'Heart',
  cloud: 'Cloud',
  confetti: 'Confetti',
};
const SHAPES = { free: 'As it is', rounded: 'Rounded', circle: 'Circle' };

function startFrom(raw: string | undefined): StickerSpec {
  try {
    return raw ? StickerSpecSchema.parse(JSON.parse(raw)) : NEW;
  } catch {
    return NEW;
  }
}

/** Makes a sticker from a photo or a 3D emoji, then sends it or keeps it in My stickers. */
export default function StickerMaker() {
  const p = useLocalSearchParams<{
    conversationId: string;
    replyTo?: string;
    start?: string;
    itemId?: string;
  }>();
  const { engine } = useWorkspace();
  const c = useTheme().theme.colors;
  const [spec, setSpec] = useState(() => startFrom(p.start));
  const [photo, setPhoto] = useState<{ uri: string; mimeType: string; size: number } | null>(null);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState<'main' | 'around'>('main');
  const [busy, setBusy] = useState<'save' | 'send' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const set = (part: Partial<StickerSpec>) => setSpec((s) => ({ ...s, ...part }));

  const pickPhoto = async () => {
    setError(null);
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    const a = r.canceled ? null : r.assets[0];
    if (!a) return;
    try {
      let uri = a.uri;
      const gif = a.mimeType === 'image/gif';
      if (!gif) {
        // Drawn again at most 512 pixels wide, which also drops place and camera details.
        const k = Math.min(1, 512 / Math.max(a.width, a.height));
        const img = await ImageManipulator.manipulate(a.uri)
          .resize({ width: Math.round(a.width * k), height: Math.round(a.height * k) })
          .renderAsync();
        uri = (await img.saveAsync({ compress: 0.9, format: SaveFormat.WEBP })).uri;
      }
      const size = await localFileSize(uri);
      if (!size) throw new Error('That picture can’t be opened.');
      if (size > CREATIVE_IMAGE_MAX_BYTES) throw new Error('Pictures can be up to 5 MB.');
      setPhoto({ uri, mimeType: gif ? 'image/gif' : 'image/webp', size });
      set({ art: { img: uri, shape: 'img' in spec.art ? spec.art.shape : 'rounded' } });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const emoji = useMemo((): EmojiArtItem[] => {
    const list = query.trim()
      ? searchEmojiLibrary(query, '3d', 40)
      : adding === 'main'
        ? emojiInCategory('smileys', 'anim').slice(0, 40)
        : [
            ...searchEmojiLibrary('celebration', '3d', 20),
            ...searchEmojiLibrary('heart', '3d', 20),
          ];
    return list.map((x) => ({ e: x.e, s: x.animated ? 'anim' : '3d' }));
  }, [query, adding]);

  const finish = async (what: 'save' | 'send') => {
    setBusy(what);
    setError(null);
    try {
      let done: StickerSpec = { ...spec, caption: spec.caption.trim() };
      if ('img' in done.art && photo?.uri === done.art.img) {
        const url = await engine.uploadCreative(
          {
            fileName: photo.mimeType === 'image/gif' ? 'sticker.gif' : 'sticker.webp',
            mimeType: photo.mimeType,
            sizeBytes: photo.size,
          },
          photo.uri,
        );
        done = { ...done, art: { ...done.art, img: url } };
        setSpec(done);
      }
      if (what === 'save') {
        await engine.saveCreativeItem(
          { kind: 'sticker', name: done.caption || 'My sticker', data: done },
          p.itemId,
        );
        router.back();
      } else {
        await engine.send(p.conversationId, stickerArtText(done), {
          creative: { kind: 'sticker', spec: done },
          replyTo: p.replyTo || null,
        });
        // Past the studio, back to the chat.
        router.dismiss(2);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  };

  const chip = (on: boolean) => [
    styles.chip,
    { backgroundColor: on ? c.accent : c.surfaceRaised, borderColor: on ? c.accent : c.border },
  ];
  const options = <T extends string>(
    label: string,
    ids: readonly T[],
    names: Record<string, string>,
    value: T,
    pick: (id: T) => void,
  ) => (
    <View style={{ gap: 6 }}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <View style={styles.wrap}>
        {ids.map((id) => (
          <Pressable
            key={id}
            onPress={() => pick(id)}
            accessibilityRole="radio"
            accessibilityState={{ checked: value === id }}
            style={chip(value === id)}
          >
            <Text variant="label" style={{ color: value === id ? c.onAccent : c.textMuted }}>
              {names[id]}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
  const field = [
    styles.field,
    { color: c.text, borderColor: c.border, backgroundColor: c.surfaceRaised },
  ];

  return (
    <Screen edges={['bottom']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={96}
      >
        <View style={[styles.preview, { borderColor: c.border }]} testID="sticker-preview">
          <StudioSticker spec={spec} size={180} />
        </View>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Button title="Use a photo or GIF" kind="quiet" onPress={() => void pickPhoto()} />
          {'img' in spec.art
            ? options('Photo shape', STICKER_SHAPES, SHAPES, spec.art.shape, (shape) =>
                setSpec((s) => ('img' in s.art ? { ...s, art: { ...s.art, shape } } : s)),
              )
            : null}
          <View style={styles.wrap}>
            {(['main', 'around'] as const).map((x) => (
              <Pressable
                key={x}
                onPress={() => setAdding(x)}
                accessibilityRole="radio"
                accessibilityState={{ checked: adding === x }}
                style={chip(adding === x)}
              >
                <Text variant="label" style={{ color: adding === x ? c.onAccent : c.textMuted }}>
                  {x === 'main' ? 'Main picture' : `Around it (${spec.around.length} of 3)`}
                </Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search 3D emoji"
            placeholderTextColor={c.textMuted}
            accessibilityLabel="Search 3D emoji"
            style={field}
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {emoji.map((x) => {
              const on =
                adding === 'main'
                  ? 'e' in spec.art && spec.art.e === x.e
                  : spec.around.some((a) => a.e === x.e);
              return (
                <Pressable
                  key={x.e}
                  accessibilityRole="button"
                  accessibilityLabel={x.e}
                  accessibilityState={{ selected: on }}
                  onPress={() =>
                    adding === 'main'
                      ? set({ art: x })
                      : set({
                          around: on
                            ? spec.around.filter((a) => a.e !== x.e)
                            : [...spec.around, { e: x.e, s: '3d' as const }].slice(-3),
                        })
                  }
                  style={[styles.pick, { borderColor: on ? c.accent : 'transparent' }]}
                >
                  <EmojiArt emoji={x.e} style="3d" size={40} />
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={{ gap: 6 }}>
            <Text variant="label" tone="muted">
              Words
            </Text>
            <TextInput
              value={spec.caption}
              onChangeText={(caption) => set({ caption })}
              maxLength={STICKER_CAPTION_MAX}
              placeholder="No words"
              placeholderTextColor={c.textMuted}
              accessibilityLabel="Words"
              testID="maker-words"
              style={field}
            />
          </View>
          {options('Lettering', STICKER_TEXT_STYLES, STYLES, spec.style, (style) => set({ style }))}
          <View style={{ gap: 6 }}>
            <Text variant="label" tone="muted">
              Colour
            </Text>
            <View style={styles.wrap}>
              {STICKER_COLORS.map((x) => (
                <Pressable
                  key={x}
                  onPress={() => set({ color: x })}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: spec.color === x }}
                  accessibilityLabel={STICKER_PALETTE[x].name}
                  style={[
                    styles.swatch,
                    { borderColor: spec.color === x ? c.accent : 'transparent' },
                  ]}
                >
                  <LinearGradient
                    colors={[STICKER_PALETTE[x].from, STICKER_PALETTE[x].to]}
                    style={styles.dot}
                  />
                </Pressable>
              ))}
            </View>
          </View>
          {options('Behind it', STICKER_BACKS, BACKS, spec.back, (back) => set({ back }))}
          {options(
            'Movement',
            EMOJI_EFFECTS.map((x) => x.id),
            Object.fromEntries(EMOJI_EFFECTS.map((x) => [x.id, x.name])),
            spec.motion,
            (motion) => set({ motion }),
          )}
        </ScrollView>
        {error ? (
          <Text variant="meta" style={{ color: c.danger, paddingHorizontal: space.lg }}>
            {error}
          </Text>
        ) : null}
        <View style={[styles.foot, { borderColor: c.border }]}>
          <View style={{ flex: 1 }}>
            <Button
              title="Save"
              kind="quiet"
              busy={busy === 'save'}
              disabled={!!busy}
              onPress={() => void finish('save')}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              title="Send"
              busy={busy === 'send'}
              disabled={!!busy}
              onPress={() => void finish('send')}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  preview: {
    alignItems: 'center',
    paddingVertical: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  body: { padding: space.lg, gap: space.lg },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    height: 36,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  field: {
    height: 44,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    fontWeight: weights.regular,
    fontSize: 15,
  },
  pick: { borderWidth: 2, borderRadius: radius.md, padding: 5 },
  swatch: { borderWidth: 2, borderRadius: 20, padding: 3 },
  dot: { width: 28, height: 28, borderRadius: 14 },
  foot: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
