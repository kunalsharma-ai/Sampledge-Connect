import {
  stickerArtText,
  stickerBackSvg,
  stickerCaptionSvg,
  stickerLayout,
  type StickerSpec,
} from '@sampledge/contracts';
import { Image } from 'expo-image';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useWorkspace } from '../../state/AppProvider';
import { SYSTEM_FONT } from '../../theme/systemFont';
import {} from '../../theme/themes';
import { EmojiArt, Jump, Moving } from './EmojiArt';

/**
 * A studio sticker (docs/creative-studio.md): the same recipe and the same two drawings as on
 * the web, with the 3D picture moving between them.
 */
export const StudioSticker = memo(function StudioSticker({
  spec,
  size,
  moving = true,
}: {
  spec: StickerSpec;
  size: number;
  moving?: boolean;
}) {
  const { engine } = useWorkspace();
  const k = size / 200;
  const at = stickerLayout(spec);
  const back = stickerBackSvg(spec);
  // SvgXml shows entities as they are written.
  const words = stickerCaptionSvg(spec, SYSTEM_FONT)?.replace(/&#38;/g, '&');
  const side = at.art.size * k;
  const { art } = spec;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Sticker: ${stickerArtText(spec)}`}
      style={{ width: size, height: size }}
    >
      {back ? <SvgXml xml={back} width={size} height={size} style={styles.layer} /> : null}
      <View style={[styles.layer, { left: at.art.x * k, top: at.art.y * k }]}>
        <Moving effect={moving ? spec.motion : 'none'}>
          {'e' in art ? (
            <EmojiArt emoji={art.e} style={moving ? art.s : '3d'} size={side} />
          ) : (
            <Image
              source={{ uri: art.img.startsWith('/v1/') ? engine.serverUrl(art.img) : art.img }}
              cachePolicy="disk"
              contentFit={art.shape === 'free' ? 'contain' : 'cover'}
              accessible={false}
              style={[
                { width: side, height: side },
                art.shape !== 'free' && {
                  borderWidth: 3,
                  borderColor: '#ffffff',
                  borderRadius: art.shape === 'circle' ? side / 2 : side * 0.18,
                },
              ]}
            />
          )}
        </Moving>
      </View>
      {spec.around.map((a, i) => (
        <View
          key={i}
          style={[
            styles.layer,
            {
              left: (at.around[i]!.x - at.aroundSize / 2) * k,
              top: (at.around[i]!.y - at.aroundSize / 2) * k,
            },
          ]}
        >
          <Moving effect={moving ? 'float' : 'none'} delay={i * 400}>
            <EmojiArt emoji={a.e} style={moving ? a.s : '3d'} size={at.aroundSize * k} />
          </Moving>
        </View>
      ))}
      {words ? <SvgXml xml={words} width={size} height={size} style={styles.layer} /> : null}
    </View>
  );
});

/** A sticker in the chat; tapping makes it jump. */
export function StudioStickerBubble({
  spec,
  onLongPress,
}: {
  spec: StickerSpec;
  onLongPress: () => void;
}) {
  return (
    <View testID="studio-sticker" style={{ marginTop: 6 }}>
      <Jump onLongPress={onLongPress} label={`Sticker: ${stickerArtText(spec)}`}>
        <StudioSticker spec={spec} size={160} />
      </Jump>
    </View>
  );
}

const styles = StyleSheet.create({ layer: { position: 'absolute' } });
