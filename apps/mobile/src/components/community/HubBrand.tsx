import { Ionicons } from '@expo/vector-icons';
import { SOCIAL_PLATFORM_BY_ID, type HubBrand, type HubHome } from '@sampledge/contracts';
import { router } from 'expo-router';
import { ActivityIndicator, Image, Linking, Pressable, StyleSheet, View } from 'react-native';
import { useHubRead } from '../../state/useCommunityHub';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { Button } from '../Button';
import { PlatformMark } from '../SocialMark';
import { Text } from '../Text';
import { Cover, FollowButton, HubCard, PillButton, count, openChannel } from './HubBits';
import { HubFeed } from './HubFeed';
import { HubPostCard } from './HubPostCard';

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
      <ActivityIndicator color={c.accent} style={{ marginTop: space.xxl }} />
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
              onPress={() => void Linking.openURL(b.website)}
            >
              {b.website.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '')}
            </Text>
          ) : null}
          {b.about ? <Text style={{ marginTop: 6 }}>{b.about}</Text> : null}
        </View>
      </HubCard>
      {b.links.length ? (
        <HubCard style={{ gap: space.sm }}>
          <Text variant="heading">Follow us</Text>
          {b.links.map((l) => (
            <Pressable
              key={l.platform + (l.handle ?? l.name)}
              disabled={!l.url}
              onPress={() => void Linking.openURL(l.url!)}
              accessibilityRole={l.url ? 'link' : undefined}
              style={styles.link}
            >
              <PlatformMark id={l.platform} size={36} />
              <View style={{ flex: 1 }}>
                <Text variant="label" numberOfLines={1}>
                  {l.name}
                </Text>
                <Text variant="meta" tone="muted" numberOfLines={1}>
                  {SOCIAL_PLATFORM_BY_ID[l.platform].name}
                  {l.followers !== null ? ` · ${count(l.followers, 'follower')}` : ''}
                </Text>
              </View>
              {l.url ? <Ionicons name="open-outline" size={18} color={c.textMuted} /> : null}
            </Pressable>
          ))}
        </HubCard>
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
  link: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 },
});
