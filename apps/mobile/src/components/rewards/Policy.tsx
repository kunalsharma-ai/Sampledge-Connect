import { Ionicons } from '@expo/vector-icons';
import {
  GAME_POINTS_LABEL,
  GAME_REWARDS_TEXT,
  GAME_REWARDS_TITLE,
  NON_REDEEMABLE_LABEL,
  REWARDS_POLICY_TEXT,
  REWARDS_POLICY_TITLE,
  REWARDS_POLICY_VERSION,
  SURVEY_REWARDS_LABEL,
  SURVEY_REWARDS_NOTE,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import Storage from 'expo-sqlite/kv-store';
import { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStreaksApi } from '../../lib/streaks';
import { useWorkspace } from '../../state/AppProvider';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Text } from '../Text';

/**
 * The rewards policy on the phone (docs/streaks.md → Not redeemable), the same three parts as on
 * the web (components/rewards/policy.tsx): the card, the small label beside a balance, and the
 * notice shown once per person. The words are in the contracts.
 */
type About = 'games' | 'all';
type Icon = keyof typeof Ionicons.glyphMap;
const WORDS = {
  games: { title: GAME_REWARDS_TITLE, text: GAME_REWARDS_TEXT },
  all: { title: REWARDS_POLICY_TITLE, text: REWARDS_POLICY_TEXT },
} as const;

export function RewardsPolicyCard({ about = 'all' }: { about?: About }) {
  const w = WORDS[about];
  return (
    <LinearGradient
      colors={['#312E81', '#6D28D9', '#BE185D']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.card}
      testID="rewards-policy"
    >
      <View style={styles.head}>
        <LinearGradient colors={['#FDE68A', '#F59E0B']} style={styles.badge}>
          <Ionicons
            name={about === 'games' ? 'game-controller' : 'trophy'}
            size={24}
            color="#78350F"
          />
        </LinearGradient>
        <Text variant="heading" style={[styles.white, { flex: 1 }]} accessibilityRole="header">
          {w.title}
        </Text>
      </View>
      <Text style={styles.white}>{w.text}</Text>
      <Side
        icon="ban"
        label={about === 'games' ? GAME_POINTS_LABEL : NON_REDEEMABLE_LABEL}
        text="Games, streaks, challenges, badges and learning. Used inside SampConnect only."
      />
      <Side
        icon="wallet"
        label={SURVEY_REWARDS_LABEL}
        text={`From completed surveys, kept separately on your panel. ${SURVEY_REWARDS_NOTE}.`}
      />
    </LinearGradient>
  );
}

function Side({ icon, label, text }: { icon: Icon; label: string; text: string }) {
  return (
    <View style={styles.side}>
      <Ionicons name={icon} size={16} color="#fff" style={{ marginTop: 2 }} />
      <View style={{ flex: 1 }}>
        <Text variant="label" style={[styles.white, { fontWeight: '800' }]}>
          {label}
        </Text>
        <Text variant="meta" style={styles.white}>
          {text}
        </Text>
      </View>
    </View>
  );
}

/** The permanent label beside a balance. Pressing it opens the whole policy. */
export function NonRedeemable({
  about = 'games',
  onColour = false,
  style,
}: {
  about?: About;
  /** On a coloured header, where the page's own text colours can't be read. */
  onColour?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [open, setOpen] = useState(false);
  const fg = onColour ? '#fff' : c.text;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Opens the rewards policy"
        testID="non-redeemable"
        hitSlop={8}
        onPress={() => setOpen(true)}
        style={[
          styles.label,
          onColour
            ? { backgroundColor: 'rgba(0,0,0,0.3)', borderColor: 'rgba(255,255,255,0.4)' }
            : { backgroundColor: c.surface, borderColor: c.border },
          style,
        ]}
      >
        <Ionicons name="shield-checkmark-outline" size={14} color={fg} />
        <Text variant="meta" style={{ color: fg, fontWeight: '700', flexShrink: 1 }}>
          {about === 'games' ? GAME_POINTS_LABEL : NON_REDEEMABLE_LABEL}
        </Text>
        <Ionicons name="information-circle-outline" size={14} color={fg} />
      </Pressable>
      {open ? <PolicySheet about={about} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function PolicySheet({
  about,
  onClose,
  first = false,
}: {
  about: About;
  onClose: () => void;
  first?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const inset = useSafeAreaInsets();
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.back}>
        <View
          style={[
            styles.sheet,
            { backgroundColor: c.background, paddingBottom: inset.bottom + space.md },
          ]}
          testID="rewards-policy-dialog"
        >
          <ScrollView contentContainerStyle={{ gap: space.md }}>
            <Text variant="title">{first ? 'Before you start' : 'About your points'}</Text>
            <RewardsPolicyCard about={about} />
            <Fact icon="sparkles">Unlock looks and streak freezes in the app</Fact>
            <Fact icon="trophy">Climb levels and leaderboards</Fact>
            <Fact icon="ban">No cash, no withdrawal, no transfer</Fact>
            <Fact icon="gift">No gift cards, no survey rewards</Fact>
          </ScrollView>
          <Button title="I understand" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

function Fact({ icon, children }: { icon: Icon; children: string }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Ionicons name={icon} size={16} color={theme.colors.accent} />
      <Text variant="label" style={{ flex: 1 }}>
        {children}
      </Text>
    </View>
  );
}

/**
 * The whole notice, once per person: the first time they open Games or Brain Arena on any device.
 * It is remembered with their streak settings, and on this phone in case that can't be saved.
 */
export function RewardsPolicyFirst({ about = 'all' }: { about?: About }) {
  const api = useStreaksApi();
  const { selfId } = useWorkspace();
  const [show, setShow] = useState(false);
  const key = `sc.rewards-policy.${selfId}`;
  useEffect(() => {
    let live = true;
    void (async () => {
      const here = await Storage.getItem(key).catch(() => null);
      if (here === REWARDS_POLICY_VERSION) return;
      // Not known: better shown once more than never.
      const seen = await api
        .me()
        .then((d) => d.prefs.rewardsPolicy === REWARDS_POLICY_VERSION)
        .catch(() => false);
      if (seen) void Storage.setItem(key, REWARDS_POLICY_VERSION).catch(() => undefined);
      else if (live) setShow(true);
    })();
    return () => {
      live = false;
    };
  }, [api, key]);
  if (!show) return null;
  return (
    <PolicySheet
      first
      about={about}
      onClose={() => {
        setShow(false);
        void Storage.setItem(key, REWARDS_POLICY_VERSION).catch(() => undefined);
        void api.setPrefs({ rewardsPolicy: REWARDS_POLICY_VERSION }).catch(() => undefined);
      }}
    />
  );
}

const styles = StyleSheet.create({
  white: { color: '#fff' },
  card: { borderRadius: 24, padding: space.lg, gap: space.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  badge: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  side: {
    flexDirection: 'row',
    gap: 10,
    padding: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
  label: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    minHeight: 28,
    maxWidth: '100%',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  back: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    maxHeight: '92%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: space.lg,
    gap: space.md,
  },
});
