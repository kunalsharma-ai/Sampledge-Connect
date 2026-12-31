import { useT } from '@sampledge/i18n/react';
import { Ionicons } from '@expo/vector-icons';
import { SAFETY_BLOCKED_PREFIX, SECURITY_BLOCKED_PREFIX } from '../sync/outbox';
import {
  messageLinks,
  forwardedOf,
  gameOf,
  loopOf,
  gifOf,
  businessMessageOf,
  greetingOf,
  avatarStickerOf,
  stickerOf,
  creativeOf,
  temporaryOf,
  sentSticker,
  isStyled,
  parseBlocks,
  stickerAnimation,
  translationLanguageName,
  translationSuggestion,
  type TranslationPrefs,
  parseFormatting,
  hasBlockFormatting,
  type FormatSpan,
  splitCodeBlocks,
  asksForSecret,
  misleadingText,
  type Appearance,
  avatarReactionOf,
  reactionLabel,
} from '@sampledge/contracts';
import { ReactionFace } from './AvatarReaction';
import { BusinessButtons } from './BusinessChat';
import { GreetingCard } from './GreetingCard';
import { AvatarArt, useAvatarMotion } from '../lib/avatar';
import { HtmlCardBubble } from './creative/HtmlBubble';
import { StudioCardBubble } from './creative/CardStill';
import { EmojiArtBubble } from './creative/EmojiArt';
import { StudioStickerBubble } from './creative/StudioSticker';
import { StickerArt } from './StickerArt';
import { memo } from 'react';
import { router } from 'expo-router';
import {
  Pressable,
  Text as RNText,
  StyleSheet,
  View,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import type { LocalMessage } from '../db/store';
import type { TranslationView } from '../state/useTranslation';
import { segmentMentions, type MentionCandidate } from '../lib/mentions';
import {
  callMeta,
  meetingMeta,
  minutesMeta,
  recordingMeta,
  systemText,
} from '../lib/systemMessages';
import { workMeta } from '../lib/work';
import { alpha, weights, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { useChatHalo } from './ChatBackdrop';
import { AttachmentList } from './Attachments';
import { PollCard } from './PollCard';
import { GameCard } from './games/GameCard';
import { LoopCard } from './loop/LoopCard';
import { STATUS_LABEL, StatusIcon } from './StatusIcon';
import { Text } from './Text';
import { TemporaryBubble } from './TemporaryMessage';
import { PersonAvatar } from './Avatar';
import { LinkPreviewCard, LinkedText } from './LinkPreview';
import { WorkCard } from './WorkRows';
import { CODE_INPUT_FONT, CodeBlockView } from './CodeSnippet';
import { GifBubble } from './Gifs';
import { openAddress } from '../lib/openAddress';

export interface ReplyPreview {
  /** Server id of the quoted message. */
  messageId: string;
  senderName: string;
  /** Null when the quoted message is not on this device (evicted or never synced). */
  text: string | null;
  deleted: boolean;
}

interface Props {
  message: LocalMessage;
  own: boolean;
  senderName: string;
  selfId: string;
  /** First message in a run from the same sender shows the name. */
  showSender: boolean;
  animate: boolean;
  /** People mentioned in this message, with display names. */
  mentioned: MentionCandidate[];
  reply: ReplyPreview | null;
  highlighted: boolean;
  onOpenActions: (message: LocalMessage) => void;
  onPressReply: (messageId: string) => void;
  onToggleReaction: (message: LocalMessage, emoji: string) => void;
  /** Names for the accessibility label of reaction chips. */
  nameOf: (userId: string) => string;
  /** Tapping the sender's photo or name opens their profile card. */
  onPressSender?: (userId: string) => void;
  /** Your app language, for "Hindi · Translate · Never translate Hindi" (docs/translation.md). */
  myLanguage?: string;
  /** This message's translation, when you asked for one (a view for you only). */
  translation?: TranslationView;
  translationPrefs?: TranslationPrefs;
  translationTarget?: string;
  /** An admin set up translation. */
  canTranslate?: boolean;
  onTranslate?: (message: LocalMessage) => void;
  onToggleTranslation?: (message: LocalMessage) => void;
  onHideTranslation?: (message: LocalMessage) => void;
  onNeverTranslate?: (language: string) => void;
}

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function MessageBubbleImpl({
  message: m,
  own,
  senderName,
  selfId,
  showSender,
  animate,
  mentioned,
  reply,
  highlighted,
  onOpenActions,
  onPressReply,
  onToggleReaction,
  nameOf,
  onPressSender,
  myLanguage,
  translation,
  translationPrefs,
  translationTarget,
  canTranslate,
  onTranslate,
  onToggleTranslation,
  onHideTranslation,
  onNeverTranslate,
}: Props) {
  const { theme, motion, prefs } = useTheme();
  const t = useT();
  const halo = useChatHalo();
  const c = theme.colors;
  const unsent = m.status === 'queued' || m.status === 'sending' || m.status === 'failed';
  const deleted = !!m.deletedAt;
  const bubbleColor = own ? c.bubbleOwn : c.bubbleOther;
  // A Loop component is its own card: the time under it sits on the chat, not on a bubble.
  const onCard = !deleted && !!m.metadata?.loop;
  const textColor = own && !onCard ? c.bubbleOwnText : (c.bubbleOtherText ?? c.text);
  const shape = bubbleShape(prefs.bubbleStyle, prefs.corners, own);
  const mentionsMe = !own && m.mentions.includes(selfId);
  const confirmedError = !unsent && m.error;
  const avatarMotion = useAvatarMotion();

  if (m.messageType === 'system')
    return <SystemEvent message={m} animate={animate} own={own} senderName={senderName} />;
  // ``` snippets are drawn as code blocks; the text around them as usual.
  // While its translation shows, the bubble holds the translation; the message is unchanged.
  const translated =
    translation?.state === 'done' &&
    translation.showing === 'translation' &&
    translation.result.text
      ? translation.result.text
      : null;
  const shown = translated ?? m.text;
  const parts = deleted ? [] : splitCodeBlocks(shown);
  const hasCode = parts.some((p) => p.kind === 'code');
  const segments = deleted || hasCode ? [] : segmentMentions(shown, mentioned);
  const suggested =
    !own && !deleted && myLanguage && translationPrefs && canTranslate && !temporaryOf(m)
      ? translationSuggestion(m.text, translationPrefs, myLanguage)
      : null;
  const fwd = forwardedOf(m);
  const greeting = deleted ? null : greetingOf(m);
  const sticker = deleted ? null : avatarStickerOf(m);
  const stickerInfo = sticker ? sentSticker(sticker) : null;
  const libSticker = deleted ? null : stickerOf(m);
  const creative = deleted ? null : creativeOf(m);
  const game = deleted ? null : gameOf(m);
  const loop = deleted ? null : loopOf(m);
  // A GIF is its own picture; its copied file (workspace/uploaded GIFs) isn't listed again.
  const gif = deleted ? null : gifOf(m);

  const renderInline = (segs: ReturnType<typeof segmentMentions>) =>
    segs.map((s, i) =>
      s.userId ? (
        <RNText
          key={i}
          style={{
            fontWeight: weights.semibold,
            color: own ? textColor : c.accent,
            backgroundColor: s.userId === selfId ? alpha(c.accentSecondary, 0.25) : undefined,
            textDecorationLine: own ? 'underline' : 'none',
          }}
        >
          {s.text}
        </RNText>
      ) : (
        // Rich text, the same as on the web (packages/contracts formatting.ts).
        parseFormatting(s.text).map((f, j) =>
          isStyled(f) ? (
            <RNText
              key={`${i}-${j}`}
              style={spanStyle(f)}
              onPress={
                f.href
                  ? () =>
                      void openAddress(f.href!, {
                        says: misleadingText(f.text, f.href!),
                        messageId: m.messageId ?? undefined,
                      })
                  : undefined
              }
              accessibilityRole={f.href ? 'link' : undefined}
            >
              {f.code || f.href ? (
                f.text
              ) : (
                <LinkedText text={f.text} color={own ? textColor : c.accent} />
              )}
            </RNText>
          ) : (
            <LinkedText key={`${i}-${j}`} text={f.text} color={own ? textColor : c.accent} />
          ),
        )
      ),
    );
  const spanStyle = (f: FormatSpan): TextStyle => {
    const lines = [f.underline || f.href ? 'underline' : null, f.strike ? 'line-through' : null]
      .filter(Boolean)
      .join(' ') as TextStyle['textDecorationLine'];
    return {
      ...(f.bold ? { fontWeight: weights.semibold } : null),
      ...(f.italic ? { fontStyle: 'italic' as const } : null),
      ...(lines ? { textDecorationLine: lines } : null),
      ...(f.href ? { color: own ? textColor : c.accent } : null),
      ...(f.highlight ? { backgroundColor: alpha(c.warning, 0.35) } : null),
      ...(f.code
        ? {
            fontFamily: CODE_INPUT_FONT,
            fontSize: 14,
            backgroundColor: own ? 'rgba(0,0,0,0.15)' : alpha(c.textMuted, 0.15),
          }
        : null),
    };
  };
  /** Lists and quotes (docs/messaging.md → Formatting); plain text keeps one Text. */
  const renderText = (text: string) => {
    if (!hasBlockFormatting(text))
      return (
        <Text variant="body" style={{ color: textColor }}>
          {renderInline(segmentMentions(text, mentioned))}
        </Text>
      );
    return (
      <View style={{ alignSelf: 'stretch', gap: 2 }}>
        {parseBlocks(text).map((b, i) =>
          b.kind === 'text' ? (
            <Text key={i} variant="body" style={{ color: textColor }}>
              {renderInline(segmentMentions(b.text, mentioned))}
            </Text>
          ) : b.kind === 'quote' ? (
            <View
              key={i}
              style={{
                borderLeftWidth: 3,
                borderLeftColor: own ? 'rgba(255,255,255,0.5)' : c.accentSecondary,
                paddingLeft: 8,
              }}
            >
              <Text variant="body" style={{ color: textColor, opacity: 0.9 }}>
                {renderInline(segmentMentions(b.text, mentioned))}
              </Text>
            </View>
          ) : (
            <View key={i} style={{ gap: 2 }}>
              {b.items.map((item, j) => (
                <View key={j} style={{ flexDirection: 'row', gap: 6 }}>
                  <Text variant="body" style={{ color: textColor, minWidth: 14 }}>
                    {b.kind === 'bullets' ? '•' : `${b.start + j}.`}
                  </Text>
                  <Text variant="body" style={{ color: textColor, flexShrink: 1 }}>
                    {renderInline(segmentMentions(item, mentioned))}
                  </Text>
                </View>
              ))}
            </View>
          ),
        )}
      </View>
    );
  };

  return (
    <Animated.View
      entering={animate && motion.base ? FadeInDown.duration(motion.base) : undefined}
      style={[
        styles.row,
        own ? styles.rowOwn : styles.rowOther,
        highlighted && { backgroundColor: alpha(c.accent, 0.12) },
      ]}
    >
      {showSender && !own ? (
        <Pressable
          onPress={m.senderId && onPressSender ? () => onPressSender(m.senderId!) : undefined}
          disabled={!m.senderId || !onPressSender}
          accessibilityRole="button"
          accessibilityLabel={`${senderName}, open profile`}
          testID="message-sender"
          style={[styles.senderRow, styles.sender]}
        >
          <PersonAvatar userId={m.senderId} name={senderName} size={20} presence={false} />
          <Text variant="label" tone="muted" style={halo}>
            {senderName}
          </Text>
        </Pressable>
      ) : null}
      {temporaryOf(m) ? (
        <TemporaryBubble
          message={m}
          own={own}
          selfId={selfId}
          nameOf={nameOf}
          onLongPress={() => onOpenActions(m)}
        />
      ) : (
        <Pressable
          onLongPress={() => onOpenActions(m)}
          onPress={m.status === 'failed' ? () => onOpenActions(m) : undefined}
          delayLongPress={300}
          accessibilityHint="Double tap and hold for reply, edit and other actions"
          accessibilityLabel={`${own ? 'You' : senderName}: ${deleted ? 'message deleted' : [m.text, ...m.attachments.map((a) => `attachment ${a.fileName}`)].filter(Boolean).join(', ')}. ${own ? STATUS_LABEL[m.status] : ''}${m.pendingOp ? ', change not saved yet' : ''}`}
          style={[
            styles.bubble,
            own ? styles.bubbleOwn : styles.bubbleOther,
            shape,
            {
              backgroundColor: bubbleColor,
              borderColor: mentionsMe ? c.accentSecondary : c.border,
              opacity: m.status === 'queued' || m.status === 'sending' ? 0.86 : 1,
            },
            mentionsMe && { borderWidth: 1 },
            m.status === 'failed' && { borderColor: c.danger, borderWidth: 1 },
            !!translated && { borderColor: alpha(c.accent, 0.45), borderWidth: 1 },
            // A greeting card is its own bubble.
            (greeting || game || loop) && styles.cardBubble,
            ((sticker && stickerInfo) || libSticker || creative) && styles.stickerBubble,
            gif && !m.text && styles.stickerBubble,
            (game || loop) && { maxWidth: '100%' },
            loop && { width: '100%' },
          ]}
        >
          {reply && !deleted ? (
            <Pressable
              onPress={() => onPressReply(reply.messageId)}
              accessibilityRole="button"
              accessibilityLabel={`Reply to ${reply.senderName}. Show original message`}
              style={[
                styles.quote,
                {
                  borderLeftColor: own ? alpha(textColor, 0.7) : c.accent,
                  backgroundColor: alpha(own ? '#000000' : c.accent, own ? 0.12 : 0.08),
                },
              ]}
            >
              <Text variant="label" style={{ color: own ? textColor : c.accent }} numberOfLines={1}>
                {reply.senderName}
              </Text>
              <Text
                variant="meta"
                numberOfLines={2}
                style={{
                  color: textColor,
                  opacity: 0.8,
                  fontStyle: reply.text ? 'normal' : 'italic',
                }}
              >
                {reply.deleted
                  ? 'This message was deleted'
                  : (reply.text ?? 'Original message is not saved on this device')}
              </Text>
            </Pressable>
          ) : null}
          {fwd && !deleted ? (
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/conversation/[id]',
                  params: { id: fwd.conversationId, focus: fwd.messageId },
                })
              }
              accessibilityRole="button"
              accessibilityLabel={`Forwarded message from ${nameOf(fwd.senderId)}${fwd.from ? ` in ${fwd.from}` : ''}: ${fwd.text}. Double tap to open the original`}
              style={[
                styles.quote,
                {
                  borderLeftColor: own ? alpha(textColor, 0.7) : c.accentSecondary,
                  backgroundColor: alpha(own ? '#000000' : c.accentSecondary, own ? 0.12 : 0.08),
                },
              ]}
            >
              <View style={styles.fwdHead}>
                <Ionicons name="arrow-redo" size={12} color={alpha(textColor, 0.75)} />
                <Text variant="meta" style={{ color: textColor, opacity: 0.75 }} numberOfLines={1}>
                  Forwarded{fwd.from ? ` from ${fwd.from}` : ''}
                </Text>
              </View>
              <Text
                variant="label"
                style={{ color: own ? textColor : c.accentSecondary }}
                numberOfLines={1}
              >
                {nameOf(fwd.senderId)}
              </Text>
              {fwd.text ? (
                <Text variant="body" style={{ color: textColor }} numberOfLines={8}>
                  {fwd.text}
                </Text>
              ) : null}
            </Pressable>
          ) : null}
          {gif ? (
            <GifBubble
              gif={gif}
              file={m.attachments[0]}
              onLongPress={() => onOpenActions(m)}
              messageId={m.status === 'sent' ? m.messageId : null}
            />
          ) : !deleted ? (
            <AttachmentList items={m.attachments} own={own} />
          ) : null}
          {!deleted && businessMessageOf(m)?.title ? (
            <Text variant="bodyStrong" style={{ color: textColor, marginBottom: 4 }}>
              {businessMessageOf(m)!.title}
            </Text>
          ) : null}
          {loop ? (
            <LoopCard message={m} />
          ) : game ? (
            <GameCard
              messageId={m.messageId}
              conversationId={m.conversationId}
              game={game}
              nameOf={nameOf}
            />
          ) : m.poll && !deleted ? (
            <PollCard messageId={m.messageId} poll={m.poll} own={own} nameOf={nameOf} />
          ) : creative?.kind === 'sticker' ? (
            <StudioStickerBubble spec={creative.spec} onLongPress={() => onOpenActions(m)} />
          ) : creative?.kind === 'card' ? (
            <StudioCardBubble
              card={creative.card}
              conversationId={m.conversationId}
              onLongPress={() => onOpenActions(m)}
            />
          ) : creative?.kind === 'html' ? (
            <HtmlCardBubble
              card={creative.card}
              conversationId={m.conversationId}
              onLongPress={() => onOpenActions(m)}
            />
          ) : creative ? (
            <EmojiArtBubble
              art={creative}
              text={m.text}
              own={own}
              onLongPress={() => onOpenActions(m)}
            />
          ) : libSticker ? (
            <View style={{ transform: [{ rotate: '-2deg' }] }}>
              <StickerArt sticker={libSticker} size={128} />
            </View>
          ) : sticker && stickerInfo ? (
            <AvatarArt
              spec={sticker.look}
              sticker={stickerInfo}
              size={150}
              animate={avatarMotion ? stickerAnimation(stickerInfo.id) : 'none'}
              idPrefix={`m${m.clientId}`}
              label={`Avatar sticker: ${stickerInfo.caption}`}
            />
          ) : greeting ? (
            <GreetingCard
              card={greeting}
              text={m.text}
              from={own ? null : senderName}
              width={272}
            />
          ) : hasCode ? (
            <View style={{ alignSelf: 'stretch' }}>
              {parts.map((p, i) =>
                p.kind === 'code' ? (
                  <CodeBlockView key={i} code={p.code} language={p.language} />
                ) : (
                  <View key={i}>{renderText(p.text)}</View>
                ),
              )}
            </View>
          ) : !deleted && m.text && hasBlockFormatting(m.text) ? (
            renderText(m.text)
          ) : deleted || m.text ? (
            <Text
              variant="body"
              style={{
                color: textColor,
                fontStyle: deleted ? 'italic' : 'normal',
                opacity: deleted ? 0.7 : 1,
              }}
            >
              {deleted
                ? `🚫 ${own ? 'You deleted this message' : 'This message was deleted'}`
                : renderInline(segments)}
            </Text>
          ) : null}
          {!deleted ? (
            <BusinessButtons messageId={m.messageId} metadata={m.metadata} color={textColor} />
          ) : null}
          {!own && !deleted && asksForSecret(m.text) ? (
            <Text
              variant="meta"
              testID="secret-reminder"
              style={{
                marginTop: space.xs,
                padding: space.sm,
                borderRadius: radius.md,
                backgroundColor: alpha(c.warning, 0.18),
              }}
            >
              {`⚠️ ${t('Never give your OTP or PIN to anyone. SampConnect and your bank never ask for it in a chat.')}`}
            </Text>
          ) : null}
          {!deleted && !loop && m.messageId && messageLinks(m.text)[0] ? (
            <LinkPreviewCard url={messageLinks(m.text)[0]!} own={own} />
          ) : null}
          {m.messageId && !deleted && (translation || suggested) ? (
            <TranslationLine
              message={m}
              view={translation}
              suggested={suggested}
              target={translationTarget ?? myLanguage ?? 'en'}
              color={textColor}
              accent={own ? textColor : c.accent}
              danger={c.danger}
              onTranslate={onTranslate}
              onToggle={onToggleTranslation}
              onHide={onHideTranslation}
              onNever={onNeverTranslate}
            />
          ) : null}
          <View style={styles.meta}>
            {m.pinned && !deleted ? (
              <Ionicons
                name="pin"
                size={12}
                color={alpha(textColor, 0.75)}
                accessibilityLabel="Pinned"
              />
            ) : null}
            {m.pendingOp ? (
              <Ionicons name="time-outline" size={12} color={alpha(textColor, 0.7)} />
            ) : null}
            {m.actionPending && !deleted ? (
              <Ionicons
                name="cloud-upload-outline"
                size={12}
                color={alpha(textColor, 0.7)}
                accessibilityLabel="Your change is waiting to sync"
              />
            ) : null}
            {m.editedAt && !deleted ? (
              <Text variant="meta" style={{ color: textColor, opacity: 0.7 }}>
                {m.pendingOp === 'edit' ? 'Saving edit' : '✎ Edited'}
              </Text>
            ) : null}
            {typeof m.metadata?.expiresAt === 'string' && !deleted ? (
              <Ionicons
                name="timer-outline"
                size={12}
                color={alpha(textColor, 0.7)}
                accessibilityLabel="Disappearing message"
                testID="expires-mark"
              />
            ) : null}
            <Text variant="meta" style={{ color: textColor, opacity: 0.7 }}>
              {time(m.createdAt)}
            </Text>
            {own ? <StatusIcon status={m.status} onAccent={!onCard} /> : null}
          </View>
        </Pressable>
      )}
      {m.reactions.length && !deleted ? (
        <View style={[styles.chips, own ? styles.chipsOwn : null]}>
          {m.reactions.map((r) => {
            const who = r.userIds.map((u) => (u === selfId ? 'you' : nameOf(u)));
            const more = r.count - who.length;
            const avatarRx = avatarReactionOf(r.emoji);
            // Avatar reactions show the people who did it, each as their own avatar (you first).
            const faces = avatarRx
              ? [...(r.mine ? [selfId] : []), ...r.userIds.filter((u) => u !== selfId)].slice(0, 3)
              : [];
            return (
              <Pressable
                key={r.emoji}
                onPress={() => onToggleReaction(m, r.emoji)}
                // Long-press: who reacted (docs/messaging.md → Reactions).
                onLongPress={() =>
                  m.messageId
                    ? router.push({
                        pathname: '/message-reactions/[id]',
                        params: { id: m.messageId },
                      })
                    : onOpenActions(m)
                }
                accessibilityRole="button"
                accessibilityState={{ selected: r.mine }}
                accessibilityLabel={`${reactionLabel(r.emoji)} ${r.count}: ${who.join(', ')}${more > 0 ? ` and ${more} more` : ''}. ${r.mine ? 'Double tap to remove yours' : 'Double tap to add yours'}. Long press to see who reacted`}
                style={({ pressed }) => [
                  styles.chip,
                  {
                    backgroundColor: r.mine ? alpha(c.accent, 0.2) : c.surfaceRaised,
                    borderColor: r.mine ? c.accent : c.border,
                    opacity: r.pending ? 0.75 : 1,
                    transform: [{ scale: pressed ? 0.94 : 1 }],
                  },
                ]}
              >
                {avatarRx ? (
                  <View style={styles.faces} testID={`avatar-reaction-${avatarRx.id}`}>
                    {faces.map((u, i) => (
                      <View key={u} style={i ? styles.faceOverlap : null}>
                        <ReactionFace reaction={r.emoji} userId={u} size={26} />
                      </View>
                    ))}
                  </View>
                ) : (
                  <RNText style={{ fontSize: 14 }}>{r.emoji}</RNText>
                )}
                <Text variant="meta" style={{ color: r.mine ? c.accent : c.textMuted }}>
                  {r.count}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {own && m.status === 'failed' && m.error?.startsWith(SAFETY_BLOCKED_PREFIX) ? (
        <Text variant="meta" tone="danger" style={styles.failNote} testID="message-blocked">
          {m.error.slice(SAFETY_BLOCKED_PREFIX.length)} Tap to edit or remove it.
        </Text>
      ) : own && m.status === 'failed' && m.error?.startsWith(SECURITY_BLOCKED_PREFIX) ? (
        <Text variant="meta" tone="danger" style={styles.failNote} testID="message-security">
          {m.error.slice(SECURITY_BLOCKED_PREFIX.length)}
        </Text>
      ) : own && m.status === 'failed' ? (
        <Text variant="meta" tone="danger" style={styles.failNote}>
          Not sent. Tap to retry.
        </Text>
      ) : null}
      {confirmedError ? (
        <Text variant="meta" tone="danger" style={styles.failNote}>
          {m.error}
        </Text>
      ) : null}
    </Animated.View>
  );
}

/** The names mentioned and the quoted message are rebuilt on every draw of the chat: compared by
 * what they say, so a chat only draws the bubbles that changed. */
const sameContent = (a: Props, b: Props) => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)] as (keyof Props)[]);
  for (const k of keys) {
    if (Object.is(a[k], b[k])) continue;
    if ((k === 'mentioned' || k === 'reply') && JSON.stringify(a[k]) === JSON.stringify(b[k]))
      continue;
    return false;
  }
  return true;
};

export const MessageBubble = memo(MessageBubbleImpl, sameContent);

/** A server-written event in the timeline (e.g. a call), shown centred rather than as a bubble. */
function SystemEvent({
  message: m,
  animate,
  own,
  senderName,
}: {
  message: LocalMessage;
  animate: boolean;
  own: boolean;
  senderName: string;
}) {
  const { theme, motion } = useTheme();
  const c = theme.colors;
  const work = workMeta(m.metadata);
  const call = callMeta(m.metadata);
  const meeting = meetingMeta(m.metadata);
  const rec = recordingMeta(m.metadata);
  const mins = minutesMeta(m.metadata);
  const missed =
    call?.status === 'missed' ||
    call?.status === 'declined' ||
    meeting?.status === 'cancelled' ||
    !!rec?.failed;
  const icon: keyof typeof Ionicons.glyphMap = rec
    ? 'recording-outline'
    : call
      ? call.media === 'video'
        ? 'videocam'
        : 'call'
      : meeting
        ? 'calendar'
        : m.metadata?.disappearing
          ? 'timer-outline'
          : m.metadata?.sharedTheme
            ? 'color-palette-outline'
            : m.metadata?.group
              ? 'people-outline'
              : 'information-circle-outline';
  const label = systemText(m.text, m.metadata);
  const minutesCallId =
    mins && !mins.deleted ? mins.callId : call?.status === 'ended' ? call.callId : undefined;
  const openMeeting = meeting?.meetingId
    ? () => router.push({ pathname: '/meeting/[id]', params: { id: meeting.meetingId! } })
    : minutesCallId
      ? () => router.push({ pathname: '/minutes/[callId]', params: { callId: minutesCallId } })
      : undefined;
  if (mins)
    return (
      <Animated.View
        entering={animate && motion.base ? FadeInDown.duration(motion.base) : undefined}
        style={styles.systemRow}
      >
        <Pressable
          onPress={openMeeting}
          disabled={!openMeeting}
          accessibilityRole={openMeeting ? 'button' : 'text'}
          accessibilityLabel={
            mins.deleted
              ? 'Minutes of meeting deleted'
              : `Minutes of meeting, ${mins.title ?? ''}. Open minutes`
          }
          style={[styles.minutesCard, { borderColor: c.border, backgroundColor: c.surface }]}
        >
          <Ionicons
            name={mins.deleted ? 'document-outline' : 'document-text'}
            size={22}
            color={mins.deleted ? c.textSubtle : c.accent}
          />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="label" tone={mins.deleted ? 'subtle' : undefined} numberOfLines={1}>
              {mins.deleted ? 'Minutes of meeting deleted' : (mins.title ?? 'Minutes of meeting')}
            </Text>
            <Text variant="meta" tone="muted">
              {mins.deleted
                ? time(m.createdAt)
                : `Minutes · ${mins.decisions ?? 0} decision${mins.decisions === 1 ? '' : 's'} · ${mins.actionItems ?? 0} action${mins.actionItems === 1 ? '' : 's'} · ${time(m.createdAt)}`}
            </Text>
          </View>
          {openMeeting ? <Ionicons name="chevron-forward" size={14} color={c.textSubtle} /> : null}
        </Pressable>
      </Animated.View>
    );
  if (work)
    return (
      <Animated.View
        entering={animate && motion.base ? FadeInDown.duration(motion.base) : undefined}
        style={styles.systemRow}
      >
        <WorkCard work={work} time={time(m.createdAt)} own={own} senderName={senderName} />
      </Animated.View>
    );
  return (
    <Animated.View
      entering={animate && motion.base ? FadeInDown.duration(motion.base) : undefined}
      style={styles.systemRow}
    >
      <Pressable
        onPress={openMeeting}
        disabled={!openMeeting}
        accessibilityRole={openMeeting ? 'button' : 'text'}
        accessibilityLabel={`${label}, ${time(m.createdAt)}${openMeeting ? (meeting ? '. Open meeting' : '. Minutes') : ''}`}
      >
        <View
          style={[
            styles.systemPill,
            {
              backgroundColor: missed ? alpha(c.danger, 0.12) : alpha(c.accent, 0.1),
              borderColor: missed ? alpha(c.danger, 0.3) : c.border,
            },
          ]}
        >
          <Ionicons name={icon} size={14} color={missed ? c.danger : c.accent} />
          <Text variant="meta" style={{ color: missed ? c.danger : c.textMuted }}>
            {label}
          </Text>
          <Text variant="meta" tone="subtle">
            {time(m.createdAt)}
          </Text>
          {openMeeting ? <Ionicons name="chevron-forward" size={12} color={c.textSubtle} /> : null}
        </View>
      </Pressable>
      {m.attachments.length ? (
        <View style={styles.systemFiles}>
          <AttachmentList items={m.attachments} own={false} />
        </View>
      ) : null}
    </Animated.View>
  );
}

/** Bubble corners from Settings → Appearance (message bubbles and corners). */
function bubbleShape(
  style: Appearance['bubbleStyle'],
  corners: Appearance['corners'],
  own: boolean,
): ViewStyle | null {
  const base = corners === 'sharp' ? 10 : corners === 'round' ? 22 : radius.lg;
  const tail = own ? 'borderBottomRightRadius' : 'borderBottomLeftRadius';
  switch (style) {
    case 'rounded':
      return { borderRadius: base + 4, [tail]: base + 4 };
    case 'square':
      return { borderRadius: 4, [tail]: 4 };
    case 'soft':
      return {
        borderRadius: base,
        [tail]: base,
        borderWidth: 0,
        shadowColor: '#000',
        shadowOpacity: 0.12,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
        elevation: 2,
      };
    default:
      return corners && corners !== 'standard' ? { borderRadius: base } : null;
  }
}

const styles = StyleSheet.create({
  langMark: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 5,
    rowGap: 2,
    marginTop: 5,
  },
  senderRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  fwdHead: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  systemFiles: { marginTop: 6, alignItems: 'center' },
  minutesCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    width: '86%',
    maxWidth: 420,
  },
  row: { paddingHorizontal: space.lg, paddingVertical: 1.5 },
  rowOwn: { alignItems: 'flex-end' },
  rowOther: { alignItems: 'flex-start' },
  sender: { marginTop: space.md, marginBottom: 3, marginLeft: space.xs },
  bubble: {
    maxWidth: '82%',
    paddingHorizontal: 14,
    paddingTop: 9,
    paddingBottom: 7,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  bubbleOwn: { borderBottomRightRadius: 6 },
  cardBubble: {
    backgroundColor: 'transparent',
    padding: 0,
    paddingHorizontal: 0,
    paddingVertical: 0,
    borderWidth: 0,
  },
  stickerBubble: {
    backgroundColor: 'transparent',
    padding: 0,
    borderWidth: 0,
    shadowOpacity: 0,
    elevation: 0,
  },
  bubbleOther: { borderBottomLeftRadius: 6 },
  quote: {
    borderLeftWidth: 3,
    borderRadius: radius.sm,
    paddingHorizontal: space.sm,
    paddingVertical: 5,
    marginBottom: 6,
    gap: 1,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 5,
    marginTop: 3,
  },
  failNote: { marginTop: 3, marginRight: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 4, maxWidth: '82%' },
  faces: { flexDirection: 'row', alignItems: 'center' },
  faceOverlap: { marginLeft: -6 },
  chipsOwn: { justifyContent: 'flex-end' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  systemRow: { alignItems: 'center', paddingVertical: space.sm, paddingHorizontal: space.lg },
  systemPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
});

/**
 * Teams-style line inside the bubble (docs/translation.md):
 *   Hindi · Translate · Never translate Hindi
 *   Translating…
 *   Translated from Hindi · Show original · Hide
 *   Couldn't translate… · Retry · Dismiss
 */
function TranslationLine({
  message: m,
  view,
  suggested,
  target,
  color,
  accent,
  danger,
  onTranslate,
  onToggle,
  onHide,
  onNever,
}: {
  message: LocalMessage;
  view: TranslationView | undefined;
  suggested: string | null;
  target: string;
  color: string;
  accent: string;
  danger: string;
  onTranslate?: (m: LocalMessage) => void;
  onToggle?: (m: LocalMessage) => void;
  onHide?: (m: LocalMessage) => void;
  onNever?: (language: string) => void;
}) {
  const muted = alpha(color, 0.75);
  const action = (label: string, run: (() => void) | undefined, testID: string, strong = true) => (
    <Pressable
      key={testID}
      onPress={run}
      disabled={!run}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      testID={testID}
    >
      <Text
        variant="meta"
        style={{
          color: strong ? accent : muted,
          fontWeight: strong ? weights.semibold : undefined,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
  const dot = (k: string) => (
    <Text key={k} variant="meta" style={{ color: muted }}>
      ·
    </Text>
  );
  let items: React.ReactNode[];
  if (!view) {
    const name = translationLanguageName(suggested);
    items = [
      <Text key="l" variant="meta" style={{ color: muted }}>
        {name}
      </Text>,
      dot('d1'),
      action('Translate', onTranslate && (() => onTranslate(m)), 'translate'),
      dot('d2'),
      action(
        `Never translate ${name}`,
        onNever && (() => onNever(suggested!)),
        'never-translate',
        false,
      ),
    ];
  } else if (view.state === 'loading') {
    items = [
      <Text key="l" variant="meta" style={{ color: muted }} testID="translation-loading">
        Translating…
      </Text>,
    ];
  } else if (view.state === 'error') {
    items = [
      <Text
        key="l"
        variant="meta"
        style={{ color: danger, flexShrink: 1 }}
        testID="translation-error"
      >
        {view.message}
      </Text>,
      dot('d1'),
      action('Retry', onTranslate && (() => onTranslate(m)), 'translation-retry'),
      dot('d2'),
      action('Dismiss', onHide && (() => onHide(m)), 'translation-dismiss', false),
    ];
  } else if (view.result.text === null) {
    items = [
      <Text key="l" variant="meta" style={{ color: muted }}>
        Already in {translationLanguageName(target)}
      </Text>,
      dot('d1'),
      action('OK', onHide && (() => onHide(m)), 'translation-ok'),
    ];
  } else {
    const from = view.result.sourceLanguages.map((l) => translationLanguageName(l)).join(' + ');
    items = [
      <Text key="l" variant="meta" style={{ color: muted }} testID="translation-label">
        {view.showing === 'translation' ? 'Translated' : 'Original'}
        {from ? ` from ${from}` : ''}
      </Text>,
      dot('d1'),
      action(
        view.showing === 'translation' ? 'Show original' : 'Show translation',
        onToggle && (() => onToggle(m)),
        'translation-toggle',
      ),
      dot('d2'),
      action('Hide', onHide && (() => onHide(m)), 'translation-hide', false),
    ];
  }
  return (
    <Animated.View
      entering={FadeInDown.duration(160)}
      style={styles.langMark}
      accessibilityLiveRegion="polite"
      testID="translation-bar"
    >
      <Ionicons name="language-outline" size={12} color={muted} />
      {items}
    </Animated.View>
  );
}
