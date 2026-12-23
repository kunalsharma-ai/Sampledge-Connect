import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { PersonAvatar } from '../components/Avatar';
import { Text } from '../components/Text';
import { useWorkspace } from '../state/AppProvider';
import { conversationTitle, useCalls, usePeople } from '../state/hooks';
import { space } from '../theme/themes';

/**
 * The moment between tapping Call or Accept and the call screen opening: shown at once, so the
 * tap visibly did something, with a hang-up button that works straight away.
 */
export function PendingCall() {
  const { engine, store, selfId } = useWorkspace();
  const nameOf = usePeople();
  const { pending, current } = useCalls();
  const [chat, setChat] = useState<{ id: string; title: string; peer: string | null } | null>(null);
  const conversationId = pending?.conversationId ?? null;
  useEffect(() => {
    if (!conversationId) return;
    void store.getConversation(conversationId).then((c) => {
      if (c)
        setChat({
          id: conversationId,
          title: conversationTitle(c, nameOf, selfId),
          peer: c.kind === 'dm' ? (c.memberIds.find((m) => m !== selfId) ?? null) : null,
        });
    });
  }, [conversationId, store, nameOf, selfId]);
  if (!pending || current) return null;
  const known = chat?.id === conversationId ? chat : null;
  const peer = pending.callerId ?? known?.peer ?? null;
  const name = (peer && nameOf(peer)) || pending.callerName || known?.title || 'Call';
  const dialling = pending.kind === 'start';
  const hangUp = () => engine.calls.cancelPending();
  return (
    <Modal visible transparent animationType="none" onRequestClose={hangUp} statusBarTranslucent>
      <View
        style={styles.fill}
        accessibilityViewIsModal
        accessibilityLabel={`${dialling ? 'Calling' : 'Answering'} ${name}`}
        testID="call-pending"
      >
        <LinearGradient colors={['#0B3B35', '#070B14']} style={StyleSheet.absoluteFill} />
        <View style={styles.who}>
          <PersonAvatar userId={peer ?? ''} name={name} size={150} />
          <Text variant="title" numberOfLines={1} style={styles.name}>
            {name}
          </Text>
          <Text style={styles.sub} accessibilityLiveRegion="polite">
            {dialling ? 'Calling…' : 'Connecting…'}
          </Text>
        </View>
        <Pressable
          onPress={hangUp}
          accessibilityRole="button"
          accessibilityLabel={dialling ? 'Cancel call' : 'Hang up'}
          style={styles.btn}
        >
          <Ionicons
            name="call"
            size={32}
            color="#FFFFFF"
            style={{ transform: [{ rotate: '135deg' }] }}
          />
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: space.xl,
    paddingTop: 140,
    paddingBottom: 72,
  },
  who: { alignItems: 'center', gap: space.md },
  name: { color: '#FFFFFF', textAlign: 'center' },
  sub: { color: 'rgba(255,255,255,0.75)' },
  btn: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EF4444',
  },
});
