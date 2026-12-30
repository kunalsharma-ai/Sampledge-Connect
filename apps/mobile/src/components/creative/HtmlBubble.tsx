import { Ionicons } from '@expo/vector-icons';
import { HTML_CARD_WIDTH, htmlCardHeight, type HtmlCard } from '@sampledge/contracts';
import { type ReactNode, useState } from 'react';
import { Modal, Pressable, Text as Plain, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { weights } from '../../theme/themes';
import { CardUses } from './CardUses';
import { HtmlFrame } from './HtmlFrame';

/** Full screen, over whatever is open. */
export function HtmlViewer({
  card,
  onClose,
  children,
}: {
  card: HtmlCard;
  onClose: () => void;
  /** Buttons under the card. */
  children?: ReactNode;
}) {
  const { width, height } = useWindowDimensions();
  const [turn, setTurn] = useState(0);
  const ratio = HTML_CARD_WIDTH / htmlCardHeight(card.shape);
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <SafeAreaView
        style={{
          flex: 1,
          backgroundColor: 'rgba(8,10,20,0.88)',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 14,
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
          testID="html-viewer"
          style={{ width: Math.min(width - 28, (height - (children ? 250 : 190)) * ratio) }}
        >
          <HtmlFrame key={turn} card={card} />
        </View>
        <Pressable
          onPress={() => setTurn((t) => t + 1)}
          accessibilityRole="button"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            height: 40,
            paddingHorizontal: 16,
            borderRadius: 20,
            backgroundColor: 'rgba(255,255,255,0.92)',
          }}
        >
          <Ionicons name="refresh" size={17} color="#1f2937" />
          <Plain style={{ color: '#1f2937', fontWeight: weights.bold }}>Play again</Plain>
        </Pressable>
        {children}
      </SafeAreaView>
    </Modal>
  );
}

/** An HTML card in the chat: a still picture of it that opens full screen. */
export function HtmlCardBubble({
  card,
  conversationId,
  onLongPress,
}: {
  card: HtmlCard;
  conversationId: string;
  onLongPress: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        onLongPress={onLongPress}
        accessibilityRole="button"
        accessibilityLabel={`Open the card. ${card.title}`}
        testID="html-card"
        style={{ width: 236, marginTop: 6 }}
      >
        <HtmlFrame card={card} still />
        <View
          style={{
            position: 'absolute',
            bottom: 10,
            alignSelf: 'center',
            backgroundColor: 'rgba(255,255,255,0.94)',
            borderRadius: 16,
            paddingHorizontal: 14,
            paddingVertical: 7,
          }}
        >
          <Plain style={{ color: '#1f2937', fontSize: 13, fontWeight: weights.bold }}>
            Tap to open
          </Plain>
        </View>
      </Pressable>
      {open ? (
        <HtmlViewer card={card} onClose={() => setOpen(false)}>
          <CardUses
            card={{ kind: 'html', card }}
            conversationId={conversationId}
            onClose={() => setOpen(false)}
          />
        </HtmlViewer>
      ) : null}
    </>
  );
}
