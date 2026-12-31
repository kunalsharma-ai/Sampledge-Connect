import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  SAFETY_HIDDEN_LABELS,
  SAFETY_REPORT_REASONS,
  SAFETY_REPORT_REASON_LABELS,
  SAFETY_SEVERITY_LABELS,
  reportReasonFor,
  type SafetyNotice,
  type SafetyReportReason,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { useAccountStatusSync } from '../../lib/accountStatus';
import { useMySafety, useMySafetyActions, useMySafetySync } from '../../lib/mySafety';
import { safetyStore } from '../../lib/safetyLock';
import { alpha, mix } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Avatar } from '../Avatar';
import { Field, netErrorText } from '../NetworkBits';
import { Text } from '../Text';
import { HazardTape, PROTECTION_COLOURS, ProtectionArt } from './art';

/**
 * "Your Safety Matters" (docs/safety.md): something meant for you was hidden. In a direct chat it
 * covers the screen; in a group it is a card at the bottom. One at a time, the same as on the web.
 */
export function ProtectionNotices() {
  useMySafetySync();
  useAccountStatusSync();
  const s = useMySafety();
  const { lock, block } = useSyncExternalStore(safetyStore.subscribe, safetyStore.get);
  /** The one on screen stays until it is closed, also after it was dealt with. */
  const [open, setOpen] = useState<SafetyNotice | null>(null);
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const waiting = s?.notices.filter((n) => n.state === 'new' && !closed.has(n.id)) ?? [];
  const next = waiting.at(-1) ?? null;
  useEffect(() => {
    if (!open && next) setOpen(next);
  }, [open, next]);
  if (!open || lock || block || !s) return null;
  return (
    <ProtectionNotice
      key={open.id}
      notice={s.notices.find((n) => n.id === open.id) ?? open}
      calm={!s.privacy.animations}
      more={waiting.filter((n) => n.id !== open.id).length}
      onClose={() => {
        setClosed((c) => new Set(c).add(open.id));
        setOpen(null);
      }}
    />
  );
}

type Done = { blocked: boolean; caseNo: string | null };

function ProtectionNotice({
  notice: n,
  calm,
  more,
  onClose,
}: {
  notice: SafetyNotice;
  calm: boolean;
  more: number;
  onClose: () => void;
}) {
  const t = useT();
  const { theme, motion } = useTheme();
  const insets = useSafeAreaInsets();
  const still = calm || !motion.base;
  const c = theme.colors;
  const { act, setBlocked } = useMySafetyActions();
  const [report, setReport] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState<SafetyReportReason>(reportReasonFor(n.category));
  const [details, setDetails] = useState('');
  const [tellAdmins, setTellAdmins] = useState(false);
  const run = async (fn: () => Promise<Done | null>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const d = await fn();
      if (d) setDone(d);
      else onClose();
    } catch (e) {
      setError(netErrorText(e));
    } finally {
      setBusy(false);
    }
  };
  const send = (action: 'block' | 'report' | 'block_report') =>
    void run(async () => {
      const r = await act(n.id, { action, reason, details, tellAdmins });
      return { blocked: action !== 'report', caseNo: action === 'block' ? null : r.caseNo };
    });
  // Closing without a choice dismisses it: nothing is blocked or reported.
  // It closes at once: a slow or failing server must never keep the app covered. If saving fails,
  // the notice is simply there again next time.
  const dismiss = () => {
    if (!busy) void act(n.id, { action: 'dismiss' }).catch(() => undefined);
    onClose();
  };
  const look = done ? 'done' : n.look;
  const hue = PROTECTION_COLOURS[look][1];
  const ink = theme.dark ? mix(hue, '#ffffff', 0.45) : mix(hue, '#000000', 0.35);
  const rise = useRef(new Animated.Value(still ? 1 : 0)).current;
  useEffect(() => {
    if (still) return;
    Animated.spring(rise, {
      toValue: 1,
      damping: 16,
      stiffness: 160,
      useNativeDriver: true,
    }).start();
  }, [rise, still]);
  const where = n.group
    ? n.group.name
    : n.surface === 'comment'
      ? t('On your post')
      : t('Direct message');
  const button = (
    label: string,
    onPress: () => void,
    o: { icon?: keyof typeof Ionicons.glyphMap; strong?: boolean; plain?: boolean } = {},
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: o.strong ? '#c81e3a' : o.plain ? 'transparent' : alpha(hue, 0.14),
          borderColor: o.strong || o.plain ? 'transparent' : alpha(hue, 0.35),
          opacity: busy ? 0.55 : pressed ? 0.8 : 1,
        },
      ]}
    >
      {o.icon ? <Ionicons name={o.icon} size={17} color={c.text} /> : null}
      <Text variant="label" style={{ color: o.strong ? '#fff' : c.text }}>
        {label}
      </Text>
    </Pressable>
  );
  return (
    <Modal
      visible
      transparent
      animationType={still ? 'none' : 'fade'}
      onRequestClose={done ? onClose : dismiss}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[
          styles.shade,
          {
            justifyContent: n.group ? 'flex-end' : 'center',
            backgroundColor: n.group ? 'rgba(6,14,28,0.35)' : 'rgba(6,14,28,0.7)',
            paddingTop: insets.top + 12,
            paddingBottom: insets.bottom + 12,
          },
        ]}
      >
        <Animated.View
          testID="protection-notice"
          accessibilityViewIsModal
          accessibilityRole="alert"
          style={[
            styles.card,
            {
              backgroundColor: mix(c.surfaceRaised, hue, theme.dark ? 0.1 : 0.05),
              borderColor: alpha(hue, 0.45),
              shadowColor: hue,
              opacity: rise,
              transform: [
                { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [36, 0] }) },
              ],
            },
          ]}
        >
          {look === 'alert' ? <HazardTape color={hue} still={still} /> : null}
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            bounces={false}
          >
            <ProtectionArt look={look} still={still} size={n.group || report ? 84 : 118} />
            {done ? (
              <View style={styles.block} testID="protection-done">
                <Text variant="title" style={styles.middle}>
                  {done.blocked && done.caseNo
                    ? t('Blocked and reported')
                    : done.blocked
                      ? t('{name} is blocked', { name: n.sender.name })
                      : t('Report sent')}
                </Text>
                <Text tone="muted" style={styles.middle}>
                  {done.blocked
                    ? t(
                        '{name} can no longer message you, call you, send you files or add you to groups. They are not told. You can undo this in My Safety & Privacy.',
                        { name: n.sender.name },
                      )
                    : t(
                        'SampConnect’s moderators will look at it. {name} never learns who reported.',
                        { name: n.sender.name },
                      )}
                </Text>
                {done.caseNo ? (
                  <Text variant="meta" tone="muted" style={styles.middle}>
                    {t('Case number')}: {done.caseNo}
                  </Text>
                ) : null}
                <View style={styles.actions}>
                  {done.blocked
                    ? button(
                        t('Undo the block'),
                        () =>
                          void run(async () => (await setBlocked(n.sender.userId, false), null)),
                      )
                    : button(
                        t('Block too'),
                        () =>
                          void run(async () => {
                            await setBlocked(n.sender.userId, true);
                            return { ...done, blocked: true };
                          }),
                        { icon: 'ban' },
                      )}
                  {button(t('Done'), onClose)}
                </View>
              </View>
            ) : (
              <>
                <Text variant="overline" style={[styles.middle, { color: ink }]}>
                  {t('Hidden before you saw it')}
                </Text>
                <Text variant="title" style={styles.middle}>
                  {report ? t('Report {name}', { name: n.sender.name }) : t(n.title)}
                </Text>
                {report ? null : (
                  <Text tone="muted" style={styles.middle}>
                    {t(n.text)}
                  </Text>
                )}
                <View style={[styles.person, { backgroundColor: alpha(hue, 0.1) }]}>
                  <Avatar name={n.sender.name} uri={n.sender.avatarUrl} size={42} />
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyStrong">{n.sender.name}</Text>
                    <Text variant="meta" tone="muted">
                      {t(SAFETY_HIDDEN_LABELS[n.hidden])} · {where}
                    </Text>
                  </View>
                </View>
                <View style={styles.meter}>
                  <Text variant="meta">
                    {t('Risk')}: {t(SAFETY_SEVERITY_LABELS[n.severity])}
                  </Text>
                  <View style={styles.bars}>
                    {[1, 2, 3, 4, 5].map((i) => (
                      <View
                        key={i}
                        style={[
                          styles.bar,
                          { backgroundColor: i <= n.severity ? hue : alpha(c.textMuted, 0.25) },
                        ]}
                      />
                    ))}
                  </View>
                </View>
                {report ? (
                  <View style={styles.block}>
                    <Text variant="label" tone="muted">
                      {t('What is it about?')}
                    </Text>
                    <View style={styles.reasons} accessibilityRole="radiogroup">
                      {SAFETY_REPORT_REASONS.map((r) => (
                        <Pressable
                          key={r}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: r === reason }}
                          aria-checked={r === reason}
                          onPress={() => setReason(r)}
                          style={[
                            styles.reason,
                            {
                              borderColor: r === reason ? hue : c.border,
                              backgroundColor: r === reason ? alpha(hue, 0.18) : 'transparent',
                            },
                          ]}
                        >
                          <Text variant="meta">{t(SAFETY_REPORT_REASON_LABELS[r])}</Text>
                        </Pressable>
                      ))}
                    </View>
                    <Field
                      label={t('Anything else we should know (optional)')}
                      value={details}
                      onChangeText={setDetails}
                      maxLength={2000}
                      multiline
                      autoCorrect
                    />
                    {n.canTellAdmins ? (
                      <View style={styles.tell}>
                        <Text variant="meta" style={{ flex: 1 }}>
                          {t(
                            'Also tell the admins of this group. They don’t learn that it was you.',
                          )}
                        </Text>
                        <Switch
                          value={tellAdmins}
                          onValueChange={setTellAdmins}
                          trackColor={{ true: hue }}
                          accessibilityLabel={t(
                            'Also tell the admins of this group. They don’t learn that it was you.',
                          )}
                        />
                      </View>
                    ) : null}
                    <Text variant="meta" tone="muted" style={styles.middle}>
                      {t(
                        'The hidden content is attached for the moderators. You never have to see it.',
                      )}
                    </Text>
                    <View style={styles.actions}>
                      {button(t('Back'), () => setReport(false), { plain: true })}
                      {button(t('Send report'), () => send('report'), { strong: true })}
                    </View>
                  </View>
                ) : (
                  <>
                    {n.repeated ? (
                      <View style={[styles.person, { backgroundColor: 'rgba(245,158,11,0.18)' }]}>
                        <Ionicons name="repeat" size={18} color={c.text} />
                        <Text variant="meta" style={{ flex: 1 }}>
                          {t(
                            'This person has tried this with you before. We recommend blocking and reporting them.',
                          )}
                        </Text>
                      </View>
                    ) : null}
                    <View style={styles.actions}>
                      {button(t('Block User'), () => send('block'), { icon: 'ban' })}
                      {button(t('Report User'), () => setReport(true), { icon: 'flag-outline' })}
                      {button(t('Block & Report'), () => send('block_report'), { strong: true })}
                      {button(t('Dismiss'), dismiss, { plain: true })}
                    </View>
                  </>
                )}
                <Text variant="meta" tone="muted" style={styles.middle}>
                  {t('Reference')} {n.reference}
                  {more ? ` · ${t('{n} more waiting', { n: more })}` : ''}
                </Text>
              </>
            )}
            {error ? (
              <Text variant="meta" tone="danger" style={styles.middle}>
                {error}
              </Text>
            ) : null}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  shade: { flex: 1, alignItems: 'center', paddingHorizontal: 14 },
  card: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '100%',
    flexShrink: 1,
    borderRadius: 28,
    borderWidth: 1,
    overflow: 'hidden',
    shadowOpacity: 0.45,
    shadowRadius: 34,
    shadowOffset: { width: 0, height: 12 },
    elevation: 20,
  },
  content: { padding: 20, gap: 10, alignItems: 'center' },
  middle: { textAlign: 'center' },
  block: { alignSelf: 'stretch', gap: 10 },
  person: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 18,
  },
  meter: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 10 },
  bars: { flex: 1, flexDirection: 'row', gap: 4 },
  bar: { flex: 1, height: 7, borderRadius: 7 },
  actions: { alignSelf: 'stretch', flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  button: {
    flexGrow: 1,
    flexBasis: '46%',
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 10,
    flexDirection: 'row',
    gap: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  reason: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  tell: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
