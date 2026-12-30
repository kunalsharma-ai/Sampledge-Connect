import { Ionicons } from '@expo/vector-icons';
import {
  SOCIAL_PLATFORM_BY_ID,
  type HubBrand,
  type HubBrandLink,
  type HubHome,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useHubRead } from '../../state/useCommunityHub';
import { weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { Button } from '../Button';
import { PlatformMark } from '../SocialMark';
import { Text } from '../Text';
import { Cover, FollowButton, HubCard, PillButton, count, openChannel } from './HubBits';
import { HubFeed } from './HubFeed';
import { HubPostCard } from './HubPostCard';
import { LogoLoader } from '../AnimatedLogo';
import { openAddress } from '../../lib/openAddress';

/**
 * The company's own page (docs/company-social.md): who it is, where to follow it here and on
 * social media, its important announcements and its latest posts.
 */
export function HubBrandPage({ home }: { home: HubHome }) {
  const c = useTheme().theme.colors;
  const { data: b, missing, reload } = useHubRead<HubBrand>('/brand');
  if (!b)
    return missing ? (
      <EmptyState
        icon="cloud-offline"
        title="Couldn’t open the company page"
        body="Check your connection and try again."
      >
        <Button title="Try again" onPress={() => void reload()} />
      </EmptyState>
    ) : (
      <LogoLoader color={c.accent} style={{ marginTop: space.xxl }} />
    );
  const channel = home.channels.find((x) => x.channelId === b.channel?.channelId);
  const top = (
    <View style={{ gap: space.md, padding: space.lg }}>
      <HubCard style={{ padding: 0, overflow: 'hidden' }}>
        <Cover channel={b} height={120} />
        <View style={{ padding: space.lg, paddingTop: 0, gap: 6 }}>
          <View style={styles.head}>
            <View style={[styles.logo, { borderColor: c.surface }]}>
              {b.logoUrl ? (
                <Image
                  source={{ uri: b.logoUrl }}
                  style={{ width: 54, height: 54 }}
                  resizeMode="contain"
                  accessibilityIgnoresInvertColors
                />
              ) : (
                <Ionicons name="business" size={32} color="#312E81" />
              )}
            </View>
            <View style={{ flexDirection: 'row', gap: space.sm, paddingTop: space.md }}>
              {b.can.edit ? (
                <PillButton
                  icon="create-outline"
                  title="Edit"
                  onPress={() => router.push('/channels/brand-edit')}
                />
              ) : null}
              {channel ? <FollowButton channel={channel} /> : null}
            </View>
          </View>
          <Text variant="title" accessibilityRole="header">
            {b.name}
          </Text>
          {b.tagline ? <Text>{b.tagline}</Text> : null}
          {b.channel ? (
            <Text
              variant="label"
              tone="muted"
              accessibilityRole="link"
              onPress={() => openChannel(b.channel!.channelId)}
            >
              {count(channel?.followers ?? b.channel.followers, 'follower')} in SampConnect ·{' '}
              {b.channel.name}
            </Text>
          ) : null}
          {b.website ? (
            <Text
              variant="label"
              tone="accent"
              accessibilityRole="link"
              onPress={() => void openAddress(b.website)}
            >
              {b.website.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '')}
            </Text>
          ) : null}
          {b.about ? <Text style={{ marginTop: 6 }}>{b.about}</Text> : null}
        </View>
      </HubCard>
      {b.links.length ? (
        <>
          <Text variant="heading">Follow us</Text>
          <SocialLinkCards links={b.links} />
        </>
      ) : null}
      {b.can.links && !b.can.edit ? (
        <View style={{ alignSelf: 'flex-start' }}>
          <PillButton
            icon="link-outline"
            title="Edit social media links"
            onPress={() => router.push('/channels/brand-edit')}
          />
        </View>
      ) : null}
      {b.featured.length ? (
        <>
          <Text variant="heading">Important now</Text>
          {b.featured.map((p) => (
            <HubPostCard key={p.postId} post={p} readOnly onChange={() => void reload()} />
          ))}
        </>
      ) : null}
      {b.channel ? <Text variant="heading">Latest from {b.channel.name}</Text> : null}
    </View>
  );
  if (!b.channel)
    return (
      <View style={{ flex: 1 }}>
        {top}
        {b.can.edit ? (
          <EmptyState
            icon="megaphone"
            title="Choose a channel for company news"
            body="People follow it from this page, and what you publish on social media can show there."
          >
            <Button title="Edit page" onPress={() => router.push('/channels/brand-edit')} />
          </EmptyState>
        ) : null}
      </View>
    );
  return (
    <HubFeed
      query={{ view: 'latest', channelId: b.channel.channelId }}
      header={top}
      empty={{
        icon: 'newspaper',
        title: 'Nothing yet',
        body: 'Company news shows here once it is posted.',
      }}
    />
  );
}

/** The company's accounts, each in its platform's colour; a tick when it is really connected. */
function SocialLinkCards({ links }: { links: HubBrandLink[] }) {
  const c = useTheme().theme.colors;
  return (
    <View style={styles.links}>
      {links.map((l) => {
        const p = SOCIAL_PLATFORM_BY_ID[l.platform];
        return (
          <Pressable
            key={l.platform + (l.handle ?? l.name)}
            disabled={!l.url}
            onPress={() => void openAddress(l.url!)}
            accessibilityRole={l.url ? 'link' : undefined}
            accessibilityLabel={`${l.name} on ${p.name}${l.connected ? ', confirmed' : ''}`}
            style={[styles.link, { backgroundColor: c.surface, borderColor: c.border }]}
          >
            <View style={[styles.edge, { backgroundColor: p.color }]} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <PlatformMark id={l.platform} size={38} />
              {l.url ? <Ionicons name="open-outline" size={16} color={c.textMuted} /> : null}
            </View>
            <View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Text variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {l.name}
                </Text>
                {l.connected ? (
                  <Ionicons name="checkmark-circle" size={15} color={c.accent} />
                ) : null}
              </View>
              <Text variant="meta" tone="muted" numberOfLines={1}>
                {p.name}
                {l.followers !== null ? ` · ${count(l.followers, 'follower')}` : ''}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Top of the hub: the company's cover, its line and its social media. */
export function HubHero({ home, onPage }: { home: HubHome; onPage: () => void }) {
  const page = home.menu.some((m) => m.id === 'brand');
  const { data: b } = useHubRead<HubBrand>(page ? '/brand' : null);
  const links = b?.links.filter((l) => l.url).slice(0, 6) ?? [];
  const look = b ?? { cover: 'indigo' as const, coverUrl: null };
  return (
    <View style={styles.hero}>
      <View style={StyleSheet.absoluteFill}>
        <Cover channel={look} height={400} />
      </View>
      <LinearGradient
        colors={['rgba(0,0,0,0.6)', 'rgba(0,0,0,0.3)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={{ padding: space.lg, gap: space.md }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          {b?.logoUrl ? (
            <View style={styles.heroLogo}>
              <Image
                source={{ uri: b.logoUrl }}
                style={{ width: 42, height: 42 }}
                resizeMode="contain"
                accessibilityIgnoresInvertColors
              />
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            <Text variant="title" style={{ color: '#fff' }} accessibilityRole="header">
              {home.company.name}
            </Text>
            <Text variant="label" style={{ color: 'rgba(255,255,255,0.92)' }}>
              {b?.tagline || 'News, ideas and people from every channel you follow.'}
            </Text>
          </View>
        </View>
        {page ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <Pressable onPress={onPage} accessibilityRole="button" style={styles.page}>
              <Text variant="label" style={{ color: '#1E1B4B', fontWeight: weights.semibold }}>
                Company page
              </Text>
            </Pressable>
            {links.map((l) => (
              <Pressable
                key={l.platform + (l.handle ?? l.name)}
                onPress={() => void openAddress(l.url!)}
                hitSlop={4}
                accessibilityRole="link"
                accessibilityLabel={`${l.name} on ${SOCIAL_PLATFORM_BY_ID[l.platform].name}`}
              >
                <PlatformMark id={l.platform} size={34} />
              </Pressable>
            ))}
          </View>
        ) : null}
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  logo: {
    width: 72,
    height: 72,
    marginTop: -34,
    borderRadius: radius.lg,
    borderWidth: 4,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  link: {
    flexGrow: 1,
    flexBasis: '46%',
    gap: space.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: space.md,
    overflow: 'hidden',
  },
  edge: { position: 'absolute', left: 0, right: 0, top: 0, height: 4 },
  hero: { marginHorizontal: space.lg, borderRadius: radius.lg, overflow: 'hidden' },
  heroLogo: {
    width: 52,
    height: 52,
    borderRadius: radius.md,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  page: {
    minHeight: 38,
    justifyContent: 'center',
    backgroundColor: '#fff',
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
  },
});
