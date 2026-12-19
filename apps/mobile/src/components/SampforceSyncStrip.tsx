import { Ionicons } from '@expo/vector-icons';
import { SampAppLogo } from './SampAppLogo';
import type { MySampforceSync, SampforceSyncNowResult } from '@sampledge/contracts';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useWorkspace } from '../state/AppProvider';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';

function ago(iso: string | null) {
  if (!iso) return 'never';
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

/**
 * Calendar: my meetings in SampForce. Tap to open: Sync now, last successful sync, waiting and
 * failed counts, the last error, and my own on/off switch. Hidden until SampForce is connected.
 */
export function SampforceSyncStrip() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [s, setS] = useState<MySampforceSync | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<'sync' | 'toggle' | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(
    () =>
      void engine
        .scheduleLoad<MySampforceSync>('/v1/schedule/sampforce')
        .then((v) => setS(v ?? null))
        .catch(() => undefined),
    [engine],
  );
  useEffect(() => {
    load();
    return engine.events.on('calendar', () => load());
  }, [engine, load]);

  if (!s?.available) return null;
  const tone = !s.enabled ? c.textSubtle : s.failed ? c.danger : s.pending ? c.warning : c.success;
  const label = !s.enabled
    ? 'off'
    : s.failed
      ? `${s.failed} failed`
      : s.pending
        ? 'syncing…'
        : `synced ${ago(s.lastSuccessAt)}`;

  const syncNow = async () => {
    setBusy('sync');
    setNote(null);
    try {
      const r = await engine.scheduleAct<SampforceSyncNowResult>(
        'POST',
        '/v1/schedule/sampforce/sync',
      );
      if (r) {
        setS(r.status);
        setNote(
          r.status.failed
            ? (r.status.lastError?.message ?? 'Some meetings didn’t reach SampForce.')
            : `${r.queued} meetings and blocks checked. Nothing is duplicated.`,
        );
      }
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <View
      style={[styles.box, { backgroundColor: alpha(tone, 0.1), borderColor: alpha(tone, 0.4) }]}
      testID="sampforce-strip"
    >
      <Pressable
        onPress={() => setOpen((o) => !o)}
        style={styles.row}
        accessibilityRole="button"
        accessibilityLabel={`My meetings in SampForce: ${label}`}
      >
        <SampAppLogo app="sampforce" size={20} entrance={false} decorative />
        <Ionicons name={s.failed ? 'warning-outline' : 'sync-outline'} size={16} color={tone} />
        <Text variant="label" style={{ flex: 1 }}>
          SampForce · {label}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={c.textSubtle} />
      </Pressable>
      {open ? (
        <View style={{ gap: space.sm, marginTop: space.sm }}>
          <Text variant="meta" tone="muted">
            {s.scope === 'all'
              ? 'Every meeting you organize and every time you block shows in your SampForce calendar. Changes and cancellations follow.'
              : 'Your meetings with clients show in SampForce. Other meetings show there as busy time.'}
          </Text>
          <View style={styles.row}>
            <Text style={{ flex: 1 }}>Send my meetings to SampForce</Text>
            <Switch
              value={s.enabled}
              disabled={busy !== null}
              onValueChange={(v) => {
                setBusy('toggle');
                void engine
                  .scheduleAct<MySampforceSync>('PATCH', '/v1/schedule/sampforce', { enabled: v })
                  .then((r) => r && setS(r))
                  .catch((e: unknown) => setNote(e instanceof Error ? e.message : String(e)))
                  .finally(() => setBusy(null));
              }}
              accessibilityLabel="Send my meetings to SampForce"
              trackColor={{ true: c.accent }}
            />
          </View>
          <View style={styles.row}>
            {(
              [
                ['Synced', s.synced, c.success],
                ['Waiting', s.pending, c.warning],
                ['Failed', s.failed, c.danger],
              ] as const
            ).map(([k, v, col]) => (
              <View key={k} style={[styles.stat, { borderColor: c.border }]}>
                <Text variant="title" style={{ color: v ? col : c.textMuted }}>
                  {v}
                </Text>
                <Text variant="meta" tone="subtle">
                  {k}
                </Text>
              </View>
            ))}
          </View>
          <Text variant="meta" tone="muted">
            Last successful sync: {ago(s.lastSuccessAt)}
          </Text>
          {s.lastError && s.failed ? (
            <Text variant="meta" style={{ color: c.danger }}>
              {s.lastError.title ? `${s.lastError.title}: ` : ''}
              {s.lastError.message}
            </Text>
          ) : null}
          <Pressable
            onPress={() => void syncNow()}
            disabled={!s.enabled || busy !== null}
            style={[styles.button, { backgroundColor: c.accent, opacity: s.enabled ? 1 : 0.5 }]}
            accessibilityRole="button"
            testID="sampforce-sync-now"
          >
            {busy === 'sync' ? (
              <ActivityIndicator color={c.onAccent} />
            ) : (
              <>
                <Ionicons name="sync-outline" size={16} color={c.onAccent} />
                <Text variant="label" style={{ color: c.onAccent }}>
                  Sync now
                </Text>
              </>
            )}
          </Pressable>
          {note ? (
            <Text variant="meta" tone="muted">
              {note}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginHorizontal: space.lg,
    marginTop: space.sm,
    padding: space.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  stat: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: space.xs,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: radius.md,
  },
});
