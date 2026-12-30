import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Alert, Image, Pressable, Text as RNText, StyleSheet, View } from 'react-native';
import { useT } from '@sampledge/i18n/react';
import {
  REMOVED_LINK_TEXT,
  achievementIdOf,
  splitLinks,
  splitRemoved,
  type RemovedLink,
  worldCategory,
  worldEventIdOf,
  type LinkPreview,
} from '@sampledge/contracts';
import { router, type Href } from 'expo-router';
import { useOpenLink } from '../lib/openLink';
import { useWorkspace } from '../state/AppProvider';
import { useWorldActions, useWorldEvent } from '../state/useWorld';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { CountdownPill, Cover, whenText } from './calendar/EventBits';
import { AchievementLinkCard } from './streaks/Sphere';
import { Text } from './Text';

/** Stands where a dangerous link was taken out (docs/security.md → Links). A tap says why. */
function RemovedSign({ kind, color }: { kind: RemovedLink; color: string }) {
  const t = useT();
  const { label, why } = REMOVED_LINK_TEXT[kind];
  return (
    <RNText
      style={{ color, fontWeight: '700' }}
      accessibilityRole="button"
      onPress={() =>
        Alert.alert(
          t(label),
          `${t(why)} ${t('Nobody can open it. The rest of the message was not changed.')}`,
        )
      }
    >
      {`⛔ ${t(label)}`}
    </RNText>
  );
}

/** Message text with its links underlined and tappable (opened in the browser). */
export function LinkedText({ text, color }: { text: string; color: string }) {
  const openLink = useOpenLink();
  const signs = splitRemoved(text);
  if (signs.some((s) => s.removed))
    return (
      <>
        {signs.map((s, i) =>
          s.removed ? (
            <RemovedSign key={i} kind={s.removed} color={color} />
          ) : (
            <LinkedText key={i} text={s.text} color={color} />
          ),
        )}
      </>
    );
  const parts = splitLinks(text);
  if (parts.length === 1 && !parts[0]!.href) return <>{text}</>;
  return (
    <>
      {parts.map((p, i) =>
        p.href ? (
          <RNText
            key={i}
            style={{ color, textDecorationLine: 'underline' }}
            onPress={() => openLink(p.href!)}
            accessibilityRole="link"
          >
            {p.text}
          </RNText>
        ) : (
          p.text
        ),
      )}
    </>
  );
}

/** The card under a message with a link; one of our own events is drawn as that event. */
export function LinkPreviewCard({ url, own }: { url: string; own: boolean }) {
  const { engine } = useWorkspace();
  const eventId = worldEventIdOf(url, engine.siteUrl('/'));
  const achievement = url.startsWith(engine.siteUrl('/')) ? achievementIdOf(url) : null;
  if (achievement) return <AchievementLinkCard postId={achievement} />;
  return eventId ? <EventLinkCard eventId={eventId} /> : <SiteCard url={url} own={own} />;
}

/**
 * An event shared in a chat: read live for each reader, so a change shows everywhere and someone
 * the event isn't for sees nothing of it (docs/global-calendar.md → Sharing).
 */
function EventLinkCard({ eventId }: { eventId: string }) {
  const c = useTheme().theme.colors;
  const { event: e, error } = useWorldEvent(eventId);
  const actions = useWorldActions();
  const frame = [
    styles.card,
    { width: 270, backgroundColor: c.surface, borderColor: c.border, borderRadius: radius.lg },
  ];
  if (!e)
    return error ? (
      <View style={[frame, { padding: space.md }]}>
        <Text variant="meta" tone="muted">
          This event isn’t shared with you, or it was deleted.
        </Text>
      </View>
    ) : null;
  return (
    <View style={frame} testID="event-link-card">
      <Pressable
        onPress={() =>
          router.push({ pathname: '/my-calendy/event', params: { id: e.eventId } } as Href)
        }
        accessibilityRole="button"
        accessibilityLabel={`Open ${e.title}`}
      >
        <Cover
          cover={e.cover}
          coverUrl={e.coverUrl}
          style={{ height: 124, padding: space.md, justifyContent: 'space-between' }}
        >
          <CountdownPill e={e} />
          <Text variant="bodyStrong" style={{ color: '#fff' }} numberOfLines={2}>
            {worldCategory(e.category).emoji} {e.title}
          </Text>
        </Cover>
        <View style={{ padding: space.md, gap: 2 }}>
          <Text variant="label">{whenText(e)}</Text>
          {e.location || e.city ? (
            <Text variant="meta" tone="muted" numberOfLines={1}>
              {[e.location, e.city].filter(Boolean).join(', ')}
            </Text>
          ) : null}
          <Text variant="meta" tone="muted" numberOfLines={1}>
            By {e.organizer.name}
            {e.counts.going ? ` · ${e.counts.going} going` : ''}
          </Text>
        </View>
      </Pressable>
      {e.status === 'live' ? (
        <View style={{ flexDirection: 'row', gap: 7, padding: space.sm, paddingTop: 0 }}>
          {(
            [
              ['going', e.registration.required ? 'Register' : 'Going'],
              ['interested', 'Interested'],
            ] as const
          ).map(([a, label]) => {
            const on = e.mine.answer === a;
            return (
              <Pressable
                key={a}
                onPress={() =>
                  void actions.mine(e, { answer: on ? null : a }).catch(() => undefined)
                }
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={{
                  flex: 1,
                  alignItems: 'center',
                  paddingVertical: 8,
                  borderRadius: radius.pill,
                  borderWidth: 1,
                  borderColor: on ? c.accent : c.border,
                  backgroundColor: on ? c.accent : 'transparent',
                }}
              >
                <Text variant="label" tone={on ? 'onAccent' : 'default'}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <Text variant="meta" tone="muted" style={{ padding: space.md, paddingTop: 0 }}>
          {e.status === 'cancelled' ? 'Cancelled by the organizer.' : 'No longer available.'}
        </Text>
      )}
    </View>
  );
}

/** Any other link: picture, site, title and description. */
function SiteCard({ url, own }: { url: string; own: boolean }) {
  const openLink = useOpenLink();
  const { engine } = useWorkspace();
  const { theme } = useTheme();
  const c = theme.colors;
  const [p, setP] = useState<LinkPreview | null>(null);
  const [imgOk, setImgOk] = useState(true);
  useEffect(() => {
    let alive = true;
    engine
      .linkPreview(url)
      .then((v) => alive && setP(v))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [engine, url]);
  if (!p) return null;
  return (
    <Pressable
      onPress={() => openLink(p.url)}
      accessibilityRole="link"
      accessibilityLabel={`${p.title ?? p.domain}, open link`}
      testID="link-preview"
      style={[
        styles.card,
        {
          backgroundColor: own ? alpha('#000000', 0.12) : c.surfaceSunken,
          borderColor: own ? alpha('#ffffff', 0.2) : c.border,
        },
      ]}
    >
      {p.imageUrl && imgOk ? (
        <Image
          source={{ uri: p.imageUrl }}
          style={styles.image}
          resizeMode="cover"
          onError={() => setImgOk(false)}
        />
      ) : null}
      {p.title || p.description ? (
        <View style={[styles.body, { borderLeftColor: own ? '#ffffff' : c.accent }]}>
          <Text variant="meta" tone="subtle" numberOfLines={1}>
            {(p.siteName ?? p.domain).toUpperCase()}
          </Text>
          {p.title ? (
            <Text variant="label" numberOfLines={2}>
              {p.title}
            </Text>
          ) : null}
          {p.description ? (
            <Text variant="meta" tone="muted" numberOfLines={2}>
              {p.description}
            </Text>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text variant="meta" tone="accent">
              {p.domain}
            </Text>
            <Ionicons name="open-outline" size={11} color={c.accent} />
          </View>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: space.xs,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    maxWidth: 300,
  },
  image: { width: '100%', aspectRatio: 1.91 },
  body: { borderLeftWidth: 3, paddingHorizontal: space.sm, paddingVertical: 6, gap: 2 },
});
