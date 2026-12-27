import { Ionicons } from '@expo/vector-icons';
import { router, useIsFocused, usePathname, useRootNavigationState } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../components/Text';
import { useApp } from '../state/AppProvider';
import { useCalls } from '../state/hooks';
import { space } from '../theme/themes';
import { recordingChipLabel } from './CallRecording';
import { useCallSession, useTalkedFor } from './CallSession';

/**
 * "Tap to return to call", at the top of every screen while a call goes on. It takes its own
 * line (nothing sits under it; `underStatusBar` where the page starts at the very top) and says when the call is being recorded or you are muted.
 */
export function ReturnToCall({ underStatusBar }: { underStatusBar?: boolean }) {
  const { workspace } = useApp();
  return workspace ? <Bar underStatusBar={underStatusBar} /> : null;
}

function Bar({ underStatusBar }: { underStatusBar?: boolean }) {
  const { current } = useCalls();
  const path = usePathname();
  const focused = useIsFocused();
  return current && focused && !path.startsWith('/call/') ? (
    <Strip callId={current.call.callId} underStatusBar={underStatusBar} />
  ) : null;
}

function Strip({ callId, underStatusBar }: { callId: string; underStatusBar?: boolean }) {
  const insets = useSafeAreaInsets();
  const { current } = useCalls();
  const session = useCallSession(callId);
  const nav = useRootNavigationState();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const call = current?.call ?? null;
  const talked = useTalkedFor(call, now);
  if (!call) return null;
  const open = () => {
    const href = { pathname: '/call/[id]' as const, params: { id: callId } };
    // Back to the call screen that is already open below, never a second copy of it.
    if (nav?.routes.some((r) => r.name === 'call/[id]')) router.dismissTo(href);
    else router.push(href);
  };
  const record = recordingChipLabel(session?.recCtl.state?.record, now);
  const asking = session?.recCtl.state?.record?.session?.state === 'consent';
  const label = asking
    ? 'Someone wants to record this call. Tap to answer.'
    : session?.media.status === 'reconnecting'
      ? 'Reconnecting your call…'
      : session?.media.camOn
        ? 'Your camera is on. Tap to return to call'
        : 'Tap to return to call';
  return (
    <Pressable
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID="return-to-call"
      style={[styles.bar, underStatusBar && { paddingTop: insets.top + 6 }]}
    >
      <Ionicons name={call.media === 'video' ? 'videocam' : 'call'} size={16} color="#FFFFFF" />
      <Text variant="label" numberOfLines={2} style={styles.text}>
        {label}
      </Text>
      {session && !session.media.micOn ? (
        <Ionicons name="mic-off" size={16} color="#FFFFFF" accessibilityLabel="You are muted" />
      ) : null}
      {record ? <Ionicons name="radio-button-on" size={14} color="#FECACA" /> : null}
      <Text variant="label" style={styles.white}>
        {talked}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 44,
    paddingHorizontal: space.lg,
    paddingVertical: 6,
    backgroundColor: '#0F766E',
  },
  text: { flex: 1, color: '#FFFFFF' },
  white: { color: '#FFFFFF' },
});
