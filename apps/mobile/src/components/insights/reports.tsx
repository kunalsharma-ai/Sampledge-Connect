import { Ionicons } from '@expo/vector-icons';
import {
  INSIGHT_PERIOD_LABEL,
  MAX_SAVED_REPORTS,
  REPORT_FORMATS,
  hubDataSections,
  hubSections,
  metricOnSide,
  type HubAccess,
  type HubDataSectionId,
  type HubMetricId,
  type HubSide,
  type ReportConfig,
  type ReportFormat,
  type SavedReport,
} from '@sampledge/contracts';
import { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { confirmThen } from '../../lib/confirm';
import { localZone } from '../../lib/insights';
import { shareDocument } from '../../lib/localFiles';
import { useWorkspace } from '../../state/AppProvider';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { netErrorText } from '../NetworkBits';
import { Text } from '../Text';
import { Card, Field, Pill, longDate, ready, useHubNet, type Selection } from './parts';

/** Reports & exports on the phone: choose, download and share, or keep the setup. */

const MIME: Record<ReportFormat, string> = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv',
};
const NAME: Record<ReportFormat, string> = { pdf: 'PDF', xlsx: 'Excel', csv: 'CSV' };

export function ReportsSection({
  side,
  access,
  sel,
  first,
  onPeriod,
}: {
  side: HubSide;
  access: HubAccess | undefined;
  sel: Selection;
  first: HubDataSectionId;
  onPeriod: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [sections, setSections] = useState<HubDataSectionId[]>([first]);
  const [metrics, setMetrics] = useState<HubMetricId[]>([]);
  const [compare, setCompare] = useState(true);
  const [title, setTitle] = useState('');
  // A loaded report brings its own period; choosing one above replaces it.
  const [own, setOwn] = useState<{ over: Selection; sel: Selection } | null>(null);
  const [loaded, setLoaded] = useState<SavedReport | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const saved = useHubNet<{ items: SavedReport[] }>(`reports?side=${side}`);
  const period = own && own.over === sel ? own.sel : sel;

  const every = hubDataSections(side);
  const labelOf = (id: HubDataSectionId) => hubSections(side).find((s) => s.id === id)!.label;
  const name =
    title.trim() ||
    (sections.length === 1
      ? labelOf(sections[0]!)
      : side === 'work'
        ? 'My work insights'
        : 'Analytics & Insights');
  const config: ReportConfig = {
    side,
    period: period.period,
    ...(period.period === 'custom' ? { from: period.from, to: period.to } : {}),
    tz: localZone(),
    weekStartsOn: 1,
    sections,
    metrics,
    compare,
  };
  const run = async (id: string, fn: () => Promise<void>) => {
    setBusy(id);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(netErrorText(e));
    } finally {
      setBusy(null);
    }
  };
  const blocked = !sections.length || !ready(period) || !!busy;
  return (
    <>
      <Card
        title={loaded ? `Editing “${loaded.name}”` : 'Build a report'}
        sub="Only your own activity goes in. Nobody else is ever named."
      >
        <Field label="Title" value={title} onChange={setTitle} placeholder={name} maxLength={60} />
        <Pressable
          onPress={onPeriod}
          accessibilityRole="button"
          style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44 }}
        >
          <Text variant="label" style={{ flex: 1 }}>
            Period
          </Text>
          <Text variant="label" tone="accent">
            {period.period === 'custom' && ready(period)
              ? `${longDate(period.from!)} to ${longDate(period.to!)}`
              : INSIGHT_PERIOD_LABEL[period.period]}
          </Text>
          <Ionicons name="chevron-forward" size={16} color={c.accent} />
        </Pressable>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          <Pill
            label="Everything"
            on={sections.length === every.length}
            onPress={() => {
              setMetrics([]);
              setSections(sections.length === every.length ? [first] : every);
            }}
          />
          {every.map((id) => (
            <Pill
              key={id}
              label={labelOf(id)}
              on={sections.includes(id)}
              onPress={() => {
                setMetrics([]);
                setSections(
                  sections.includes(id)
                    ? sections.filter((x) => x !== id)
                    : every.filter((x) => x === id || sections.includes(x)),
                );
              }}
            />
          ))}
        </View>
        {metrics.length ? (
          <Text variant="meta" tone="muted">
            This setup keeps {metrics.length} chosen figures. Changing the sections uses all of them
            again.
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text variant="label" style={{ flex: 1 }}>
            Compare with the period before
          </Text>
          <Switch
            value={compare}
            onValueChange={setCompare}
            accessibilityLabel="Compare with the period before"
          />
        </View>
      </Card>
      <Card title="Download and share">
        {access && !access.canExport ? <Text tone="muted">{access.exportReason}</Text> : null}
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {REPORT_FORMATS.map((f) => (
            <Button
              key={f}
              title={NAME[f]}
              accessibilityLabel={`Download ${NAME[f]}`}
              kind={f === 'pdf' ? 'primary' : 'quiet'}
              style={{ flex: 1 }}
              busy={busy === f}
              disabled={blocked || !access?.canExport}
              onPress={() =>
                void run(f, async () => {
                  const uri = await engine.makeInsightsReport(config, f, name);
                  await shareDocument(uri, MIME[f], name);
                })
              }
            />
          ))}
        </View>
        {error ? <Text tone="danger">{error}</Text> : null}
      </Card>
      <Card title="Saved reports" sub="The setup is kept, the numbers are always new">
        {saved.data?.items.length ? (
          saved.data.items.map((r) => (
            <View key={r.reportId} style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Pressable
                accessibilityRole="button"
                style={{ flex: 1, minHeight: 44, justifyContent: 'center' }}
                onPress={() => {
                  setLoaded(r);
                  setTitle(r.name);
                  setSections(r.config.sections.filter((id) => every.includes(id)));
                  setMetrics(r.config.metrics.filter((id) => metricOnSide(id, side)));
                  setCompare(r.config.compare);
                  setOwn({
                    over: sel,
                    sel: { period: r.config.period, from: r.config.from, to: r.config.to },
                  });
                }}
              >
                <Text
                  variant="label"
                  tone={loaded?.reportId === r.reportId ? 'accent' : 'default'}
                  numberOfLines={1}
                >
                  {r.name}
                </Text>
                <Text variant="meta" tone="subtle">
                  {INSIGHT_PERIOD_LABEL[r.config.period]}, {r.config.sections.length}{' '}
                  {r.config.sections.length === 1 ? 'section' : 'sections'}
                </Text>
              </Pressable>
              <Pressable
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={`Delete ${r.name}`}
                disabled={!!busy}
                onPress={() =>
                  confirmThen(
                    'Delete this saved report?',
                    r.name,
                    'Delete',
                    () =>
                      void run('delete', async () => {
                        await engine.insightsHub('DELETE', `reports/${r.reportId}`);
                        if (loaded?.reportId === r.reportId) setLoaded(null);
                        await saved.reload();
                      }),
                  )
                }
              >
                <Ionicons name="trash-outline" size={18} color={c.textMuted} />
              </Pressable>
            </View>
          ))
        ) : (
          <Text variant="meta" tone="muted">
            Nothing saved yet. You can keep up to {MAX_SAVED_REPORTS}.
          </Text>
        )}
        <Button
          title={loaded ? 'Save changes' : 'Save this setup'}
          kind="quiet"
          icon="bookmark-outline"
          busy={busy === 'save'}
          disabled={blocked}
          onPress={() =>
            void run('save', async () => {
              const r = await engine.insightsHub<SavedReport>(
                loaded ? 'PUT' : 'POST',
                loaded ? `reports/${loaded.reportId}` : 'reports',
                { name, config },
              );
              setLoaded(r);
              setTitle(r.name);
              await saved.reload();
            })
          }
        />
        {loaded ? (
          <Button
            title="Start a new one"
            kind="quiet"
            onPress={() => {
              setLoaded(null);
              setTitle('');
            }}
          />
        ) : null}
      </Card>
    </>
  );
}
