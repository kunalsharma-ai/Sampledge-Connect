import { Ionicons } from '@expo/vector-icons';
import {
  CARD_BRAND_H,
  CARD_OBJECTS,
  cardText,
  cardTunePath,
  fillCardText,
  studioFont,
  type CardDesign,
  type CardLayer,
} from '@sampledge/contracts';
import {
  cardBackSvg,
  cardDecorSvg,
  cardLayerHeight,
  isDarkColor,
  mixColor,
} from '@sampledge/contracts/card-studio';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Image } from 'expo-image';
import { memo, type ReactNode, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  Text as Plain,
  useWindowDimensions,
  View,
  type TextStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { useWorkspace } from '../../state/AppProvider';
import { weights, radius } from '../../theme/themes';
import { CardFrame } from './CardFrame';
import { CardUses } from './CardUses';
import { EmojiArt } from './EmojiArt';

/** The nearest font the phone has itself; the open card uses the real one. */
function nearFont(id: string, weight: number): TextStyle {
  const kind = studioFont(id).category;
  if (kind === 'elegant')
    return { fontFamily: Platform.select({ ios: 'Georgia', default: 'serif' }) };
  if (kind === 'handwritten')
    return { fontFamily: Platform.select({ ios: 'Snell Roundhand', default: 'cursive' }) };
  return { fontWeight: weight >= 600 ? weights.bold : weights.regular };
}

const UP = (480 - CARD_BRAND_H) / 480;
/** A small still picture of a page, drawn by the phone itself so lists stay light. */
export const CardStill = memo(function CardStill({
  card,
  width,
  page = 0,
}: {
  card: CardDesign;
  width: number;
  page?: number;
}) {
  const { engine } = useWorkspace();
  const p = card.pages[page] ?? card.pages[0]!;
  const k = width / 360;
  const height = 480 * k;
  // The company strip, on the last page: the rest moves up to make room, as in card-art.ts.
  const b = page === card.pages.length - 1 ? card.brand : undefined;
  const strip = b && (b.name || b.logo || b.sign) ? b : null;
  const draw = (l: CardLayer) => {
    if (l.k === 'text') {
      const words = fillCardText(l.text, card);
      return words ? (
        <Plain
          allowFontScaling={false}
          style={{
            color: l.fx === 'gold' ? '#e2bd63' : l.fx === 'neon' ? '#ffffff' : l.color,
            fontSize: l.size * k * (studioFont(l.font).category === 'bold' ? 0.86 : 0.94),
            lineHeight: l.size * k * l.line,
            textAlign: l.align,
            fontStyle: l.italic ? 'italic' : 'normal',
            ...nearFont(l.font, l.weight),
          }}
        >
          {words}
        </Plain>
      ) : null;
    }
    const w = l.w * k;
    const h = cardLayerHeight(l)! * k;
    if (l.k === 'art') return <EmojiArt emoji={l.e} style="3d" size={w} />;
    if (l.k === 'obj')
      return <EmojiArt emoji={CARD_OBJECTS.find((o) => o.id === l.o)!.still} style="3d" size={w} />;
    if (l.k === 'decor') return <SvgXml xml={cardDecorSvg(l)} width={w} height={h} />;
    return (
      <Image
        source={{ uri: engine.serverUrl(l.img) }}
        cachePolicy="disk"
        contentFit={l.shape === 'free' ? 'contain' : 'cover'}
        accessible={false}
        style={{
          width: w,
          height: h,
          borderRadius: l.shape === 'circle' ? w / 2 : l.shape === 'arch' ? w / 2.4 : 14 * k,
        }}
      />
    );
  };
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Greeting card: ${card.title}`}
      style={{
        width,
        height,
        borderRadius: radius.md,
        overflow: 'hidden',
        backgroundColor: p.colors[0],
      }}
    >
      {p.img ? (
        <Image
          source={{ uri: engine.serverUrl(p.img) }}
          contentFit="cover"
          accessible={false}
          style={{ position: 'absolute', width, height }}
        />
      ) : null}
      <SvgXml
        xml={cardBackSvg(p, !!p.img)}
        width={width}
        height={height}
        style={{ position: 'absolute' }}
      />
      <View
        style={
          strip
            ? { width, height, transform: [{ scale: UP }], transformOrigin: 'top' }
            : { width, height }
        }
      >
        {p.layers.map((l) => (
          <View
            key={l.id}
            style={{
              position: 'absolute',
              left: (l.x - l.w / 2) * k,
              top: l.y * k,
              width: l.w * k,
              transform: [{ translateY: '-50%' }, { rotate: `${l.rot}deg` }],
            }}
          >
            {draw(l)}
          </View>
        ))}
      </View>
      {strip ? (
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: CARD_BRAND_H * k,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 9 * k,
            paddingHorizontal: 14 * k,
            backgroundColor: '#ffffff',
            borderTopWidth: 3 * k,
            borderColor: strip.color,
          }}
        >
          {strip.logo ? (
            <Image
              source={{ uri: engine.serverUrl(strip.logo) }}
              cachePolicy="disk"
              contentFit="contain"
              contentPosition="left"
              accessible={false}
              style={{ width: 60 * k, height: 25 * k }}
            />
          ) : null}
          <View style={{ flex: 1 }}>
            {[strip.name, strip.sign].map((t, i) =>
              t ? (
                <Plain
                  key={i}
                  allowFontScaling={false}
                  numberOfLines={1}
                  style={{
                    color: '#1f2937',
                    fontSize: 10.5 * k,
                    lineHeight: 13.6 * k,
                    fontWeight: i ? weights.regular : weights.bold,
                  }}
                >
                  {t}
                </Plain>
              ) : null,
            )}
          </View>
        </View>
      ) : null}
    </View>
  );
});

/** A card you can open and listen to. */
export function PlayableCard({ card }: { card: CardDesign }) {
  const { engine } = useWorkspace();
  const [turn, setTurn] = useState(0);
  const heard = useRef(false);
  const player = useAudioPlayer(
    card.tune === 'none' ? null : { uri: engine.siteUrl(cardTunePath(card.tune)) },
  );
  const { playing } = useAudioPlayerStatus(player);
  const pill = {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.92)',
  };
  return (
    <View style={{ gap: 14 }}>
      <View style={{ borderRadius: 18, overflow: 'hidden' }}>
        <CardFrame
          key={turn}
          card={card}
          onTouch={() => {
            // The first tap opens the card, and its music starts with it.
            if (heard.current || card.tune === 'none') return;
            heard.current = true;
            player.play();
          }}
        />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 10 }}>
        <Pressable
          onPress={() => {
            heard.current = false;
            setTurn((t) => t + 1);
          }}
          accessibilityRole="button"
          style={pill}
        >
          <Ionicons name="refresh" size={17} color="#1f2937" />
          <Plain style={{ color: '#1f2937', fontWeight: weights.bold }}>Play again</Plain>
        </Pressable>
        {card.tune === 'none' ? null : (
          <Pressable
            onPress={() => {
              heard.current = true;
              if (playing) player.pause();
              else {
                void player.seekTo(0);
                player.play();
              }
            }}
            accessibilityRole="button"
            style={pill}
          >
            <Ionicons name={playing ? 'volume-mute' : 'musical-notes'} size={17} color="#1f2937" />
            <Plain style={{ color: '#1f2937', fontWeight: weights.bold }}>
              {playing ? 'Stop' : 'Music'}
            </Plain>
          </Pressable>
        )}
      </View>
    </View>
  );
}

/** Full screen, over whatever is open. */
export function CardViewer({
  card,
  onClose,
  children,
}: {
  card: CardDesign;
  onClose: () => void;
  /** Buttons under the card. */
  children?: ReactNode;
}) {
  const { width, height } = useWindowDimensions();
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <SafeAreaView
        style={{
          flex: 1,
          backgroundColor: 'rgba(8,10,20,0.88)',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={10}
          style={{ position: 'absolute', right: 18, top: 54, zIndex: 2 }}
        >
          <Ionicons name="close" size={30} color="#ffffff" />
        </Pressable>
        <View
          testID="card-viewer"
          style={{ width: Math.min(width - 28, (height - (children ? 250 : 190)) * 0.75) }}
        >
          <PlayableCard card={card} />
        </View>
        {children}
      </SafeAreaView>
    </Modal>
  );
}

const WIDTH = 236;
/** A card in the chat. Envelopes and gift boxes stay shut, so opening them is a surprise. */
export function StudioCardBubble({
  card,
  conversationId,
  onLongPress,
}: {
  card: CardDesign;
  conversationId: string;
  onLongPress: () => void;
}) {
  const [open, setOpen] = useState(false);
  const shut = card.opening === 'envelope' || card.opening === 'gift';
  const pale = mixColor(card.accent, '#ffffff', 0.55);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        onLongPress={onLongPress}
        accessibilityRole="button"
        accessibilityLabel={`Open the card. ${shut ? card.title : cardText(card)}`}
        testID="studio-card"
        style={{ marginTop: 6 }}
      >
        {shut ? (
          <View
            style={{
              width: WIDTH,
              height: (WIDTH * 4) / 3,
              borderRadius: radius.md,
              backgroundColor: pale,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              paddingBottom: 30,
            }}
          >
            <EmojiArt emoji={card.opening === 'gift' ? '🎁' : '💌'} style="anim" size={136} />
            {card.to ? (
              <Plain
                style={{
                  color: isDarkColor(pale) ? '#ffffff' : '#3b1d2a',
                  fontSize: 21,
                  ...nearFont('dancing-script', 700),
                }}
              >
                {card.to}
              </Plain>
            ) : null}
          </View>
        ) : (
          <CardStill card={card} width={WIDTH} />
        )}
        <View
          style={{
            position: 'absolute',
            bottom: !shut && card.brand && card.pages.length === 1 ? 36 : 12,
            alignSelf: 'center',
            backgroundColor: 'rgba(255,255,255,0.94)',
            borderRadius: 16,
            paddingHorizontal: 14,
            paddingVertical: 7,
          }}
        >
          <Plain style={{ color: '#1f2937', fontSize: 13, fontWeight: weights.bold }}>
            {card.opening === 'none' ? 'Tap to play' : 'Tap to open'}
          </Plain>
        </View>
      </Pressable>
      {open ? (
        <CardViewer card={card} onClose={() => setOpen(false)}>
          <CardUses
            card={{ kind: 'card', card }}
            conversationId={conversationId}
            onClose={() => setOpen(false)}
          />
        </CardViewer>
      ) : null}
    </>
  );
}
