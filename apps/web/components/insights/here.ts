import * as c from '@sampledge/contracts';
import { isConnect } from '@/lib/connect-mode';

/**
 * What Insights counts on this page. SampConnect in a panel has no calls, groups, own posts or statuses, so
 * their sections and figures are left out there; everywhere else nothing changes.
 */
const NOT_IN_CONNECT = new Set<c.HubSectionId>([
  'calls',
  'groups',
  'content',
  'stories',
  'social',
  'engagement',
]);

export const sectionHere = (id: c.HubSectionId) => !isConnect() || !NOT_IN_CONNECT.has(id);
export const metricHere = (id: c.HubMetricId) =>
  sectionHere(c.hubMetric(id).section) && !(isConnect() && id === 'audienceEngaged');

export const hubSections = (side: c.HubSide) =>
  c.hubSections(side).filter((s) => sectionHere(s.id as c.HubSectionId));
export const sideMetrics = (section: c.HubDataSectionId, side: c.HubSide) =>
  c.sideMetrics(section, side).filter(metricHere);
export const sideTrends = (section: c.HubDataSectionId, side: c.HubSide) =>
  c.sideTrends(section, side).filter(metricHere);
export const sideStack = (section: c.HubDataSectionId, side: c.HubSide) => {
  const s = c.sideStack(section, side);
  const metrics = s?.metrics.filter(metricHere);
  return s && metrics?.length ? { ...s, metrics } : undefined;
};
export const sideSectionFigures = (side: c.HubSide) =>
  c
    .sideSectionFigures(side)
    .filter((x) => sectionHere(x.section))
    .map((x) => ({ ...x, ids: x.ids.filter(metricHere) }));

/** A section's answer without what does not exist here. */
export function dataHere(d: c.HubSectionData): c.HubSectionData {
  if (!isConnect()) return d;
  const { engagementMix: _, ...breakdowns } = d.breakdowns;
  return {
    ...d,
    metrics: Object.fromEntries(
      Object.entries(d.metrics).filter(([id]) => metricHere(id as c.HubMetricId)),
    ),
    breakdowns,
    findings: d.findings?.filter((f) => sectionHere(f.section)),
    notes: d.notes.filter((n) => !n.includes('Work Analytics')),
  };
}
