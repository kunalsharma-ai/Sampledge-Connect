import { Ionicons } from '@expo/vector-icons';
import {
  SOCIAL_PLATFORMS,
  SOCIAL_PLATFORM_BY_ID,
  isHandlePlatform,
  socialHandle,
  socialHandleNeedsLink,
  type HubBrand,
  type HubHome,
} from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Button } from '../../components/Button';
import { Field } from '../../components/ChannelBits';
import { CoverFields } from '../../components/community/ChannelForm';
import { Cover, HubCard, PillButton, tryTo } from '../../components/community/HubBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { Choice } from '../../components/voice/VoiceBits';
import { useHubActions, useHubRead } from '../../state/useCommunityHub';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';
import { LogoLoader } from '../../components/AnimatedLogo';

const PLATFORMS = SOCIAL_PLATFORMS.filter((p) => isHandlePlatform(p.id)).map((p) => ({
  id: p.id,
  label: p.name,
}));

/** The company page's words, cover, channel and social media handles (docs/company-social.md). */
function EditBrand() {
  const c = useTheme().theme.colors;
  const { data: brand } = useHubRead<HubBrand>('/brand');
  const { data: home } = useHubRead<HubHome>('');
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{ title: brand && !brand.can.edit ? 'Social media links' : 'Edit company page' }}
      />
      {brand && home ? (
        <Form brand={brand} home={home} />
      ) : (
        <LogoLoader color={c.accent} style={{ marginTop: space.xxl }} />
      )}
    </Screen>
  );
}
export default withSection('channels', EditBrand);

function Form({ brand, home }: { brand: HubBrand; home: HubHome }) {
  const c = useTheme().theme.colors;
  const act = useHubActions();
  // Some people may only change the social media links.
  const only = !brand.can.edit;
  const [look, setLook] = useState<{
    cover: HubBrand['cover'];
    coverUrl: string | null;
    coverImageId?: string | null;
  }>({ cover: brand.cover, coverUrl: brand.coverUrl });
  const [tagline, setTagline] = useState(brand.tagline);
  const [about, setAbout] = useState(brand.about);
  const [website, setWebsite] = useState(brand.website);
  const [channelId, setChannelId] = useState(brand.channel?.channelId ?? '');
  const [handles, setHandles] = useState(brand.handles);
  const [busy, setBusy] = useState(false);
  const patch = (i: number, p: Partial<(typeof handles)[number]>) =>
    setHandles(handles.map((h, n) => (n === i ? { ...h, ...p } : h)));
  const wrong = handles.some((h) => h.handle.trim() && !socialHandle(h.platform, h.handle));
  const save = async () => {
    setBusy(true);
    const site = website.trim();
    const ok = await tryTo(
      act.saveBrand({
        ...(only
          ? {}
          : {
              tagline,
              about,
              website: site && !/^https?:\/\//i.test(site) ? `https://${site}` : site,
              cover: look.cover,
              ...(look.coverImageId !== undefined ? { coverImageId: look.coverImageId } : {}),
              channelId: channelId || null,
            }),
        handles: handles.filter((h) => h.handle.trim()),
      }),
      'Couldn’t save the page',
    );
    setBusy(false);
    if (ok) router.back();
  };
  return (
    <ScrollView
      contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 60 }}
      keyboardShouldPersistTaps="handled"
    >
      {only ? null : (
        <>
          <Text variant="label" tone="muted">
            The name and logo come from Settings, Branding.
          </Text>
          <HubCard style={{ padding: 0, overflow: 'hidden' }}>
            <Cover channel={look} height={90} />
          </HubCard>
          <CoverFields d={look} set={(p) => setLook((cur) => ({ ...cur, ...p }))} />
          <Field label="In one line" value={tagline} maxLength={120} onChangeText={setTagline} />
          <Field label="About" value={about} multiline maxLength={2000} onChangeText={setAbout} />
          <Field
            label="Website"
            value={website}
            maxLength={300}
            autoCapitalize="none"
            keyboardType="url"
            placeholder="https://"
            onChangeText={setWebsite}
          />
          <Choice
            label="Channel for company news"
            value={channelId}
            options={[
              { id: '', label: 'None' },
              ...home.channels
                .filter((x) => x.visibility === 'open' && !x.archived)
                .map((x) => ({ id: x.channelId, label: x.name })),
            ]}
            onChange={setChannelId}
          />
        </>
      )}
      <View style={{ gap: space.sm }}>
        <Text variant="heading">Social media handles</Text>
        <Text variant="label" tone="muted">
          Accounts connected under Social media show by themselves. Add the others here, so people
          can find and follow them.
        </Text>
        {handles.map((h, i) => {
          const name = SOCIAL_PLATFORM_BY_ID[h.platform].name;
          const link = socialHandleNeedsLink(h.platform);
          const bad = !!h.handle.trim() && !socialHandle(h.platform, h.handle);
          return (
            <HubCard key={i} style={{ gap: space.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.md }}>
                <View style={{ flex: 1 }}>
                  <Choice
                    label="Platform"
                    value={h.platform}
                    options={PLATFORMS}
                    onChange={(platform) => patch(i, { platform })}
                  />
                </View>
                <Pressable
                  onPress={() => setHandles(handles.filter((_, n) => n !== i))}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${name}`}
                  style={{ paddingBottom: 12 }}
                >
                  <Ionicons name="trash-outline" size={20} color={c.textMuted} />
                </Pressable>
              </View>
              <Field
                label={link ? 'Address' : 'Handle'}
                value={h.handle}
                autoCapitalize="none"
                placeholder={link ? 'https://' : '@yourcompany'}
                onChangeText={(handle) => patch(i, { handle })}
              />
              {bad ? (
                <Text variant="meta" tone="danger">
                  {link
                    ? `Paste the full https:// address for ${name}.`
                    : 'Write the name without spaces, or paste the full address.'}
                </Text>
              ) : null}
            </HubCard>
          );
        })}
        {handles.length < 30 ? (
          <PillButton
            icon="add"
            title="Add a handle"
            onPress={() =>
              setHandles([
                ...handles,
                {
                  platform:
                    PLATFORMS.find((p) => !handles.some((h) => h.platform === p.id))?.id ??
                    'instagram',
                  handle: '',
                },
              ])
            }
          />
        ) : null}
      </View>
      <Button title="Save" busy={busy} disabled={wrong} onPress={() => void save()} />
    </ScrollView>
  );
}
