import { router } from 'expo-router';
import { View } from 'react-native';
import { type SendableCard, setCardToSend } from '../../lib/cardToSend';
import { Button } from '../Button';

/** The next screen for a card: every way to send it, or a copy to change for this chat. */
export const sendCard = (card: SendableCard, conversationId: string): void => {
  setCardToSend(card);
  router.push({ pathname: '/creative/send', params: { conversationId } });
};
export const copyCard = (card: SendableCard, conversationId: string): void => {
  setCardToSend(card);
  router.push({
    pathname: card.kind === 'html' ? '/creative/html' : '/creative/card',
    params: { conversationId, copy: '1' },
  });
};

/** Under an open card in a chat. */
export function CardUses({
  card,
  conversationId,
  onClose,
}: {
  card: SendableCard;
  conversationId: string;
  onClose: () => void;
}) {
  const go = (fn: typeof sendCard) => {
    onClose();
    fn(card, conversationId);
  };
  return (
    <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
      <Button title="Use this card" icon="create-outline" onPress={() => go(copyCard)} />
      <Button title="Send to others" icon="send" onPress={() => go(sendCard)} />
    </View>
  );
}
