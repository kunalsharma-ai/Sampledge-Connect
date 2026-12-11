import { Ionicons } from '@expo/vector-icons';
import {
  CELEBRATION_KINDS,
  CELEBRATION_META,
  DEFAULT_POST_CONTROLS,
  checkPostFile,
  postFormatHint,
  checkPostPolicy,
  durationLabel,
  maxPlayedMs,
  POST_AUDIENCES,
  POST_AUDIENCE_LABEL,
  POST_FORMATS,
  POST_FORMAT_LABEL,
  POST_MEDIA_COUNT,
  STORY_FORMATS,
  playedMs,
  cleanHashtag,
  hashtagsOf,
  type CelebrationKind,
  type EngageWho,
  type HashtagSet,
  type NetworkPerson,
  type PostAudience,
  type PostControls,
  type PostFormat,
} from '@sampledge/contracts';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { Button } from '../../components/Button';
import { Chips } from '../../components/Chips';
import { Field } from '../../components/NetworkBits';
import { ScheduleSheet } from '../../components/ScheduleSheet';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { LookImage } from '../../components/posts/LookImage';
import { MediaEditSheet } from '../../components/posts/MediaEditSheet';
import type { PostMediaLocal } from '../../db/work';
import { localZone } from '../../lib/insights';
import { keepPickedFile, localFileSize } from '../../lib/localFiles';
import { formatSendAt } from '../../lib/schedule';
import { useNet } from '../../state/useNetwork';
import { usePost, usePostActions, usePostingRules } from '../../state/usePosts';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const ICON: Record<PostFormat, keyof typeof Ionicons.glyphMap> = {
  text: 'create-outline',
  photo: 'image-outline',
  carousel: 'albums-outline',
  video: 'videocam-outline',
  reel: 'film-outline',
  audio: 'mic-outline',
  document: 'document-text-outline',
  link: 'link-outline',
  article: 'newspaper-outline',
  poll: 'stats-chart-outline',
  event: 'calendar-outline',
  celebration: 'trophy-outline',
};

interface Picked extends PostMediaLocal {
  key: string;
  /** Already on the server (editing a draft). */
  attachmentId?: string;
  previewUri: string;
}

const WHO: { key: EngageWho; label: string }[] = [
  { key: 'everyone', label: 'Everyone' },
  { key: 'followers', label: 'Followers' },
  { key: 'connections', label: 'Connections' },
  { key: 'off', label: 'Off' },
];

/** Create Post studio on the phone: format, words, files, audience, controls, publish/schedule/draft. */
function NewPost() {
  const params = useLocalSearchParams<{
    format?: string;
    quote?: string;
    edit?: string;
    /** Planned from the calendar: schedule for this time. */
    at?: string;
  }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const actions = usePostActions();
  const rules = usePostingRules();
  const policy = rules.policy;
  const editing = usePost(params.edit ?? null).post;
  const quoting = usePost(params.quote ?? null).post;
  const initial = (POST_FORMATS as readonly string[]).includes(params.format ?? '')
    ? (params.format as PostFormat)
    : params.quote
      ? 'text'
      : null;
  const [format, setFormat] = useState<PostFormat | null>(initial);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [files, setFiles] = useState<Picked[]>([]);
  const [link, setLink] = useState('');
  const [location, setLocation] = useState('');
  const [cta, setCta] = useState({ label: '', url: '' });
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');
  const [poll, setPoll] = useState(['', '']);
  const [eventAt, setEventAt] = useState<Date | null>(null);
  const [where, setWhere] = useState('');
  const [celebration, setCelebration] = useState<CelebrationKind>('achievement');
  const [audience, setAudience] = useState<PostAudience>('followers');
  const [userIds, setUserIds] = useState<string[]>([]);
  const [controls, setControls] = useState<PostControls>(DEFAULT_POST_CONTROLS);
  const [sheet, setSheet] = useState<null | 'schedule' | 'event'>(null);
  const [error, setError] = useState<string | null>(null);
  const [story, setStory] = useState(false);
  const [editKey, setEditKey] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const { data: people } = useNet<(NetworkPerson & { connected: boolean })[]>(
    '/v1/network/posts/people',
  );
  const { data: sets } = useNet<HashtagSet[]>('/v1/network/posts/hashtag-sets');
  const locked = editing?.status === 'published';

  // Editing: fill the form once the post is here.
  useEffect(() => {
    if (!editing || loaded) return;
    setLoaded(true);
    setFormat(editing.format);
    setTitle(editing.title);
    setText(editing.text);
    setFiles(
      editing.media.map((m) => ({
        key: m.attachmentId,
        attachmentId: m.attachmentId,
        localUri: '',
        previewUri: m.url,
        fileName: m.fileName,
        mimeType: m.mimeType,
        sizeBytes: m.sizeBytes,
        alt: m.alt,
        caption: m.caption,
        look: m.look,
        trim: m.trim,
        ...(m.durationMs ? { durationMs: m.durationMs } : {}),
      })),
    );
    setStory(editing.story);
    setLink(editing.link?.url ?? '');
    setLocation(editing.location);
    setCta(editing.cta ?? { label: '', url: '' });
    setTags(editing.hashtags.filter((t) => !hashtagsOf(editing.text).includes(t)));
    if (editing.poll) setPoll(editing.poll.options.map((o) => o.text));
    if (editing.event) {
      setEventAt(new Date(editing.event.startsAt));
      setWhere(editing.event.where);
    }
    if (editing.celebration) setCelebration(editing.celebration);
    setAudience(editing.audience);
    setUserIds(editing.userIds);
    setControls(editing.controls);
  }, [editing, loaded]);

  if (!format)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Create' }} />
        <ScrollView contentContainerStyle={styles.grid}>
          {POST_FORMATS.filter((f) => policy.formats.includes(f)).map((f) => (
            <Pressable
              key={f}
              onPress={() => setFormat(f)}
              accessibilityRole="button"
              style={[styles.format, { backgroundColor: c.surface, borderColor: c.border }]}
            >
              <View style={[styles.formatIcon, { backgroundColor: alpha(c.accent, 0.14) }]}>
                <Ionicons name={ICON[f]} size={22} color={c.accent} />
              </View>
              <Text variant="label">{POST_FORMAT_LABEL[f].one}</Text>
              <Text variant="meta" tone="subtle" numberOfLines={2}>
                {postFormatHint(policy, f)}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </Screen>
    );

  const fileCap = POST_MEDIA_COUNT[format][1];
  const maxFiles = fileCap > 1 ? Math.min(fileCap, policy.limits.media) : fileCap;
  const textMax = format === 'article' ? policy.limits.articleText : policy.limits.text;
  const maxVideoMs = maxPlayedMs(policy, format, 'video/mp4');
  const storyOk = policy.storiesFromPosts && STORY_FORMATS.includes(format);
  const formatOff = !policy.formats.includes(format);
  const tooLongText = `${format === 'reel' ? 'Reels' : 'Videos'} are up to ${durationLabel((maxVideoMs ?? 0) / 1000)}`;
  const kinds: ('images' | 'videos')[] =
    format === 'video' || format === 'reel'
      ? ['videos']
      : format === 'carousel'
        ? ['images', 'videos']
        : ['images'];

  const addAssets = async (assets: ImagePicker.ImagePickerAsset[]) => {
    const room = maxFiles - files.length;
    const out: Picked[] = [];
    for (const a of assets.slice(0, room)) {
      const mimeType = a.mimeType ?? (a.type === 'video' ? 'video/mp4' : 'image/jpeg');
      const fileName = a.fileName ?? `post.${mimeType.split('/')[1] ?? 'bin'}`;
      const bad = checkPostFile(policy, { mimeType, sizeBytes: a.fileSize ?? 0, fileName });
      if (bad) {
        setError(bad);
        continue;
      }
      const tooLong =
        !!maxVideoMs && a.type === 'video' && !!a.duration && a.duration > maxVideoMs + 1000;
      if (tooLong) setError(`${tooLongText}. Pick the part to keep.`);
      out.push({
        ...(tooLong ? { trim: { startMs: 0, endMs: maxVideoMs! } } : {}),
        key: `${Date.now()}-${out.length}`,
        localUri: await keepPickedFile(a.uri, fileName),
        previewUri: a.uri,
        fileName,
        mimeType,
        sizeBytes: a.fileSize ?? 0,
        ...(a.duration ? { durationMs: Math.round(a.duration) } : {}),
        ...(a.width ? { width: a.width, height: a.height } : {}),
      });
    }
    setFiles((f) => [...f, ...out]);
    const long = out.find((o) => o.trim);
    if (long) setEditKey(long.key);
  };
  const pickMedia = async () => {
    setError(null);
    if (format === 'document' || format === 'audio') {
      const r = await DocumentPicker.getDocumentAsync({
        type: format === 'audio' ? 'audio/*' : ['application/pdf', 'application/*', 'text/*'],
        copyToCacheDirectory: true,
      });
      const a = r.canceled ? null : r.assets[0];
      if (!a) return;
      const mimeType = a.mimeType ?? 'application/octet-stream';
      const bad = checkPostFile(policy, { mimeType, sizeBytes: a.size ?? 0, fileName: a.name });
      if (bad) return setError(bad);
      setFiles([
        {
          key: String(Date.now()),
          localUri: await keepPickedFile(a.uri, a.name),
          previewUri: a.uri,
          fileName: a.name,
          mimeType,
          sizeBytes: a.size ?? 0,
        },
      ]);
      return;
    }
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: kinds,
      allowsMultipleSelection: maxFiles > 1,
      selectionLimit: maxFiles - files.length,
      quality: 0.9,
      videoMaxDuration: format === 'reel' && maxVideoMs ? maxVideoMs / 1000 : undefined,
    });
    if (!r.canceled) await addAssets(r.assets);
  };
  const record = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return setError('Allow the camera in Settings to record.');
    const r = await ImagePicker.launchCameraAsync({
      mediaTypes: ['videos'],
      videoMaxDuration: maxVideoMs ? maxVideoMs / 1000 : 600,
      quality: 1,
    });
    if (!r.canceled) await addAssets(r.assets);
  };

  const body = () => {
    const b: Record<string, unknown> = {
      title: title.trim(),
      text: text.trim(),
      location: location.trim(),
      hashtags: tags,
      cta:
        cta.label.trim() && cta.url.trim()
          ? { label: cta.label.trim(), url: cta.url.trim() }
          : null,
      audience,
      userIds: audience === 'selected' ? userIds : [],
      controls,
      event:
        format === 'event' && eventAt
          ? { startsAt: eventAt.toISOString(), endsAt: null, where: where.trim(), url: null }
          : null,
      celebration: format === 'celebration' ? celebration : null,
      link: format === 'link' ? link.trim() || null : null,
    };
    if (!locked) {
      b.format = format;
      b.media = files
        .filter((f) => f.attachmentId)
        .map((f) => ({
          attachmentId: f.attachmentId,
          alt: f.alt ?? '',
          caption: f.caption ?? '',
          look: f.look ?? null,
          trim: f.trim ?? null,
        }));
      b.story = storyOk && audience !== 'only_me' && !params.quote && story;
      b.poll =
        format === 'poll'
          ? {
              options: poll.map((o) => o.trim()).filter(Boolean),
              durationHours: 72,
              multiple: false,
            }
          : null;
      if (params.quote) b.quoteOf = params.quote;
    }
    return b;
  };
  const problem = (mode: 'now' | 'schedule' | 'draft'): string | null => {
    let ruled: string | null = null;
    if (!locked)
      checkPostPolicy(
        policy,
        {
          format,
          title,
          text,
          media: files,
          hashtags: tags,
          story: storyOk && story,
          publish: { mode },
        },
        (_, m) => (ruled ??= m),
      );
    if (ruled) return ruled;
    if (mode === 'draft') return null;
    if (!rules.canPost) return rules.reason ?? 'You can’t post right now.';
    const [min] = POST_MEDIA_COUNT[format];
    if (files.length < min)
      return format === 'carousel' ? 'A carousel needs at least 2 slides.' : 'Add a file.';
    if (format === 'text' && !text.trim() && !params.quote) return 'Write something.';
    if ((format === 'article' || format === 'event') && !title.trim()) return 'Add a title.';
    if (format === 'poll' && (poll.filter((o) => o.trim()).length < 2 || !text.trim()))
      return 'Ask your question and add at least 2 choices.';
    if (format === 'link' && !/^https?:\/\//i.test(link.trim()))
      return 'Add a link starting with https://';
    if (format === 'event' && !eventAt) return 'Pick when the event starts.';
    if (audience === 'selected' && !userIds.length) return 'Choose who can see it.';
    if (
      maxVideoMs &&
      files.some(
        (f) =>
          f.mimeType.startsWith('video/') &&
          (playedMs(f.durationMs ?? null, f.trim ?? null) ?? 0) > maxVideoMs + 1000,
      )
    )
      return `${tooLongText}. Tap Edit to trim it.`;
    return null;
  };
  const submit = async (mode: 'now' | 'schedule' | 'draft', at?: Date) => {
    const p = problem(mode);
    if (p) return setError(p);
    const publish =
      mode === 'schedule' ? { mode, at: at!.toISOString(), timeZone: localZone() } : { mode };
    const fresh = files.filter((f) => !f.attachmentId);
    if (editing) {
      const b = body();
      if (!locked) b.publish = publish;
      // New files on a draft upload when sent and go after the ones already there.
      await actions.edit(editing.postId, b, 'Save post', locked ? {} : { media: fresh });
    } else await actions.create({ ...body(), publish }, { media: fresh });
    router.back();
  };

  const allTags = [...new Set([...hashtagsOf(text), ...tags])];
  const ctrl = <K extends keyof PostControls>(k: K, v: PostControls[K]) =>
    setControls((x) => ({ ...x, [k]: v }));

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{
          title: editing ? 'Edit post' : params.quote ? 'Quote' : POST_FORMAT_LABEL[format].one,
        }}
      />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 120 }}
        keyboardShouldPersistTaps="handled"
      >
        {['article', 'video', 'event', 'celebration', 'audio', 'document', 'link'].includes(
          format,
        ) ? (
          <Field
            label={
              format === 'event'
                ? 'Event name'
                : format === 'article'
                  ? 'Headline'
                  : 'Title (optional)'
            }
            value={title}
            onChangeText={setTitle}
            maxLength={200}
          />
        ) : null}
        {format === 'celebration' ? (
          <Chips
            label="Celebrating"
            options={CELEBRATION_KINDS.map((k) => ({
              key: k,
              label: `${CELEBRATION_META[k].emoji} ${CELEBRATION_META[k].label}`,
            }))}
            selected={[celebration]}
            onToggle={setCelebration}
          />
        ) : null}
        <View style={{ gap: 6 }}>
          <Text variant="label" tone="muted">
            {format === 'poll' ? 'Your question' : format === 'article' ? 'Article' : 'Caption'} ·{' '}
            {text.length}/{textMax}
          </Text>
          <TextInput
            value={text}
            onChangeText={setText}
            maxLength={textMax}
            multiline
            placeholder={
              params.quote
                ? 'Add your thoughts…'
                : 'What do you want to talk about? #hashtags @mentions'
            }
            placeholderTextColor={c.textSubtle}
            style={[
              styles.input,
              {
                color: c.text,
                backgroundColor: c.surfaceSunken,
                borderColor: c.border,
                minHeight: format === 'article' ? 220 : 120,
              },
            ]}
          />
        </View>
        {quoting ? (
          <View style={[styles.box, { borderColor: c.border }]}>
            <Text variant="label">{quoting.author.displayName}</Text>
            <Text tone="muted" numberOfLines={3}>
              {quoting.title || quoting.text}
            </Text>
          </View>
        ) : null}

        {maxFiles > 0 && !locked ? (
          <View style={{ gap: space.sm }}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: space.sm }}
            >
              {files.map((f, i) => (
                <View key={f.key} style={[styles.thumb, { backgroundColor: c.surfaceRaised }]}>
                  {f.mimeType.startsWith('image/') ? (
                    <LookImage uri={f.previewUri} look={f.look} style={StyleSheet.absoluteFill} />
                  ) : (
                    <View style={styles.center}>
                      <Ionicons
                        name={
                          f.mimeType.startsWith('video/')
                            ? 'videocam'
                            : f.mimeType.startsWith('audio/')
                              ? 'musical-notes'
                              : 'document-text'
                        }
                        size={26}
                        color={c.textMuted}
                      />
                      <Text variant="meta" numberOfLines={2} style={{ textAlign: 'center' }}>
                        {f.fileName}
                      </Text>
                    </View>
                  )}
                  <Pressable
                    onPress={() => setFiles((x) => x.filter((y) => y.key !== f.key))}
                    accessibilityLabel="Remove"
                    style={styles.remove}
                  >
                    <Ionicons name="close" size={14} color="#fff" />
                  </Pressable>
                  {f.mimeType.startsWith('image/') || f.mimeType.startsWith('video/') ? (
                    <Pressable
                      onPress={() => setEditKey(f.key)}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${f.fileName}`}
                      style={styles.edit}
                    >
                      <Ionicons name="color-wand-outline" size={12} color="#fff" />
                      <Text variant="meta" style={{ color: '#fff', fontSize: 11 }}>
                        {f.trim ? 'Trimmed' : f.look ? 'Edited' : 'Edit'}
                      </Text>
                    </Pressable>
                  ) : null}
                  {maxFiles > 1 ? (
                    <View style={styles.num}>
                      <Text variant="meta" style={{ color: '#fff' }}>
                        {i + 1}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ))}
            </ScrollView>
            {files.length < maxFiles ? (
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Button
                  title={
                    format === 'document'
                      ? 'Choose a document'
                      : format === 'audio'
                        ? 'Choose audio'
                        : 'Add from library'
                  }
                  icon="add"
                  kind="quiet"
                  onPress={() => void pickMedia()}
                />
                {format === 'reel' || format === 'video' ? (
                  <Button
                    title="Record"
                    icon="videocam"
                    kind="quiet"
                    onPress={() => void record()}
                  />
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}

        {format === 'poll' && !locked ? (
          <View style={{ gap: space.sm }}>
            {poll.map((o, i) => (
              <Field
                key={i}
                label={`Choice ${i + 1}`}
                value={o}
                maxLength={80}
                onChangeText={(v) => setPoll((p) => p.map((x, k) => (k === i ? v : x)))}
              />
            ))}
            {poll.length < 6 ? (
              <Button
                title="Add choice"
                icon="add"
                kind="quiet"
                onPress={() => setPoll((p) => [...p, ''])}
              />
            ) : null}
          </View>
        ) : null}
        {format === 'event' ? (
          <View style={{ gap: space.sm }}>
            <Button
              title={
                eventAt
                  ? `Starts ${formatSendAt(eventAt.toISOString(), new Date())}`
                  : 'Pick when it starts'
              }
              icon="calendar"
              kind="quiet"
              onPress={() => setSheet('event')}
            />
            <Field
              label="Where"
              value={where}
              onChangeText={setWhere}
              placeholder="Venue or Online"
            />
          </View>
        ) : null}
        {format === 'link' ? (
          <Field
            label="Link"
            value={link}
            onChangeText={setLink}
            autoCapitalize="none"
            keyboardType="url"
            placeholder="https://"
          />
        ) : null}

        <View style={[styles.box, { borderColor: c.border, gap: space.sm }]}>
          <Text variant="label">
            Hashtags · {allTags.length}/{policy.limits.hashtags}
          </Text>
          <View style={styles.wrap}>
            {allTags.map((t) => (
              <Pressable
                key={t}
                onPress={() => setTags((x) => x.filter((y) => y !== t))}
                style={[styles.tag, { backgroundColor: alpha(c.accent, 0.12) }]}
              >
                <Text variant="label" tone="accent">
                  #{t}
                </Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            value={tagDraft}
            onChangeText={setTagDraft}
            onSubmitEditing={() => {
              const t = cleanHashtag(tagDraft);
              if (t) setTags((x) => [...new Set([...x, t])]);
              setTagDraft('');
            }}
            placeholder="Add a hashtag"
            placeholderTextColor={c.textSubtle}
            autoCapitalize="none"
            style={{ color: c.text }}
          />
          {sets?.length ? (
            <View style={styles.wrap}>
              {sets.map((s) => (
                <Pressable
                  key={s.setId}
                  onPress={() => setTags((x) => [...new Set([...x, ...s.tags])])}
                  style={[styles.tag, { borderWidth: 1, borderColor: c.border }]}
                >
                  <Text variant="label">{s.name}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>

        <Field
          label="Location (optional)"
          value={location}
          onChangeText={setLocation}
          maxLength={120}
        />
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <View style={{ flex: 1 }}>
            <Field
              label="Button text"
              value={cta.label}
              onChangeText={(v) => setCta({ ...cta, label: v })}
              maxLength={30}
              placeholder="Register"
            />
          </View>
          <View style={{ flex: 2 }}>
            <Field
              label="Button link"
              value={cta.url}
              onChangeText={(v) => setCta({ ...cta, url: v })}
              autoCapitalize="none"
              placeholder="https://"
            />
          </View>
        </View>

        <Chips
          label="Who can see it"
          options={POST_AUDIENCES.map((a) => ({ key: a, label: POST_AUDIENCE_LABEL[a].label }))}
          selected={[audience]}
          onToggle={setAudience}
        />
        {audience === 'selected' ? (
          <View style={[styles.box, { borderColor: c.border }]}>
            {(people ?? []).map((p) => {
              const on = userIds.includes(p.userId);
              return (
                <Pressable
                  key={p.userId}
                  onPress={() =>
                    setUserIds((x) => (on ? x.filter((y) => y !== p.userId) : [...x, p.userId]))
                  }
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  style={[styles.person]}
                >
                  <Ionicons
                    name={on ? 'checkbox' : 'square-outline'}
                    size={20}
                    color={on ? c.accent : c.textMuted}
                  />
                  <Text style={{ flex: 1 }}>{p.displayName}</Text>
                  <Text variant="meta" tone="subtle">
                    {p.connected ? 'Connection' : 'Follower'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        {storyOk && !params.quote && !locked ? (
          <View
            style={[
              styles.story,
              {
                borderColor: story ? c.accent : c.border,
                backgroundColor: story ? alpha(c.accent, 0.1) : 'transparent',
              },
            ]}
          >
            <View style={[styles.storyRing, { borderColor: c.accent }]}>
              <Ionicons name="add-circle-outline" size={18} color={c.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="label">Also share to your story</Text>
              <Text variant="meta" tone="subtle">
                {audience === 'only_me'
                  ? 'Posts only you can see stay off your story.'
                  : 'For 24 hours when it goes live, same audience as the post.'}
              </Text>
            </View>
            <Switch
              value={story && audience !== 'only_me'}
              onValueChange={setStory}
              disabled={audience === 'only_me'}
              accessibilityLabel="Also share to your story"
            />
          </View>
        ) : null}
        <Chips
          label="Who can comment"
          options={WHO}
          selected={[controls.comments === 'selected' ? 'everyone' : controls.comments]}
          onToggle={(k) => ctrl('comments', k)}
        />
        <Chips
          label="Who can react"
          options={WHO}
          selected={[controls.reactions === 'selected' ? 'everyone' : controls.reactions]}
          onToggle={(k) => ctrl('reactions', k)}
        />
        {(
          [
            ['hideCounts', 'Hide like counts'],
            ['reposts', 'Allow reposts and quotes'],
            ['sharing', 'Allow sharing'],
            ['downloads', 'Allow downloads'],
          ] as const
        ).map(([k, label]) => (
          <View key={k} style={styles.switch}>
            <Text style={{ flex: 1 }}>{label}</Text>
            <Switch
              value={controls[k]}
              onValueChange={(v) => ctrl(k, v)}
              accessibilityLabel={label}
            />
          </View>
        ))}
        {!locked && (!rules.canPost || formatOff) ? (
          <View
            accessibilityRole="alert"
            style={[
              styles.ruled,
              { backgroundColor: alpha(c.warning, 0.12), borderColor: c.warning },
            ]}
          >
            <Ionicons name="shield-half-outline" size={18} color={c.warning} />
            <Text variant="label" style={{ flex: 1 }}>
              {formatOff
                ? `${POST_FORMAT_LABEL[format].many} are turned off by your administrator. You can keep this as a draft.`
                : `${rules.reason ?? 'Posting is turned off'}. You can still save drafts.`}
            </Text>
          </View>
        ) : null}
        {error ? (
          <Text tone="danger" variant="label">
            {error}
          </Text>
        ) : null}
      </ScrollView>
      <View style={[styles.footer, { backgroundColor: c.surface, borderTopColor: c.border }]}>
        {!locked ? (
          <Button
            title="Draft"
            kind="quiet"
            icon="save-outline"
            onPress={() => void submit('draft')}
          />
        ) : null}
        {!locked && policy.scheduling.enabled ? (
          <Button
            title="Schedule"
            kind="quiet"
            icon="time-outline"
            onPress={() =>
              problem('schedule') ? setError(problem('schedule')) : setSheet('schedule')
            }
          />
        ) : null}
        <Button
          title={locked ? 'Save' : 'Post'}
          icon="paper-plane"
          onPress={() => void submit('now')}
          style={{ flex: 1 }}
        />
      </View>
      <MediaEditSheet
        format={format}
        maxSeconds={maxVideoMs ? maxVideoMs / 1000 : null}
        item={(() => {
          const f = files.find((x) => x.key === editKey);
          return f
            ? {
                uri: f.localUri || f.previewUri,
                mimeType: f.mimeType,
                width: f.width,
                height: f.height,
                durationMs: f.durationMs,
                look: f.look ?? null,
                trim: f.trim ?? null,
                canCrop: !f.attachmentId,
              }
            : null;
        })()}
        onClose={() => setEditKey(null)}
        onApply={(r) => {
          const key = editKey;
          setEditKey(null);
          if (!key) return;
          void (async () => {
            const cur = files.find((x) => x.key === key);
            if (!cur) return;
            let next: Picked = { ...cur, look: r.look, trim: r.trim };
            if (r.uri) {
              const name = cur.fileName.replace(/\.[^.]+$/, '') + '-edited.jpg';
              const localUri = await keepPickedFile(r.uri, name);
              next = {
                ...next,
                localUri,
                previewUri: r.uri,
                fileName: name,
                mimeType: 'image/jpeg',
                sizeBytes: await localFileSize(localUri),
                ...(r.width ? { width: r.width, height: r.height } : {}),
              };
            }
            setFiles((xs) => xs.map((x) => (x.key === key ? next : x)));
            setError(null);
          })();
        }}
      />
      <ScheduleSheet
        visible={!!sheet}
        title={sheet === 'event' ? 'When does it start?' : 'Schedule post'}
        quickPicks={
          sheet === 'schedule' && params.at && new Date(params.at).getTime() > Date.now()
            ? () => [
                {
                  key: 'planned',
                  label: `Planned: ${formatSendAt(params.at!, new Date())}`,
                  at: new Date(params.at!),
                },
              ]
            : undefined
        }
        onClose={() => setSheet(null)}
        onPick={(at) => {
          const s = sheet;
          setSheet(null);
          if (s === 'event') setEventAt(at);
          else void submit('schedule', at);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  ruled: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  grid: { padding: space.lg, flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  format: {
    width: '48%',
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.md,
    gap: 6,
  },
  formatIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: space.md,
    fontSize: 16,
    textAlignVertical: 'top',
  },
  box: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.md },
  thumb: { width: 88, height: 88, borderRadius: radius.md, overflow: 'hidden' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 4 },
  story: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: space.md,
  },
  storyRing: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  edit: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#0009',
    borderRadius: 8,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  remove: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: '#0009',
    borderRadius: 10,
    padding: 2,
  },
  num: {
    position: 'absolute',
    left: 4,
    top: 4,
    backgroundColor: '#0009',
    borderRadius: 8,
    paddingHorizontal: 5,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 8 },
  switch: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  footer: {
    flexDirection: 'row',
    gap: space.sm,
    padding: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});

export default withSection('feed', NewPost);
