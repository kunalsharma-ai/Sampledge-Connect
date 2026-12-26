import { describe, expect, it } from 'vitest';
import {
  GOAL_METRICS,
  GoalInputSchema,
  HUB_SECTION_METRICS,
  HUB_STACKS,
  HUB_TRENDS,
  goalProgress,
  hubChange,
  hubHeadline,
  hubLiveChanges,
  hubUpdates,
  hubMetric,
  hubDataSections,
  hubSections,
  metricOnSide,
  reportSide,
  goalSide,
  rollupSeries,
  sideSectionFigures,
  sideMetrics,
  sideStack,
  smoothPath,
  sideTrends,
  SIDE_LEAD,
  type HubFinding,
  type HubSectionData,
} from './insights-hub.js';

describe('Insights hub catalogue', () => {
  it('only charts figures that exist, and explains each one', () => {
    const used = [
      ...Object.values(HUB_SECTION_METRICS).flat(),
      ...Object.values(HUB_TRENDS).flat(),
      ...Object.values(HUB_STACKS).flatMap((s) => s.metrics),
      ...GOAL_METRICS,
    ];
    for (const id of used) expect(hubMetric(id)?.how, id).toBeTruthy();
  });

  it('never shows a percentage against zero, and moves percentages in points', () => {
    expect(hubChange('messagesSent', { value: 5, previous: 0 })?.text).toBe('New');
    expect(hubChange('messagesSent', { value: 0, previous: 0 })?.text ?? '').not.toContain('+');
    expect(hubChange('messagesSent', { value: 5, previous: null })).toBeNull();
    expect(hubChange('messagesSent', { value: 15, previous: 10 })).toMatchObject({
      text: '+50%',
      good: true,
    });
    expect(hubChange('engagementRate', { value: 50, previous: 40 })?.text).toBe('+10 pts');
    // Fewer unfollows is good news.
    expect(hubChange('followersLost', { value: 1, previous: 2 })?.good).toBe(true);
  });

  it('adds counts up per week and keeps the last value of a level', () => {
    const days = [1, 2, 3, 4, 5, 6, 7, 8];
    const sum = (b: { value: number }[]) => b.reduce((t, x) => t + x.value, 0);
    expect(sum(rollupSeries('2026-12-01', days, 'week', false))).toBe(36);
    expect(rollupSeries('2026-12-01', days, 'week', true).at(-1)!.value).toBe(8);
  });

  it('works out a goal’s pace, deadline and status', () => {
    const g = {
      metric: 'messagesSent' as const,
      target: 100,
      startDay: '2026-12-01',
      endDay: '2026-12-10',
      pausedAt: null,
      achievedAt: null,
    };
    expect(goalProgress(g, 30, '2026-12-05')).toEqual({
      percent: 30,
      remaining: 70,
      daysLeft: 6,
      status: 'active',
      expected: 50,
    });
    expect(goalProgress(g, 100, '2026-12-05').status).toBe('achieved');
    expect(goalProgress(g, 99, '2026-12-11').status).toBe('missed');
    expect(goalProgress({ ...g, pausedAt: '2026-12-03' }, 9, '2026-12-05').status).toBe('paused');
    expect(
      GoalInputSchema.safeParse({ ...g, metric: 'responseTime', pausedAt: undefined }).success,
    ).toBe(false);
  });

  it('keeps work figures out of Connect and social figures out of Work', () => {
    const shown = (side: 'work' | 'social') => [
      ...SIDE_LEAD[side],
      ...sideSectionFigures(side).flatMap((c) => c.ids),
      ...hubDataSections(side).flatMap((id) => [
        ...sideMetrics(id, side),
        ...sideTrends(id, side),
        ...(sideStack(id, side)?.metrics ?? []),
      ]),
    ];
    const work = new Set<string>(shown('work'));
    const social = new Set<string>(shown('social'));
    for (const id of ['followers', 'postsPublished', 'storyViews', 'streakCurrent', 'pointsTotal'])
      expect(work.has(id), id).toBe(false);
    for (const id of ['tasksCompleted', 'approvalsDecided', 'meetingsAttended', 'meetingSeconds'])
      expect(social.has(id), id).toBe(false);
    expect(work.has('tasksCompleted') && work.has('meetingsAttended')).toBe(true);
    expect(social.has('followers') && social.has('streakCurrent')).toBe(true);
    // Every link from an overview leads somewhere on the same side.
    for (const side of ['work', 'social'] as const)
      for (const c of sideSectionFigures(side))
        expect(hubSections(side).some((s) => s.id === c.section)).toBe(true);
    // No figure is lost: each one has a side.
    for (const id of Object.values(HUB_SECTION_METRICS).flat())
      expect(metricOnSide(id, 'work') || metricOnSide(id, 'social'), id).toBe(true);
  });

  it('files older goals and reports under the side they are about', () => {
    expect(goalSide({ metric: 'tasksCompleted' })).toBe('work');
    expect(goalSide({ metric: 'followersGained' })).toBe('social');
    expect(goalSide({ metric: 'messagesSent', side: 'social' })).toBe('social');
    expect(reportSide({ sections: ['calls', 'productivity'] })).toBe('work');
    expect(reportSide({ sections: ['calls', 'audience'] })).toBe('social');
    const g = { target: 5, startDay: '2026-12-01', endDay: '2026-12-10' };
    expect(
      GoalInputSchema.safeParse({ ...g, metric: 'tasksCompleted', side: 'social' }).success,
    ).toBe(false);
  });

  it('labels every change and puts the clearest first', () => {
    const list = hubUpdates({
      comments: { value: 3, previous: 1 },
      postImpressions: { value: 400, previous: 200 },
      followersLost: { value: 6, previous: 2 },
      storyViews: { value: 5, previous: 0 },
      connections: { value: 9, previous: 9 },
      shares: { value: 0, previous: 0 },
      saves: { value: 4, previous: null },
    });
    expect(list[0]).toMatchObject({ id: 'postImpressions', kind: 'up', change: '+100%' });
    expect(Object.fromEntries(list.map((u) => [u.id, u.kind]))).toEqual({
      comments: 'up',
      postImpressions: 'up',
      followersLost: 'up',
      storyViews: 'new',
      connections: 'same',
    });
    expect(list.find((u) => u.id === 'followersLost')!.good).toBe(false);
    const head = hubHeadline(list);
    expect(head.title).toBe('3 figures up, 1 new, 1 unchanged');
    expect(head.detail).toContain('Post impressions, 400 (+100%)');
    expect(hubHeadline([], [{ title: 'Comments up 40%' } as HubFinding]).title).toBe(
      '1 thing worth knowing',
    );
    expect(hubHeadline([]).detail).toContain('Nothing to compare yet');
  });

  it('only calls something live when the same section and days were counted again', () => {
    const at = (value: number, to = '2026-12-26') =>
      ({
        section: 'social',
        side: 'social',
        social: 'linked',
        range: { from: '2026-12-01', to },
        metrics: { reactions: { value, previous: 1 }, comments: { value: 2, previous: 1 } },
      }) as unknown as HubSectionData;
    expect(hubLiveChanges(at(4), at(6)).map((c) => c.text)).toEqual(['Likes & reactions +2']);
    expect(hubLiveChanges(at(6), at(5))[0]!.text).toBe('Likes & reactions -1');
    expect(hubLiveChanges(at(4), at(6, '2026-12-27'))).toEqual([]);
    expect(hubLiveChanges(null, at(6))).toEqual([]);
  });

  it('draws a curve that never leaves the range of its points', () => {
    const d = smoothPath([
      [0, 10],
      [1, 0],
      [2, 0],
      [3, 8],
    ]);
    const ys = [...d.matchAll(/,(-?[\d.]+)/g)].map((m) => Number(m[1]));
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ys)).toBeLessThanOrEqual(10);
    expect(smoothPath([])).toBe('');
  });
});
