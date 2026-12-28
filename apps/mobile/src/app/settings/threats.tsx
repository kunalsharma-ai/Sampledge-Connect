import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  SECURITY_FINDINGS,
  SECURITY_INCIDENT_STATUS_LABELS,
  SECURITY_LEVEL_INFO,
  type SecurityIncidentPage,
  type SecurityOverview,
  type ThreatIncident,
} from '@sampledge/contracts';
import { Button } from '../../components/Button';
import { Glass } from '../../components/Glass';
import { Field, netErrorText } from '../../components/NetworkBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
type Tab = 'waiting' | 'all' | 'mine';
const DECISIONS = [
  { id: 'release', title: 'Release' },
  { id: 'rescan', title: 'Scan again' },
  { id: 'escalate', title: 'Escalate' },
  { id: 'confirm', title: 'Confirm threat' },
] as const;

/**
 * Settings → Security → Threat protection (docs/security.md): your own held and blocked files and
 * links; for the people who look after security, the workspace's incidents and their decisions.
 * The rules themselves are changed on the web.
 */
export default function ThreatProtection() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [overview, setOverview] = useState<SecurityOverview | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab>('mine');
  const [items, setItems] = useState<ThreatIncident[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const loadOverview = useCallback(
    () =>
      engine.security<SecurityOverview>('GET', '/v1/security/overview?days=30').then(
        (o) => (setOverview(o), true),
        () => (setOverview(null), false),
      ),
    [engine],
  );
  const load = useCallback(
    async (before?: string) => {
      try {
        const page =
          tab === 'mine'
            ? {
                ...(await engine.security<{ items: ThreatIncident[] }>('GET', '/v1/security/mine')),
                next: null,
              }
            : await engine.security<SecurityIncidentPage>(
                'GET',
                `/v1/security/incidents?${tab === 'waiting' ? 'status=held&' : ''}${before ? `before=${encodeURIComponent(before)}` : ''}`,
              );
        setItems((have) => (before && have ? [...have, ...page.items] : page.items));
        setNext(page.next);
        setError(null);
      } catch (e) {
        setError(netErrorText(e));
      }
    },
    [engine, tab],
  );
  useEffect(() => {
    // People who look after security start with what waits for them.
    void loadOverview().then((admin) => admin && setTab('waiting'));
  }, [loadOverview]);
  useEffect(() => {
    setItems(null);
    void load();
    return engine.events.on('security', () => {
      void load();
      void loadOverview();
    });
  }, [engine, load, loadOverview]);

  const decide = async (i: ThreatIncident, action: string) => {
    setBusy(action);
    try {
      await engine.security('POST', `/v1/security/incidents/${i.incidentId}/decision`, {
        action,
        note,
      });
      setNote('');
      setOpen(null);
      await Promise.all([load(), loadOverview()]);
    } catch (e) {
      setError(netErrorText(e));
    } finally {
      setBusy(null);
    }
  };
  const colour = (i: ThreatIncident) =>
    i.status === 'released' || i.status === 'cleared'
      ? c.success
      : i.level === 'critical' || i.level === 'high'
        ? c.danger
        : c.warning;

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Threat protection' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.md }}
        keyboardShouldPersistTaps="handled"
      >
        <Glass style={{ padding: space.md, gap: space.xs }}>
          <Text variant="bodyStrong">Checked before anyone gets it</Text>
          <Text variant="meta" tone="muted">
            Every file and link is checked for viruses, phishing and hidden dangers on the server.
            No scanner knows every new threat, so still be careful with files from people you don’t
            know.
          </Text>
        </Glass>
        {overview ? (
          <>
            {overview.antivirus.online ? null : (
              <Glass style={{ padding: space.md }}>
                <Text variant="bodyStrong" style={{ color: c.danger }}>
                  {overview.antivirus.message}
                </Text>
              </Glass>
            )}
            <View style={styles.stats}>
              {(
                [
                  ['Files checked', overview.totals.files],
                  ['Links checked', overview.totals.links],
                  ['Malware stopped', overview.totals.malware],
                  ['Waiting', overview.totals.waiting],
                ] as const
              ).map(([label, value]) => (
                <Glass key={label} style={styles.stat}>
                  <Text variant="title">{value.toLocaleString()}</Text>
                  <Text variant="meta" tone="muted">
                    {label}
                  </Text>
                </Glass>
              ))}
            </View>
            <View style={styles.tabs} accessibilityRole="tablist">
              {(
                [
                  ['waiting', 'To decide'],
                  ['all', 'All'],
                  ['mine', 'Mine'],
                ] as const
              ).map(([id, label]) => (
                <Pressable
                  key={id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: tab === id }}
                  onPress={() => {
                    setOpen(null);
                    setTab(id);
                  }}
                  style={[
                    styles.tab,
                    { borderColor: c.border },
                    tab === id && { backgroundColor: c.accent, borderColor: c.accent },
                  ]}
                >
                  <Text variant="label" style={{ color: tab === id ? c.onAccent : c.text }}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}
        {error ? (
          <Text variant="meta" tone="danger" accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
        {!items ? (
          error ? null : (
            <Text variant="meta" tone="muted">
              Loading…
            </Text>
          )
        ) : items.length ? (
          items.map((i) => (
            <Glass key={i.incidentId} style={{ padding: space.md, gap: space.sm }}>
              <Pressable
                testID="security-incident"
                accessibilityRole="button"
                accessibilityState={{ expanded: open === i.incidentId }}
                onPress={() => setOpen(open === i.incidentId ? null : i.incidentId)}
                style={styles.row}
              >
                <Ionicons
                  name={i.subject === 'file' ? 'document-outline' : 'link-outline'}
                  size={22}
                  color={colour(i)}
                />
                <View style={styles.grow}>
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {i.file?.name ?? i.link?.host}
                  </Text>
                  <Text variant="meta" style={{ color: colour(i) }}>
                    {SECURITY_LEVEL_INFO[i.level].label} ·{' '}
                    {SECURITY_INCIDENT_STATUS_LABELS[i.status]}
                  </Text>
                  <Text variant="meta" tone="muted" numberOfLines={1}>
                    {[tab === 'mine' ? null : i.person?.name, i.destination, when(i.at)]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                <Ionicons
                  name={open === i.incidentId ? 'chevron-up' : 'chevron-down'}
                  size={16}
                  color={c.textSubtle}
                />
              </Pressable>
              {open === i.incidentId ? (
                <>
                  {i.findings.map((f) => (
                    <Text key={f} variant="body">
                      • {SECURITY_FINDINGS[f].text}
                    </Text>
                  ))}
                  <Text variant="meta" tone="muted">
                    Reference {i.ref}
                    {i.link?.endsAt ? ` · really opens ${i.link.endsAt}` : ''}
                    {i.scanner ? ` · ${i.scanner.name}: ${i.scanner.result}` : ''}
                  </Text>
                  {tab !== 'mine' && Object.values(i.can).some(Boolean) ? (
                    <>
                      <Field
                        label="Note"
                        value={note}
                        onChangeText={setNote}
                        multiline
                        autoCorrect
                      />
                      <View style={styles.actions}>
                        {DECISIONS.filter((d) => i.can[d.id]).map((d) => (
                          <Button
                            key={d.id}
                            title={d.title}
                            kind={
                              d.id === 'release'
                                ? 'primary'
                                : d.id === 'confirm'
                                  ? 'danger'
                                  : 'quiet'
                            }
                            busy={busy === d.id}
                            disabled={!!busy}
                            onPress={() => void decide(i, d.id)}
                          />
                        ))}
                      </View>
                    </>
                  ) : null}
                </>
              ) : null}
            </Glass>
          ))
        ) : (
          <Text variant="meta" tone="muted">
            {tab === 'waiting' ? 'Nothing waits for a decision.' : 'Nothing was held or blocked.'}
          </Text>
        )}
        {next ? <Button title="Show more" kind="quiet" onPress={() => void load(next)} /> : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stat: { flexGrow: 1, flexBasis: '45%', padding: space.md },
  tabs: { flexDirection: 'row', gap: space.sm },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  grow: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
