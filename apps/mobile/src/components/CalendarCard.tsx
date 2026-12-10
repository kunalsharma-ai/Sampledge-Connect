import { Ionicons } from '@expo/vector-icons';
import {
  CALENDAR_SOURCE_LABELS,
  SYNC_STATE_LABELS,
  type CalendarHistoryItem,
  type CalendarState,
  type Meeting,
  type MeetingGuestLink,
} from '@sampledge/contracts';
import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { CALENDAR_STATUS_LABELS, calendarStatus, categoryOf, STATUS_COLOR } from '../lib/calendar';
import { shareLink } from '../lib/shareLink';
import { dayLabel } from '../lib/time';
import { useWorkspace } from '../state/AppProvider';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Button } from './Button';
import { Glass } from './Glass';
import { Text } from './Text';

const STATES: { value: CalendarState; label: string }[] = [
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'tentative', label: 'Pending' },
  { value: 'completed', label: 'Completed' },
  { value: 'missed', label: 'Missed' },
];

/**
 * The calendar side of a meeting: category, colour-coded status, client, source and SampForce
 * sync (with Retry), CRM link, outcome and internal notes, and earlier meetings with the client.
 */
export function CalendarCard({ m, organizer }: { m: Meeting; organizer: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const cal = m.calendar;
  const [notes, setNotes] = useState(cal?.notes ?? '');
  const [outcome, setOutcome] = useState(cal?.outcome ?? '');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<CalendarHistoryItem[]>([]);
  // The link for people outside the organization (name + email, optional email code, lobby).
  const [guestLink, setGuestLink] = useState<MeetingGuestLink | null>(null);
  useEffect(() => {
    if (m.status === 'cancelled') return;
    void engine
      .scheduleLoad<MeetingGuestLink>(`/v1/meetings/${m.meetingId}/guest-link`)
      .then((l) => setGuestLink(l ?? null))
      .catch(() => setGuestLink(null));
  }, [engine, m]);

  useEffect(() => {
    setNotes(cal?.notes ?? '');
    setOutcome(cal?.outcome ?? '');
  }, [cal?.notes, cal?.outcome]);
  const email = cal?.client?.email;
  useEffect(() => {
    if (!email) return;
    void engine
      .scheduleLoad<CalendarHistoryItem[]>(
        `/v1/schedule/history?email=${encodeURIComponent(email)}&except=${m.meetingId}`,
      )
      .then((h) => setHistory(h ?? []))
      .catch(() => undefined);
  }, [engine, email, m.meetingId]);

  if (!cal) return null;
  const st = calendarStatus(m);
  const cat = categoryOf(m);
  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };
  const patch = (body: object, key: string) =>
    act(key, () => engine.scheduleAct('PATCH', `/v1/schedule/events/${m.meetingId}`, body));
  const syncBad = cal.sync.state === 'failed' || cal.sync.state === 'action_required';
  const dirty = notes !== (cal.notes ?? '') || outcome !== (cal.outcome ?? '');

  return (
    <View style={{ gap: space.sm }} testID="calendar-card">
      <Text variant="overline" tone="subtle" style={{ marginLeft: space.xs }}>
        Calendar
      </Text>
      <Glass style={{ padding: space.lg, gap: space.md }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          <View style={[styles.tag, { backgroundColor: alpha(cat.color, 0.16) }]}>
            <Text variant="meta" style={{ color: cat.color }}>
              {cat.label}
            </Text>
          </View>
          <View style={[styles.tag, { backgroundColor: alpha(STATUS_COLOR[st], 0.16) }]}>
            <View style={[styles.dot, { backgroundColor: STATUS_COLOR[st] }]} />
            <Text variant="meta">{CALENDAR_STATUS_LABELS[st]}</Text>
          </View>
          <View style={[styles.tag, { backgroundColor: alpha(c.textSubtle, 0.12) }]}>
            <Text variant="meta" tone="muted">
              {CALENDAR_SOURCE_LABELS[cal.source]}
            </Text>
          </View>
        </View>

        {cal.client && (cal.client.name || cal.client.email || cal.client.company) ? (
          <View style={{ gap: 2 }}>
            <Text variant="bodyStrong">{cal.client.name || cal.client.email}</Text>
            {cal.client.company ? <Text tone="muted">{cal.client.company}</Text> : null}
            {cal.client.email ? (
              <Pressable onPress={() => void Linking.openURL(`mailto:${cal.client!.email}`)}>
                <Text tone="accent">{cal.client.email}</Text>
              </Pressable>
            ) : null}
            {cal.client.phone ? (
              <Pressable onPress={() => void Linking.openURL(`tel:${cal.client!.phone}`)}>
                <Text tone="accent">{cal.client.phone}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {cal.location ? (
          <Text tone="muted">
            <Ionicons name="location-outline" size={14} /> {cal.location}
          </Text>
        ) : null}

        {cal.sync.state !== 'off' ? (
          <View
            style={[styles.sync, { backgroundColor: alpha(syncBad ? c.warning : c.success, 0.12) }]}
          >
            <Ionicons
              name={syncBad ? 'warning-outline' : 'sync-outline'}
              size={16}
              color={syncBad ? c.warning : c.success}
            />
            <Text variant="meta" style={{ flex: 1 }}>
              SampForce: {SYNC_STATE_LABELS[cal.sync.state]}
              {cal.sync.error && syncBad ? ` · ${cal.sync.error}` : ''}
            </Text>
            {syncBad ? (
              <Pressable
                onPress={() =>
                  void act('retry', () =>
                    engine.scheduleAct('POST', `/v1/schedule/sync/retry/${m.meetingId}`),
                  )
                }
                accessibilityRole="button"
                accessibilityLabel="Retry sync"
              >
                <Text variant="label" tone="accent">
                  Retry
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {cal.sampforce?.url ? (
            <Button
              kind="quiet"
              icon="briefcase-outline"
              title="View CRM record"
              onPress={() => void Linking.openURL(cal.sampforce!.url!)}
            />
          ) : null}
          {guestLink?.enabled ? (
            <Button
              kind="quiet"
              icon="link-outline"
              title="Share guest link"
              onPress={() => void shareLink(guestLink.url, m.title)}
            />
          ) : null}
        </View>

        {organizer && m.status === 'scheduled' ? (
          <View style={{ gap: space.xs }}>
            <Text variant="label" tone="muted">
              Status
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
              {STATES.map((s) => {
                const on = (cal.state ?? 'confirmed') === s.value;
                return (
                  <Pressable
                    key={s.label}
                    onPress={() => void patch({ state: s.value }, 'state')}
                    disabled={!!busy}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    aria-checked={on}
                    style={[
                      styles.choice,
                      {
                        borderColor: on ? c.accent : c.border,
                        backgroundColor: on ? alpha(c.accent, 0.14) : 'transparent',
                      },
                    ]}
                  >
                    <Text variant="meta" tone={on ? 'accent' : 'muted'}>
                      {s.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        <View style={{ gap: space.xs }}>
          <Text variant="label" tone="muted">
            Outcome
          </Text>
          <TextInput
            value={outcome}
            onChangeText={setOutcome}
            multiline
            maxLength={4000}
            placeholder="What came out of it? Next steps?"
            placeholderTextColor={c.textSubtle}
            accessibilityLabel="Outcome"
            style={[
              styles.input,
              { color: c.text, borderColor: c.border, backgroundColor: c.surfaceSunken },
            ]}
          />
          <Text variant="label" tone="muted">
            Internal notes (never shown to the client or sent to SampForce)
          </Text>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            multiline
            maxLength={8000}
            placeholder="Notes for your team"
            placeholderTextColor={c.textSubtle}
            accessibilityLabel="Internal notes"
            style={[
              styles.input,
              { color: c.text, borderColor: c.border, backgroundColor: c.surfaceSunken },
            ]}
          />
          {dirty ? (
            <Button
              title="Save notes"
              icon="save-outline"
              busy={busy === 'notes'}
              onPress={() => void patch({ notes, outcome }, 'notes')}
            />
          ) : null}
        </View>
        {error ? <Text tone="danger">{error}</Text> : null}

        {history.length ? (
          <View style={{ gap: space.xs }}>
            <Text variant="label" tone="muted">
              Earlier meetings with this client
            </Text>
            {history.slice(0, 5).map((h) => (
              <View
                key={h.meetingId}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
              >
                <View style={[styles.dot, { backgroundColor: STATUS_COLOR[h.status] }]} />
                <Text variant="meta" style={{ flex: 1 }} numberOfLines={1}>
                  {dayLabel(new Date(h.startsAt))} · {h.title}
                  {h.outcome ? ` · ${h.outcome}` : ''}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </Glass>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  sync: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.sm,
    borderRadius: radius.sm,
  },
  choice: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1 },
  input: {
    minHeight: 64,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: space.md,
    fontSize: 15,
    textAlignVertical: 'top',
  },
});
