import { STICKER_TONE_COLORS, type StickerDef } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { Text as RNText, View } from 'react-native';
import { weights } from '../theme/themes';

/**
 * A library sticker (docs/messaging.md → Stickers): a gradient badge with a big emoji and its
 * words, drawn from the shared list, so it matches the web and costs no downloads.
 */
export function StickerArt({ sticker, size }: { sticker: StickerDef; size: number }) {
  const c = STICKER_TONE_COLORS[sticker.tone];
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Sticker: ${sticker.caption}`}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.22,
        overflow: 'hidden',
        borderWidth: 3,
        borderColor: 'rgba(255,255,255,0.85)',
      }}
    >
      <LinearGradient
        colors={[c.from, c.to]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 6, gap: 2 }}
      >
        <RNText style={{ fontSize: size * 0.36, lineHeight: size * 0.44 }}>{sticker.emoji}</RNText>
        <RNText
          numberOfLines={2}
          adjustsFontSizeToFit
          style={{
            color: c.text,
            fontWeight: weights.bold,
            fontSize: size * 0.11,
            textAlign: 'center',
            textTransform: 'uppercase',
            letterSpacing: 0.5,
          }}
        >
          {sticker.caption}
        </RNText>
      </LinearGradient>
    </View>
  );
}
