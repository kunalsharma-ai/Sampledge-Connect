import {
  REPORT_PERIODS,
  REPORT_PERIOD_LABELS,
  dayName,
  reportChangeText,
  reportTone,
  reportValue,
  type BusinessReport,
  type BusinessReportsHome,
  type ReportMetric,
  type ReportPart,
  type ReportPeriod,
} from '@sampledge/contracts';
import { Stack, router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Card, Pill, PillRow, businessStyles as bs } from '../../components/BusinessBits';
import { LineChartM } from '../../components/InsightCharts';
import { SmallButton } from '../../components/NetworkBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { shareDocument } from '../../lib/localFiles';
import { useBusinessAct, useBusinessMe, useBusinessPath } from '../../state/useBusiness';
import { useWorkspace } from '../../state/AppProvider';
import { space } from '../../theme/themes';

const R = '/v1/business/reports';
const MIME = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const;
/** The page of each section, and the module it needs. */
const PAGES: Record<string, { path: Href; module: string }> = {
  'business-inbox': { path: '/(tabs)/inbox' as Href, module: 'inbox' },
  crm: { path: '/(tabs)/business' as Href, module: 'crm' },
  orders: { path: '/business/orders' as Href, module: 'orders' },
  bookings: { path: '/business/bookings' as Href, module: 'bookings' },
  broadcasts: { path: '/business/broadcasts' as Href, module: 'broadcasts' },
  loyalty: { path: '/business/loyalty' as Href, module: 'loyalty' },
};
const PERIODS = REPORT_PERIODS.filter((p) => p !== 'custom');
const shortDay = (d: string) => dayName(d, { day: 'numeric', month: 'short' });

function Metric({ m, currency }: { m: ReportMetric; currency: string }) {
  const change = reportChangeText(m);
  const tone = reportTone(m);
  return (
    <View
      accessible
      style={{ flexDirection: 'row', gap: space.md, paddingVertical: 6, alignItems: 'center' }}
    >
      <Text style={{ flex: 1 }}>{m.label}</Text>
      <View style={{ alignItems: 'flex-end' }}>
        <Text variant="label">{reportValue(m.value, m.unit, currency)}</Text>
        {change ? (
          <Text
            variant="meta"
            tone={tone === 'bad' ? 'danger' : tone === 'good' ? 'accent' : 'subtle'}
          >
            {change}
          </Text>
        ) : m.before !== null ? (
          <Text variant="meta" tone="subtle">
            before {reportValue(m.before, m.unit, currency)}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** Business → Analytics & Reports on the phone (docs/business-reports.md). */
export default function ReportsScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const { engine } = useWorkspace();
  const act = useBusinessAct();
  const me = useBusinessMe();
  const [saved, setSaved] = useState<string | null>(params.id ?? null);
  const [period, setPeriod] = useState<ReportPeriod>('30');
  const [part, setPart] = useState<ReportPart | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const home = useBusinessPath<BusinessReportsHome>(`${R}/home`, [
    'reports',
    'orders',
    'bookings',
    'activities',
    'broadcasts',
  ]);
  const q = saved
    ? `id=${encodeURIComponent(saved)}`
    : `period=${period}${part ? `&parts=${part}` : ''}`;
  const report = useBusinessPath<BusinessReport>(`${R}?${q}`, ['reports']);
  const h = home.data;
  const r = report.data;
  const one = h?.saved.find((x) => x.id === saved);
  const share = async (format: keyof typeof MIME) => {
    if (!r) return;
    setBusy(format);
    try {
      const uri = await engine.businessFile(
        `${R}/file/${format}?${q}`,
        `${r.name.replace(/[^\p{L}\p{N} _-]+/gu, ' ').trim() || 'Report'} ${r.from} to ${r.to}.${format}`,
      );
      await shareDocument(uri, MIME[format], r.name);
    } catch (e) {
      Alert.alert('Not shared', (e as Error).message);
    }
    setBusy(null);
  };
  const sendNow = () =>
    Alert.alert('Send this report now?', 'It goes to everybody on its list.', [
      { text: 'Not now', style: 'cancel' },
      {
        text: 'Send',
        onPress: () =>
          void act<BusinessReportsHome>('POST', `${R}/saved/${saved}/send`, {}).then(
            (x) => {
              home.reload();
              const problem = x.saved.find((y) => y.id === saved)?.problem;
              Alert.alert(problem ? 'Not everything went out' : 'Sent', problem ?? undefined);
            },
            (e: Error) => Alert.alert('Not sent', e.message),
          ),
      },
    ]);
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Analytics & Reports' }} />
      <ScrollView
        contentContainerStyle={bs.body}
        refreshControl={
          <RefreshControl
            refreshing={false}
            onRefresh={() => {
              home.reload();
              report.reload();
            }}
          />
        }
      >
        {h && !saved && !part ? (
          <Card title="Waiting for you">
            {h.waiting.length ? (
              h.waiting.map((w) => {
                const page = PAGES[w.section];
                const open = page && me.modules.some((m) => m === page.module);
                return (
                  <Pressable
                    key={w.key}
                    disabled={!open}
                    accessibilityRole={open ? 'button' : 'text'}
                    onPress={() => page && router.push(page.path)}
                    style={{ flexDirection: 'row', minHeight: 44, alignItems: 'center' }}
                  >
                    <Text style={{ flex: 1 }}>{w.label}</Text>
                    <Text variant="label" tone={w.urgent ? 'danger' : 'default'}>
                      {w.count}
                    </Text>
                  </Pressable>
                );
              })
            ) : (
              <Text tone="muted">Nothing is waiting.</Text>
            )}
          </Card>
        ) : null}
        {h?.canManage ? (
          <View style={{ flexDirection: 'row' }}>
            <SmallButton
              title="Who changed what"
              onPress={() => router.push('/business/activity' as Href)}
            />
          </View>
        ) : null}
        {h?.saved.length ? (
          <PillRow label="Saved reports">
            <Pill label="Own look" on={!saved} onPress={() => setSaved(null)} />
            {h.saved.map((x) => (
              <Pill key={x.id} label={x.name} on={saved === x.id} onPress={() => setSaved(x.id)} />
            ))}
          </PillRow>
        ) : null}
        {!saved ? (
          <>
            <PillRow label="Period">
              {PERIODS.map((p) => (
                <Pill
                  key={p}
                  label={REPORT_PERIOD_LABELS[p]}
                  on={p === period}
                  onPress={() => setPeriod(p)}
                />
              ))}
            </PillRow>
            {h && h.parts.length > 1 ? (
              <PillRow label="Which numbers">
                <Pill label="Everything" on={!part} onPress={() => setPart(null)} />
                {h.parts.map((p) => (
                  <Pill key={p} label={PART_SHORT[p]} on={part === p} onPress={() => setPart(p)} />
                ))}
              </PillRow>
            ) : null}
          </>
        ) : null}
        {!r ? (
          <Text tone={report.error ? 'danger' : 'muted'}>{report.error ?? 'Counting…'}</Text>
        ) : (
          <>
            <Card title={r.name}>
              <Text variant="meta" tone="muted">
                {dayName(r.from, { day: 'numeric', month: 'long', year: 'numeric' })} to{' '}
                {dayName(r.to, { day: 'numeric', month: 'long', year: 'numeric' })}, compared with{' '}
                {shortDay(r.compareFrom)} to{' '}
                {dayName(r.compareTo, { day: 'numeric', month: 'short', year: 'numeric' })}
              </Text>
              {r.leftOut.length ? (
                <Text variant="meta" tone="muted">
                  Money in {r.leftOut.join(' and ')} is not included.
                </Text>
              ) : null}
              <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
                <SmallButton
                  title={busy === 'pdf' ? 'Making it…' : 'Share PDF'}
                  onPress={() => (busy ? undefined : void share('pdf'))}
                />
                <SmallButton
                  title={busy === 'xlsx' ? 'Making it…' : 'Share Excel'}
                  onPress={() => (busy ? undefined : void share('xlsx'))}
                />
                {one?.send && h?.canManage ? (
                  <SmallButton title="Email it now" onPress={sendNow} />
                ) : null}
              </View>
              {one?.problem ? <Text tone="danger">{one.problem}</Text> : null}
            </Card>
            {r.sections.map((s) => (
              <View key={s.part} style={{ gap: space.md }}>
                <Card title={s.label}>
                  {s.metrics.map((m) => (
                    <Metric key={m.key} m={m} currency={r.currency} />
                  ))}
                </Card>
                {s.series.slice(0, 1).map((x) => (
                  <Card key={x.key} title={`${x.label} by day`}>
                    <LineChartM
                      labels={r.days}
                      height={170}
                      formatLabel={shortDay}
                      formatValue={(n) => reportValue(n, x.unit, r.currency)}
                      series={[
                        { label: x.label, values: x.values, area: true },
                        { label: 'Before', values: x.before, dashed: true },
                      ]}
                    />
                  </Card>
                ))}
                {s.tables.map((t) => (
                  <Card key={t.key} title={t.title}>
                    {t.rows.map((row, i) => (
                      <View key={i} style={{ paddingVertical: 5 }}>
                        <Text>{String(row[0] ?? '–')}</Text>
                        <Text variant="meta" tone="muted">
                          {row
                            .slice(1)
                            .map(
                              (v, j) =>
                                `${t.head[j + 1]}: ${typeof v === 'number' ? reportValue(v, t.units[j] ?? null, r.currency) : (v ?? '–')}`,
                            )
                            .join(' · ')}
                        </Text>
                      </View>
                    ))}
                  </Card>
                ))}
              </View>
            ))}
          </>
        )}
        <Text variant="meta" tone="subtle" style={{ textAlign: 'center' }}>
          Own dates, choosing single numbers and reports by email are set up on a computer.
        </Text>
      </ScrollView>
    </Screen>
  );
}

const PART_SHORT: Record<ReportPart, string> = {
  customers: 'Customers',
  orders: 'Orders',
  bookings: 'Bookings',
  messages: 'Broadcasts',
  support: 'Support',
  loyalty: 'Loyalty',
};
