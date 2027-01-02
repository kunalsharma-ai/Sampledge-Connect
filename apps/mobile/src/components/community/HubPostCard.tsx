import { Ionicons } from '@expo/vector-icons';
import {
  SOCIAL_PLATFORM_BY_ID,
  HUB_CHEER_KINDS,
  HUB_POST_KIND_INFO,
  HUB_REACTIONS,
  SAFETY_REPORT_REASONS,
  SAFETY_REPORT_REASON_LABELS,
  compactCount,
  hubAnnouncement,
  hubReaction,
  type HubFile,
  type HubHome,
  type HubPost,
  type HubPostKind,
  type HubReaction,
  type SafetyReportReason,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { memo, useEffect, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { confirmThen } from '../../lib/confirm';
import { useFeatureShown } from '../../lib/features';
import { shortAgo } from '../../lib/posts';
import { useWorkspace } from '../../state/AppProvider';
import { useHubActions } from '../../state/useCommunityHub';
import { alpha, weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { formatBytes, iconFor } from '../Attachments';
import { ClipPlayerModal } from '../MediaClips';
import { PersonLink } from '../PersonLink';
import { ImageViewer } from '../profile/ProfileCover';
import { PlatformMark } from '../SocialMark';
import { Text } from '../Text';
import { AnnouncementFoot, AnnouncementLine, dayTime } from './HubAnnouncements';
import { IdeaBlock } from './HubIdea';
import { PostEvent } from './HubEvents';
import {
  ChannelIcon,
  HubCard,
  HubText,
  PersonFace,
  PillButton,
  count,
  limitPerson,
  openChannel,
  openPost,
  takeAway,
  tryTo,
  useSheet,
  type IconName,
} from './HubBits';
import { openAddress } from '../../lib/openAddress';

export const KIND_ICON: Record<HubPostKind, IconName> = {
  update: 'create-outline',
  question: 'help-circle-outline',
  poll: 'stats-chart-outline',
  project: 'folder-open-outline',
  achievement: 'ribbon-outline',
  appreciation: 'heart-outline',
  event: 'calendar-outline',
  notice: 'megaphone-outline',
  idea: 'bulb-outline',
  launch: 'rocket-outline',
  milestone: 'flag-outline',
  celebration: 'balloon-outline',
};

/** Photos and videos (swiped sideways when there are several), other files as rows. */
export function HubMedia({ files }: { files: HubFile[] }) {
  const c = useTheme().theme.colors;
  const [width, setWidth] = useState(0);
  const [photo, setPhoto] = useState<HubFile | null>(null);
  const [video, setVideo] = useState<HubFile | null>(null);
  const pictures = files.filter((f) => /^(image|video)\//.test(f.mimeType));
  const rest = files.filter((f) => !pictures.includes(f));
  if (!files.length) return null;
  const many = pictures.length > 1;
  const w = many ? width * 0.86 : width;
  const first = pictures[0];
  const ratio = first?.width && first.height ? first.width / first.height : 4 / 3;
  const h = width ? Math.min(420, Math.max(160, w / (many ? 4 / 3 : ratio))) : 0;
  return (
    <View style={{ gap: space.sm }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {pictures.length && width ? (
        <ScrollView
          horizontal
          scrollEnabled={many}
          showsHorizontalScrollIndicator={false}
          snapToInterval={many ? w + space.sm : undefined}
          decelerationRate="fast"
          contentContainerStyle={{ gap: space.sm }}
        >
          {pictures.map((f, i) => {
            const clip = f.mimeType.startsWith('video/');
            return (
              <Pressable
                key={f.attachmentId}
                disabled={!f.url}
                onPress={() => (clip ? setVideo(f) : setPhoto(f))}
                accessibilityRole="imagebutton"
                accessibilityLabel={f.alt || `${clip ? 'Video' : 'Photo'} ${i + 1}`}
                style={[styles.picture, { width: w, height: h, backgroundColor: c.surfaceSunken }]}
              >
                {!f.url ? (
                  <Text variant="meta" tone="muted">
                    No longer available
                  </Text>
                ) : clip ? (
                  <View style={styles.play}>
                    <Ionicons name="play" size={28} color="#fff" />
                  </View>
                ) : (
                  <Image
                    source={{ uri: f.url }}
                    style={StyleSheet.absoluteFill}
                    resizeMode="cover"
                    accessibilityIgnoresInvertColors
                  />
                )}
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
      {rest.map((f) => (
        <Pressable
          key={f.attachmentId}
          disabled={!f.url}
          onPress={() => f.url && void Linking.openURL(f.url)}
          accessibilityRole="link"
          accessibilityLabel={`Open ${f.fileName}`}
          style={[styles.file, { borderColor: c.border, backgroundColor: c.surfaceSunken }]}
        >
          <Ionicons name={iconFor(f.mimeType)} size={22} color={c.accent} />
          <View style={{ flex: 1 }}>
            <Text variant="label" numberOfLines={1}>
              {f.fileName}
            </Text>
            <Text variant="meta" tone="muted">
              {f.url ? formatBytes(f.sizeBytes) : 'No longer available'}
            </Text>
          </View>
        </Pressable>
      ))}
      <ImageViewer
        uri={photo?.url ?? null}
        title={photo?.alt || photo?.fileName || ''}
        onClose={() => setPhoto(null)}
      />
      {video?.url ? (
        <ClipPlayerModal
          source={{ attachmentId: null, localUri: video.url }}
          title={video.alt || video.fileName}
          onClose={() => setVideo(null)}
        />
      ) : null}
    </View>
  );
}

function Poll({ post, onVote }: { post: HubPost; onVote: (c: number[]) => Promise<void> }) {
  const c = useTheme().theme.colors;
  const poll = post.poll!;
  const mine = poll.mine.join();
  const [pick, setPick] = useState(poll.mine);
  const [again, setAgain] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => setPick(mine ? mine.split(',').map(Number) : []), [mine]);
  const results = poll.options[0]?.votes !== null;
  const choosing = !poll.closed && post.can.react && (!results || again);
  const send = async (choices: number[]) => {
    setBusy(true);
    await onVote(choices);
    setBusy(false);
    setAgain(false);
  };
  return (
    <View style={{ gap: space.sm }} testID="hub-poll">
      {poll.options.map((o, i) => {
        const on = pick.includes(i);
        const share =
          o.votes !== null && poll.voters ? Math.round((o.votes / poll.voters) * 100) : 0;
        return (
          <Pressable
            key={i}
            disabled={!choosing || busy}
            onPress={() =>
              poll.multiple
                ? setPick(on ? pick.filter((x) => x !== i) : [...pick, i])
                : void send([i])
            }
            accessibilityRole={poll.multiple ? 'checkbox' : 'radio'}
            accessibilityState={{ checked: on }}
            accessibilityLabel={choosing ? o.text : `${o.text}, ${share}%`}
            style={[styles.option, { borderColor: on ? c.accent : c.border }]}
          >
            {choosing ? null : (
              <View
                style={[
                  styles.bar,
                  {
                    width: `${share}%`,
                    backgroundColor: alpha(on ? c.accent : c.text, on ? 0.22 : 0.08),
                  },
                ]}
              />
            )}
            {choosing ? (
              <Ionicons
                name={
                  poll.multiple
                    ? on
                      ? 'checkbox'
                      : 'square-outline'
                    : on
                      ? 'radio-button-on'
                      : 'radio-button-off'
                }
                size={18}
                color={on ? c.accent : c.textMuted}
              />
            ) : null}
            <Text variant="label" style={{ flex: 1 }}>
              {o.text}
            </Text>
            {choosing ? null : (
              <Text variant="label" style={{ fontWeight: weights.semibold }}>
                {share}%
              </Text>
            )}
          </Pressable>
        );
      })}
      <View style={[styles.row, { gap: space.md, flexWrap: 'wrap' }]}>
        <Text variant="meta" tone="muted">
          {count(poll.voters, 'person voted', 'people voted')} ·{' '}
          {poll.closed
            ? 'Closed'
            : poll.closesAt
              ? `Open until ${new Date(poll.closesAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`
              : 'Open'}
        </Text>
        {choosing && poll.multiple ? (
          <PillButton
            solid
            title="Vote"
            disabled={!pick.length || busy}
            onPress={() => void send(pick)}
          />
        ) : null}
        {!poll.closed && results && !again && post.can.react ? (
          <Text
            variant="label"
            tone="accent"
            onPress={() => setAgain(true)}
            accessibilityRole="button"
          >
            Change vote
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export function QuotedPost({ post, still }: { post: HubPost; still?: boolean }) {
  const c = useTheme().theme.colors;
  return (
    <Pressable
      disabled={still}
      onPress={() => openPost(post.postId)}
      accessibilityRole="button"
      accessibilityLabel={`Open the original by ${post.author.name}`}
      style={[styles.quote, { borderColor: c.border }]}
    >
      <View style={[styles.row, { gap: 6 }]}>
        <PersonFace person={post.author} size={22} />
        <Text variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
          {post.author.name}
        </Text>
        <Text variant="meta" tone="subtle">
          · {post.channel.name}
        </Text>
      </View>
      {post.title ? <Text variant="bodyStrong">{post.title}</Text> : null}
      {post.text ? <Text numberOfLines={4}>{post.text}</Text> : null}
      <HubMedia files={post.media} />
    </Pressable>
  );
}

/** Reports a post or comment to the people who run the channel. */
export function useReport() {
  const act = useHubActions();
  const { engine } = useWorkspace();
  const { show, sheet } = useSheet();
  const report = async (postId: string, commentId: string | null, done?: () => void) => {
    const send = (reason: SafetyReportReason, ruleId: string | null) =>
      void tryTo(
        act.report({ postId, commentId, reason, ruleId }),
        'Couldn’t send the report',
      ).then((ok) => ok && done?.());
    const icon: IconName = 'flag-outline';
    // The company's own rules come first; the hub's first page is always kept on the phone.
    const home = await engine.hubCached<HubHome>('/v1/hub').catch(() => undefined);
    show('Why are you reporting this?', [
      ...(home?.settings.rules ?? []).map((r) => ({
        label: r.title,
        icon,
        run: () => send('other', r.id),
      })),
      ...SAFETY_REPORT_REASONS.map((reason) => ({
        label: SAFETY_REPORT_REASON_LABELS[reason],
        icon,
        run: () => send(reason, null),
      })),
    ]);
  };
  return { report, sheet };
}

/** Every reaction in one row; the one already given takes it away again. */
export function ReactionPicker({
  now,
  onPick,
}: {
  now: HubReaction | null;
  onPick: (r: HubReaction | null) => void;
}) {
  const c = useTheme().theme.colors;
  return (
    <Animated.View
      entering={ZoomIn.duration(160)}
      style={[styles.picker, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
    >
      {HUB_REACTIONS.map((r) => (
        <Pressable
          key={r.id}
          onPress={() => onPick(now === r.id ? null : r.id)}
          accessibilityRole="button"
          accessibilityLabel={r.label}
          accessibilityState={{ selected: now === r.id }}
          style={[styles.emoji, now === r.id && { backgroundColor: alpha(c.accent, 0.2) }]}
        >
          <Text style={{ fontSize: 22, lineHeight: 28 }}>{r.emoji}</Text>
        </Pressable>
      ))}
    </Animated.View>
  );
}

export const HubPostCard = memo(function HubPostCard({
  post,
  onChange,
  inChannel,
  readOnly,
  full,
}: {
  post: HubPost;
  /** The server's newest copy, or null when the post is gone. */
  onChange: (id: string, p: HubPost | null) => void;
  inChannel?: boolean;
  readOnly?: boolean;
  /** On its own page: all the words, and Comment has nowhere to go. */
  full?: boolean;
}) {
  const c = useTheme().theme.colors;
  const act = useHubActions();
  const canKeep = useFeatureShown('community.library') && post.can.keep;
  const { show, sheet } = useSheet();
  const { report, sheet: reasons } = useReport();
  const [picker, setPicker] = useState(false);
  const [draft, setDraft] = useState<{ reaction: HubReaction | null; saved: boolean } | null>(null);
  useEffect(() => setDraft(null), [post]);
  const me = draft ?? post.me;
  const mine = hubReaction(me.reaction);
  const total = post.counts.reactions + Number(!!me.reaction) - Number(!!post.me.reaction);
  const top = HUB_REACTIONS.filter((r) => post.counts.byReaction[r.id] || r.id === me.reaction)
    .sort((a, b) => (post.counts.byReaction[b.id] ?? 0) - (post.counts.byReaction[a.id] ?? 0))
    .slice(0, 3);
  const live = post.status === 'published';
  const cheer = HUB_CHEER_KINDS.includes(post.kind);
  const tone = post.announcement && hubAnnouncement(post.announcement.category).tone;

  const engage = async (b: Parameters<typeof act.engage>[1], next: Partial<typeof me>) => {
    setPicker(false);
    setDraft({ reaction: me.reaction, saved: me.saved, ...next });
    const work = act.engage(post.postId, b).then((p) => p && onChange(p.postId, p));
    if (!(await tryTo(work, 'That didn’t work'))) setDraft(null);
  };
  const react = (reaction: HubReaction | null) => void engage({ reaction }, { reaction });
  const change = (b: Parameters<typeof act.updatePost>[1]) =>
    void tryTo(
      act.updatePost(post.postId, b).then((p) => onChange(p.postId, p)),
      'Couldn’t change it',
    );
  const moderate = (action: 'restore' | 'comments_off' | 'comments_on') =>
    void tryTo(
      act.moderatePost(post.postId, { action }).then((p) => onChange(p.postId, p)),
      'Couldn’t do that',
    );
  const more = () =>
    show(post.channel.name, [
      post.can.edit && {
        label: 'Edit',
        icon: 'create-outline',
        run: () => router.push({ pathname: '/channels/write', params: { edit: post.postId } }),
      },
      (post.can.edit || post.can.moderate) &&
        live && {
          label: post.commentsOn ? 'Turn comments off' : 'Turn comments on',
          icon: 'chatbubble-outline',
          run: () =>
            post.can.edit
              ? change({ comments: !post.commentsOn })
              : moderate(post.commentsOn ? 'comments_off' : 'comments_on'),
        },
      !!post.poll &&
        !post.poll.closed &&
        (post.me.mine || post.can.pin) && {
          label: 'Close the poll',
          icon: 'stats-chart-outline',
          run: () => change({ closePoll: true }),
        },
      canKeep && {
        label: 'Keep in the library',
        icon: 'library-outline',
        run: () =>
          router.push({
            pathname: '/channels/library-add',
            params: { post: post.postId },
          } as Href),
      },
      post.can.pin && {
        label: post.pinned ? 'Unpin' : 'Pin to the channel',
        icon: 'pin-outline',
        run: () => change({ pinned: !post.pinned }),
      },
      live &&
        !post.me.mine &&
        !post.me.reported && {
          label: 'Report',
          icon: 'flag-outline',
          // The first sheet has to be gone before the second one opens.
          run: () => setTimeout(() => void report(post.postId, null), 350),
        },
      post.can.moderate &&
        !!post.removed && {
          label: 'Bring it back',
          icon: 'refresh-outline',
          run: () => moderate('restore'),
        },
      ...(post.can.moderate && !post.me.mine
        ? [
            !!post.author.userId && {
              label: `Limit ${post.author.name}`,
              icon: 'ban-outline' as IconName,
              run: () => limitPerson(post.author, post.channel),
            },
            live && {
              label: 'Hide until you decide',
              icon: 'eye-off-outline' as IconName,
              run: () => takeAway('hide', post.postId, null),
            },
            (live || !!post.removed?.hidden) && {
              label: 'Remove',
              icon: 'trash-outline' as IconName,
              run: () => takeAway('remove', post.postId, null),
            },
          ]
        : []),
      post.can.delete &&
        (post.me.mine || !post.can.moderate) && {
          label: 'Delete',
          icon: 'trash-outline',
          run: () =>
            confirmThen(
              'Delete this post?',
              'Its comments, reactions and files go with it. This can’t be undone.',
              'Delete',
              () =>
                void tryTo(act.deletePost(post.postId), 'Couldn’t delete it').then(
                  (ok) => ok && onChange(post.postId, null),
                ),
            ),
        },
    ]);
  const hasMore =
    canKeep ||
    post.can.edit ||
    post.can.pin ||
    post.can.delete ||
    post.can.moderate ||
    (live && !post.me.mine && !post.me.reported);

  const action = (
    icon: IconName | null,
    label: string,
    onPress: () => void,
    opt: { on?: boolean; emoji?: string; disabled?: boolean; long?: () => void } = {},
  ) => (
    <Pressable
      key={label}
      onPress={onPress}
      onLongPress={opt.long}
      disabled={opt.disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: opt.on }}
      accessibilityHint={opt.long ? 'Hold for more reactions' : undefined}
      style={[styles.action, { opacity: opt.disabled ? 0.4 : 1 }]}
    >
      {opt.emoji ? (
        <Animated.View key={opt.emoji} entering={ZoomIn.duration(180)}>
          <Text style={{ fontSize: 18, lineHeight: 24 }}>{opt.emoji}</Text>
        </Animated.View>
      ) : (
        <Ionicons name={icon!} size={19} color={opt.on ? c.accent : c.textMuted} />
      )}
      <Text variant="label" numberOfLines={1} style={{ color: opt.on ? c.accent : c.textMuted }}>
        {label}
      </Text>
    </Pressable>
  );

  return (
    <HubCard
      style={[
        { gap: space.sm + 2 },
        (cheer || tone === 'urgent') && { overflow: 'hidden' },
        tone === 'urgent' && { borderColor: c.danger, borderWidth: 1.5 },
        tone === 'strong' && { borderColor: c.warning },
      ]}
    >
      {cheer ? (
        <LinearGradient
          colors={['#F59E0B', '#EC4899', '#BD6236', '#FDC943']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.ribbon}
        />
      ) : null}
      {tone === 'urgent' ? (
        <View style={styles.urgent}>
          <Ionicons name="alert-circle" size={16} color="#fff" />
          <Text variant="label" style={{ color: '#fff', fontWeight: weights.semibold }}>
            Urgent notice
          </Text>
        </View>
      ) : null}
      <View testID="hub-post" style={{ gap: space.sm + 2 }}>
        {post.pinned ? (
          <View style={[styles.row, { gap: 5 }]}>
            <Ionicons name="pin" size={13} color={c.textSubtle} />
            <Text variant="meta" tone="subtle">
              Pinned
            </Text>
          </View>
        ) : null}
        <View style={[styles.row, { gap: space.sm }]}>
          <PersonFace person={post.author} />
          <View style={{ flex: 1 }}>
            <PersonLink
              userId={post.author.userId || null}
              name={post.author.name}
              variant="label"
              numberOfLines={1}
              style={{ fontWeight: weights.semibold, fontSize: 14.5 }}
            />
            <View style={[styles.row, { gap: 4, flexWrap: 'wrap' }]}>
              {inChannel ? null : (
                <Pressable
                  onPress={() => openChannel(post.channel.channelId)}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${post.channel.name}`}
                  hitSlop={6}
                  style={[styles.row, { gap: 4, maxWidth: 170 }]}
                >
                  <ChannelIcon channel={post.channel} size={14} />
                  <Text variant="meta" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
                    {post.channel.name}
                  </Text>
                </Pressable>
              )}
              <Ionicons
                name={KIND_ICON[post.kind]}
                size={13}
                color={tone === 'urgent' ? c.danger : c.textSubtle}
              />
              <Text variant="meta" tone={tone === 'urgent' ? 'danger' : 'subtle'}>
                {HUB_POST_KIND_INFO[post.kind].label}
              </Text>
              <Text variant="meta" tone="subtle">
                ·{' '}
                {post.status === 'draft'
                  ? 'Draft'
                  : post.status === 'scheduled' && post.publishAt
                    ? `Goes out ${dayTime(post.publishAt)}`
                    : shortAgo(post.publishedAt ?? post.createdAt)}
                {post.editedAt ? ' · edited' : ''}
              </Text>
            </View>
          </View>
          {readOnly || !hasMore ? null : (
            <Pressable
              onPress={more}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="More about this post"
            >
              <Ionicons name="ellipsis-horizontal" size={20} color={c.textMuted} />
            </Pressable>
          )}
        </View>
        {post.removed ? (
          <Text variant="label" tone="danger">
            {post.removed.hidden
              ? `Hidden by ${post.removed.byName} until a moderator decides`
              : `Removed by ${post.removed.byName}`}
            {post.removed.reason ? `: ${post.removed.reason}` : ''}
          </Text>
        ) : null}
        {post.failed ? (
          <Text variant="label" tone="danger">
            It didn’t go out: {post.failed}
          </Text>
        ) : null}
        <AnnouncementLine post={post} />
        {post.title ? <Text variant="heading">{post.title}</Text> : null}
        {post.text ? (
          <HubText
            text={post.text}
            mentions={post.mentions}
            channels={post.channels}
            fold={full ? 1000 : 8}
          />
        ) : null}
        {post.people.length ? (
          <View style={[styles.people, { backgroundColor: alpha(c.accent, 0.12) }]}>
            <Ionicons name="heart" size={18} color={c.accent} />
            {post.people.map((p) => (
              <View key={p.userId} style={[styles.row, { gap: 5 }]}>
                <PersonFace person={p} size={24} />
                <PersonLink userId={p.userId} name={p.name} variant="label" />
              </View>
            ))}
          </View>
        ) : null}
        <HubMedia files={post.media} />
        {post.idea ? <IdeaBlock post={post} onChange={onChange} /> : null}
        {post.poll ? (
          <Poll
            post={post}
            onVote={async (vote) => {
              await tryTo(
                act.engage(post.postId, { vote }).then((p) => p && onChange(p.postId, p)),
                'Couldn’t vote',
              );
            }}
          />
        ) : null}
        {post.social?.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <Text variant="meta" tone="muted">
              Also on
            </Text>
            {post.social.map((l) => (
              <Pressable
                key={l.platform + l.account}
                disabled={!l.url}
                onPress={() => void openAddress(l.url!)}
                accessibilityRole={l.url ? 'link' : undefined}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 28 }}
              >
                <PlatformMark id={l.platform} size={20} />
                <Text variant="meta">{SOCIAL_PLATFORM_BY_ID[l.platform].name}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {post.event ? <PostEvent event={post.event} /> : null}
        {post.eventGone ? (
          <Text variant="label" tone="subtle">
            This event isn’t shared with you, or it was deleted.
          </Text>
        ) : null}
        {post.repost ? <QuotedPost post={post.repost} /> : null}
        {post.repostGone ? (
          <Text variant="label" tone="subtle">
            The shared post isn’t available to you, or it was deleted.
          </Text>
        ) : null}
        {readOnly ? null : (
          <AnnouncementFoot
            post={post}
            onAck={async () => {
              await tryTo(
                act.engage(post.postId, { ack: true }).then((p) => p && onChange(p.postId, p)),
                'Couldn’t confirm it',
              );
            }}
          />
        )}
        {live && !readOnly ? (
          <>
            {total || post.counts.comments || post.counts.reposts || post.counts.views ? (
              <View style={[styles.row, { gap: space.md }]}>
                <Text variant="meta" tone="muted" style={{ flex: 1 }}>
                  {total ? `${top.map((r) => r.emoji).join('')} ${compactCount(total)}` : ''}
                </Text>
                <Text variant="meta" tone="muted">
                  {[
                    post.counts.comments ? count(post.counts.comments, 'comment') : '',
                    post.counts.reposts ? count(post.counts.reposts, 'share') : '',
                    post.counts.views ? count(post.counts.views, 'view') : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
            ) : null}
            {picker ? <ReactionPicker now={me.reaction} onPick={react} /> : null}
            <View style={[styles.actions, { borderTopColor: c.border }]}>
              {action(
                'thumbs-up-outline',
                mine?.label ?? 'Like',
                () => react(mine ? null : 'like'),
                {
                  on: !!mine,
                  emoji: mine?.emoji,
                  disabled: !post.can.react,
                  long: () => setPicker(!picker),
                },
              )}
              {full ? null : action('chatbubble-outline', 'Comment', () => openPost(post.postId))}
              {post.can.repost
                ? action('repeat', 'Share', () =>
                    router.push({ pathname: '/channels/write', params: { repost: post.postId } }),
                  )
                : null}
              {action(
                me.saved ? 'bookmark' : 'bookmark-outline',
                me.saved ? 'Saved' : 'Save',
                () => void engage({ saved: !me.saved }, { saved: !me.saved }),
                { on: me.saved },
              )}
            </View>
          </>
        ) : null}
      </View>
      {sheet}
      {reasons}
    </HubCard>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  picture: {
    borderRadius: radius.md,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  play: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  file: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: space.md,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    overflow: 'hidden',
  },
  bar: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  quote: {
    gap: space.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: space.md,
  },
  people: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.md,
    borderRadius: radius.md,
    padding: space.md,
  },
  ribbon: { height: 5, marginTop: -space.md, marginHorizontal: -space.md },
  urgent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#B91C1C',
    marginTop: -space.md,
    marginHorizontal: -space.md,
    paddingHorizontal: space.md,
    paddingVertical: 7,
  },
  picker: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignSelf: 'flex-start',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
    padding: 4,
  },
  emoji: {
    width: 34,
    height: 40,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 4,
    marginBottom: -4,
  },
  action: {
    flexGrow: 1,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 42,
  },
});
