import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import {
  ANNOUNCEMENT_TEXT,
  CALL_OUTCOME_INFO,
  announcementFor,
  announcementLanguage,
  presenceLine,
  type CallOutcomeInfo,
} from '@sampledge/contracts';
import { useI18n } from '@sampledge/i18n/react';
import { PersonAvatar } from '../components/Avatar';
import { Text } from '../components/Text';
import { playAnnouncement, stopAnnouncement } from '../lib/ringtone';
import { useWorkspace } from '../state/AppProvider';
import { conversationTitle, useCalls, usePeople, usePresence } from '../state/hooks';
import { useCallSounds } from '../state/useCallSounds';
import { radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';

const ICONS: Record<CallOutcomeInfo['icon'], keyof typeof Ionicons.glyphMap> = {
  'phone-missed': 'call-outline',
  'phone-busy': 'call',
  'phone-declined': 'close-circle',
  'wifi-off': 'cloud-offline',
  'signal-off': 'cellular-outline',
  alert: 'alert-circle',
};
const GLOW: Record<CallOutcomeInfo['tone'], string> = {
  neutral: '#1E3A8A',
  warning: '#92400E',
  danger: '#9F1239',
};
const BADGE: Record<CallOutcomeInfo['tone'], string> = {
  neutral: '#475569',
  warning: '#F59E0B',
  danger: '#F43F5E',
};

/**
 * The status screen after a call I made isn't picked up or can't connect
 * (docs/call-status.md): their photo, a clear heading and icon, the recorded voice
 * announcement with its words on screen, last seen where they allow it, and Call again /
 * Message. Declined and dropped calls show text only.
 */
export function CallOutcome() {
  const { motion } = useTheme();
  const { engine, store, selfId } = useWorkspace();
  const nameOf = usePeople();
  const { outcome: o } = useCalls();
  const [prefs] = useCallSounds();
  const { language, t } = useI18n();
  const [title, setTitle] = useState('');
  const [peer, setPeer] = useState<string | null>(null);
  const presence = usePresence(peer);
  const key = o?.key ?? null;

  useEffect(() => {
    if (!o) return;
    void store.getConversation(o.conversationId).then((conv) => {
      setTitle(conv ? conversationTitle(conv, nameOf, selfId) : t('Call'));
      setPeer(conv?.kind === 'dm' ? (conv.memberIds.find((m) => m !== selfId) ?? null) : null);
    });
    playAnnouncement({ key: o.key, outcome: o.outcome, prefs, appLanguage: language });
    const timer = setTimeout(() => engine.calls.dismissOutcome(), 60_000);
    return () => {
      clearTimeout(timer);
      stopAnnouncement();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!o) return null;
  const info = CALL_OUTCOME_INFO[o.outcome];
  const id = announcementFor(o.outcome);
  const spoken = id
    ? ANNOUNCEMENT_TEXT[announcementLanguage(prefs.announceLanguage, language)][id]
    : null;
  const seen =
    presence &&
    (o.outcome === 'offline' || o.outcome === 'unreachable' || o.outcome === 'no_answer')
      ? presenceLine(presence, new Date())
      : null;
  const close = () => {
    stopAnnouncement();
    engine.calls.dismissOutcome();
  };
  const again = async () => {
    close();
    const cur = await engine.calls.start(o.conversationId, o.media);
    if (cur) router.push({ pathname: '/call/[id]', params: { id: cur.call.callId } });
  };
  const message = () => {
    close();
    router.push({ pathname: '/conversation/[id]', params: { id: o.conversationId } });
  };

  return (
    <Modal visible transparent animationType="none" onRequestClose={close} statusBarTranslucent>
      <Animated.View
        entering={motion.base ? FadeIn.duration(motion.base) : undefined}
        style={styles.fill}
        accessibilityViewIsModal
        accessibilityLiveRegion="polite"
        testID="call-outcome"
      >
        <LinearGradient
          colors={[GLOW[info.tone], '#0B1222', '#070B14']}
          style={StyleSheet.absoluteFill}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Close')}
          onPress={close}
          style={styles.close}
        >
          <Ionicons name="close" size={24} color="rgba(255,255,255,0.8)" />
        </Pressable>
        <View style={styles.center}>
          <View>
            <PersonAvatar userId={peer} name={title || ' '} size={128} presence={false} />
            <View style={[styles.badge, { backgroundColor: BADGE[info.tone] }]}>
              <Ionicons name={ICONS[info.icon]} size={20} color="#FFFFFF" />
            </View>
          </View>
          <Text variant="title" style={styles.name} numberOfLines={1}>
            {title}
          </Text>
          <View style={styles.chip}>
            <Text variant="label" style={{ color: '#FFFFFF' }} testID="call-outcome-heading">
              {t(info.heading)}
            </Text>
          </View>
          <Text variant="body" style={styles.detail}>
            {t(info.detail)}
          </Text>
          {seen ? (
            <Text variant="meta" style={styles.seen}>
              {seen}
            </Text>
          ) : null}
          {spoken ? (
            <Text variant="meta" style={styles.spoken}>
              “{spoken}”
            </Text>
          ) : null}
        </View>
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            onPress={() => void again()}
            style={[styles.action, { backgroundColor: '#12B981' }]}
            testID="call-again"
          >
            <Ionicons name={o.media === 'video' ? 'videocam' : 'call'} size={20} color="#FFFFFF" />
            <Text variant="label" style={{ color: '#FFFFFF' }}>
              {o.outcome === 'disconnected' ? t('Reconnect') : t('Call again')}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={message}
            style={[styles.action, { backgroundColor: 'rgba(255,255,255,0.14)' }]}
          >
            <Ionicons name="chatbubble-ellipses" size={20} color="#FFFFFF" />
            <Text variant="label" style={{ color: '#FFFFFF' }}>
              {t('Message')}
            </Text>
          </Pressable>
          {id && prefs.announce ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Play the announcement again')}
              onPress={() =>
                playAnnouncement({ key: null, outcome: o.outcome, prefs, appLanguage: language })
              }
              style={[styles.round, { backgroundColor: 'rgba(255,255,255,0.14)' }]}
            >
              <Ionicons name="volume-high" size={20} color="#FFFFFF" />
            </Pressable>
          ) : null}
        </View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'space-between', paddingVertical: space.xl * 2 },
  close: { position: 'absolute', top: space.xl * 2, right: space.lg, padding: space.sm, zIndex: 2 },
  center: { alignItems: 'center', paddingHorizontal: space.xl, marginTop: space.xl * 2 },
  badge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 4,
    borderColor: '#070B14',
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { color: '#FFFFFF', marginTop: space.lg },
  chip: {
    marginTop: space.md,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  detail: { color: 'rgba(255,255,255,0.78)', textAlign: 'center', marginTop: space.md },
  seen: { color: 'rgba(255,255,255,0.6)', marginTop: space.xs },
  spoken: {
    color: 'rgba(255,255,255,0.55)',
    textAlign: 'center',
    fontStyle: 'italic',
    marginTop: space.lg,
  },
  actions: {
    flexDirection: 'row',
    gap: space.md,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: space.lg,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.pill,
  },
  round: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
