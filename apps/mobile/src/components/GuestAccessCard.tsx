import { Ionicons } from '@expo/vector-icons';
import type { Meeting, MeetingGuestLink, UpdateMeetingGuestLink } from '@sampledge/contracts';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import { shareLink } from '../lib/shareLink';
import { useWorkspace } from '../state/AppProvider';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Button } from './Button';
import { Glass } from './Glass';
import { Text } from './Text';

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const randomPasscode = () =>
  Array.from({ length: 6 }, () => ABC[Math.floor(Math.random() * ABC.length)]).join('');

/**
 * People outside the organization: the meeting's guest link (share it anywhere, any email
 * works), and for the organizer how guests get in (lobby or straight in), a passcode, and
 * Lock meeting. Server problems that keep outsiders out are shown in plain words.
 */
export function GuestAccessCard({ m }: { m: Meeting }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [link, setLink] = useState<MeetingGuestLink | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [shared, setShared] = useState<string | null>(null);

  useEffect(() => {
    if (m.status === 'cancelled') return;
    void engine
      .scheduleLoad<MeetingGuestLink>(`/v1/meetings/${m.meetingId}/guest-link`)
      .then((l) => setLink(l ?? null))
      .catch(() => setLink(null));
  }, [engine, m]);

  if (!link || m.status === 'cancelled') return null;
  const change = async (key: string, body: UpdateMeetingGuestLink) => {
    setBusy(key);
    setError(null);
    try {
      const next = await engine.scheduleAct<MeetingGuestLink>(
        'PATCH',
        `/v1/meetings/${m.meetingId}/guest-link`,
        body,
      );
      if (next) setLink(next);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(null);
    }
  };
  const message = [link.url, ...(link.passcode ? [`Passcode: ${link.passcode}`] : [])].join('\n');
  const summary = !link.enabled
    ? 'Turned off. Nobody new can join with the link.'
    : link.locked
      ? 'Locked. Nobody new gets in until you unlock it.'
      : link.admission === 'auto'
        ? 'Anyone with the link joins from any email (Gmail, Outlook, Zoho…) and goes straight in.'
        : 'Anyone with the link joins from any email (Gmail, Outlook, Zoho…) and waits in the lobby.';

  return (
    <View style={{ gap: space.sm }} testID="guest-access-card">
      <Text variant="overline" tone="subtle" style={{ marginLeft: space.xs }}>
        Guests from outside
      </Text>
      <Glass style={{ padding: space.lg, gap: space.md }}>
        <View style={styles.row}>
          <View style={[styles.badge, { backgroundColor: alpha(c.accent, 0.16) }]}>
            <Ionicons name="globe-outline" size={18} color={c.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">Guest link</Text>
            <Text variant="meta" tone="muted">
              {summary}
            </Text>
          </View>
          {link.canManage ? (
            <Switch
              value={link.enabled}
              disabled={!!busy}
              onValueChange={(v) => void change('enabled', { enabled: v })}
              accessibilityLabel="Guest link on"
              trackColor={{ true: c.accent }}
            />
          ) : null}
        </View>

        {link.enabled ? (
          <>
            <Button
              icon="share-outline"
              title={shared ?? (link.passcode ? 'Share link and passcode' : 'Share guest link')}
              onPress={() =>
                void shareLink(message, m.title).then((r) => {
                  setShared(r === 'copied' ? 'Copied' : 'Shared');
                  setTimeout(() => setShared(null), 1800);
                })
              }
            />
            {link.problems.map((p) => (
              <View
                key={p.code}
                style={[styles.problem, { backgroundColor: alpha(c.warning, 0.12) }]}
                testID="guest-access-problem"
              >
                <Ionicons name="warning-outline" size={16} color={c.warning} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="meta" style={{ color: c.warning }}>
                    {p.message}
                  </Text>
                  {link.canManage ? (
                    <Text variant="meta" tone="muted">
                      {p.fix}
                    </Text>
                  ) : null}
                </View>
              </View>
            ))}
          </>
        ) : null}

        {link.canManage && link.enabled ? (
          <View style={{ gap: space.sm }}>
            <Text variant="label" tone="muted">
              How guests get in
            </Text>
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              {(
                [
                  ['lobby', 'enter-outline', 'Wait in lobby'],
                  ['auto', 'flash-outline', 'Let in automatically'],
                ] as const
              ).map(([v, icon, label]) => {
                const on = link.admission === v;
                return (
                  <Pressable
                    key={v}
                    onPress={() => !on && void change('admission', { admission: v })}
                    disabled={!!busy}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    aria-checked={on}
                    testID={`guest-admission-${v}`}
                    style={[
                      styles.choice,
                      {
                        borderColor: on ? c.accent : c.border,
                        backgroundColor: on ? alpha(c.accent, 0.12) : 'transparent',
                      },
                    ]}
                  >
                    <Ionicons name={icon} size={16} color={on ? c.accent : c.textMuted} />
                    <Text variant="meta" numberOfLines={1} style={{ flexShrink: 1 }}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.row}>
              <Ionicons name="key-outline" size={18} color={c.textSubtle} />
              <Text style={{ flex: 1 }}>Passcode</Text>
              {code === null ? (
                link.passcode ? (
                  <>
                    <Text variant="bodyStrong" style={{ letterSpacing: 3 }} testID="guest-passcode">
                      {link.passcode}
                    </Text>
                    <Pressable onPress={() => setCode(link.passcode)} accessibilityRole="button">
                      <Text variant="label" tone="accent">
                        Change
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => void change('nopass', { passcode: null })}
                      accessibilityRole="button"
                    >
                      <Text variant="label" style={{ color: c.danger }}>
                        Remove
                      </Text>
                    </Pressable>
                  </>
                ) : (
                  <Pressable onPress={() => setCode(randomPasscode())} accessibilityRole="button">
                    <Text variant="label" tone="accent">
                      Add
                    </Text>
                  </Pressable>
                )
              ) : null}
            </View>
            {code !== null ? (
              <View style={styles.row}>
                <TextInput
                  value={code}
                  onChangeText={(t) => setCode(t.replace(/[^A-Za-z0-9]/g, '').slice(0, 12))}
                  autoCapitalize="characters"
                  autoFocus
                  accessibilityLabel="Meeting passcode"
                  style={[
                    styles.input,
                    { color: c.text, borderColor: c.border, backgroundColor: c.surfaceSunken },
                  ]}
                />
                <Button
                  kind="quiet"
                  title="Cancel"
                  onPress={() => setCode(null)}
                  disabled={busy === 'passcode'}
                />
                <Button
                  title="Save"
                  busy={busy === 'passcode'}
                  disabled={code.length < 4}
                  onPress={() =>
                    void change('passcode', { passcode: code }).then((ok) => ok && setCode(null))
                  }
                />
              </View>
            ) : null}

            <View style={styles.row}>
              <Ionicons
                name={link.locked ? 'lock-closed' : 'lock-open-outline'}
                size={18}
                color={link.locked ? c.warning : c.textSubtle}
              />
              <View style={{ flex: 1 }}>
                <Text>Lock meeting</Text>
                <Text variant="meta" tone="muted">
                  Nobody new gets in. People already in stay.
                </Text>
              </View>
              <Switch
                value={link.locked}
                disabled={!!busy}
                onValueChange={(v) => void change('lock', { locked: v })}
                accessibilityLabel="Lock meeting"
                trackColor={{ true: c.warning }}
              />
            </View>
          </View>
        ) : null}
        {error ? (
          <Text variant="meta" style={{ color: c.danger }}>
            {error}
          </Text>
        ) : null}
      </Glass>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  badge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  problem: {
    flexDirection: 'row',
    gap: space.sm,
    padding: space.sm,
    borderRadius: radius.md,
    alignItems: 'flex-start',
  },
  choice: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: space.sm,
    paddingHorizontal: space.sm,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  input: {
    flex: 1,
    height: 40,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: space.sm,
    fontSize: 16,
    letterSpacing: 3,
  },
});
