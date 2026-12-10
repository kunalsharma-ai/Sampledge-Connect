import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  apiBaseFor,
  apiUrl,
  type LinkedIdentity,
  type MyIdentitiesResponse,
} from '@sampledge/contracts';
import { socialPkce, socialReturnUrl, runSocialLink } from '../../auth/socialFlow';
import { Glass } from '../../components/Glass';
import { Text } from '../../components/Text';
import { SignInGlyph } from '../../components/auth/SocialSignIn';
import { useApp } from '../../state/AppProvider';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString(undefined, {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'never';

/**
 * Settings → Sign-in methods (docs/social-login.md): linked Google/LinkedIn/… accounts, connect
 * another, disconnect, primary method and recent sign-in activity. Works in both accounts.
 */
export default function SignInMethods() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { sessions } = useApp();
  const server = sessions.current?.serverUrl ?? '';
  const [data, setData] = useState<MyIdentitiesResponse | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const call = useCallback(
    async <T,>(method: string, path: string, body?: unknown): Promise<T> => {
      const token = await sessions.getAccessToken();
      const r = await fetch(apiUrl(apiBaseFor(server), path), {
        method,
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const j = (await r.json().catch(() => ({}))) as T & { error?: { message?: string } };
      if (!r.ok) throw new Error(j.error?.message ?? `Request failed (${r.status})`);
      return j;
    },
    [server, sessions],
  );
  const load = useCallback(
    () =>
      call<MyIdentitiesResponse>('GET', '/v1/me/identities')
        .then(setData)
        .catch(() => null),
    [call],
  );
  useEffect(() => void load(), [load]);

  const run = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key);
    setNote(null);
    try {
      await fn();
      if (ok) setNote({ ok: true, text: ok });
      await load();
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    }
    setBusy(null);
  };

  const connect = (provider: string, name: string) =>
    run(`c:${provider}`, async () => {
      const { codeChallenge } = await socialPkce();
      const { url } = await call<{ url: string }>('POST', '/v1/me/identities/link', {
        provider,
        returnTo: socialReturnUrl(),
        codeChallenge,
      });
      const r = await runSocialLink(url);
      if (r && 'error' in r) throw new Error(r.error);
      if (r && 'linked' in r) setNote({ ok: true, text: `${name} is now linked to your account.` });
    });

  if (!data)
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={c.accent} />
      </View>
    );
  const linked = new Set(data.identities.map((i) => i.provider));
  const canConnect = data.available.filter((p) => !linked.has(p.id));
  const only = !data.hasPassword && data.identities.length <= 1;

  const row = (i: LinkedIdentity) => (
    <View key={i.id} style={[styles.row, { borderTopColor: c.border }]}>
      <SignInGlyph icon={i.icon} size={24} />
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">
          {i.providerName}
          {i.primary ? '  ★ Primary' : ''}
        </Text>
        <Text variant="meta" tone="subtle" numberOfLines={1}>
          {i.email ?? 'Linked'} · last used {when(i.lastUsedAt)}
          {i.available ? '' : ' · turned off for now'}
        </Text>
      </View>
      {!i.primary ? (
        <Pressable
          hitSlop={6}
          onPress={() =>
            void run(`p:${i.id}`, () => call('PUT', '/v1/me/identities/primary', { primary: i.id }))
          }
        >
          <Text variant="label" tone="accent">
            Primary
          </Text>
        </Pressable>
      ) : null}
      <Pressable
        hitSlop={6}
        disabled={only || !!busy}
        onPress={() =>
          void run(
            `u:${i.id}`,
            () => call('DELETE', `/v1/me/identities/${i.id}`),
            `${i.providerName} disconnected.`,
          )
        }
        accessibilityLabel={`Disconnect ${i.providerName}`}
      >
        {busy === `u:${i.id}` ? (
          <ActivityIndicator color={c.accent} />
        ) : (
          <Ionicons name="unlink-outline" size={20} color={only ? c.textSubtle : c.danger} />
        )}
      </Pressable>
    </View>
  );

  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 60 }}>
      <Text variant="meta" tone="muted">
        Accounts you can sign in with. Linking one never shares your SampConnect data with it, and
        SampConnect never sees its password.
      </Text>
      <Glass style={{ paddingHorizontal: space.lg }}>
        <View style={[styles.row, { borderTopWidth: 0 }]}>
          <Ionicons name="key-outline" size={22} color={c.textMuted} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">
              Email and password{data.primary === 'password' ? '  ★ Primary' : ''}
            </Text>
            <Text variant="meta" tone="subtle">
              {data.hasPassword
                ? (sessions.current?.user.email ?? '')
                : 'Not set. Use “Forgot password” on the sign-in screen to set one.'}
            </Text>
          </View>
        </View>
        {data.identities.map(row)}
      </Glass>
      {canConnect.length ? (
        <View style={{ gap: space.sm }}>
          <Text variant="label" tone="subtle">
            Connect another
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {canConnect.map((p) => (
              <Pressable
                key={p.id}
                onPress={() => void connect(p.id, p.name)}
                disabled={!!busy}
                style={[styles.chip, { borderColor: c.border, backgroundColor: c.surfaceRaised }]}
              >
                {busy === `c:${p.id}` ? (
                  <ActivityIndicator color={c.accent} />
                ) : (
                  <SignInGlyph icon={p.icon} iconUrl={p.iconUrl} size={18} />
                )}
                <Text variant="label">{p.name}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
      {note ? (
        <Text variant="label" tone={note.ok ? 'accent' : 'danger'}>
          {note.text}
        </Text>
      ) : null}
      {data.activity.length ? (
        <Glass style={{ paddingHorizontal: space.lg }}>
          <Text variant="label" tone="subtle" style={{ paddingTop: space.md }}>
            Recent sign-in activity
          </Text>
          {data.activity.slice(0, 8).map((a, i) => (
            <View key={i} style={[styles.row, { borderTopColor: c.border }]}>
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: a.result === 'failure' ? c.danger : c.success,
                }}
              />
              <Text variant="meta" style={{ flex: 1 }} numberOfLines={1}>
                {a.result === 'failure'
                  ? 'Failed sign-in'
                  : a.result === 'linked'
                    ? `Connected ${a.providerName ?? ''}`
                    : a.result === 'unlinked'
                      ? `Disconnected ${a.providerName ?? ''}`
                      : `Signed in with ${a.method.startsWith('social:') ? (a.providerName ?? a.method.slice(7)) : 'password'}`}
              </Text>
              <Text variant="meta" tone="subtle">
                {when(a.at)}
              </Text>
            </View>
          ))}
        </Glass>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
