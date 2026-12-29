import {
  ConnectHandleSchema,
  type MyNetworkProfile,
  type UpdateNetworkProfile,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Avatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { Glass } from '../../components/Glass';
import { Field, NotLoaded, QueuedTag } from '../../components/NetworkBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { count, withPendingProfile } from '../../lib/network';
import { useWorkspace } from '../../state/AppProvider';
import { useNet, useNetPending } from '../../state/useNetwork';
import { space } from '../../theme/themes';
import { LogoLoader } from '../../components/AnimatedLogo';

type Draft = { handle: string; displayName: string; headline: string; bio: string; phone: string };

/** Your Connect ID, network profile and privacy. Saved to your account for every device. */
export default function NetworkProfileScreen() {
  const { engine } = useWorkspace();
  const t = useT();
  const { data, loading, reload } = useNet<MyNetworkProfile>('/v1/network/me');
  const pending = useNetPending();
  const me = data ? withPendingProfile(data, pending) : null;
  const queued = pending.some((p) => p.path === '/v1/network/me');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (me && !draft)
      setDraft({
        handle: me.handle,
        displayName: me.displayName,
        headline: me.headline,
        bio: me.bio,
        phone: me.phone ?? '',
      });
  }, [me, draft]);

  if (!me || !draft)
    return (
      <Screen edges={['bottom']}>
        {loading ? (
          <LogoLoader style={{ marginTop: space.xl }} />
        ) : (
          <NotLoaded
            offlineBody={t('Open this once you’re online.')}
            onRetry={() => void reload()}
          />
        )}
      </Screen>
    );

  const patch: UpdateNetworkProfile = {};
  if (draft.handle.trim().replace(/^@/, '').toLowerCase() !== me.handle)
    patch.handle = draft.handle.trim().replace(/^@/, '').toLowerCase();
  if (draft.displayName.trim() !== me.displayName) patch.displayName = draft.displayName.trim();
  if (draft.headline.trim() !== me.headline) patch.headline = draft.headline.trim();
  if (draft.bio.trim() !== me.bio) patch.bio = draft.bio.trim();
  if (draft.phone.trim() !== (me.phone ?? '')) patch.phone = draft.phone.trim() || null;
  const dirty = Object.keys(patch).length > 0;

  const save = () => {
    if (patch.handle) {
      const ok = ConnectHandleSchema.safeParse(patch.handle);
      if (!ok.success)
        return setError('Connect IDs start with a letter; letters, numbers, dots and underscores.');
    }
    if (patch.displayName === '') return setError('Your name can’t be empty.');
    setError(null);
    void engine.netAct({
      method: 'PATCH',
      path: '/v1/network/me',
      body: patch,
      label: 'Saving your network profile',
      scopes: ['profile'],
    });
  };
  return (
    <Screen edges={['bottom']}>
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.hero}>
          <Avatar name={me.displayName} size={84} />
          <Text variant="title">{me.displayName}</Text>
          <Text tone="muted">@{me.handle}</Text>
          <Text variant="meta" tone="subtle">
            {count(me.counts.connections ?? 0, 'connection')} ·{' '}
            {count(me.counts.followers ?? 0, 'follower')} · {me.counts.following ?? 0} following
          </Text>
          {queued ? <QueuedTag /> : null}
        </View>

        <Glass style={{ padding: space.lg, gap: space.md }}>
          <Field
            label="Connect ID"
            value={draft.handle}
            onChangeText={(handle) => setDraft({ ...draft, handle })}
            autoCapitalize="none"
            hint="What people type to find you, like a Teams ID or a Telegram username."
          />
          <Field
            label="Name"
            value={draft.displayName}
            onChangeText={(displayName) => setDraft({ ...draft, displayName })}
            autoCapitalize="words"
          />
          <Field
            label="Headline"
            value={draft.headline}
            onChangeText={(headline) => setDraft({ ...draft, headline })}
            maxLength={120}
            placeholder="Head of Partnerships at Globex"
          />
          <Field
            label="About"
            value={draft.bio}
            onChangeText={(bio) => setDraft({ ...draft, bio })}
            maxLength={600}
            multiline
          />
          <Field
            label="Phone"
            value={draft.phone}
            onChangeText={(phone) => setDraft({ ...draft, phone })}
            keyboardType="phone-pad"
            placeholder="+44 7700 900123"
          />
          {error ? (
            <Text tone="danger" variant="label">
              {error}
            </Text>
          ) : null}
          <Button title="Save profile" disabled={!dirty} onPress={save} />
        </Glass>

        <Glass style={{ padding: space.lg, gap: space.md }}>
          <Text variant="heading">Privacy</Text>
          <Text variant="meta" tone="muted">
            Who sees each part of you, who can write to you, and how people find you.
          </Text>
          <Button
            title="Profile privacy & visibility"
            kind="quiet"
            icon="eye-outline"
            onPress={() => router.push('/network/privacy')}
          />
        </Glass>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: space.xs },
});
