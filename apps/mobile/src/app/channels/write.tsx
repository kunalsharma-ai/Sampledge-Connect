import { Ionicons } from '@expo/vector-icons';
import {
  HUB_ADMIN_KINDS,
  HUB_ANNOUNCEMENTS,
  HUB_FILES_MAX,
  HUB_POLL_OPTIONS,
  HUB_POST_KINDS,
  HUB_POST_KIND_INFO,
  HUB_TEXT_MAX,
  HUB_TITLE_MAX,
  addDaysYmd,
  calendyDate,
  calendyInstant,
  hubPostProblem,
  hubScheduleProblem,
  type HubAnnouncementCategory,
  uuidv7,
  type HubHome,
  type HubPost,
  type HubPostKind,
  type WorldEvent,
} from '@sampledge/contracts';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { formatBytes, iconFor } from '../../components/Attachments';
import { Button } from '../../components/Button';
import { Field } from '../../components/ChannelBits';
import { DatePick, TimePick } from '../../components/Calendy';
import { EventCard, whenText } from '../../components/calendar/EventBits';
import { ChoiceButton } from '../../components/calendar/Fields';
import { newEvent, openEvent } from '../../components/community/HubEvents';
import { Chips } from '../../components/Chips';
import { MentionInput, PillButton, namedIn, useNameable } from '../../components/community/HubBits';
import { QuotedPost } from '../../components/community/HubPostCard';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { Choice } from '../../components/voice/VoiceBits';
import { keepPickedFile } from '../../lib/localFiles';
import { useFeatureShown } from '../../lib/features';
import type { DirectoryEntry } from '../../state/hooks';
import { calendarFormat, todayYmd, useCalendy } from '../../state/useCalendy';
import { useWorldEvent, useWorldList } from '../../state/useWorld';
import { useHubActions, useHubFiles, useHubPost, useHubRead } from '../../state/useCommunityHub';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { withSection } from '../../ui/section';

type Params = { channel?: string; kind?: string; edit?: string; repost?: string; event?: string };

/** Write, edit or share a post. A post that is out only lets its words change. */
function Write() {
  const params = useLocalSearchParams<Params>();
  const { data: home, missing } = useHubRead<HubHome>('');
  const about = params.edit ?? params.repost;
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{ title: params.edit ? 'Edit' : params.repost ? 'Share this post' : 'New post' }}
      />
      {!home ? (
        missing ? (
          <EmptyState
            icon="cloud-offline"
            title="Couldn’t open this"
            body="Check your connection."
          />
        ) : (
          <ActivityIndicator style={{ marginTop: space.xxl }} />
        )
      ) : about ? (
        <WithPost id={about} home={home} params={params} />
      ) : (
        <Form home={home} params={params} />
      )}
    </Screen>
  );
}
export default withSection('channels', Write);

function WithPost({ id, home, params }: { id: string; home: HubHome; params: Params }) {
  const { data, missing } = useHubPost(id);
  // The post as it was when the form opened: live changes must not undo what is typed.
  const first = useRef<HubPost | null>(null);
  first.current ??= data;
  if (first.current)
    return (
      <Form
        home={home}
        params={params}
        old={params.edit ? first.current : undefined}
        repost={params.edit ? undefined : first.current}
      />
    );
  return missing ? (
    <EmptyState icon="document-text" title="This post isn’t available" />
  ) : (
    <ActivityIndicator style={{ marginTop: space.xxl }} />
  );
}

const DAYS = [
  { id: '1', label: '1 day' },
  { id: '3', label: '3 days' },
  { id: '7', label: '1 week' },
  { id: '14', label: '2 weeks' },
  { id: '30', label: '30 days' },
  { id: '', label: 'Until I close it' },
];

function Form({
  home,
  params,
  old,
  repost,
}: {
  home: HubHome;
  params: Params;
  old?: HubPost;
  repost?: HubPost;
}) {
  const c = useTheme().theme.colors;
  const act = useHubActions();
  const live = old?.status === 'published';
  const clientId = useRef(uuidv7());
  const writable = home.channels.filter((x) => x.can.post && !x.archived);
  const [channelId, setChannel] = useState(
    old?.channel.channelId ??
      writable.find((x) => x.channelId === params.channel)?.channelId ??
      (writable.length === 1 ? writable[0]!.channelId : ''),
  );
  const [kind, setKind] = useState<HubPostKind>(
    old?.kind ?? HUB_POST_KINDS.find((k) => k === params.kind) ?? 'update',
  );
  const [title, setTitle] = useState(old?.title ?? '');
  const [text, setText] = useState(old?.text ?? '');
  const [comments, setComments] = useState(old?.commentsOn ?? true);
  const [peopleIds, setPeople] = useState(old?.people.map((p) => p.userId) ?? []);
  const [options, setOptions] = useState(old?.poll?.options.map((o) => o.text) ?? ['', '']);
  const [multiple, setMultiple] = useState(old?.poll?.multiple ?? false);
  const [days, setDays] = useState('7');
  const a = old?.announcement;
  const [category, setCategory] = useState<HubAnnouncementCategory>(a?.category ?? 'general');
  const [mustAck, setMustAck] = useState(a?.mustAck ?? false);
  const [chosen, setChosen] = useState(!!a?.target);
  const [groupIds, setGroups] = useState(a?.target?.groupIds ?? []);
  const [userIds, setUsers] = useState(a?.target?.userIds ?? []);
  const [until, setUntil] = useState<string | null>(a?.expiresAt ?? null);
  const [publishAt, setPublishAt] = useState<string | null>(old?.publishAt ?? null);
  const [eventId, setEventId] = useState(old?.event?.eventId ?? params.event ?? '');
  const canPublish = useFeatureShown('calendar.publish');
  const events = useWorldList<WorldEvent>(
    kind === 'event' && !live ? '/discover?list=work&limit=50' : null,
  );
  const { event: one } = useWorldEvent(kind === 'event' && eventId ? eventId : null);
  const event = events.items?.find((e) => e.eventId === eventId) ?? one ?? null;
  // Coming back from making an event: it is in the list now.
  const again = useRef(false);
  const { reload: reloadEvents } = events;
  useFocusEffect(
    useCallback(() => {
      if (again.current) void reloadEvents();
      again.current = true;
    }, [reloadEvents]),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'draft' | 'post' | null>(null);
  const files = useHubFiles(
    old?.media.map((m) => ({
      key: m.attachmentId,
      id: m.attachmentId,
      name: m.fileName,
      type: m.mimeType,
      size: m.sizeBytes,
      uri: m.url ?? '',
      error: null,
    })),
  );
  const alts = new Map(old?.media.map((m) => [m.attachmentId, m.alt]));
  const channel = home.channels.find((x) => x.channelId === channelId) ?? null;
  const people = useNameable(channelId, channel?.visibility !== 'invite');
  const kinds = HUB_POST_KINDS.filter((k) => !HUB_ADMIN_KINDS.includes(k) || channel?.can.manage);

  const add = async (list: { uri: string; name: string; type: string; size: number }[]) => {
    const room = HUB_FILES_MAX - files.items.length;
    if (list.length > room) setError(`A post can have up to ${HUB_FILES_MAX} files.`);
    for (const f of list.slice(0, room))
      void files.add({ ...f, uri: await keepPickedFile(f.uri, f.name) });
  };
  const media = async () => {
    try {
      const r = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsMultipleSelection: true,
        selectionLimit: HUB_FILES_MAX - files.items.length,
        quality: 0.9,
      });
      if (r.canceled) return;
      await add(
        r.assets.map((a) => {
          const type = a.mimeType ?? (a.type === 'video' ? 'video/mp4' : 'image/jpeg');
          const ext = type === 'video/quicktime' ? 'mov' : (type.split('/')[1] ?? 'jpg');
          const name = a.fileName ?? `${a.type === 'video' ? 'video' : 'photo'}.${ext}`;
          return { uri: a.uri, name, type, size: a.fileSize ?? 1 };
        }),
      );
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const documents = async () => {
    try {
      const r = await DocumentPicker.getDocumentAsync({
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (r.canceled) return;
      await add(
        r.assets.map((a) => ({
          uri: a.uri,
          name: a.name,
          type: a.mimeType ?? 'application/octet-stream',
          size: a.size ?? 1,
        })),
      );
    } catch (e) {
      setError((e as Error).message);
    }
  };
  // "Photo" on the feed opens the photo library right away.
  const opened = useRef(false);
  useEffect(() => {
    if (params.kind !== 'photo' || opened.current) return;
    opened.current = true;
    void media();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async (how: 'draft' | 'post') => {
    setError(null);
    if (!channelId) return setError('Choose a channel first.');
    if (files.busy) return setError('Wait until the files are uploaded.');
    if (files.items.some((f) => f.error))
      return setError('A file couldn’t be uploaded. Remove it or add it again.');
    const choices = options.map((o) => o.trim()).filter(Boolean);
    const words = { title: title.trim(), text: text.trim() };
    if (how === 'post') {
      const p = hubPostProblem({
        ...words,
        kind,
        files: files.items.length,
        poll: { options: choices },
        people: peopleIds.length,
        repost: !!repost || !!old?.repost,
        event: !!eventId,
      });
      if (p) return setError(p);
      if (kind === 'notice' && !live && chosen && !groupIds.length && !userIds.length)
        return setError('Choose who the announcement is for.');
      const late = publishAt && !live ? hubScheduleProblem(new Date(publishAt)) : null;
      if (late) return setError(late);
    }
    const mentionIds = namedIn(words.text, people);
    const body = {
      channelId,
      kind,
      ...words,
      mentionIds,
      comments,
      peopleIds: kind === 'appreciation' ? peopleIds : [],
      media: files.ids.map((attachmentId) => ({ attachmentId, alt: alts.get(attachmentId) ?? '' })),
      announcement:
        kind === 'notice'
          ? {
              category,
              mustAck,
              expiresAt: until,
              target: chosen && groupIds.length + userIds.length ? { groupIds, userIds } : null,
            }
          : null,
      eventId: kind === 'event' && eventId ? eventId : null,
      poll:
        kind === 'poll' && choices.length >= HUB_POLL_OPTIONS.min
          ? { options: choices, multiple, days: days ? Number(days) : null }
          : null,
    };
    setBusy(how);
    try {
      if (live)
        await act.updatePost(old!.postId, {
          ...words,
          mentionIds,
          comments,
          ...(kind === 'notice' ? { expiresAt: until } : {}),
        });
      else if (old)
        await act.updatePost(old.postId, {
          ...body,
          ...(how === 'draft'
            ? { publishAt: null }
            : publishAt
              ? { publishAt }
              : { publish: true as const }),
        });
      else
        await act.createPost({
          ...body,
          clientId: clientId.current,
          repostOf: repost?.postId ?? null,
          draft: how === 'draft',
          publishAt: how === 'post' ? publishAt : null,
        });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  };

  return (
    <>
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
      >
        {live ? null : writable.length ? (
          <Choice
            label="Channel"
            value={channelId}
            options={writable.map((x) => ({ id: x.channelId, label: x.name }))}
            onChange={(id) => {
              setChannel(id);
              const to = writable.find((x) => x.channelId === id);
              if (HUB_ADMIN_KINDS.includes(kind) && !to?.can.manage) setKind('update');
            }}
          />
        ) : (
          <Text tone="muted">You can’t post in any channel yet. Join one in Discover first.</Text>
        )}
        {live || repost ? null : (
          <Chips
            label="Kind of post"
            options={kinds.map((k) => ({ key: k, label: HUB_POST_KIND_INFO[k].label }))}
            selected={[kind]}
            onToggle={setKind}
          />
        )}
        {repost ? null : (
          <Field
            label={kind === 'poll' ? 'Your question' : 'Headline (optional)'}
            value={title}
            maxLength={HUB_TITLE_MAX}
            autoCorrect
            onChangeText={setTitle}
          />
        )}
        <View>
          <MentionInput
            value={text}
            onChange={setText}
            people={people}
            label="Your post"
            maxLength={HUB_TEXT_MAX}
            placeholder={
              repost
                ? 'Add your own words (optional)'
                : `${HUB_POST_KIND_INFO[kind].placeholder.replace(/(\w)$/, '$1.')} Use @ for people and # for topics.`
            }
            style={{ minHeight: 120 }}
          />
        </View>
        {kind === 'poll' && !live ? (
          <View style={{ gap: space.sm }}>
            {options.map((o, i) => (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
                <View style={{ flex: 1 }}>
                  <Field
                    label={`Choice ${i + 1}`}
                    value={o}
                    maxLength={120}
                    onChangeText={(v) => setOptions(options.map((x, k) => (k === i ? v : x)))}
                  />
                </View>
                {options.length > HUB_POLL_OPTIONS.min ? (
                  <Pressable
                    onPress={() => setOptions(options.filter((_, k) => k !== i))}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove choice ${i + 1}`}
                    style={{ padding: 10 }}
                  >
                    <Ionicons name="close" size={20} color={c.textMuted} />
                  </Pressable>
                ) : null}
              </View>
            ))}
            {options.length < HUB_POLL_OPTIONS.max ? (
              <View style={{ alignSelf: 'flex-start' }}>
                <PillButton
                  icon="add"
                  title="Add a choice"
                  onPress={() => setOptions([...options, ''])}
                />
              </View>
            ) : null}
            <Row label="Several answers" value={multiple} onChange={setMultiple} />
            <Choice label="Open for" value={days} options={DAYS} onChange={setDays} />
          </View>
        ) : null}
        {kind === 'appreciation' && !live ? (
          <View style={{ gap: space.sm }}>
            <PeopleChips
              label="Who is it for?"
              people={people}
              me={home.me.userId}
              picked={peopleIds}
              onChange={(ids) => setPeople(ids.slice(0, 20))}
            />
          </View>
        ) : null}
        {kind === 'notice' && !repost ? (
          <View style={{ gap: space.md }}>
            {live ? null : (
              <>
                <Chips
                  label="Kind of announcement"
                  options={HUB_ANNOUNCEMENTS.map((x) => ({
                    key: x.id,
                    label: `${x.emoji} ${x.label}`,
                  }))}
                  selected={[category]}
                  onToggle={setCategory}
                />
                <Choice
                  label="Who it is for"
                  value={chosen ? 'chosen' : 'all'}
                  options={[
                    { id: 'all', label: 'Everyone who follows' },
                    { id: 'chosen', label: 'Only who I choose' },
                  ]}
                  onChange={(id) => setChosen(id === 'chosen')}
                />
                {chosen ? (
                  <View style={{ gap: space.sm }}>
                    {home.departments.length ? (
                      <Chips
                        multi
                        label="Teams"
                        options={home.departments.map((d) => ({
                          key: d.departmentId,
                          label: d.name,
                        }))}
                        selected={groupIds}
                        onToggle={(id) =>
                          setGroups(
                            groupIds.includes(id)
                              ? groupIds.filter((x) => x !== id)
                              : [...groupIds, id],
                          )
                        }
                      />
                    ) : null}
                    <PeopleChips
                      label="People"
                      people={people}
                      me={home.me.userId}
                      picked={userIds}
                      onChange={setUsers}
                    />
                    <Text variant="meta" tone="subtle">
                      Nobody else sees it, and it can’t be shared. People who can’t open this
                      channel don’t get it.
                    </Text>
                  </View>
                ) : null}
                <Row
                  label="Ask people to confirm that they read it"
                  value={mustAck}
                  onChange={setMustAck}
                />
              </>
            )}
            <Moment label="It ends" day="Last day" value={until} days={30} onChange={setUntil} />
          </View>
        ) : null}
        {kind === 'event' && !live ? (
          <View style={{ gap: space.sm }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              <ChoiceButton
                title={
                  events.items && !events.items.length ? 'No events coming up' : 'Choose an event'
                }
                value={eventId}
                options={(events.items ?? []).map((e) => ({
                  id: e.eventId,
                  label: `${e.title}, ${whenText(e)}`,
                }))}
                onPick={setEventId}
              />
              {canPublish ? <PillButton icon="add" title="New event" onPress={newEvent} /> : null}
            </View>
            {event ? <EventCard e={event} onOpen={() => openEvent(event.eventId)} /> : null}
            <Text variant="meta" tone="subtle">
              Only people the event is shared with see it in the post.
            </Text>
          </View>
        ) : null}
        {live || repost ? null : (
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <PillButton icon="images-outline" title="Photo or video" onPress={() => void media()} />
            <PillButton
              icon="document-attach-outline"
              title="File"
              onPress={() => void documents()}
            />
          </View>
        )}
        {files.items.map((f) => (
          <View key={f.key} style={[styles.file, { borderColor: f.error ? c.danger : c.border }]}>
            {f.type.startsWith('image/') && f.uri ? (
              <Image source={{ uri: f.uri }} style={styles.thumb} />
            ) : (
              <Ionicons name={iconFor(f.type)} size={24} color={c.accent} />
            )}
            <View style={{ flex: 1 }}>
              <Text variant="label" numberOfLines={1}>
                {f.name}
              </Text>
              <Text variant="meta" tone={f.error ? 'danger' : 'muted'}>
                {f.error ?? (f.id ? formatBytes(f.size) : 'Uploading')}
              </Text>
            </View>
            {!f.id && !f.error ? <ActivityIndicator size="small" color={c.accent} /> : null}
            {live ? null : (
              <Pressable
                onPress={() => files.remove(f)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${f.name}`}
              >
                <Ionicons name="close" size={20} color={c.textMuted} />
              </Pressable>
            )}
          </View>
        ))}
        {repost ? <QuotedPost post={repost} still /> : null}
        <Row label="Comments" value={comments} onChange={setComments} />
        {live ? null : (
          <Moment
            label="Schedule it for later"
            day="Goes out on"
            value={publishAt}
            days={1}
            onChange={setPublishAt}
          />
        )}
        {home.settings.guidelines && !live ? (
          <Text variant="meta" tone="subtle">
            Community guidelines: {home.settings.guidelines}
          </Text>
        ) : null}
      </ScrollView>
      <View style={[styles.foot, { borderTopColor: c.border }]}>
        {error ? (
          <Text variant="label" tone="danger" accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {live || repost ? null : (
            <Button
              title="Save draft"
              kind="quiet"
              style={{ flex: 1 }}
              busy={busy === 'draft'}
              disabled={!!busy}
              onPress={() => void save('draft')}
            />
          )}
          <Button
            title={live ? 'Save' : publishAt ? 'Schedule' : repost ? 'Share' : 'Post'}
            style={{ flex: 1 }}
            busy={busy === 'post'}
            disabled={!!busy}
            onPress={() => void save('post')}
          />
        </View>
      </View>
    </>
  );
}

/** People as chips: the chosen ones first, then who the search finds. */
function PeopleChips({
  label,
  people,
  me,
  picked,
  onChange,
}: {
  label: string;
  people: DirectoryEntry[];
  me: string;
  picked: string[];
  onChange: (ids: string[]) => void;
}) {
  const [find, setFind] = useState('');
  const q = find.trim().toLowerCase();
  const shown = [
    ...picked.flatMap((id) => people.find((p) => p.userId === id) ?? []),
    ...people
      .filter(
        (p) =>
          !picked.includes(p.userId) &&
          p.userId !== me &&
          (!q || p.displayName.toLowerCase().includes(q)),
      )
      .slice(0, 8),
  ];
  return (
    <>
      <Field label={label} value={find} onChangeText={setFind} placeholder="Search people" />
      <Chips
        multi
        label={label}
        options={shown.map((p) => ({ key: p.userId, label: p.displayName }))}
        selected={picked}
        onToggle={(id) =>
          onChange(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id])
        }
      />
    </>
  );
}

/** A switch that opens a day and a time, in the calendar's own time zone. */
function Moment({
  label,
  day,
  value,
  days,
  onChange,
}: {
  label: string;
  day: string;
  value: string | null;
  /** How far ahead it starts. */
  days: number;
  onChange: (iso: string | null) => void;
}) {
  const { prefs } = useCalendy();
  const zone = calendarFormat.zone;
  const today = todayYmd(new Date());
  const at = value ? new Date(value) : null;
  const date = at ? calendyDate(at, zone) : addDaysYmd(today, days);
  const time = at
    ? at.toLocaleTimeString('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit' })
    : '09:00';
  const set = (d: string, t: string) => onChange(calendyInstant(d, t, zone).toISOString());
  return (
    <View style={{ gap: space.sm }}>
      <Row
        label={label}
        value={!!value}
        onChange={(on) => (on ? set(date, time) : onChange(null))}
      />
      {value ? (
        <>
          <DatePick
            label={day}
            value={date}
            min={today}
            onChange={(d) => set(d, time)}
            prefs={prefs}
          />
          <TimePick label="Time" value={time} onChange={(t) => set(date, t)} />
        </>
      ) : null}
    </View>
  );
}

function Row({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const c = useTheme().theme.colors;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Text style={{ flex: 1 }}>{label}</Text>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: c.accent }}
        accessibilityLabel={label}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  file: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: space.sm,
  },
  thumb: { width: 44, height: 44, borderRadius: 8 },
  foot: { borderTopWidth: StyleSheet.hairlineWidth, padding: space.md, gap: space.sm },
});
