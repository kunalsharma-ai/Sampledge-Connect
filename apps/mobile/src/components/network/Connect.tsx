import { Ionicons } from '@expo/vector-icons';
import {
  allowanceText,
  allowanceUsedUpText,
  uuidv7,
  type Circle,
  type NetworkConfig,
  type NetworkLinkStatus,
  type NetworkPerson,
  type Relationship,
} from '@sampledge/contracts';
import { useEffect, useState, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { confirmThen } from '../../lib/confirm';
import { trackProfileLink } from '../../lib/insights';
import { useWorkspace } from '../../state/AppProvider';
import { useInNetwork, useNet } from '../../state/useNetwork';
import { TransportError } from '../../sync/transport';
import { alpha, weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PersonAvatar } from '../Avatar';
import { Button } from '../Button';
import { SmallButton, netErrorText, useMessagePerson } from '../NetworkBits';
import { Text } from '../Text';

/**
 * The one way to connect with somebody on the phone (docs/network.md → Asking to connect), the
 * same as on the web: the message somebody asks for, the weekly number of requests and "ask
 * again later" work the same behind every Connect button. The server decides.
 */

export const useNetworkConfig = (): NetworkConfig | undefined =>
  useNet<NetworkConfig>(useInNetwork() ? '/v1/network/config' : null).data;

/** What the Console calls the section and whether this person has it, in both accounts. */
export function useNetworkSection(): { enabled: boolean; name: string; benefits: boolean } {
  const network = useInNetwork();
  const config = useNetworkConfig();
  const link = useNet<NetworkLinkStatus>(network ? null : '/v1/network/link').data;
  const s = config ?? link?.section;
  return {
    enabled: s?.enabled ?? true,
    name: s?.name ?? 'Network',
    benefits: s?.benefits ?? false,
  };
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** A sheet from the bottom that stays above the keyboard. */
export function BottomSheet({
  title,
  hint,
  full,
  onClose,
  children,
}: {
  title: string;
  hint?: string;
  /** The whole screen, and nothing but the children: they bring their own way out. */
  full?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent visible animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.backdrop, { backgroundColor: alpha('#000000', theme.dark ? 0.55 : 0.35) }]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Close"
          accessibilityRole="button"
        />
        <View
          accessibilityLabel={full ? title : undefined}
          style={
            full
              ? { flex: 1 }
              : [
                  styles.sheet,
                  {
                    backgroundColor: c.surfaceRaised,
                    borderColor: c.border,
                    paddingBottom: insets.bottom + space.lg,
                  },
                ]
          }
        >
          {full ? null : (
            <>
              <View style={[styles.grab, { backgroundColor: c.border }]} />
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="heading" accessibilityRole="header">
                    {title}
                  </Text>
                  {hint ? (
                    <Text variant="meta" tone="muted">
                      {hint}
                    </Text>
                  ) : null}
                </View>
                <Pressable
                  onPress={onClose}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                >
                  <Ionicons name="close" size={22} color={c.textMuted} />
                </Pressable>
              </View>
            </>
          )}
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** "You have sent 8 of your 20 weekly connection requests…" with a thin meter. */
export function AllowanceMeter({ config }: { config: NetworkConfig | undefined }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const a = config?.allowance;
  const text = a && allowanceText(a);
  if (!a || !text || !a.limit) return null;
  const out = allowanceUsedUpText(a);
  return (
    <View style={{ gap: 6 }} testID="request-allowance">
      <View
        style={[styles.meter, { backgroundColor: c.surfaceSunken }]}
        accessibilityRole="progressbar"
        accessibilityLabel="Connection requests this week"
        accessibilityValue={{ min: 0, max: a.limit, now: Math.min(a.used, a.limit) }}
      >
        <View
          style={{
            width: `${Math.min(100, (a.used / a.limit) * 100)}%`,
            height: 4,
            borderRadius: 2,
            backgroundColor: out ? c.warning : c.accent,
          }}
        />
      </View>
      <Text variant="meta" tone="muted">
        {out ?? text}
      </Text>
    </View>
  );
}

/** Why Connect can't be pressed right now, or null when it can. */
export function connectBlockedText(
  r: Relationship,
  config: NetworkConfig | undefined,
): string | null {
  if (r.askAgainAt && new Date(r.askAgainAt).getTime() > Date.now())
    return `You can ask again from ${new Date(r.askAgainAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}.`;
  return config ? allowanceUsedUpText(config.allowance) : null;
}

/** 'sent', 'queued', or why the server said no (with its words). */
export function useSendRequest(person: NetworkPerson) {
  const { engine } = useWorkspace();
  return async (
    message: string,
    circle: Circle,
  ): Promise<{ ok: boolean; reason?: string; text?: string }> => {
    trackProfileLink(person.userId, 'connect');
    try {
      await engine.netSend({
        method: 'POST',
        path: '/v1/network/requests',
        body: { clientActionId: uuidv7(), toUserId: person.userId, circle, message },
        label: `Connection request to ${person.displayName}`,
        scopes: ['requests', 'connections'],
      });
      return { ok: true };
    } catch (e) {
      const d = e instanceof TransportError ? (e.details as { reason?: string } | undefined) : null;
      return { ok: false, reason: d?.reason ?? 'refused', text: netErrorText(e) };
    }
  };
}

const STARTERS = [
  'We have a few connections in common and I’d like to stay in touch.',
  'Your profile caught my eye. I’d like to hear more about what you do.',
  'We share an interest and I thought it would be good to connect.',
];

/** Write to somebody with your request: compose, look at it the way they will, send. */
export function ConnectSheet({
  person,
  required,
  onClose,
  onSent,
}: {
  person: NetworkPerson;
  /** They only take requests with a message. */
  required: boolean;
  onClose: () => void;
  onSent: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const config = useNetworkConfig();
  const me = useNet<NetworkPerson>('/v1/network/me').data;
  const send = useSendRequest(person);
  const [message, setMessage] = useState('');
  const [step, setStep] = useState<'write' | 'review'>('write');
  const [circle, setCircle] = useState<Circle>('business');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const first = firstName(person.displayName);
  const max = config?.message.max ?? 300;
  const min = required ? (config?.message.min ?? 1) : 0;
  const text = message.trim();
  const short = text.length > 0 || required ? Math.max(0, min - text.length) : 0;
  const out = config ? allowanceUsedUpText(config.allowance) : null;
  const go = async () => {
    setBusy(true);
    setError(null);
    const r = await send(text, circle);
    setBusy(false);
    if (!r.ok) {
      setStep('write');
      return setError(r.text ?? 'That didn’t work.');
    }
    onSent();
    onClose();
  };
  return (
    <BottomSheet
      title={step === 'write' ? `Connect with ${first}` : 'Review your request'}
      hint={
        step === 'review'
          ? `This is what ${first} will see.`
          : required
            ? `${first} asks for a short message with every request.`
            : 'Add a message if you like. People accept more often when they know why.'
      }
      onClose={() => !busy && onClose()}
    >
      <ScrollView
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ gap: space.md }}
        keyboardShouldPersistTaps="handled"
      >
        {step === 'write' ? (
          <View style={{ gap: space.md }} testID="connect-message">
            <View
              style={[
                styles.compose,
                { backgroundColor: c.surfaceSunken, borderColor: text ? c.accent : c.border },
              ]}
            >
              <TextInput
                value={message}
                onChangeText={setMessage}
                maxLength={max}
                multiline
                placeholder={`Hi ${first}, …`}
                placeholderTextColor={c.textSubtle}
                accessibilityLabel={`Message to ${person.displayName}`}
                testID="connect-message-text"
                style={[styles.input, { color: c.text }]}
              />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text variant="meta" tone="subtle">
                  {short ? `${short} more character${short === 1 ? '' : 's'} needed` : ''}
                </Text>
                <Text variant="meta" tone="subtle">
                  {message.length}/{max}
                </Text>
              </View>
            </View>
            {!text
              ? STARTERS.map((s) => (
                  <Pressable
                    key={s}
                    accessibilityRole="button"
                    onPress={() => setMessage(`Hi ${first}, ${s[0]!.toLowerCase()}${s.slice(1)}`)}
                    style={[styles.starter, { borderColor: c.border }]}
                  >
                    <Text variant="meta" tone="muted">
                      {s}
                    </Text>
                  </Pressable>
                ))
              : null}
            <AllowanceMeter config={config} />
            {error ? (
              <Text variant="label" tone="danger" accessibilityLiveRegion="polite">
                {error}
              </Text>
            ) : null}
            {text || required ? (
              <Button
                title="Review"
                disabled={!!short || !text || !!out}
                onPress={() => setStep('review')}
              />
            ) : (
              <Button
                title="Send without a message"
                icon="paper-plane-outline"
                busy={busy}
                disabled={!!out}
                onPress={() => void go()}
              />
            )}
          </View>
        ) : (
          <View style={{ gap: space.md }} testID="connect-review">
            <View style={[styles.card, { borderColor: c.border, backgroundColor: c.surface }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <PersonAvatar
                  userId={me?.userId ?? ''}
                  name={me?.displayName ?? ''}
                  uri={me?.avatarUrl}
                  size={40}
                  presence={false}
                />
                <Text tone="muted" style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{me?.displayName ?? 'You'}</Text> wants to connect
                </Text>
              </View>
              <View style={[styles.bubble, { backgroundColor: alpha(c.accent, 0.12) }]}>
                <Text>{text}</Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <Text variant="meta" tone="muted">
                Add to
              </Text>
              {(['business', 'friends'] as const).map((x) => (
                <SmallButton
                  key={x}
                  title={x === 'business' ? 'Business' : 'Friends'}
                  kind={circle === x ? 'primary' : 'quiet'}
                  onPress={() => setCircle(x)}
                />
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button
                title="Edit"
                kind="quiet"
                disabled={busy}
                onPress={() => setStep('write')}
                style={{ flex: 1 }}
              />
              <Button
                title="Send request"
                icon="paper-plane-outline"
                busy={busy}
                onPress={() => void go()}
                style={{ flex: 2 }}
              />
            </View>
          </View>
        )}
      </ScrollView>
    </BottomSheet>
  );
}

/** Connect, Pending, Accept or Message: always the one step that fits. */
export function MainAction({
  person,
  relation: r,
  ask = false,
  wide = false,
}: {
  person: NetworkPerson;
  relation: Relationship;
  /** Offer to write something although it isn't asked for (on a profile). */
  ask?: boolean;
  /** The full-size button of a profile. */
  wide?: boolean;
}) {
  const { engine } = useWorkspace();
  const { theme } = useTheme();
  const c = theme.colors;
  const config = useNetworkConfig();
  const send = useSendRequest(person);
  const { message, error: chatError } = useMessagePerson();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [writing, setWriting] = useState<'required' | 'optional' | null>(null);
  // The list caught up (accepted, withdrawn): what it says counts again.
  useEffect(() => setSent(false), [r.connection, r.requestId]);
  const pill = (
    title: string,
    icon: keyof typeof Ionicons.glyphMap,
    onPress: () => void,
    primary: boolean,
    off = false,
    testID?: string,
  ) => (
    <Pressable
      onPress={onPress}
      disabled={off || busy}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${person.displayName}`}
      accessibilityState={{ disabled: off || busy }}
      testID={testID}
      style={({ pressed }) => [
        styles.pill,
        wide && styles.wide,
        primary
          ? { backgroundColor: c.accent, borderColor: c.accent }
          : { backgroundColor: 'transparent', borderColor: c.border },
        { opacity: off || busy ? 0.5 : pressed ? 0.8 : 1 },
      ]}
    >
      <Ionicons name={icon} size={wide ? 18 : 15} color={primary ? c.onAccent : c.text} />
      <Text variant="label" style={{ color: primary ? c.onAccent : c.text }} numberOfLines={1}>
        {title}
      </Text>
    </Pressable>
  );
  const note = (t: string | null) =>
    t ? (
      <Text variant="meta" tone="danger" accessibilityLiveRegion="polite">
        {t}
      </Text>
    ) : null;
  if (r.connection === 'connected' || (r.colleague && r.workUserId))
    return (
      <>
        {pill(
          'Message',
          'chatbubble-outline',
          () => {
            trackProfileLink(person.userId, 'message');
            void message(person.userId);
          },
          wide,
        )}
        {note(chatError)}
      </>
    );
  if (r.connection === 'incoming' && r.requestId)
    return pill(
      'Accept',
      'checkmark',
      () =>
        void engine.netAct({
          method: 'POST',
          path: `/v1/network/requests/${r.requestId}/respond`,
          body: { clientActionId: uuidv7(), accept: true, circle: 'business' },
          label: `Accepting ${person.displayName}`,
          scopes: ['requests', 'connections'],
        }),
      true,
    );
  if (sent || r.connection === 'outgoing')
    return pill(
      'Pending',
      'time-outline',
      () => withdraw(engine, person, r.requestId!),
      false,
      !r.requestId,
      'connect-pending',
    );
  const blocked = connectBlockedText(r, config);
  if (!r.canRequest && !blocked) return null;
  const connect = async () => {
    setError(null);
    if (r.needsMessage) return setWriting('required');
    if (ask) return setWriting('optional');
    setBusy(true);
    const x = await send('', 'business');
    setBusy(false);
    if (x.ok) return setSent(true);
    if (x.reason === 'message_required') return setWriting('required');
    setError(x.text ?? null);
  };
  return (
    <>
      {pill(
        'Connect',
        r.needsMessage ? 'create-outline' : 'person-add-outline',
        () => void connect(),
        true,
        !!blocked,
        'connect',
      )}
      {wide && blocked ? (
        <Text variant="meta" tone="muted">
          {blocked}
        </Text>
      ) : null}
      {note(error)}
      {writing ? (
        <ConnectSheet
          person={person}
          required={writing === 'required'}
          onClose={() => setWriting(null)}
          onSent={() => setSent(true)}
        />
      ) : null}
    </>
  );
}

/** Asks first, then takes your request back. */
export function withdraw(
  engine: ReturnType<typeof useWorkspace>['engine'],
  person: NetworkPerson,
  requestId: string,
) {
  confirmThen(
    'Withdraw your request?',
    `${person.displayName} is told that you took it back. It still counts towards your requests this week.`,
    'Withdraw',
    () =>
      void engine.netAct({
        method: 'DELETE',
        path: `/v1/network/requests/${requestId}`,
        label: `Withdrawing your request to ${person.displayName}`,
        scopes: ['requests', 'connections'],
      }),
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    gap: space.md,
  },
  grab: { width: 36, height: 4, borderRadius: 2, alignSelf: 'center' },
  meter: { height: 4, borderRadius: 2, overflow: 'hidden' },
  compose: { borderWidth: 1, borderRadius: 18, padding: space.md, gap: 6 },
  input: {
    minHeight: 96,
    maxHeight: 200,
    fontWeight: weights.regular,
    fontSize: 16,
    textAlignVertical: 'top',
    padding: 0,
  },
  starter: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignSelf: 'flex-start',
  },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 20, padding: space.lg, gap: 12 },
  bubble: { borderRadius: 18, borderTopLeftRadius: 6, padding: 12 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  wide: { height: 44, flex: 1 },
});
