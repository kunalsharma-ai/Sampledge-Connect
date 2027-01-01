import { Ionicons } from '@expo/vector-icons';
import {
  WORLD_REACTIONS,
  calendyDate,
  calendyReminderLabel,
  canonicalTimeZone,
  describeCalendyRepeat,
  eventCountdown,
  featureUsable,
  nextWorldOccurrence,
  timeZoneName,
  uuidv7,
  worldCategory,
  worldEventPath,
  type WorldAnswer,
  type WorldComment,
  type WorldEvent,
  type WorldParticipant,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useMemo, useRef, useState, type ComponentProps } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PersonAvatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { Pills } from '../../components/Calendy';
import { TimeLeft } from '../../components/calendar/Clock';
import { Cover, audienceText, flagsOf, whenText } from '../../components/calendar/EventBits';
import {
  Fact,
  FileLinks,
  FormInput,
  NoteBar,
  ReminderFields,
  type Note,
} from '../../components/calendar/Fields';
import { ConnectivityBanner } from '../../components/Connectivity';
import { PeoplePicker } from '../../components/PeoplePicker';
import { PersonLink } from '../../components/PersonLink';
import { useMyEntitlements } from '../../components/PlanBits';
import { Screen } from '../../components/Screen';
import { PageText, Text } from '../../components/Text';
import { exportEvents } from '../../lib/calendarFiles';
import { shareLink } from '../../lib/shareLink';
import { useWorkspace } from '../../state/AppProvider';
import { useFeatureShown } from '../../lib/features';
import { useDirectory, useNow } from '../../state/hooks';
import { calendarFormat, clockText, dayText } from '../../state/useCalendy';
import { useWorldActions, useWorldEvent, useWorldList } from '../../state/useWorld';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';
import { openAddress } from '../../lib/openAddress';

type Icon = ComponentProps<typeof Ionicons>['name'];
const ANSWERS: [WorldAnswer, string, Icon][] = [
  ['going', 'Going', 'checkmark'],
  ['interested', 'Interested', 'star-outline'],
  ['declined', 'Can’t go', 'close'],
];

/** A shared event, opened: everything about it and everything you can do with it. */
function WorldEventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { theme } = useTheme();
  const { event: e, error, online, reload } = useWorldEvent(id);
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Event' }} />
      {e ? (
        <Body key={e.eventId} e={e} online={online} reload={reload} />
      ) : error || !online ? (
        <View style={styles.empty}>
          <Ionicons name="calendar-outline" size={36} color={theme.colors.textMuted} />
          <Text variant="bodyStrong">
            {online ? 'This event isn’t available' : 'You’re offline'}
          </Text>
          <Text tone="muted" style={{ textAlign: 'center' }}>
            {online
              ? 'It was deleted, or it isn’t shared with you.'
              : 'Open it again when you’re back online.'}
          </Text>
        </View>
      ) : (
        <ActivityIndicator style={{ marginTop: 60 }} color={theme.colors.accent} />
      )}
    </Screen>
  );
}

type Panel = 'invite' | 'report' | 'cancel' | 'delete' | 'remind' | 'people' | 'more' | null;

function Body({
  e,
  online,
  reload,
}: {
  e: WorldEvent;
  online: boolean;
  reload: () => Promise<void>;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const { e: plan } = useMyEntitlements();
  const canPublish = featureUsable(plan, 'calendar.publish');
  const hub = useFeatureShown('community.hub');
  const actions = useWorldActions();
  const directory = useDirectory();
  const now = new Date(useNow(1000));
  const [panel, setPanel] = useState<Panel>(null);
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const cat = worldCategory(e.category);
  const next = nextWorldOccurrence(e, now);
  const state = eventCountdown(e, now, calendarFormat.zone).state;
  const live = e.status === 'live';
  const knows = useMemo(() => new Set(directory.map((u) => u.userId)), [directory]);
  const people = useMemo(
    () => directory.filter((u) => u.role !== 'guest' && u.userId !== e.organizer.userId),
    [directory, e.organizer.userId],
  );
  const open = (p: Panel) => {
    setText('');
    setPicked([]);
    setPanel(panel === p ? null : p);
  };
  /** Things that reach other people: they need a connection, and say how it went. */
  const run = async (fn: () => Promise<unknown>, done: string, close = false) => {
    if (!online) return setNote({ text: 'You’re offline. Try again when you’re back online.' });
    setBusy(true);
    try {
      await fn();
      setPanel(null);
      if (close) return router.back();
      setNote({ text: done });
      void reload();
    } catch (x) {
      setPanel((p) => (p === 'invite' ? null : p));
      setNote({ text: (x as Error).message, bad: true });
    } finally {
      setBusy(false);
    }
  };
  const answer = (body: Parameters<typeof actions.mine>[1]) =>
    void actions.mine(e, body).catch((x: Error) => setNote({ text: x.message, bad: true }));
  const { capacity, closesOn, required } = e.registration;
  const full = capacity !== null && e.counts.going >= capacity && e.mine.answer !== 'going';
  const closed = !!closesOn && calendyDate(now, e.timeZone) > closesOn;
  const share = e.options.sharing || e.canEdit;
  const invite =
    live &&
    (e.canEdit || (share && (e.audience.kind === 'public' || e.audience.kind === 'organization')));
  const link = engine.siteUrl(worldEventPath(e.eventId));
  const tool = (
    icon: Icon,
    label: string,
    go: () => void,
    o: { on?: boolean; testID?: string } = {},
  ) => (
    <Pressable
      key={label}
      onPress={go}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!o.on }}
      testID={o.testID}
      style={styles.tool}
    >
      <View style={[styles.toolIcon, { backgroundColor: o.on ? c.accent : alpha(c.accent, 0.13) }]}>
        <Ionicons name={icon} size={21} color={o.on ? c.onAccent : c.accent} />
      </View>
      <Text variant="meta" numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
  const edit = (extra: Record<string, string>) =>
    router.push({
      pathname: '/my-calendy/publish',
      params: { event: e.eventId, ...extra },
    } as Href);
  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      <ScrollView
        contentContainerStyle={{ paddingBottom: 90 }}
        keyboardShouldPersistTaps="handled"
        testID="world-event"
      >
        <Cover cover={e.cover} coverUrl={e.coverUrl} style={styles.cover}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {[
              `${cat.emoji} ${cat.label}`,
              audienceText(e),
              ...(e.featured ? ['★ Featured'] : []),
            ].map((x) => (
              <View key={x} style={styles.badge}>
                <Text variant="meta" style={{ color: '#fff' }}>
                  {x}
                </Text>
              </View>
            ))}
          </View>
          <View style={{ gap: 6 }}>
            <Text variant="title" style={{ color: '#fff', fontSize: 26, lineHeight: 32 }}>
              {e.title}
            </Text>
            <Text variant="bodyStrong" style={{ color: '#fff' }}>
              {whenText(e, true)}
            </Text>
            <Text variant="meta" style={{ color: 'rgba(255,255,255,0.92)' }}>
              {e.allDay
                ? 'All day, wherever you are'
                : `Your time · ${timeZoneName(calendarFormat.zone)}`}
            </Text>
            {live && next && state === 'before' ? (
              <TimeLeft to={next.start} now={now} />
            ) : live && state === 'live' ? (
              <View style={[styles.badge, { backgroundColor: '#B91C1C' }]}>
                <Text variant="label" style={{ color: '#fff' }}>
                  On now
                </Text>
              </View>
            ) : null}
          </View>
        </Cover>

        <View style={{ padding: space.lg, gap: space.lg }}>
          <ConnectivityBanner />
          {!live ? (
            <View
              accessibilityRole="alert"
              style={[
                styles.box,
                {
                  borderColor: 'transparent',
                  backgroundColor: alpha(e.status === 'review' ? c.warning : c.danger, 0.14),
                },
              ]}
            >
              <Text>
                {e.status === 'review'
                  ? 'Waiting for SampConnect to approve it. Only you see it until then.'
                  : e.status === 'cancelled'
                    ? 'The organizer cancelled this event.'
                    : e.status === 'refused'
                      ? 'SampConnect didn’t approve this event for everyone.'
                      : 'SampConnect took this event down.'}
                {e.note ? ` ${e.note}` : ''}
              </Text>
            </View>
          ) : null}

          {live && state !== 'over' ? (
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                {ANSWERS.map(([a, label, icon]) => {
                  const on = e.mine.answer === a;
                  const off = a === 'going' && !on && (full || closed);
                  const say = a === 'going' && required ? (on ? 'Registered' : 'Register') : label;
                  return (
                    <Pressable
                      key={a}
                      onPress={() => answer({ answer: on ? null : a })}
                      disabled={off}
                      accessibilityRole="button"
                      accessibilityLabel={say}
                      accessibilityState={{ selected: on, disabled: off }}
                      testID={`world-${a}`}
                      style={[
                        styles.answer,
                        {
                          borderColor: on ? c.accent : c.border,
                          backgroundColor: on ? c.accent : c.surface,
                          opacity: off ? 0.45 : 1,
                        },
                      ]}
                    >
                      <Ionicons name={icon} size={19} color={on ? c.onAccent : c.accent} />
                      <Text variant="label" tone={on ? 'onAccent' : 'default'}>
                        {say}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {required || capacity || full || closed ? (
                <Text variant="meta" tone="muted">
                  {closed
                    ? 'Registration is closed.'
                    : full
                      ? 'Every place is taken.'
                      : [
                          capacity
                            ? `${Math.max(0, capacity - e.counts.going)} of ${capacity} places left`
                            : null,
                          closesOn
                            ? `register by ${dayText(closesOn, { day: 'numeric', month: 'long' })}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(', ')}
                </Text>
              ) : null}
              {e.mine.invitedBy && !e.mine.answer ? (
                <Text variant="meta" tone="muted">
                  {e.mine.invitedBy} invited you.
                </Text>
              ) : null}
            </View>
          ) : null}

          {e.link && live ? (
            <Button
              title="Join"
              icon="videocam"
              onPress={() =>
                e.meetingId && e.canEdit
                  ? router.push({ pathname: '/meeting/[id]', params: { id: e.meetingId } })
                  : void openAddress(e.link!)
              }
            />
          ) : null}
          <View style={styles.tools}>
            {tool(
              e.mine.saved ? 'bookmark' : 'bookmark-outline',
              e.mine.saved ? 'Saved' : 'Save',
              () => answer({ saved: !e.mine.saved }),
              { on: e.mine.saved, testID: 'world-save' },
            )}
            {tool('notifications-outline', 'Remind me', () => open('remind'), {
              on: panel === 'remind',
            })}
            {share && (live || e.canEdit)
              ? tool(
                  'arrow-redo-outline',
                  'In a chat',
                  () =>
                    router.push({
                      pathname: '/my-calendy/share',
                      params: { id: e.eventId },
                    } as Href),
                  { testID: 'world-share' },
                )
              : null}
            {hub && live && e.audience.kind !== 'public'
              ? tool('megaphone-outline', 'Post it', () =>
                  router.push({
                    pathname: '/channels/write',
                    params: { kind: 'event', event: e.eventId },
                  }),
                )
              : null}
            {invite ? tool('person-add-outline', 'Invite', () => open('invite')) : null}
            {tool(
              'link-outline',
              Platform.OS === 'web' ? 'Copy link' : 'Send link',
              () =>
                void shareLink(link, e.title)
                  .then((r) => r === 'copied' && setNote({ text: 'Link copied' }))
                  .catch(() => undefined),
            )}
            {tool('ellipsis-horizontal', 'More', () => open('more'), { on: panel === 'more' })}
          </View>
          {panel === 'more' ? (
            <View style={[styles.box, { borderColor: c.border, backgroundColor: c.surface }]}>
              {(
                [
                  [
                    'download-outline',
                    'Add to another calendar app',
                    () =>
                      void exportEvents([e]).catch((x: Error) =>
                        setNote({ text: x.message, bad: true }),
                      ),
                  ],
                  ...(canPublish
                    ? [['copy-outline', 'Duplicate', () => edit({ copy: '1' })] as const]
                    : []),
                  ...(!e.canEdit
                    ? [
                        [
                          e.mine.hidden ? 'eye-outline' : 'eye-off-outline',
                          e.mine.hidden ? 'Show on my calendar' : 'Hide from my calendar',
                          () => {
                            answer({ hidden: !e.mine.hidden });
                            setPanel(null);
                            setNote({
                              text: e.mine.hidden
                                ? 'Back on your calendar'
                                : 'Taken off your calendar. It is still in What’s Happening Worldwide.',
                            });
                          },
                        ] as const,
                        ...(e.audience.kind === 'public'
                          ? [['flag-outline', 'Report', () => open('report')] as const]
                          : []),
                      ]
                    : []),
                ] as readonly (readonly [Icon, string, () => void])[]
              ).map(([icon, label, go]) => (
                <Pressable
                  key={label}
                  onPress={go}
                  accessibilityRole="button"
                  style={styles.menuRow}
                >
                  <Ionicons name={icon} size={20} color={c.accent} />
                  <Text>{label}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {panel === 'remind' ? (
            <View style={[styles.box, { borderColor: c.border, backgroundColor: c.surface }]}>
              <ReminderFields
                label="Remind me about this event"
                value={e.mine.reminders}
                allDay={e.allDay}
                onChange={(reminders) => answer({ reminders })}
              />
            </View>
          ) : null}

          {e.description ? <PageText>{e.description}</PageText> : null}
          <View style={{ gap: space.sm }}>
            {e.location || e.city ? (
              <Fact icon="location-outline">{[e.location, e.city].filter(Boolean).join(', ')}</Fact>
            ) : null}
            {e.audience.kind === 'public' ? (
              <Fact icon="earth-outline">
                {e.countries.length ? flagsOf(e.countries, 8) : 'For everyone, worldwide'}
              </Fact>
            ) : null}
            {e.repeat ? <Fact icon="repeat">{describeCalendyRepeat(e.repeat, e.date)}</Fact> : null}
            {!e.allDay &&
            canonicalTimeZone(e.timeZone) !== canonicalTimeZone(calendarFormat.zone) ? (
              <Fact icon="time-outline">
                {clockText(e.time!)} in {timeZoneName(e.timeZone)}
              </Fact>
            ) : null}
            {e.mine.reminders.length &&
            (e.mine.answer === 'going' || e.mine.answer === 'interested' || e.mine.saved) ? (
              <Fact icon="notifications-outline">
                {e.mine.reminders.map((m) => calendyReminderLabel(m, e.allDay)).join(', ')}
              </Fact>
            ) : null}
          </View>
          <FileLinks files={e.files} />

          <View
            style={[
              styles.box,
              styles.organizer,
              { borderColor: c.border, backgroundColor: c.surface },
            ]}
          >
            <PersonAvatar
              userId={e.organizer.userId}
              name={e.organizer.name}
              uri={e.organizer.avatarUrl}
              size={44}
              presence={knows.has(e.organizer.userId)}
              openProfile={knows.has(e.organizer.userId)}
            />
            <View style={{ flex: 1 }}>
              <PersonLink
                variant="bodyStrong"
                userId={knows.has(e.organizer.userId) ? e.organizer.userId : null}
                name={e.organizer.name}
              />
              <Pressable
                onPress={() =>
                  router.navigate({
                    pathname: '/my-calendy',
                    params: { by: e.organizer.userId, byName: e.organizer.name },
                  } as Href)
                }
                accessibilityRole="button"
              >
                <Text variant="meta" tone="accent" numberOfLines={1}>
                  {e.organizer.organization ? `${e.organizer.organization} · ` : ''}See their events
                </Text>
              </Pressable>
            </View>
            {!e.own ? (
              <Button
                title={e.following ? 'Following' : 'Follow'}
                kind={e.following ? 'quiet' : 'primary'}
                busy={busy}
                onPress={() =>
                  void run(
                    () => actions.follow(e.organizer.userId, !e.following),
                    e.following
                      ? 'You no longer follow them'
                      : 'Following. You’ll hear about their new events.',
                  )
                }
              />
            ) : null}
          </View>

          {e.mine.canRate || e.counts.rating ? (
            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: space.sm,
              }}
            >
              {e.mine.canRate ? (
                <>
                  <Text variant="label">How was it?</Text>
                  <View style={{ flexDirection: 'row' }}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Pressable
                        key={n}
                        onPress={() => answer({ rating: e.mine.rating === n ? null : n })}
                        accessibilityRole="button"
                        accessibilityLabel={`${n} of 5`}
                        accessibilityState={{ selected: e.mine.rating === n }}
                        style={{ padding: 5 }}
                      >
                        <Ionicons
                          name={n <= (e.mine.rating ?? 0) ? 'star' : 'star-outline'}
                          size={24}
                          color={n <= (e.mine.rating ?? 0) ? '#F59E0B' : c.textMuted}
                        />
                      </Pressable>
                    ))}
                  </View>
                </>
              ) : null}
              {e.counts.rating ? (
                <Text variant="meta" tone="muted">
                  {e.counts.rating.average.toFixed(1)} of 5 from {e.counts.rating.people}{' '}
                  {e.counts.rating.people === 1 ? 'person' : 'people'}
                </Text>
              ) : null}
            </View>
          ) : null}

          {e.options.reactions ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
              {WORLD_REACTIONS.map((r) => {
                const n = e.counts.reactions[r] ?? 0;
                const on = e.mine.reaction === r;
                return (
                  <Pressable
                    key={r}
                    onPress={() => answer({ reaction: on ? null : r })}
                    accessibilityRole="button"
                    accessibilityLabel={`React ${r}${n ? `, ${n}` : ''}`}
                    accessibilityState={{ selected: on }}
                    style={[
                      styles.react,
                      {
                        borderColor: on ? c.accent : c.border,
                        backgroundColor: on ? alpha(c.accent, 0.16) : c.surface,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 18, lineHeight: 24 }}>{r}</Text>
                    {n ? <Text variant="meta">{n}</Text> : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {e.options.participants || e.canEdit ? (
            <View style={{ gap: space.sm }}>
              <Pressable
                onPress={() => open('people')}
                accessibilityRole="button"
                accessibilityState={{ expanded: panel === 'people' }}
                style={styles.menuRow}
              >
                <Ionicons name="people-outline" size={20} color={c.accent} />
                <Text variant="bodyStrong" style={{ flex: 1 }}>
                  {e.counts.going} going · {e.counts.interested} interested
                </Text>
                <Ionicons
                  name={panel === 'people' ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color={c.textMuted}
                />
              </Pressable>
              {panel === 'people' ? <People e={e} knows={knows} /> : null}
            </View>
          ) : null}

          {e.options.comments ? <Comments e={e} online={online} onNote={setNote} /> : null}

          {e.canEdit ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {live || e.status === 'review' ? (
                <>
                  <Button title="Edit" icon="pencil" onPress={() => edit({})} />
                  <Button
                    title="Cancel event"
                    kind="danger"
                    icon="ban-outline"
                    onPress={() => open('cancel')}
                  />
                </>
              ) : null}
              <Button
                title="Delete"
                kind="danger"
                icon="trash-outline"
                onPress={() => open('delete')}
              />
            </View>
          ) : null}
          {panel === 'cancel' || panel === 'report' || panel === 'delete' ? (
            <View style={[styles.box, { borderColor: c.border, backgroundColor: c.surface }]}>
              <Text>
                {panel === 'cancel'
                  ? 'Cancel this event? It stays visible as cancelled, and everyone coming is told.'
                  : panel === 'report'
                    ? 'What is wrong with this event?'
                    : 'Delete it for everybody? Answers and comments go with it.'}
              </Text>
              {panel === 'delete' ? null : (
                <FormInput
                  label={panel === 'cancel' ? 'Reason (optional)' : 'What is wrong'}
                  value={text}
                  onChangeText={setText}
                  maxLength={panel === 'cancel' ? 300 : 500}
                  multiline
                />
              )}
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Button
                  title={panel === 'report' ? 'Not now' : 'Keep it'}
                  kind="quiet"
                  style={{ flex: 1 }}
                  onPress={() => setPanel(null)}
                />
                <Button
                  title={
                    panel === 'cancel' ? 'Cancel event' : panel === 'report' ? 'Send' : 'Delete'
                  }
                  kind={panel === 'report' ? 'primary' : 'danger'}
                  busy={busy}
                  disabled={panel === 'report' && text.trim().length < 3}
                  style={{ flex: 1 }}
                  onPress={() =>
                    void (panel === 'cancel'
                      ? run(
                          () => actions.cancel(e.eventId, text),
                          'Cancelled. Everyone coming was told.',
                        )
                      : panel === 'report'
                        ? run(
                            () => actions.report(e.eventId, text),
                            'Thank you. SampConnect will look at it.',
                          )
                        : run(() => actions.remove(e.eventId), 'Deleted', true))
                  }
                />
              </View>
            </View>
          ) : null}
        </View>
      </ScrollView>
      <NoteBar note={note} onClose={() => setNote(null)} />
      <Modal
        visible={panel === 'invite'}
        animationType="slide"
        onRequestClose={() => setPanel(null)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
          <PeoplePicker
            people={people}
            selected={picked}
            onChange={(ids) => setPicked(ids.slice(0, 50))}
            emptyText="No one to invite yet."
          />
          <View style={{ padding: space.lg, flexDirection: 'row', gap: space.sm }}>
            <Button title="Close" kind="quiet" style={{ flex: 1 }} onPress={() => setPanel(null)} />
            <Button
              title="Send invitations"
              icon="send"
              style={{ flex: 2 }}
              busy={busy}
              disabled={!picked.length}
              onPress={() =>
                void run(
                  () => actions.invite(e.eventId, picked),
                  picked.length === 1 ? 'Invitation sent' : `${picked.length} invitations sent`,
                )
              }
            />
          </View>
        </SafeAreaView>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function People({ e, knows }: { e: WorldEvent; knows: Set<string> }) {
  const c = useTheme().theme.colors;
  const [answer, setAnswer] = useState<WorldAnswer>('going');
  const l = useWorldList<WorldParticipant>(`/events/${e.eventId}/people?answer=${answer}`);
  return (
    <View style={[styles.box, { borderColor: c.border, backgroundColor: c.surface }]}>
      <Pills
        radio
        label="Answers"
        options={[
          { id: 'going' as WorldAnswer, label: 'Going' },
          { id: 'interested' as WorldAnswer, label: 'Interested' },
          ...(e.canEdit ? [{ id: 'declined' as WorldAnswer, label: 'Can’t go' }] : []),
        ]}
        picked={[answer]}
        onToggle={setAnswer}
      />
      {l.items?.length ? (
        l.items.map((p) => (
          <View key={p.userId} style={styles.person}>
            <PersonAvatar
              userId={p.userId}
              name={p.name}
              uri={p.avatarUrl}
              size={32}
              presence={false}
              openProfile={knows.has(p.userId)}
            />
            <PersonLink userId={knows.has(p.userId) ? p.userId : null} name={p.name} />
          </View>
        ))
      ) : (
        <Text tone="muted">{l.busy ? 'Loading…' : 'Nobody yet.'}</Text>
      )}
      {l.next ? <Button title="Show more" kind="quiet" onPress={() => void l.more()} /> : null}
    </View>
  );
}

function Comments({
  e,
  online,
  onNote,
}: {
  e: WorldEvent;
  online: boolean;
  onNote: (n: Note) => void;
}) {
  const c = useTheme().theme.colors;
  const l = useWorldList<WorldComment>(`/events/${e.eventId}/comments`);
  const actions = useWorldActions();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  // One id per comment, kept on a retry so it is never posted twice.
  const id = useRef(uuidv7());
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await l.reload();
      return true;
    } catch (x) {
      onNote({ text: (x as Error).message, bad: true });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const send = async () => {
    const said = text.trim();
    if (!said || busy) return;
    if (await act(() => actions.comment(e.eventId, id.current, said))) {
      id.current = uuidv7();
      setText('');
    }
  };
  const count = Math.max(e.counts.comments, l.items?.length ?? 0);
  return (
    <View style={{ gap: space.md }}>
      <Text variant="heading" accessibilityRole="header">
        Comments{count ? ` (${count})` : ''}
      </Text>
      <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
        <FormInput
          label="Write a comment"
          placeholder={online ? 'Say something kind' : 'Comments need a connection'}
          value={text}
          onChangeText={setText}
          editable={online}
          maxLength={1000}
          onSubmitEditing={() => void send()}
          testID="world-comment"
          style={{ flex: 1 }}
        />
        <Pressable
          onPress={() => void send()}
          disabled={!text.trim() || busy || !online}
          accessibilityRole="button"
          accessibilityLabel="Send comment"
          style={[
            styles.send,
            { backgroundColor: c.accent, opacity: text.trim() && !busy && online ? 1 : 0.4 },
          ]}
        >
          <Ionicons name="send" size={18} color={c.onAccent} />
        </Pressable>
      </View>
      {(l.items ?? []).map((x) => (
        <View key={x.commentId} style={{ flexDirection: 'row', gap: space.sm }}>
          <PersonAvatar
            userId={x.author.userId}
            name={x.author.name}
            uri={x.author.avatarUrl}
            size={32}
            presence={false}
          />
          <View style={[styles.comment, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Text variant="meta" tone="muted">
              <Text variant="label">{x.mine ? 'You' : x.author.name}</Text>
              {'  '}
              {new Date(x.createdAt).toLocaleString([], {
                day: 'numeric',
                month: 'short',
                hour: 'numeric',
                minute: '2-digit',
              })}
            </Text>
            <PageText>{x.text}</PageText>
          </View>
          {x.canDelete ? (
            <Pressable
              onPress={() => void act(() => actions.uncomment(e.eventId, x.commentId))}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Delete this comment"
              style={{ paddingTop: 10 }}
            >
              <Ionicons name="trash-outline" size={16} color={c.textMuted} />
            </Pressable>
          ) : null}
        </View>
      ))}
      {l.next ? (
        <Button title="Earlier comments" kind="quiet" onPress={() => void l.more()} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm, padding: 40 },
  cover: { minHeight: 260, padding: space.lg, justifyContent: 'space-between', gap: 60 },
  badge: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  box: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.md,
  },
  answer: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingVertical: 11,
  },
  tools: { flexDirection: 'row', justifyContent: 'space-between' },
  tool: { alignItems: 'center', gap: 5, flex: 1 },
  toolIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 40 },
  organizer: { flexDirection: 'row', alignItems: 'center' },
  react: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  comment: {
    flex: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    borderTopLeftRadius: 4,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    gap: 2,
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default withSection('my-calendy', WorldEventScreen);
