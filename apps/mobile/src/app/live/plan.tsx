import {
  LIVE_AUDIENCES,
  LIVE_CATEGORIES,
  LIVE_DESCRIPTION_MAX,
  LIVE_EVENT_AHEAD_DAYS,
  LIVE_INVITE_MAX,
  LIVE_TITLE_MAX,
  uuidv7,
  zonedParts,
  zonedTime,
  type LiveAudience,
  type LiveCategory,
  type LiveEvent,
  type LiveSetup,
} from '@sampledge/contracts';
import { Stack, router, useLocalSearchParams, type Href } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Button } from '../../components/Button';
import { DatePick, TimePick } from '../../components/Calendy';
import { Chips } from '../../components/Chips';
import { ListState } from '../../components/live/LiveCards';
import { ChipRow, LANGUAGES, SwitchRow, ZoneField } from '../../components/live/LiveFields';
import { LivePeoplePick } from '../../components/live/LivePeoplePick';
import { Empty, Field } from '../../components/NetworkBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { deviceTimeZone } from '../../lib/time';
import { useAttempt, useLiveData, useLiveLater } from '../../state/useLive';
import { space } from '../../theme/themes';
import { withSection } from '../../ui/section';

/** Planning a broadcast, or changing a plan (docs/vibelive.md → Planned broadcasts). */
function PlanLive() {
  const { event: id } = useLocalSearchParams<{ event?: string }>();
  const setup = useLiveData<LiveSetup>('/setup');
  const event = useLiveData<LiveEvent>(id ? `/events/${id}` : null);
  const wait = !setup.data ? setup : id && !event.data ? event : null;
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: id ? 'Change the plan' : 'Plan a broadcast' }} />
      {wait ? (
        <ListState of={wait} what="the plan" />
      ) : setup.data!.scheduling || id ? (
        <Form setup={setup.data!} event={event.data} />
      ) : (
        <Empty
          icon="calendar-outline"
          title="Planning is switched off"
          body="The SampConnect team can switch it on."
        />
      )}
    </Screen>
  );
}

const two = (n: number) => String(n).padStart(2, '0');
/** What a date and time field shows for an instant, seen in `tz`. */
const wall = (at: Date, tz: string) => {
  const p = zonedParts(at, tz);
  return {
    date: `${p.year}-${two(p.month)}-${two(p.day)}`,
    time: `${two(p.hour)}:${two(p.minute)}`,
  };
};
function instant({ date, time }: { date: string; time: string }, tz: string): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const [h, min] = time.split(':').map(Number) as [number, number];
  return new Date(zonedTime(y, m, d, h, tz).getTime() + min * 60_000);
}

function Form({ setup, event }: { setup: LiveSetup; event: LiveEvent | null }) {
  const later = useLiveLater();
  const { error, busy, run } = useAttempt();
  const [zone, setZone] = useState(event?.timeZone ?? deviceTimeZone);
  const [at, setAt] = useState(() =>
    wall(
      event
        ? new Date(event.startsAt)
        : new Date(Math.ceil((Date.now() + 86_400_000) / 1_800_000) * 1_800_000),
      zone,
    ),
  );
  const [v, setV] = useState({
    title: event?.title ?? '',
    description: event?.description ?? '',
    category: event?.category ?? ('social' as LiveCategory),
    language: event?.language ?? setup.last?.language ?? 'en',
    audience: (event?.audience ??
      (setup.audiences.includes('followers') ? 'followers' : setup.audiences[0])) as LiveAudience,
    groupId: event?.groupId ?? null,
    invitedUserIds: event?.invitedUserIds ?? [],
    minutes: event?.minutes ?? Math.min(60, setup.maxMinutes),
    registration: event?.registration ?? false,
    guestIds: event?.guests.map((g) => g.userId) ?? [],
  });
  const [calendar, setCalendar] = useState(true);
  const [tried, setTried] = useState(false);
  const clientEventId = useRef(uuidv7());
  const set = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));
  const starts = instant(at, zone);
  const problem = !v.title.trim()
    ? 'Give it a title'
    : starts.getTime() < Date.now()
      ? 'Choose a time in the future'
      : starts.getTime() > Date.now() + LIVE_EVENT_AHEAD_DAYS * 86_400_000
        ? `Choose a time at most ${LIVE_EVENT_AHEAD_DAYS} days ahead`
        : v.audience === 'group' && !v.groupId
          ? 'Choose a group'
          : v.audience === 'private' && !v.invitedUserIds.length
            ? 'Invite at least one person'
            : null;
  const save = () => {
    setTried(true);
    if (problem) return;
    void run(async () => {
      const body = {
        ...v,
        groupId: v.audience === 'group' ? v.groupId : null,
        invitedUserIds: v.audience === 'private' ? v.invitedUserIds : [],
        startsAt: starts.toISOString(),
        timeZone: zone,
      };
      const saved = event
        ? await later<LiveEvent>(
            'PATCH',
            `/events/${event.eventId}`,
            `Change the plan “${v.title}”`,
            body,
          )
        : await later<LiveEvent>('POST', '/events', `Plan “${v.title}”`, {
            ...body,
            calendar,
            clientEventId: clientEventId.current,
          });
      // Kept on this phone: the list says it waits for a connection.
      if ((event || !saved) && router.canGoBack()) router.back();
      else if (!saved) router.replace('/live');
      else router.replace(`/live/event/${saved.eventId}` as Href);
    });
  };
  const lengths = [...new Set([15, 30, 45, 60, 90, 120, 180, 240, v.minutes])]
    .filter((m) => m <= setup.maxMinutes || m === v.minutes)
    .sort((a, b) => a - b);
  return (
    <ScrollView
      contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 60 }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <Field
        label="Title"
        value={v.title}
        maxLength={LIVE_TITLE_MAX}
        onChangeText={(title) => set({ title })}
      />
      <Field
        label="Description (optional)"
        value={v.description}
        maxLength={LIVE_DESCRIPTION_MAX}
        multiline
        onChangeText={(description) => set({ description })}
      />
      <DatePick
        label="Date"
        value={at.date}
        min={wall(new Date(), zone).date}
        prefs={{ weekStart: 1, weekendDays: [0, 6] }}
        onChange={(date) => setAt({ ...at, date })}
      />
      <TimePick label="Time" value={at.time} onChange={(time) => setAt({ ...at, time })} />
      <ZoneField value={zone} onChange={setZone} />
      <Text variant="heading">Length</Text>
      <Chips
        label="Length"
        options={lengths.map((m) => ({ key: String(m), label: `${m} min` }))}
        selected={[String(v.minutes)]}
        onToggle={(m) => set({ minutes: Number(m) })}
      />
      <Text variant="heading">Who can watch</Text>
      <Chips
        label="Who can watch"
        options={LIVE_AUDIENCES.filter(
          (a) => setup.audiences.includes(a.id) && (a.id !== 'group' || setup.groups.length),
        ).map((a) => ({ key: a.id, label: a.label }))}
        selected={[v.audience]}
        onToggle={(audience) => set({ audience })}
      />
      {v.audience === 'group' ? (
        <Chips
          label="Group"
          options={setup.groups.map((g) => ({ key: g.groupId, label: g.name }))}
          selected={v.groupId ? [v.groupId] : []}
          onToggle={(groupId) => set({ groupId })}
        />
      ) : null}
      {v.audience === 'private' ? (
        <LivePeoplePick
          label="Invite people"
          max={LIVE_INVITE_MAX}
          value={v.invitedUserIds}
          onChange={(invitedUserIds) => set({ invitedUserIds })}
        />
      ) : null}
      <Text variant="heading">Category</Text>
      <Chips
        label="Category"
        options={LIVE_CATEGORIES.map((c) => ({ key: c.id, label: c.label }))}
        selected={[v.category]}
        onToggle={(category) => set({ category })}
      />
      <Text variant="heading">Language</Text>
      <ChipRow
        label="Language"
        options={LANGUAGES.map(([key, label]) => ({ key: key as string, label }))}
        selected={[v.language]}
        onToggle={(language) => set({ language })}
      />
      <SwitchRow
        label="Registration needed"
        hint="Only people who registered can watch"
        value={v.registration}
        onChange={(registration) => set({ registration })}
      />
      {event ? null : (
        <SwitchRow label="Put it in my calendar" value={calendar} onChange={setCalendar} />
      )}
      {setup.maxGuests ? (
        <View>
          <LivePeoplePick
            label={`Guests on screen, up to ${setup.maxGuests}`}
            max={setup.maxGuests}
            value={v.guestIds}
            onChange={(guestIds) => set({ guestIds })}
          />
        </View>
      ) : null}
      {error || (tried && problem) ? (
        <Text tone="danger" accessibilityLiveRegion="assertive">
          {error ?? problem}
        </Text>
      ) : null}
      <Button title={event ? 'Save' : 'Plan it'} busy={busy} onPress={save} />
    </ScrollView>
  );
}

export default withSection('live', PlanLive);
