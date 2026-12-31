import { Ionicons } from '@expo/vector-icons';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import {
  SAFETY_CATEGORY_INFO,
  SAFETY_HIDDEN_LABELS,
  type SafetyPrivacy,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { Avatar } from '../../components/Avatar';
import { BusinessMessagesSettings } from '../../components/BusinessChat';
import { Glass } from '../../components/Glass';
import { netErrorText, SmallButton } from '../../components/NetworkBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useMySafety, useMySafetyActions } from '../../lib/mySafety';
import { alpha, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const WHO = [
  { key: 'messagesFrom', label: 'Write to me' },
  { key: 'callsFrom', label: 'Call me' },
  { key: 'filesFrom', label: 'Send me pictures, videos and files' },
  { key: 'groupsFrom', label: 'Add me to groups' },
] as const;
const STATE = { received: 'Received', checking: 'Being checked', closed: 'Closed' } as const;

/** Settings → My Safety & Privacy (docs/safety.md). Everything here is only your own choice. */
export default function MySafetyScreen() {
  const t = useT();
  const { theme } = useTheme();
  const c = theme.colors;
  const s = useMySafety();
  const { setBlocked, savePrivacy, act } = useMySafetyActions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(netErrorText(e));
    } finally {
      setBusy(false);
    }
  };
  const privacy = (patch: Partial<SafetyPrivacy>) => void run(() => savePrivacy(patch));
  if (!s)
    return (
      <Screen edges={['bottom']}>
        <Text tone="muted" style={{ padding: space.lg }}>
          {t('Loading…')}
        </Text>
      </Screen>
    );
  const isBlocked = (id: string) => s.blocked.some((b) => b.ids.includes(id));
  const reported = [
    ...new Map(s.reports.flatMap((r) => (r.about ? [[r.about.userId, r.about] as const] : []))),
  ].map(([, p]) => p);
  return (
    <Screen edges={['bottom']}>
      <ScrollView
        testID="my-safety"
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }}
      >
        {error ? (
          <Text variant="meta" tone="danger" accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {(
            [
              ['shield-checkmark', t('Hidden from you'), s.notices.length],
              ['ban', t('Blocked people'), s.blocked.length],
              ['flag', t('Reports sent'), s.reports.length],
            ] as const
          ).map(([icon, label, n]) => (
            <Glass key={label} style={{ flex: 1, padding: space.md, gap: 2 }}>
              <Ionicons name={icon} size={19} color={c.accent} />
              <Text variant="title">{n}</Text>
              <Text variant="meta" tone="muted">
                {label}
              </Text>
            </Glass>
          ))}
        </View>

        <Part
          title={t('Who can reach me')}
          hint={t(
            'People you know are the ones you wrote to, your connections and favourites. The owner and admins of your organization can always reach you.',
          )}
        >
          {WHO.map(({ key, label }) => (
            <View key={key} style={{ gap: 6 }}>
              <Text>{t(label)}</Text>
              <View
                accessibilityRole="radiogroup"
                accessibilityLabel={t(label)}
                style={[styles.pick, { backgroundColor: c.surfaceSunken }]}
              >
                {(['everyone', 'known'] as const).map((w) => {
                  const on = s.privacy[key] === w;
                  return (
                    <Pressable
                      key={w}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                      aria-checked={on}
                      onPress={() => privacy({ [key]: w })}
                      style={[styles.option, on && { backgroundColor: c.surfaceRaised }]}
                    >
                      <Text variant="label" tone={on ? undefined : 'muted'}>
                        {w === 'everyone' ? t('Everyone') : t('People I know')}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
        </Part>

        <Part
          title={t('Business messages')}
          hint={t(
            'Businesses you have something to do with can send you news and surveys. Offers come only when you say yes.',
          )}
        >
          <BusinessMessagesSettings />
        </Part>

        <Part
          title={t('Blocked people')}
          hint={t(
            'They can’t message you, call you, send you files or add you to groups. This is your own choice and is not a suspension by SampConnect.',
          )}
          empty={s.blocked.length ? null : t('You haven’t blocked anyone.')}
        >
          {s.blocked.map((b) => (
            <View key={b.userId} style={styles.row}>
              <Avatar name={b.name} uri={b.avatarUrl} size={38} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {b.name}
                </Text>
                <Text variant="meta" tone="muted">
                  {t('Blocked on {date}', { date: when(b.at) })}
                </Text>
              </View>
              <SmallButton
                title={t('Unblock')}
                accessibilityLabel={`${t('Unblock')} ${b.name}`}
                onPress={() => void run(() => setBlocked(b.userId, false))}
              />
            </View>
          ))}
        </Part>

        <Part
          title={t('Security notifications')}
          hint={t('What SampConnect hid before it reached you. The content itself is never shown.')}
          empty={s.notices.length ? null : t('Nothing was hidden from you.')}
        >
          {s.notices.map((n) => (
            <View key={n.id} style={{ gap: 8 }}>
              <View style={styles.row}>
                <Avatar name={n.sender.name} uri={n.sender.avatarUrl} size={38} />
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">
                    {n.sender.name} · {t(SAFETY_HIDDEN_LABELS[n.hidden])}
                    {n.count > 1 ? ` · ${t('{n} attempts', { n: n.count })}` : ''}
                  </Text>
                  <Text variant="meta" tone="muted">
                    {when(n.at)} · {n.group?.name ?? t('Direct')} · {n.reference}
                  </Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginLeft: 50 }}>
                {n.reported ? (
                  <Tag text={t('Reported')} />
                ) : (
                  <SmallButton
                    title={t('Report')}
                    onPress={() => void run(() => act(n.id, { action: 'report' }))}
                  />
                )}
                {isBlocked(n.sender.userId) ? (
                  <Tag text={t('Blocked')} />
                ) : (
                  <SmallButton
                    title={t('Block')}
                    kind="danger"
                    onPress={() => void run(() => act(n.id, { action: 'block' }))}
                  />
                )}
              </View>
            </View>
          ))}
        </Part>

        <Part
          title={t('Reported people')}
          hint={t('They never learn that you reported them.')}
          empty={reported.length ? null : t('You haven’t reported anyone.')}
        >
          {reported.map((p) => (
            <View key={p.userId} style={styles.row}>
              <Avatar name={p.name} size={32} />
              <Text style={{ flex: 1 }}>{p.name}</Text>
              {isBlocked(p.userId) ? <Tag text={t('Blocked')} /> : null}
            </View>
          ))}
        </Part>

        <Part
          title={t('My submitted reports')}
          hint={t(
            'A SampConnect moderator reads every report. What is decided about someone else’s account stays private.',
          )}
          empty={s.reports.length ? null : t('You haven’t sent any reports.')}
        >
          {s.reports.map((r) => (
            <View key={r.caseNo} style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">
                  {r.caseNo} · {t(SAFETY_CATEGORY_INFO[r.category].label)}
                </Text>
                <Text variant="meta" tone="muted">
                  {when(r.at)}
                  {r.about ? ` · ${r.about.name}` : ''}
                </Text>
              </View>
              <Tag text={t(STATE[r.state])} />
            </View>
          ))}
        </Part>

        <Part
          title={t('Notification preferences')}
          hint={t('The notice inside SampConnect always shows. It never says what was hidden.')}
        >
          {(
            [
              ['noticePush', t('Also notify me on my devices when something was hidden')],
              ['animations', t('Moving pictures in safety notices')],
            ] as const
          ).map(([key, label]) => (
            <View key={key} style={styles.row}>
              <Text style={{ flex: 1 }}>{label}</Text>
              <Switch
                value={s.privacy[key]}
                onValueChange={(v) => privacy({ [key]: v })}
                trackColor={{ true: c.accent }}
                accessibilityLabel={label}
              />
            </View>
          ))}
        </Part>
      </ScrollView>
    </Screen>
  );
}

function Tag({ text }: { text: string }) {
  const { theme } = useTheme();
  return (
    <View style={[styles.tag, { backgroundColor: alpha(theme.colors.textMuted, 0.14) }]}>
      <Text variant="meta" tone="muted">
        {text}
      </Text>
    </View>
  );
}

function Part({
  title,
  hint,
  empty,
  children,
}: {
  title: string;
  hint?: string;
  /** Shown instead of the content. */
  empty?: string | null;
  children: ReactNode;
}) {
  return (
    <Glass style={{ padding: space.lg, gap: space.md }}>
      <View style={{ gap: 4 }}>
        <Text variant="bodyStrong" accessibilityRole="header">
          {title}
        </Text>
        {hint ? (
          <Text variant="meta" tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      {empty ? (
        <Text variant="meta" tone="subtle">
          {empty}
        </Text>
      ) : (
        children
      )}
    </Glass>
  );
}

const styles = StyleSheet.create({
  pick: { flexDirection: 'row', borderRadius: 12, padding: 4, gap: 4 },
  option: {
    flex: 1,
    minHeight: 40,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tag: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
});
