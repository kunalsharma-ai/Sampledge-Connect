import type { ComplianceOverview, EvidenceExport, LegalHold } from '@sampledge/contracts';
import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Glass } from '../../components/Glass';
import { Field, Section, SmallButton, netErrorText } from '../../components/NetworkBits';
import { Pill, Stat, shortDate, shortTime } from '../../components/PlatformBits';
import {
  useComplianceApi,
  useComplianceLive,
  useComplianceMe,
} from '../../components/ComplianceBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { EXPORT_STATUS_LABEL } from '../../lib/compliance';
import { useWorkspace } from '../../state/AppProvider';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

function confirm(title: string, body: string, go: () => void) {
  if (Platform.OS === 'web') return go();
  Alert.alert(title, body, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Continue', style: 'destructive', onPress: go },
  ]);
}

const scopeText = (s: LegalHold['scope']) =>
  s.all
    ? 'Whole workspace'
    : [
        s.conversationIds.length ? `${s.conversationIds.length} conversations` : '',
        s.userIds.length ? `${s.userIds.length} people` : '',
      ]
        .filter(Boolean)
        .join(' · ');

/**
 * Security & Compliance (docs/compliance.md) for the owner and the people the owner named.
 * Members never see it. The phone shows the dashboard, places and releases legal holds, and
 * approves or declines evidence exports; the rest is on the web.
 */
export default function ComplianceHome() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { selfId } = useWorkspace();
  const api = useComplianceApi();
  const me = useComplianceMe();
  const can = (p: string) => !!me?.permissions.includes(p as never);
  const [o, setO] = useState<ComplianceOverview | null>(null);
  const [holds, setHolds] = useState<LegalHold[]>([]);
  const [exports, setExports] = useState<EvidenceExport[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [form, setForm] = useState({ name: '', reason: '', ref: '' });
  const [releasing, setReleasing] = useState<string | null>(null);
  const [releaseReason, setReleaseReason] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      api.overview(),
      api.holds().catch(() => [] as LegalHold[]),
      api.exports().catch(() => [] as EvidenceExport[]),
    ])
      .then(([x, h, e]) => {
        setO(x);
        setHolds(h);
        setExports(e);
        setError(null);
      })
      .catch((e: unknown) => setError(netErrorText(e)))
      .finally(() => setLoading(false));
  }, [api]);
  useFocusEffect(load);
  useComplianceLive(['holds', 'exports', 'backups', 'retention', 'keys', 'incidents'], load);

  const run = (step: () => Promise<string>) =>
    step()
      .then((text) => {
        setNote({ text, ok: true });
        load();
      })
      .catch((e: unknown) => setNote({ text: netErrorText(e), ok: false }));

  const pending = exports.filter((x) => x.status === 'pending_approval');
  const others = exports.filter((x) => x.status !== 'pending_approval').slice(0, 10);

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Security & Compliance' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }}
        refreshControl={<RefreshControl refreshing={loading && !!o} onRefresh={load} />}
      >
        {note ? (
          <Glass style={styles.pad}>
            <Text style={{ color: note.ok ? c.success : c.danger }}>{note.text}</Text>
          </Glass>
        ) : null}
        {!o ? (
          <View style={styles.center}>
            {error ? (
              <Text tone="muted" style={{ textAlign: 'center' }}>
                {error}
              </Text>
            ) : (
              <ActivityIndicator color={c.accent} />
            )}
          </View>
        ) : (
          <View style={styles.grid}>
            <Stat
              icon="lock-closed-outline"
              value={o.encryption.activeKeyVersion ? `Key v${o.encryption.activeKeyVersion}` : '—'}
              label={`AES-256-GCM, own key for this workspace${
                o.encryption.lastRotatedAt
                  ? ` · rotated ${shortDate(o.encryption.lastRotatedAt)}`
                  : ''
              }`}
            />
            <Stat
              icon="archive-outline"
              value={`${o.archive.conversationsCovered}/${o.archive.conversationsTotal}`}
              label={`conversations in the encrypted archive · ${o.archive.versions} versions`}
              warn={o.archive.lagConversations > 0}
            />
            <Stat
              icon="cloud-done-outline"
              value={o.backups.lastFull ? shortDate(o.backups.lastFull.startedAt) : 'None yet'}
              label={`last full backup · ${o.backups.count} kept`}
              warn={!o.backups.lastFull}
            />
            <Stat icon="hand-left-outline" value={`${o.holds.active}`} label="active legal holds" />
            <Stat
              icon="document-lock-outline"
              value={`${o.exports.pending}`}
              label={`exports waiting for approval · ${o.exports.total} in all`}
              warn={o.exports.pending > 0}
            />
            <Stat
              icon="time-outline"
              value={o.retention.archiveDays ? `${o.retention.archiveDays} days` : 'Kept'}
              label="archive retention (legal holds override it)"
            />
            <Stat
              icon="list-outline"
              value={o.audit.lastVerifyOk === false ? 'Broken' : `${o.audit.sealedThrough}`}
              label={
                o.audit.lastVerifiedAt
                  ? `sealed audit entries · checked ${shortDate(o.audit.lastVerifiedAt)}`
                  : 'sealed audit entries'
              }
              warn={o.audit.lastVerifyOk === false}
            />
            <Stat
              icon="warning-outline"
              value={`${o.incidents.open}`}
              label={
                o.incidents.overdueCertIn
                  ? `open incidents · ${o.incidents.overdueCertIn} past the CERT-In 6 hours`
                  : 'open security incidents'
              }
              warn={o.incidents.open > 0}
            />
          </View>
        )}

        {o ? (
          <Section title="Tenant isolation">
            {o.isolation.checks.map((k, i) => (
              <View key={k.label} style={[styles.row, styles.pad, i > 0 && divider(c.border)]}>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{k.label}</Text>
                  <Text variant="meta" tone="muted">
                    {k.detail}
                  </Text>
                </View>
                <Pill text={k.ok ? 'OK' : 'Check'} tone={k.ok ? 'ok' : 'danger'} />
              </View>
            ))}
          </Section>
        ) : null}

        {can('compliance.export.request') || can('compliance.export.approve') ? (
          <Section
            title={`Evidence exports${pending.length ? ` · ${pending.length} waiting` : ''}`}
          >
            {exports.length === 0 ? (
              <Text tone="muted" style={styles.pad}>
                No evidence exports. They are requested on the web, with the legal basis, and need a
                second person to approve.
              </Text>
            ) : null}
            {[...pending, ...others].map((x, i) => {
              const mine = x.requestedBy.userId === selfId;
              return (
                <View key={x.id} style={[styles.pad, { gap: 6 }, i > 0 && divider(c.border)]}>
                  <View style={styles.row}>
                    <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
                      {x.legalBasis.authority}
                    </Text>
                    <Pill
                      text={EXPORT_STATUS_LABEL[x.status]}
                      tone={
                        x.status === 'ready'
                          ? 'ok'
                          : x.status === 'pending_approval'
                            ? 'warn'
                            : x.status === 'failed' || x.status === 'rejected'
                              ? 'danger'
                              : 'neutral'
                      }
                    />
                  </View>
                  <Text variant="meta" tone="muted">
                    Ref {x.legalBasis.referenceNumber}
                    {x.legalBasis.provision ? ` · ${x.legalBasis.provision}` : ''} ·{' '}
                    {scopeText(x.scope)}
                  </Text>
                  <Text variant="meta" tone="subtle">
                    Asked by {x.requestedBy.name} {shortTime(x.requestedAt)} · “{x.reason}”
                  </Text>
                  {x.status === 'ready' ? (
                    <Text variant="meta" tone="subtle">
                      {x.counts.messages} messages · {x.counts.attachments} files · signed manifest.
                      Download on the web.
                    </Text>
                  ) : null}
                  {x.status === 'pending_approval' && can('compliance.export.approve') ? (
                    mine ? (
                      <Text variant="meta" tone="subtle">
                        Another approver must approve your own request.
                      </Text>
                    ) : (
                      <View style={styles.row}>
                        <SmallButton
                          title="Approve"
                          kind="primary"
                          icon="checkmark"
                          onPress={() =>
                            confirm(
                              'Approve this evidence export?',
                              'SampConnect decrypts the conversations in scope and prepares a signed evidence pack. This is recorded in the audit log and the chain of custody.',
                              () =>
                                run(async () => {
                                  await api.decide(x.id, true, '');
                                  return 'Approved. The evidence pack is being prepared.';
                                }),
                            )
                          }
                        />
                        <SmallButton
                          title="Decline"
                          kind="danger"
                          onPress={() =>
                            run(async () => {
                              await api.decide(x.id, false, '');
                              return 'Declined.';
                            })
                          }
                        />
                      </View>
                    )
                  ) : null}
                </View>
              );
            })}
          </Section>
        ) : null}

        {can('compliance.holds') || can('compliance.view') ? (
          <Section
            title="Legal holds"
            right={
              can('compliance.holds') && !placing ? (
                <SmallButton title="Place hold" icon="add" onPress={() => setPlacing(true)} />
              ) : undefined
            }
          >
            {placing ? (
              <View style={[styles.pad, { gap: space.sm }]}>
                <Field
                  label="Name"
                  placeholder="e.g. Matter 2026/14"
                  value={form.name}
                  onChangeText={(name) => setForm((f) => ({ ...f, name }))}
                />
                <Field
                  label="Authority or case reference"
                  placeholder="Court order, notice or internal matter number"
                  value={form.ref}
                  onChangeText={(ref) => setForm((f) => ({ ...f, ref }))}
                />
                <Field
                  label="Why"
                  multiline
                  value={form.reason}
                  onChangeText={(reason) => setForm((f) => ({ ...f, reason }))}
                />
                <Text variant="meta" tone="subtle">
                  On the phone a hold covers the whole workspace. Choose people, conversations or
                  dates on the web.
                </Text>
                <View style={styles.row}>
                  <SmallButton
                    title="Place hold"
                    kind="primary"
                    onPress={() =>
                      run(async () => {
                        await api.createHold({
                          name: form.name,
                          reason: form.reason,
                          authorityReference: form.ref,
                          scope: {
                            all: true,
                            conversationIds: [],
                            userIds: [],
                            from: null,
                            to: null,
                          },
                        });
                        setPlacing(false);
                        setForm({ name: '', reason: '', ref: '' });
                        return 'Legal hold placed. Nothing in it can be deleted until it is released.';
                      })
                    }
                  />
                  <SmallButton title="Cancel" onPress={() => setPlacing(false)} />
                </View>
              </View>
            ) : null}
            {holds.length === 0 && !placing ? (
              <Text tone="muted" style={styles.pad}>
                No legal holds.
              </Text>
            ) : null}
            {holds.map((h, i) => (
              <View
                key={h.id}
                style={[styles.pad, { gap: 6 }, (i > 0 || placing) && divider(c.border)]}
              >
                <View style={styles.row}>
                  <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
                    {h.name}
                  </Text>
                  <Pill
                    text={h.status === 'active' ? 'Active' : 'Released'}
                    tone={h.status === 'active' ? 'accent' : 'neutral'}
                  />
                </View>
                <Text variant="meta" tone="muted">
                  {h.authorityReference} · {scopeText(h.scope)} · {h.preservedCount} versions kept
                </Text>
                <Text variant="meta" tone="subtle">
                  {h.origin === 'platform'
                    ? 'Placed by SampConnect for a legal request'
                    : `By ${h.createdBy.name}`}{' '}
                  · {shortDate(h.createdAt)}
                  {h.releasedAt ? ` · released ${shortDate(h.releasedAt)}` : ''}
                </Text>
                {h.status === 'active' && h.origin === 'workspace' && can('compliance.holds') ? (
                  releasing === h.id ? (
                    <View style={{ gap: space.sm }}>
                      <Field
                        label="Why release it"
                        value={releaseReason}
                        onChangeText={setReleaseReason}
                      />
                      <View style={styles.row}>
                        <SmallButton
                          title="Release"
                          kind="danger"
                          onPress={() =>
                            run(async () => {
                              await api.releaseHold(h.id, releaseReason);
                              setReleasing(null);
                              setReleaseReason('');
                              return `${h.name} released. Normal retention applies again.`;
                            })
                          }
                        />
                        <SmallButton title="Cancel" onPress={() => setReleasing(null)} />
                      </View>
                    </View>
                  ) : (
                    <View style={{ alignSelf: 'flex-start' }}>
                      <SmallButton title="Release" onPress={() => setReleasing(h.id)} />
                    </View>
                  )
                ) : null}
              </View>
            ))}
          </Section>
        ) : null}

        <Text variant="meta" tone="subtle">
          Retention, backups and restores, key rotation, the audit log, incidents, evidence
          downloads and who has access are on the web. Evidence packs are signed and tamper-evident;
          whether a court accepts them is for the court to decide.
        </Text>
      </ScrollView>
    </Screen>
  );
}

const divider = (color: string) => ({
  borderTopWidth: StyleSheet.hairlineWidth,
  borderTopColor: color,
});

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', padding: space.xl },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pad: { padding: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
