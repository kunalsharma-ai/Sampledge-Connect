import { Ionicons } from '@expo/vector-icons';
import {
  HUB_ADMIN_KINDS,
  HUB_FILES_MAX,
  HUB_POLL_OPTIONS,
  HUB_POST_KINDS,
  HUB_POST_KIND_INFO,
  HUB_TEXT_MAX,
  HUB_TITLE_MAX,
  hubPostProblem,
  uuidv7,
  type HubHome,
  type HubPost,
  type HubPostKind,
} from '@sampledge/contracts';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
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
import { Chips } from '../../components/Chips';
import { MentionInput, PillButton, namedIn, useNameable } from '../../components/community/HubBits';
import { QuotedPost } from '../../components/community/HubPostCard';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { Choice } from '../../components/voice/VoiceBits';
import { keepPickedFile } from '../../lib/localFiles';
import { useDirectory } from '../../state/hooks';
import { useHubActions, useHubFiles, useHubPost, useHubRead } from '../../state/useCommunityHub';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { withSection } from '../../ui/section';

type Params = { channel?: string; kind?: string; edit?: string; repost?: string };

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
  const directory = useDirectory();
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
  const [find, setFind] = useState('');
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
      });
      if (p) return setError(p);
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
      poll:
        kind === 'poll' && choices.length >= HUB_POLL_OPTIONS.min
          ? { options: choices, multiple, days: days ? Number(days) : null }
          : null,
    };
    setBusy(how);
    try {
      if (live) await act.updatePost(old!.postId, { ...words, mentionIds, comments });
      else if (old)
        await act.updatePost(old.postId, {
          ...body,
          ...(how === 'post' ? { publish: true as const } : {}),
        });
      else
        await act.createPost({
          ...body,
          clientId: clientId.current,
          repostOf: repost?.postId ?? null,
          draft: how === 'draft',
        });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  };

  const thanked = peopleIds.flatMap((x) => directory.find((p) => p.userId === x) ?? []);
  const q = find.trim().toLowerCase();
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
            <Field
              label="Who is it for?"
              value={find}
              onChangeText={setFind}
              placeholder="Search people"
            />
            <Chips
              multi
              label="People to thank"
              options={[
                ...thanked,
                ...people
                  .filter(
                    (p) =>
                      !peopleIds.includes(p.userId) &&
                      p.userId !== home.me.userId &&
                      (!q || p.displayName.toLowerCase().includes(q)),
                  )
                  .slice(0, 8),
              ].map((p) => ({ key: p.userId, label: p.displayName }))}
              selected={peopleIds}
              onToggle={(id) =>
                setPeople(
                  peopleIds.includes(id)
                    ? peopleIds.filter((x) => x !== id)
                    : [...peopleIds, id].slice(0, 20),
                )
              }
            />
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
            title={live ? 'Save' : repost ? 'Share' : 'Post'}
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
