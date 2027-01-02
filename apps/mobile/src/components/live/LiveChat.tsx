import { Ionicons } from '@expo/vector-icons';
import {
  EMPTY_CREATIVE_PREFS,
  LIVE_COMMENT_MAX,
  LIVE_PICTURE_MAX_BYTES,
  LIVE_QUICK_REACTIONS,
  withReadyLine,
  LIVE_REACTIONS,
  LIVE_REACTION_SETS,
  gifMessageFor,
  liveCommentAboutMe,
  liveCommentParts,
  liveCommentShown,
  liveCommentText,
  liveReactionLabel,
  liveTopReactions,
  type LiveComment,
  type LiveCommentFilter,
  type LiveCommentMedia,
  type LiveReaction,
  type NetworkPerson,
  type StickerSpec,
} from '@sampledge/contracts';
import {
  EMOJI_CATEGORIES,
  emojiInCategory,
  searchEmojiLibrary,
  type EmojiCategoryId,
} from '@sampledge/contracts/emoji-library';
import {
  STUDIO_STICKERS,
  STUDIO_STICKER_PACKS,
  searchStudioStickers,
  studioSticker,
} from '@sampledge/contracts/sticker-library';
import { useDeferredValue, useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useAddedLibrary } from '../../lib/creativeLibrary';
import { pickLivePicture, type LivePicked } from '../../lib/livePicture';
import { useWorkspace } from '../../state/AppProvider';
import { useAppearanceChoice } from '../../state/useAppearanceChoice';
import { useCommentPicture, type LiveRoom } from '../../state/useLive';
import { alpha, weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Avatar } from '../Avatar';
import { GifBubble, GifSheet, useGifConfig } from '../Gifs';
import { netErrorText } from '../NetworkBits';
import { ReadyStrip } from '../ReadyLines';
import { Text } from '../Text';
import { StudioSticker } from '../creative/StudioSticker';
import { ReactionArt, type IconName } from './LiveBits';
import { ChipRow, SearchField } from './LiveFields';

/** Comments, reactions, stickers, GIFs and pictures of a broadcast (docs/vibelive.md). */

function CommentPicture({
  liveId,
  m,
}: {
  liveId: string;
  m: LiveCommentMedia & { kind: 'picture' };
}) {
  const source = useCommentPicture(liveId, m.pictureId);
  const [large, setLarge] = useState(false);
  const [failed, setFailed] = useState(false);
  const ratio = Math.min(2, Math.max(0.6, m.width / m.height));
  if (failed)
    return (
      <Text variant="meta" style={{ color: '#d4ded8' }}>
        This picture isn’t available
      </Text>
    );
  return (
    <>
      <Pressable
        onPress={() => setLarge(true)}
        accessibilityRole="imagebutton"
        accessibilityLabel="Open the picture"
        style={[styles.picture, { aspectRatio: ratio }]}
        testID="live-comment-picture"
      >
        {source ? (
          <Image source={source} onError={() => setFailed(true)} style={{ flex: 1 }} />
        ) : null}
      </Pressable>
      {large && source ? (
        <Modal transparent animationType="fade" onRequestClose={() => setLarge(false)}>
          <Pressable
            style={styles.large}
            onPress={() => setLarge(false)}
            accessibilityRole="button"
            accessibilityLabel="Close the picture"
          >
            <Image source={source} resizeMode="contain" style={{ flex: 1 }} />
          </Pressable>
        </Modal>
      ) : null}
    </>
  );
}

function Media({ liveId, media: m }: { liveId: string; media: LiveCommentMedia }) {
  return (
    <View style={{ marginTop: 4 }}>
      {m.kind === 'sticker' ? (
        <StudioSticker spec={m.spec} size={92} />
      ) : m.kind === 'gif' ? (
        <GifBubble gif={m.gif} />
      ) : (
        <CommentPicture liveId={liveId} m={m} />
      )}
    </View>
  );
}

/** The words, with the people named in them standing out. */
function Words({ text, mine }: { text: string; mine: string }) {
  return (
    <Text style={{ color: '#fff' }}>
      {liveCommentParts(text).map((p, i) =>
        p.handle ? (
          <Text
            key={i}
            style={
              p.handle === mine
                ? { color: '#1b1200', backgroundColor: '#F9A825', fontWeight: weights.semibold }
                : { color: '#8ED8B3', fontWeight: weights.semibold }
            }
          >
            {p.text}
          </Text>
        ) : (
          p.text
        ),
      )}
    </Text>
  );
}

/** Newest at the bottom; it stays where you are while you read older ones. */
export function LiveComments({
  room,
  me,
  filter,
  onPick,
  onReact,
  height,
}: {
  room: LiveRoom;
  me: { userId: string; handle: string };
  filter: LiveCommentFilter;
  onPick: (c: LiveComment) => void;
  onReact: (c: LiveComment, k: LiveReaction) => void;
  height: number;
}) {
  const live = room.live!;
  const mods = live.moderatorIds;
  const list = room.comments
    .filter((c) => liveCommentShown(c, filter, { me, moderatorIds: mods }))
    .reverse();
  const waiting = (
    <View>
      {room.waiting.map((w) => (
        <View key={w.clientCommentId} style={styles.comment} testID="live-waiting">
          <Ionicons name="time-outline" size={22} color="#d4ded8" />
          <View style={styles.bubble}>
            <Text style={{ color: '#d4ded8' }}>{liveCommentText(w)}</Text>
            <Text variant="meta" style={{ color: w.refused ? '#FFC2CF' : '#d4ded8' }}>
              {w.refused ? `Not sent. ${w.refused}` : 'Sent when you are connected again'}
            </Text>
          </View>
          <Pressable
            onPress={() => room.unwait(w.clientCommentId)}
            accessibilityRole="button"
            accessibilityLabel="Don’t send this comment"
            hitSlop={10}
          >
            <Ionicons name="close" size={20} color="#d4ded8" />
          </Pressable>
        </View>
      ))}
    </View>
  );
  return (
    <FlatList
      inverted
      data={list}
      // Turned over, so this is the end: the newest.
      ListHeaderComponent={waiting}
      keyExtractor={(c) => c.commentId}
      style={{ maxHeight: height }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 60 }}
      onEndReached={() => void room.loadMore().catch(() => undefined)}
      renderItem={({ item: c }) => {
        const top = liveTopReactions(c.reacts ?? {}, 6);
        return (
          <View style={styles.comment}>
            <Avatar name={c.author.displayName} uri={c.author.avatarUrl} size={28} />
            <View style={{ flexShrink: 1, alignItems: 'flex-start' }}>
              <Pressable
                onPress={() => onPick(c)}
                accessibilityRole="button"
                accessibilityLabel={`${c.author.displayName}: ${liveCommentText(c)}`}
                accessibilityHint="React, reply and more"
                testID="live-comment"
                style={[styles.bubble, liveCommentAboutMe(c, me) && styles.aboutMe]}
              >
                {c.replyTo ? (
                  <Text variant="meta" numberOfLines={1} style={{ color: '#d4ded8' }}>
                    ↩ {c.replyTo.name}: {c.replyTo.text}
                  </Text>
                ) : null}
                <Text variant="meta" style={{ color: '#fff', fontWeight: weights.semibold }}>
                  {c.author.displayName}
                  {c.isHost ? '  HOST' : mods.includes(c.author.userId) ? '  MODERATOR' : ''}
                  <Text variant="meta" style={{ color: '#d4ded8' }}>
                    {'  '}
                    {new Date(c.createdAt).toLocaleTimeString([], {
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </Text>
                </Text>
                {c.text ? <Words text={c.text} mine={me.handle.toLowerCase()} /> : null}
                {c.media ? <Media liveId={live.liveId} media={c.media} /> : null}
              </Pressable>
              {top.length ? (
                <View style={styles.reacts}>
                  {top.map(([k, n]) => (
                    <Pressable
                      key={k}
                      onPress={() => onReact(c, k)}
                      accessibilityRole="button"
                      accessibilityLabel={`${liveReactionLabel(k)}, ${n}`}
                      accessibilityState={{ selected: c.myReact === k }}
                      hitSlop={6}
                      style={[styles.react, c.myReact === k && styles.myReact]}
                    >
                      <ReactionArt kind={k} size={14} />
                      <Text style={styles.reactText}>{n}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          </View>
        );
      }}
    />
  );
}

/** A tall sheet for picking: a title, a search and a grid. */
function PickSheet({
  title,
  search,
  tabs,
  onClose,
  children,
}: {
  title: string;
  search: { value: string; onChange: (v: string) => void; label: string };
  tabs: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const c = useTheme().theme.colors;
  const { height } = useWindowDimensions();
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={{ flex: 1 }}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Close"
      />
      <View
        style={[
          styles.sheet,
          { height: height * 0.56, backgroundColor: c.surface, borderColor: c.border },
        ]}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text variant="heading" accessibilityRole="header" style={{ flex: 1 }}>
            {title}
          </Text>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
            hitSlop={12}
          >
            <Ionicons name="close" size={24} color={c.text} />
          </Pressable>
        </View>
        <SearchField {...search} />
        {search.value.trim() ? null : <View>{tabs}</View>}
        {children}
      </View>
    </Modal>
  );
}

export function EmojiSheet({
  title,
  onPick,
  onClose,
}: {
  title: string;
  onPick: (emoji: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<EmojiCategoryId>('smileys');
  const typed = useDeferredValue(q.trim());
  const { width } = useWindowDimensions();
  const cols = Math.floor((width - space.lg * 2) / 48);
  const list = useMemo(
    () => (typed ? searchEmojiLibrary(typed, 'all') : emojiInCategory(category, 'all')),
    [typed, category],
  );
  return (
    <PickSheet
      title={title}
      search={{ value: q, onChange: setQ, label: 'Search emoji' }}
      onClose={onClose}
      tabs={
        <ChipRow
          label="Kind"
          options={EMOJI_CATEGORIES.map((x) => ({ key: x.id, label: x.icon }))}
          selected={[category]}
          onToggle={setCategory}
        />
      }
    >
      <FlatList
        key={cols}
        data={list}
        numColumns={cols}
        keyExtractor={(x) => x.e}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={60}
        renderItem={({ item: x }) => (
          <Pressable
            onPress={() => onPick(x.e)}
            accessibilityRole="button"
            accessibilityLabel={x.name}
            style={styles.emoji}
          >
            <Text style={{ fontSize: 28, lineHeight: 36 }}>{x.e}</Text>
          </Pressable>
        )}
      />
    </PickSheet>
  );
}

function StickerSheet({
  onPick,
  onClose,
}: {
  onPick: (spec: StickerSpec) => void;
  onClose: () => void;
}) {
  const { appearance } = useAppearanceChoice();
  const { recent } = appearance.creative ?? EMPTY_CREATIVE_PREFS;
  const added = useAddedLibrary();
  const used = useMemo(
    () => recent.flatMap((r) => (r.startsWith('s:') ? (studioSticker(r.slice(2)) ?? []) : [])),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- new stickers with every `added`
    [recent, added],
  );
  const [q, setQ] = useState('');
  const [pack, setPack] = useState(used.length ? 'recent' : 'funny');
  const typed = useDeferredValue(q.trim());
  const { width } = useWindowDimensions();
  const size = (width - space.lg * 2) / 4;
  const list = typed
    ? searchStudioStickers(typed)
    : pack === 'recent'
      ? used
      : STUDIO_STICKERS.filter((x) => x.pack === pack);
  return (
    <PickSheet
      title="Stickers"
      search={{ value: q, onChange: setQ, label: 'Search stickers' }}
      onClose={onClose}
      tabs={
        <ChipRow
          label="Pack"
          options={[
            ...(used.length ? [{ key: 'recent', label: 'Recent' }] : []),
            ...STUDIO_STICKER_PACKS.map((p) => ({ key: p.id as string, label: p.name })),
          ]}
          selected={[pack]}
          onToggle={setPack}
        />
      }
    >
      <FlatList
        data={list}
        numColumns={4}
        keyExtractor={(x) => x.id}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={16}
        ListEmptyComponent={<Text tone="muted">No sticker matches. Try another word.</Text>}
        renderItem={({ item: x }) => (
          <Pressable
            onPress={() => onPick(x.spec)}
            accessibilityRole="button"
            accessibilityLabel={`Send the sticker ${x.spec.caption || x.id}`}
            testID="live-sticker-pick"
            style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
          >
            <StudioSticker spec={x.spec} size={size - 12} moving={false} />
          </Pressable>
        )}
      />
    </PickSheet>
  );
}

function Tool({
  icon,
  label,
  onPress,
  on,
}: {
  icon: IconName | 'gif';
  label: string;
  onPress: () => void;
  on?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded: on }}
      hitSlop={4}
      style={({ pressed }) => [styles.tool, (pressed || on) && styles.toolOn]}
    >
      {icon === 'gif' ? (
        <Text style={styles.gif}>GIF</Text>
      ) : (
        <Ionicons name={icon} size={21} color="#fff" />
      )}
    </Pressable>
  );
}

export function LiveComposer({
  room,
  people,
  replyTo,
  onReplyDone,
}: {
  room: LiveRoom;
  /** Who can be named with @. */
  people: NetworkPerson[];
  replyTo: LiveComment | null;
  onReplyDone: () => void;
}) {
  const { engine } = useWorkspace();
  const live = room.live!;
  const gifs = useGifConfig();
  const [text, setText] = useState('');
  const [ideas, setIdeas] = useState(false);
  const [picture, setPicture] = useState<LivePicked | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<'react' | 'reactAll' | 'emoji' | 'sticker' | 'gif' | null>(null);
  const off = !live.isHost && !live.allow.comments;
  const muted = !live.isHost && !!live.mutedUntil;
  const write = !off && !muted;
  const media = write && (live.isHost || live.allow.media);
  const mayReact = live.allow.reactions && !live.isHost;
  const post = async (words: string, what: LiveCommentMedia | null) => {
    setError(null);
    await room.say(words, replyTo, what);
    onReplyDone();
  };
  const tell = (e: unknown) =>
    setError(e instanceof Error && !('kind' in e) ? e.message : netErrorText(e));
  const send = async () => {
    const t = text.trim();
    if ((!t && !picture) || busy) return;
    setBusy(true);
    try {
      let what: LiveCommentMedia | null = null;
      if (picture) {
        const { pictureId } = await engine.liveAddPicture(live.liveId, picture.uri);
        what = { kind: 'picture', pictureId, width: picture.width, height: picture.height };
      }
      await post(t, what);
      setText('');
      setPicture(null);
    } catch (e) {
      tell(e);
    } finally {
      setBusy(false);
    }
  };
  /** The @name being written at the end of the text. */
  const naming = /(?:^|\s)@([\p{L}\p{N}._-]*)$/u.exec(text)?.[1]?.toLowerCase();
  const named =
    naming === undefined
      ? []
      : people
          .filter((p) => `${p.handle} ${p.displayName}`.toLowerCase().includes(naming))
          .slice(0, 4);
  return (
    <View style={{ gap: 7 }}>
      {replyTo ? (
        <Pressable
          onPress={onReplyDone}
          accessibilityRole="button"
          accessibilityLabel="Don’t reply"
          style={styles.reply}
        >
          <Ionicons name="arrow-undo" size={13} color="#fff" />
          <Text variant="meta" numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>
            {replyTo.author.displayName}: {liveCommentText(replyTo)}
          </Text>
          <Ionicons name="close" size={15} color="#fff" />
        </Pressable>
      ) : null}
      {picture ? (
        <View style={{ alignSelf: 'flex-start' }} testID="live-picture-draft">
          <Image
            source={{ uri: picture.uri }}
            style={styles.draft}
            accessibilityLabel="Your picture"
          />
          <Pressable
            onPress={() => setPicture(null)}
            accessibilityRole="button"
            accessibilityLabel="Remove the picture"
            hitSlop={10}
            style={styles.drop}
          >
            <Ionicons name="close" size={16} color="#0a1711" />
          </Pressable>
        </View>
      ) : null}
      {error ? (
        <Text variant="label" style={styles.error} accessibilityLiveRegion="assertive">
          {error}
        </Text>
      ) : null}
      {named.length ? (
        <View style={styles.names} testID="live-mentions">
          {named.map((p) => (
            <Pressable
              key={p.userId}
              onPress={() => setText(text.replace(/@[\p{L}\p{N}._-]*$/u, `@${p.handle} `))}
              accessibilityRole="button"
              accessibilityLabel={`Name ${p.displayName}`}
              style={styles.name}
            >
              <Avatar name={p.displayName} uri={p.avatarUrl} size={24} />
              <Text variant="label" numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>
                {p.displayName}
              </Text>
              <Text variant="meta" numberOfLines={1} style={{ color: '#d4ded8', flexShrink: 1 }}>
                @{p.handle}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {open === 'react' ? (
        <View style={styles.tray} testID="live-reaction-tray">
          <ScrollView style={{ maxHeight: 210 }} keyboardShouldPersistTaps="handled">
            {LIVE_REACTION_SETS.map((set) => (
              <View key={set.id}>
                <Text variant="meta" style={{ color: '#d4ded8', paddingLeft: 6 }}>
                  {set.label}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                  {LIVE_REACTIONS.filter((r) => r.set === set.id).map((r) => (
                    <Pressable
                      key={r.id}
                      onPress={() => room.react(r.id)}
                      accessibilityRole="button"
                      accessibilityLabel={r.label}
                      style={({ pressed }) => [
                        styles.reaction,
                        pressed && { transform: [{ scale: 1.2 }] },
                      ]}
                    >
                      <ReactionArt kind={r.id} size={32} />
                    </Pressable>
                  ))}
                </View>
              </View>
            ))}
          </ScrollView>
          <Pressable
            onPress={() => setOpen('reactAll')}
            accessibilityRole="button"
            style={styles.all}
          >
            <Text variant="label" style={{ color: '#fff' }}>
              All emoji
            </Text>
          </Pressable>
        </View>
      ) : null}
      {ideas && write ? (
        <ReadyStrip
          dark
          place="group"
          onPick={(line, lines) =>
            setText((now) => withReadyLine(now, line, lines).slice(0, LIVE_COMMENT_MAX))
          }
          onSend={(line) => post(line, null).then(() => setIdeas(false), tell)}
          onClose={() => setIdeas(false)}
        />
      ) : null}
      <View style={styles.tools}>
        {write ? (
          <Tool
            icon="bulb-outline"
            label="Ready-made messages"
            on={ideas}
            onPress={() => setIdeas((o) => !o)}
          />
        ) : null}
        {media ? (
          <>
            <Tool icon="happy-outline" label="Emoji" onPress={() => setOpen('emoji')} />
            <Tool icon="pricetag-outline" label="Stickers" onPress={() => setOpen('sticker')} />
            {gifs?.enabled ? <Tool icon="gif" label="GIFs" onPress={() => setOpen('gif')} /> : null}
            <Tool
              icon="image-outline"
              label="Picture"
              onPress={() =>
                void pickLivePicture(LIVE_PICTURE_MAX_BYTES).then((p) => p && setPicture(p), tell)
              }
            />
          </>
        ) : write ? (
          <Tool icon="happy-outline" label="Emoji" onPress={() => setOpen('emoji')} />
        ) : null}
        <View style={{ flex: 1 }} />
        {mayReact ? (
          <View style={styles.quick}>
            {LIVE_QUICK_REACTIONS.slice(0, 4).map((k) => (
              <Pressable
                key={k}
                onPress={() => room.react(k)}
                accessibilityRole="button"
                accessibilityLabel={liveReactionLabel(k)}
                testID={`live-react-${k}`}
                style={({ pressed }) => [styles.tap, pressed && { transform: [{ scale: 1.25 }] }]}
              >
                <ReactionArt kind={k} size={26} />
              </Pressable>
            ))}
            <Tool
              icon={open === 'react' ? 'close' : 'add'}
              label={open === 'react' ? 'Fewer reactions' : 'More reactions'}
              on={open === 'react'}
              onPress={() => setOpen(open === 'react' ? null : 'react')}
            />
          </View>
        ) : null}
      </View>
      <View style={styles.inputWrap}>
        <TextInput
          value={text}
          onChangeText={setText}
          editable={write}
          maxLength={LIVE_COMMENT_MAX}
          placeholder={
            off
              ? 'Comments are off'
              : muted
                ? 'The host stopped your comments'
                : live.slowModeSeconds && !live.isHost
                  ? `One comment every ${live.slowModeSeconds} s`
                  : live.isHost
                    ? 'Talk to your viewers'
                    : 'Say something nice'
          }
          placeholderTextColor="#bfcdc5"
          accessibilityLabel="Write a comment"
          returnKeyType="send"
          onSubmitEditing={() => void send()}
          submitBehavior="submit"
          style={styles.input}
          testID="live-comment-input"
        />
        <Pressable
          onPress={() => void send()}
          disabled={busy || (!text.trim() && !picture)}
          accessibilityRole="button"
          accessibilityLabel="Send comment"
          hitSlop={6}
          style={[styles.send, (text.trim() || picture) && !busy ? styles.sendOn : null]}
        >
          <Ionicons name="send" size={17} color="#fff" />
        </Pressable>
      </View>
      {open === 'emoji' ? (
        <EmojiSheet
          title="Emoji"
          onPick={(e) => setText((t) => (t + e).slice(0, LIVE_COMMENT_MAX))}
          onClose={() => setOpen(null)}
        />
      ) : open === 'reactAll' ? (
        <EmojiSheet
          title="React with any emoji"
          onPick={room.react}
          onClose={() => setOpen(null)}
        />
      ) : open === 'sticker' ? (
        <StickerSheet
          onPick={(spec) => {
            setOpen(null);
            void post('', { kind: 'sticker', spec }).catch(tell);
          }}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {gifs?.enabled ? (
        <GifSheet
          visible={open === 'gif'}
          config={gifs}
          onClose={() => setOpen(null)}
          onSend={(item, caption) =>
            void post(caption.slice(0, LIVE_COMMENT_MAX), {
              kind: 'gif',
              gif: gifMessageFor(item) as Extract<LiveCommentMedia, { kind: 'gif' }>['gif'],
            }).catch(tell)
          }
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  comment: { flexDirection: 'row', gap: 8, paddingVertical: 4, paddingRight: 24 },
  bubble: {
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexShrink: 1,
  },
  aboutMe: { borderWidth: 1, borderColor: '#F9A825', backgroundColor: 'rgba(58,42,8,0.85)' },
  reacts: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 4 },
  react: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 11,
    paddingHorizontal: 7,
    paddingVertical: 3,
    backgroundColor: 'rgba(40,48,68,0.92)',
  },
  myReact: { backgroundColor: '#8A1236' },
  reactText: { color: '#fff', fontWeight: weights.semibold, fontSize: 12, lineHeight: 15 },
  picture: { width: 180, borderRadius: 12, overflow: 'hidden', backgroundColor: '#152921' },
  large: { flex: 1, padding: space.md, backgroundColor: 'rgba(0,0,0,0.92)' },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.lg,
    paddingBottom: 20,
    gap: space.md,
  },
  emoji: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  reply: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    gap: 6,
    minHeight: 32,
    borderRadius: 16,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(20,24,34,0.9)',
  },
  draft: { width: 110, height: 78, borderRadius: radius.md },
  drop: {
    position: 'absolute',
    top: -8,
    right: -8,
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  error: {
    color: '#fff',
    backgroundColor: 'rgba(160,20,50,0.92)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    overflow: 'hidden',
  },
  names: { borderRadius: 14, overflow: 'hidden', backgroundColor: 'rgba(20,26,42,0.97)' },
  name: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  tray: { borderRadius: 20, padding: 8, backgroundColor: 'rgba(20,26,42,0.97)' },
  reaction: { width: 50, height: 46, alignItems: 'center', justifyContent: 'center' },
  all: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: alpha('#ffffff', 0.14),
  },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  tool: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolOn: { backgroundColor: 'rgba(255,255,255,0.2)' },
  gif: {
    color: '#fff',
    fontWeight: weights.bold,
    fontSize: 11,
    lineHeight: 14,
    borderWidth: 1.5,
    borderColor: '#fff',
    borderRadius: 4,
    paddingHorizontal: 3,
  },
  quick: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    paddingLeft: 4,
    backgroundColor: 'rgba(20,24,34,0.72)',
  },
  tap: { width: 36, height: 40, alignItems: 'center', justifyContent: 'center' },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.45)',
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingLeft: 14,
    paddingRight: 4,
  },
  input: { flex: 1, color: '#fff', fontWeight: weights.regular, fontSize: 15, paddingVertical: 8 },
  send: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  sendOn: { backgroundColor: '#D81B4A' },
});
