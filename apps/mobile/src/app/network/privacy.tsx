import { Ionicons } from '@expo/vector-icons';
import {
  FIND_ME_SWITCHES,
  PRESENCE_AUDIENCES,
  PRESENCE_AUDIENCE_LABEL,
  PROFILE_AUDIENCES,
  PROFILE_FIELD_LABELS,
  PROFILE_PRIVACY_GROUPS,
  type MyNetworkProfile,
  type MyRichProfile,
  type NetworkPrivacy,
  type RichProfile,
  type UpdateRichProfile,
} from '@sampledge/contracts';
import { useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../../components/Button';
import { Glass } from '../../components/Glass';
import { NotLoaded, QueuedTag, SmallButton, netErrorText } from '../../components/NetworkBits';
import { RichProfileView } from '../../components/RichProfileView';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { AudienceLine, PickLine } from '../../components/network/AudiencePick';
import { useNetworkConfig } from '../../components/network/Connect';
import { withPendingProfile } from '../../lib/network';
import { useWorkspace } from '../../state/AppProvider';
import { usePresenceSettings, useRichProfile } from '../../state/hooks';
import { useNet, useNetPending } from '../../state/useNetwork';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { LogoLoader } from '../../components/AnimatedLogo';

/**
 * Profile privacy & visibility on the phone (docs/network.md → Privacy), the same rows as on the
 * web: who sees each part of you, who may write to you, how people find you, and your profile the
 * way somebody else sees it. Every choice saves at once and works offline.
 */
export default function ProfilePrivacyScreen() {
  const { engine, selfId } = useWorkspace();
  const p = useRichProfile(selfId) as MyRichProfile | null;
  const { data, loading, reload } = useNet<MyNetworkProfile>('/v1/network/me');
  const pending = useNetPending();
  const config = useNetworkConfig();
  const presence = usePresenceSettings();
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const me = data ? withPendingProfile(data, pending) : null;
  if (!me || !p?.privacy)
    return (
      <Screen edges={['bottom']}>
        {loading || (me && !p) ? (
          <LogoLoader style={{ marginTop: space.xl }} />
        ) : (
          <NotLoaded offlineBody="Open this once you’re online." onRetry={() => void reload()} />
        )}
      </Screen>
    );
  const net = (privacy: Partial<NetworkPrivacy>) =>
    void engine.netAct({
      method: 'PATCH',
      path: '/v1/network/me',
      body: { privacy },
      label: 'Saving your privacy settings',
      scopes: ['profile'],
    });
  const mine = (body: UpdateRichProfile) =>
    void engine
      .updateRichProfile(body)
      .then(() => setError(null))
      .catch((e) => setError(netErrorText(e)));
  const offered = config?.audiences ?? PROFILE_AUDIENCES;
  const parts = config?.parts;
  return (
    <Screen edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.page} testID="profile-privacy">
        <Text tone="muted">
          You choose who sees each part of you. What you hide stays out of search, suggestions and
          previews too.
        </Text>
        <Button
          title="See your profile as others do"
          kind="quiet"
          icon="eye-outline"
          onPress={() => setPreview(true)}
        />
        {pending.some((x) => x.path === '/v1/network/me') ? <QueuedTag /> : null}
        {error ? (
          <Text tone="danger" variant="label">
            {error}
          </Text>
        ) : null}

        <Box title="Connection requests">
          <Toggle
            label="Accept connection requests"
            hint="Off: nobody can ask you. Your connections stay."
            value={me.privacy.allowRequestsFrom === 'everyone'}
            onChange={(v) => net({ allowRequestsFrom: v ? 'everyone' : 'nobody' })}
          />
          {parts?.requiredMessages ? (
            <Toggle
              label="Ask for a message"
              hint="People have to write why they want to connect before a request reaches you."
              value={!!me.privacy.requireMessage}
              onChange={(v) => net({ requireMessage: v })}
            />
          ) : null}
          {parts?.follow ? (
            <Toggle
              label="Allow followers"
              hint="Followers see what you share with them or everyone."
              value={!!me.privacy.allowFollowers}
              onChange={(v) => net({ allowFollowers: v })}
            />
          ) : null}
        </Box>

        <Box title="Your whole profile">
          <PickLine
            label="Who can open it"
            hint="Everybody else sees only your name and what you show below."
            value={p.visibility.audience}
            options={[
              { id: 'everyone', label: 'Everyone' },
              { id: 'connections', label: 'Connections only' },
              ...(p.visibility.audience === 'selected'
                ? [{ id: 'selected' as const, label: 'Selected people' }]
                : []),
            ]}
            onChange={(audience) => mine({ visibility: { audience } })}
          />
          <Toggle
            label="Public page"
            hint={
              me.publicUrl ??
              'Off: only people signed in to SampConnect can open your profile link.'
            }
            value={me.privacy.profileVisibility === 'public'}
            onChange={(v) => net({ profileVisibility: v ? 'public' : 'network' })}
          />
        </Box>

        {PROFILE_PRIVACY_GROUPS.map((g) => (
          <Box key={g.title} title={g.title}>
            {g.rows.map((r) => {
              if ('net' in r) {
                if (r.net === 'mutualConnections' && parts && !parts.mutual) return null;
                return (
                  <AudienceLine
                    key={r.net}
                    label={r.label}
                    hint={r.hint}
                    offered={offered}
                    value={me.privacy[r.net] ?? 'everyone'}
                    onChange={(a) => net({ [r.net]: a })}
                  />
                );
              }
              const f = r.profile;
              return (
                <AudienceLine
                  key={f}
                  {...PROFILE_FIELD_LABELS[f]}
                  offered={offered}
                  value={p.privacy[f]}
                  onChange={(a) => mine({ privacy: { [f]: a } })}
                />
              );
            })}
          </Box>
        ))}

        <Box title="When you are here">
          {(
            [
              ['showOnline', 'Online status', 'The green dot on your photo'],
              ['showLastSeen', 'Last seen', '“Last seen today at 10:45” while you are away'],
              ['showActive', 'Last active', 'Also decides whether you come up in Recently active'],
            ] as const
          ).map(([key, label, hint]) => (
            <PickLine
              key={key}
              label={label}
              hint={hint}
              value={presence[key]}
              options={PRESENCE_AUDIENCES.map((a) => ({
                id: a,
                label: PRESENCE_AUDIENCE_LABEL[a],
              }))}
              onChange={(a) => void engine.setPresenceSettings({ ...presence, [key]: a })}
            />
          ))}
        </Box>

        <Box title="How people find you">
          {FIND_ME_SWITCHES.filter((s) => parts?.follow || s.key !== 'privateAccount').map((s) => (
            <Toggle
              key={s.key}
              label={s.label}
              hint={s.hint}
              value={s.on ? me.privacy[s.key] !== false : !!me.privacy[s.key]}
              onChange={(v) => net({ [s.key]: v })}
            />
          ))}
        </Box>
      </ScrollView>
      {preview ? <Preview onClose={() => setPreview(false)} /> : null}
    </Screen>
  );
}

function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      <Text variant="bodyStrong" accessibilityRole="header">
        {title}
      </Text>
      <Glass style={{ paddingVertical: 4 }}>{children}</Glass>
    </View>
  );
}

function Toggle({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const { theme } = useTheme();
  return (
    <View style={styles.toggle}>
      <View style={{ flex: 1 }}>
        <Text variant="label">{label}</Text>
        <Text variant="meta" tone="muted">
          {hint}
        </Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={label}
        trackColor={{ true: theme.colors.accent, false: theme.colors.border }}
      />
    </View>
  );
}

const VIEWS = [
  ['public', 'Everyone'],
  ['member', 'SampConnect users'],
  ['connection', 'Connections'],
] as const;

/** Your profile the way the server answers it to somebody else. */
function Preview({ onClose }: { onClose: () => void }) {
  const { engine } = useWorkspace();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const [as, setAs] = useState<(typeof VIEWS)[number][0]>('member');
  const [data, setData] = useState<RichProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setData(null);
    setError(null);
    engine
      .profilePreview(as)
      .then((r) => live && setData(r))
      .catch((e) => live && setError(netErrorText(e)));
    return () => {
      live = false;
    };
  }, [as, engine]);
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View
        style={{ flex: 1, backgroundColor: theme.colors.background, paddingTop: insets.top }}
        testID="preview-as"
      >
        <View style={styles.previewHead}>
          <Text variant="heading" style={{ flex: 1 }}>
            Your profile, seen by
          </Text>
          <Pressable
            onPress={onClose}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <Ionicons name="close" size={24} color={theme.colors.text} />
          </Pressable>
        </View>
        <View style={styles.views}>
          {VIEWS.map(([id, label]) => (
            <SmallButton
              key={id}
              title={label}
              kind={as === id ? 'primary' : 'quiet'}
              onPress={() => setAs(id)}
            />
          ))}
        </View>
        <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: 80 }}>
          {error ? (
            <Text tone="muted" style={{ textAlign: 'center' }}>
              {error}
            </Text>
          ) : data ? (
            <RichProfileView p={{ ...data, isSelf: false }} />
          ) : (
            <LogoLoader style={{ marginTop: space.xl }} />
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.lg, paddingBottom: 80 },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: 10,
    paddingHorizontal: space.lg,
  },
  previewHead: { flexDirection: 'row', alignItems: 'center', padding: space.lg, gap: space.md },
  views: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.lg, flexWrap: 'wrap' },
});
