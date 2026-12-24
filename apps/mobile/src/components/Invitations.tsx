import type { AccountInvitation, InvitationResult } from '@sampledge/contracts';
import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, Share, StyleSheet, View } from 'react-native';
import { useWorkspace } from '../state/AppProvider';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Button } from './Button';
import { Glass } from './Glass';
import { Text } from './Text';

const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** What became of an invitation that was just sent. */
export function InvitationOutcome({ result: r }: { result: InvitationResult }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const i = r.invitation;
  const tone = r.emailed ? c.accent : c.warning;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[styles.outcome, { backgroundColor: alpha(tone, 0.1), borderColor: alpha(tone, 0.4) }]}
    >
      <Text variant="bodyStrong">
        {r.emailed
          ? `Invitation emailed to ${i.email}`
          : r.link
            ? `${i.name} was added, but the invitation wasn’t emailed`
            : `${i.name} was added. The invitation is still being sent`}
      </Text>
      <Text variant="meta" tone="muted">
        {!r.emailed && i.delivery?.failureReason ? `${i.delivery.failureReason} ` : ''}
        {r.link ? 'Share the link with them yourself. ' : ''}
        They choose their own password. The link works once, until {day(r.expiresAt)}.
      </Text>
      {r.link ? (
        <Button
          title="Share activation link"
          kind="quiet"
          icon="share-outline"
          onPress={() => {
            const link = r.link!;
            if (Platform.OS === 'web') void Clipboard.setStringAsync(link);
            else void Share.share({ message: link });
          }}
        />
      ) : null}
    </View>
  );
}

const STATE: Record<string, string> = {
  sent: 'Email sent',
  failed: 'Email failed',
  bounced: 'Email failed',
  queued: 'Trying again soon',
  pending: 'Sending',
};

/** People who were invited and haven't activated their account: send again or cancel. */
export function OpenInvitations({
  version,
  canManage,
}: {
  /** Loads again when this changes. */
  version: unknown;
  canManage: boolean;
}) {
  const { engine } = useWorkspace();
  const [rows, setRows] = useState<AccountInvitation[]>([]);
  const [result, setResult] = useState<InvitationResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    if (engine.serverActionBlocker()) return;
    engine
      .invitations()
      .then(setRows)
      .catch(() => undefined);
  }, [engine]);
  useEffect(load, [load, version]);

  const act = async (i: AccountInvitation, action: 'resend' | 'revoke') => {
    if (busy) return;
    setBusy(`${action}:${i.userId}`);
    setError(null);
    setResult(null);
    try {
      const r = await engine.invitationAction(i.userId, action);
      if (action === 'resend') setResult(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
      load();
    }
  };
  const cancel = (i: AccountInvitation) => {
    if (Platform.OS === 'web') return void act(i, 'revoke');
    Alert.alert(
      `Cancel ${i.name}’s invitation?`,
      'The link stops working and the account is deactivated.',
      [
        { text: 'Keep', style: 'cancel' },
        { text: 'Cancel invitation', style: 'destructive', onPress: () => void act(i, 'revoke') },
      ],
    );
  };

  if (!rows.length && !result) return null;
  return (
    <View style={{ gap: space.sm, paddingBottom: space.md }}>
      <Text variant="label" tone="muted">
        Waiting to activate ({rows.length})
      </Text>
      {result ? <InvitationOutcome result={result} /> : null}
      {error ? (
        <Text variant="meta" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      {rows.map((i) => (
        <Glass key={i.id} style={styles.card}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {i.name} · {i.roleLabel}
          </Text>
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {i.email}
          </Text>
          <Text
            variant="meta"
            tone={i.status === 'expired' || i.delivery?.status === 'failed' ? 'danger' : 'muted'}
          >
            {i.status === 'expired'
              ? 'Expired'
              : `${STATE[i.delivery?.status ?? ''] ?? 'Not emailed'} · link works until ${day(i.expiresAt)}`}
          </Text>
          {canManage ? (
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button
                title="Send again"
                kind="quiet"
                style={{ flex: 1 }}
                busy={busy === `resend:${i.userId}`}
                disabled={!!busy}
                accessibilityLabel={`Send ${i.name}’s invitation again`}
                onPress={() => void act(i, 'resend')}
              />
              <Button
                title="Cancel"
                kind="danger"
                style={{ flex: 1 }}
                busy={busy === `revoke:${i.userId}`}
                disabled={!!busy}
                accessibilityLabel={`Cancel ${i.name}’s invitation`}
                onPress={() => cancel(i)}
              />
            </View>
          ) : null}
        </Glass>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  outcome: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  card: { gap: 6, padding: space.md },
});
