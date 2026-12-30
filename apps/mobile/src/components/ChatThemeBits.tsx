import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import type { ChatLook } from '../lib/chatTheme';
import { alpha, radius, space, weights } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { RemotePhotoBackdrop } from './ChatBackdrop';
import { Text } from './Text';

/** The area a chat theme paints (background art, picture), for tiles and previews. */
export function LookSurface({
  look,
  style,
  children,
  testID,
}: {
  look: ChatLook;
  style?: object;
  children?: React.ReactNode;
  testID?: string;
}) {
  const [w, setW] = useState(160);
  return (
    <View
      style={[{ backgroundColor: look.base, overflow: 'hidden' }, style]}
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      testID={testID}
    >
      {look.picture ? (
        <RemotePhotoBackdrop
          url={look.picture.url}
          adjust={look.picture.adjust}
          base={look.base}
          testID={testID ? `${testID}-picture` : undefined}
        />
      ) : null}
      {look.fillXml ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <SvgXml xml={look.fillXml} width="100%" height="100%" />
        </View>
      ) : null}
      {look.scene ? (
        <View style={styles.scene} pointerEvents="none">
          <SvgXml xml={look.scene.xml} width={w} height={w / look.scene.aspect} />
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** A theme tile: a tiny chat in the theme, its name, and badges. */
export function LookTile({
  look,
  name,
  detail,
  selected,
  inUse,
  favourite,
  locked,
  onPress,
  onLongPress,
  role = 'radio',
  fill,
}: {
  look: ChatLook;
  name: string;
  detail?: string;
  selected: boolean;
  inUse?: boolean;
  favourite?: boolean;
  locked?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  role?: 'radio' | 'checkbox';
  /** Fill the parent instead of taking half a row. */
  fill?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole={role}
      accessibilityState={role === 'checkbox' ? { checked: selected } : { selected }}
      aria-checked={selected}
      accessibilityLabel={`${name}${inUse ? ', in use' : ''}${favourite ? ', favourite' : ''}`}
      accessibilityHint={detail}
      testID={`look-${look.id}`}
      style={[
        styles.tile,
        { borderColor: selected ? c.accent : c.border, opacity: locked ? 0.5 : 1 },
      ]}
    >
      <LookSurface look={look} style={styles.preview}>
        <View style={[styles.mock, { backgroundColor: look.bubbleOther, width: '62%' }]}>
          <View style={[styles.line, { backgroundColor: alpha(look.bubbleOtherFg, 0.7) }]} />
        </View>
        <View
          style={[
            styles.mock,
            { backgroundColor: look.bubbleOwn, width: '54%', alignSelf: 'flex-end' },
          ]}
        >
          <View style={[styles.line, { backgroundColor: alpha(look.bubbleOwnFg, 0.85) }]} />
        </View>
        {inUse || selected ? (
          <View style={[styles.check, { backgroundColor: inUse ? c.accent : c.surfaceRaised }]}>
            <Ionicons
              name={inUse ? 'checkmark' : 'eye-outline'}
              size={13}
              color={inUse ? c.onAccent : c.text}
            />
          </View>
        ) : null}
        {favourite ? (
          <View style={[styles.star, { backgroundColor: alpha('#000000', 0.35) }]}>
            <Ionicons name="star" size={11} color="#FBBF24" />
          </View>
        ) : null}
      </LookSurface>
      <View style={{ paddingHorizontal: space.sm, paddingVertical: 6 }}>
        <Text variant="label" numberOfLines={1}>
          {name}
        </Text>
        {detail ? (
          <Text variant="meta" tone="subtle" numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/** A live preview of a conversation in a theme (WhatsApp-style chat with every kind of item). */
export function ChatPreview({ look, title }: { look: ChatLook; title: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const halo = look.rich
    ? { textShadowColor: look.halo, textShadowRadius: 6, textShadowOffset: { width: 0, height: 0 } }
    : null;
  const Bubble = ({
    own,
    children,
    time,
  }: {
    own?: boolean;
    children: React.ReactNode;
    time: string;
  }) => (
    <View
      style={[
        styles.bubble,
        own
          ? { alignSelf: 'flex-end', backgroundColor: look.bubbleOwn, borderBottomRightRadius: 6 }
          : {
              alignSelf: 'flex-start',
              backgroundColor: look.bubbleOther,
              borderBottomLeftRadius: 6,
            },
      ]}
    >
      {children}
      <View style={styles.meta}>
        <Text
          variant="meta"
          style={{ color: alpha(own ? look.bubbleOwnFg : look.bubbleOtherFg, 0.7), fontSize: 11 }}
        >
          {time}
        </Text>
        {own ? (
          <Ionicons name="checkmark-done" size={14} color={alpha(look.bubbleOwnFg, 0.85)} />
        ) : null}
      </View>
    </View>
  );
  return (
    <View style={[styles.previewCard, { borderColor: c.border }]} testID="chat-preview">
      <View style={[styles.previewHead, { backgroundColor: c.surface, borderColor: c.border }]}>
        <View style={[styles.avatar, { backgroundColor: alpha(c.accent, 0.2) }]}>
          <Text variant="label" style={{ color: c.accent }}>
            AK
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="label">{title}</Text>
          <Text variant="meta" style={{ color: c.success }}>
            online
          </Text>
        </View>
      </View>
      <LookSurface look={look} style={{ padding: space.md, gap: 8, minHeight: 300 }}>
        <View style={[styles.datePill, { backgroundColor: alpha(look.bubbleOther, 0.9) }]}>
          <Text variant="meta" style={{ color: look.bubbleOtherFg, fontSize: 11 }}>
            Today
          </Text>
        </View>
        <Bubble time="10:41">
          <Text style={{ color: look.bubbleOtherFg }}>Did you see the new chat themes? 🎨</Text>
        </Bubble>
        <Bubble own time="10:42">
          <View
            style={[
              styles.quote,
              { borderLeftColor: look.accent, backgroundColor: alpha('#000000', 0.12) },
            ]}
          >
            <Text variant="meta" style={{ color: alpha(look.bubbleOwnFg, 0.85) }} numberOfLines={1}>
              Aarav: Did you see the new chat themes?
            </Text>
          </View>
          <Text style={{ color: look.bubbleOwnFg }}>Yes! One for every chat 😍</Text>
        </Bubble>
        <View style={styles.reactions}>
          <View style={[styles.reaction, { backgroundColor: look.bubbleOther }]}>
            <Text variant="meta" style={{ color: look.bubbleOtherFg }}>
              ❤️ 2
            </Text>
          </View>
        </View>
        <Bubble time="10:44">
          <View style={[styles.photo, { backgroundColor: alpha(look.accent, 0.35) }]}>
            <Ionicons name="image-outline" size={22} color={look.bubbleOtherFg} />
          </View>
          <Text style={{ color: look.bubbleOtherFg }}>Team offsite 📸</Text>
        </Bubble>
        <Bubble own time="10:45">
          <View style={styles.voice}>
            <Ionicons name="play" size={16} color={look.bubbleOwnFg} />
            <View style={styles.wave}>
              {[6, 12, 8, 16, 10, 14, 7, 12, 9, 15, 6, 11].map((h, i) => (
                <View
                  key={i}
                  style={{
                    width: 3,
                    height: h,
                    borderRadius: 2,
                    backgroundColor: alpha(look.bubbleOwnFg, 0.8),
                  }}
                />
              ))}
            </View>
            <Text variant="meta" style={{ color: look.bubbleOwnFg }}>
              0:14
            </Text>
          </View>
        </Bubble>
        <Text variant="meta" tone="muted" style={[{ marginLeft: 4 }, halo]}>
          Aarav is typing…
        </Text>
      </LookSurface>
    </View>
  );
}

const HEX = /^#?[0-9a-fA-F]{6}$/;

/** A colour: swatches plus a HEX field. */
export function ColorRow({
  label,
  value,
  onChange,
  swatches,
  testID,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  swatches: readonly string[];
  testID?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setText(value);
  }
  return (
    <View style={{ gap: 6 }} testID={testID}>
      <View style={styles.rowBetween}>
        <Text variant="label">{label}</Text>
        <View style={[styles.hexBox, { borderColor: c.border, backgroundColor: c.surfaceSunken }]}>
          <View style={[styles.hexDot, { backgroundColor: value }]} />
          <TextInput
            value={text}
            onChangeText={(t) => {
              setText(t);
              if (HEX.test(t.trim())) onChange(`#${t.trim().replace('#', '').toUpperCase()}`);
            }}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={7}
            accessibilityLabel={`${label}, HEX colour`}
            style={[styles.hexInput, { color: c.text }]}
          />
        </View>
      </View>
      <View style={styles.swatches}>
        {swatches.map((s) => (
          <Pressable
            key={s}
            onPress={() => onChange(s)}
            accessibilityRole="radio"
            accessibilityState={{ selected: s === value }}
            aria-checked={s === value}
            accessibilityLabel={`${label} ${s}`}
            style={[
              styles.swatch,
              { backgroundColor: s, borderColor: s === value ? c.accent : alpha(c.text, 0.15) },
              s === value && { borderWidth: 3 },
            ]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scene: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  tile: { width: '48%', borderWidth: 2, borderRadius: radius.lg, overflow: 'hidden' },
  preview: { height: 100, padding: space.sm, gap: 6, justifyContent: 'center' },
  mock: { height: 20, borderRadius: 10, justifyContent: 'center', paddingHorizontal: 10 },
  line: { height: 5, borderRadius: 3, width: '70%' },
  check: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  star: {
    position: 'absolute',
    top: 6,
    left: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  previewHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  datePill: { alignSelf: 'center', paddingHorizontal: 10, paddingVertical: 2, borderRadius: 10 },
  bubble: {
    maxWidth: '82%',
    paddingHorizontal: 12,
    paddingTop: 7,
    paddingBottom: 5,
    borderRadius: 16,
    gap: 4,
  },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end' },
  quote: { borderLeftWidth: 3, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 },
  reactions: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: -6 },
  reaction: { borderRadius: 10, paddingHorizontal: 6, paddingVertical: 1 },
  photo: {
    width: 180,
    height: 90,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voice: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wave: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  hexBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: 8,
  },
  hexDot: { width: 16, height: 16, borderRadius: 8 },
  hexInput: { width: 78, paddingVertical: 6, fontWeight: weights.medium },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  swatch: { width: 30, height: 30, borderRadius: 15, borderWidth: 1 },
});
