import {
  CRM_REPORT_DAYS,
  LEAD_SOURCE_LABELS,
  dealTotals,
  type CrmReport,
} from '@sampledge/contracts';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useBusinessPath } from '../state/useBusiness';
import { space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Card, Pill, businessStyles as bs } from './BusinessBits';
import { Text } from './Text';

const PERIOD: Record<number, string> = { 30: '30 days', 90: '90 days', 365: 'Year' };
const sum = (m: Record<string, number>) => (Object.keys(m).length ? dealTotals(m) : '–');

function Line({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.md, paddingVertical: 5 }}>
      <View style={{ flex: 1 }}>
        <Text>{label}</Text>
        {hint ? (
          <Text variant="meta" tone="subtle">
            {hint}
          </Text>
        ) : null}
      </View>
      <Text variant="label" style={{ textAlign: 'right', flexShrink: 1 }}>
        {value}
      </Text>
    </View>
  );
}

/** CRM → Reports on the phone: the same numbers as on the web (docs/business.md). */
export function CrmReports() {
  const { theme } = useTheme();
  const c = theme.colors;
  const [days, setDays] = useState<number>(30);
  const r = useBusinessPath<CrmReport>(`/v1/business/crm/reports?days=${days}`, [
    'contacts',
    'deals',
    'pipeline',
    'activities',
  ]);
  const x = r.data;
  const month = (m: string | null) =>
    m
      ? new Date(`${m}-15T12:00:00`).toLocaleDateString(undefined, {
          month: 'long',
          year: 'numeric',
        })
      : 'No closing date';
  const empty = (text: string) => (
    <Text variant="meta" tone="subtle">
      {text}
    </Text>
  );
  return (
    <ScrollView
      contentContainerStyle={[bs.body, { paddingTop: 0 }]}
      refreshControl={
        <RefreshControl refreshing={false} onRefresh={r.reload} tintColor={c.accent} />
      }
    >
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {CRM_REPORT_DAYS.map((d) => (
          <Pill key={d} label={PERIOD[d]!} on={d === days} onPress={() => setDays(d)} />
        ))}
      </View>
      {!x ? (
        <Text tone={r.error ? 'danger' : 'muted'}>{r.error ?? 'Counting…'}</Text>
      ) : (
        <>
          <Card title="In this period">
            <Line
              label="New contacts"
              value={String(x.leads.added)}
              hint={`${x.leads.customers} already customers`}
            />
            <Line
              label="Deals won"
              value={String(x.deals.won)}
              hint={
                x.deals.winRate === null
                  ? 'No deal was closed'
                  : `${x.deals.winRate}% of ${x.deals.won + x.deals.lost} closed`
              }
            />
            <Line label="Won value" value={sum(x.deals.wonValue)} />
            <Line label="Days to win" value={x.deals.daysToWin?.toString() ?? '–'} />
            <Line label="Repeat customers" value={String(x.leads.repeat)} />
          </Card>
          <Card title="Forecast">
            {empty('Likely = value × the chance of the stage')}
            {x.forecast.map((f) => (
              <Line
                key={f.month ?? 'none'}
                label={month(f.month)}
                value={sum(f.weighted)}
                hint={`${f.count} deal${f.count === 1 ? '' : 's'}, ${sum(f.value)} in all`}
              />
            ))}
            {x.forecast.length ? null : empty('No open deals.')}
          </Card>
          <Card title="Open deals by stage">
            {x.stages.map((s) => (
              <Line
                key={s.id}
                label={s.name}
                value={String(s.count)}
                hint={`${s.probability}% chance${s.count ? ` · ${sum(s.value)}` : ''}`}
              />
            ))}
          </Card>
          <Card title="Where contacts come from">
            {x.sources.map((s) => (
              <Line
                key={s.source}
                label={LEAD_SOURCE_LABELS[s.source]}
                value={String(s.added)}
                hint={`${s.customers} customers now · won ${sum(s.wonValue)}`}
              />
            ))}
            {x.sources.length ? null : empty('Nobody was added in this period.')}
          </Card>
          <Card title="Why deals were lost">
            {x.lostReasons.map((l) => (
              <Line key={l.reason} label={l.reason} value={String(l.count)} />
            ))}
            {x.lostReasons.length ? null : empty('No deal was lost in this period.')}
          </Card>
          <Card title="Team">
            {x.team.map((m) => (
              <Line
                key={m.person?.userId ?? 'nobody'}
                label={m.person?.displayName ?? 'Nobody'}
                value={sum(m.wonValue)}
                hint={`${m.won} won · ${m.lost} lost · ${m.open} open · ${m.contacts} contacts${m.overdue ? ` · ${m.overdue} late follow-ups` : ''}`}
              />
            ))}
          </Card>
        </>
      )}
    </ScrollView>
  );
}
