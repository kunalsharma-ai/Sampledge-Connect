import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import Animated, { ZoomIn, useReducedMotion } from 'react-native-reanimated';
import type { MessageStatus } from '@sampledge/contracts';
import { alpha } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';

export const STATUS_LABEL: Record<MessageStatus, string> = {
  draft: 'Draft',
  queued: 'Queued on this device',
  sending: 'Sending',
  sent: 'Sent',
  delivered: 'Delivered',
  read: 'Read',
  failed: 'Not sent',
};

/** Distinct glyph per status so "queued" can never be mistaken for "sent". */
export function StatusIcon({ status, onAccent }: { status: MessageStatus; onAccent?: boolean }) {
  const { theme } = useTheme();
  const base = onAccent ? theme.colors.bubbleOwnText : theme.colors.textSubtle;
  const map: Record<MessageStatus, { name: keyof typeof Ionicons.glyphMap; color: string }> = {
    draft: { name: 'create-outline', color: base },
    queued: { name: 'time-outline', color: base },
    sending: { name: 'arrow-up-circle-outline', color: base },
    sent: { name: 'checkmark', color: base },
    // Delivered is grey (faded on your own bubble); read is blue, or bright white on a bubble.
    delivered: { name: 'checkmark-done', color: onAccent ? alpha(base, 0.55) : base },
    read: { name: 'checkmark-done', color: onAccent ? '#FFFFFF' : '#1D9BF0' },
    failed: { name: 'alert-circle', color: theme.colors.danger },
  };
  const s = map[status];
  // A change while it is on screen (sent → delivered → read) pops in; the first drawing doesn't.
  const reduced = useReducedMotion();
  const drawn = useRef(false);
  useEffect(() => {
    drawn.current = true;
  }, []);
  return (
    <Animated.View
      key={status}
      entering={drawn.current && !reduced ? ZoomIn.springify().damping(12) : undefined}
    >
      <Ionicons name={s.name} size={14} color={s.color} accessibilityLabel={STATUS_LABEL[status]} />
    </Animated.View>
  );
}
