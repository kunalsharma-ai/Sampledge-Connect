import {
  hubMetric,
  hubValueText,
  insightChange,
  insightFormatLabel,
  type HubContentRow,
  type HubFinding,
  type HubGap,
  type HubMetricId,
  type HubMetricValue,
} from '@sampledge/contracts';
import type { Fact } from './hub-types.js';

/**
 * Smart insights (docs/insights.md → Smart insights): plain rules over the person's own numbers.
 * Each finding carries the figures behind it. A rule without enough data says what is missing
 * instead of guessing.
 */

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** A difference smaller than this is chance, not a pattern. */
const CLEAR = 1.2;
const MIN_POSTS = 5;

const hourText = (h: number) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
const n = (v: number) => (Math.round(v * 10) / 10).toLocaleString('en');
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const nameOf = (c: HubContentRow) =>
  c.text ? `“${c.text.length > 60 ? `${c.text.slice(0, 57)}…` : c.text}”` : 'A post';

const dayText = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });

/** The metrics whose change is worth a sentence, and where it leads. */
const WATCHED: [HubMetricId, HubFinding['area']][] = [
  ['followersGained', 'growth'],
  ['profileVisits', 'networking'],
  ['searchAppearances', 'networking'],
  ['connectionsGained', 'networking'],
  ['postImpressions', 'content'],
  ['engagements', 'engagement'],
  ['comments', 'engagement'],
  ['storyViews', 'content'],
  ['meaningfulConversations', 'activity'],
  ['meetingsAttended', 'activity'],
  ['tasksCompleted', 'activity'],
];

export function findingsOf(facts: {
  social: Fact | null;
  messaging: Fact;
  calls: Fact;
  productivity: Fact;
  progress: Fact;
  tasks: Fact;
}): { findings: HubFinding[]; gaps: HubGap[] } {
  const findings: HubFinding[] = [];
  const gaps: HubGap[] = [];
  const metrics = Object.assign(
    {},
    facts.social?.metrics,
    facts.messaging.metrics,
    facts.calls.metrics,
    facts.tasks.metrics,
    facts.productivity.metrics,
    facts.progress.metrics,
  ) as Partial<Record<HubMetricId, HubMetricValue>>;
  const val = (id: HubMetricId) => metrics[id]?.value ?? 0;

  const content = facts.social?.content ?? [];
  const posts = content.filter((c) => c.subjectType === 'post' && !c.deleted);
  const publishing = facts.social?.publishing ?? [];

  if (facts.social) {
    const missing = (id: string, title: string, have: number) =>
      gaps.push({
        id,
        section: 'content',
        title,
        need: `Publish ${MIN_POSTS - have} more ${MIN_POSTS - have === 1 ? 'post' : 'posts'} in this period, or choose a longer one.`,
        have,
        target: MIN_POSTS,
      });

    // The part of the day whose posts get most interactions.
    if (publishing.length < MIN_POSTS)
      missing('publish-time', 'Your best time to publish', publishing.length);
    else {
      const PARTS = [
        ['at night', 0, 6],
        ['in the morning', 6, 12],
        ['in the afternoon', 12, 17],
        ['in the evening', 17, 24],
      ] as const;
      const rows = PARTS.map(([label, from, to]) => {
        const list = publishing.filter((p) => p.hour >= from && p.hour < to);
        return { label, posts: list.length, mean: avg(list.map((p) => p.engagements)) };
      }).filter((x) => x.posts >= 2);
      const best = rows.toSorted((a, b) => b.mean - a.mean)[0];
      const rest = best
        ? publishing.length > best.posts
          ? (avg(publishing.map((p) => p.engagements)) * publishing.length -
              best.mean * best.posts) /
            (publishing.length - best.posts)
          : null
        : null;
      if (best && rest !== null && best.mean > 0 && best.mean >= rest * CLEAR)
        findings.push({
          id: 'publish-time',
          tone: 'pattern',
          section: 'content',
          area: 'content',
          title: `Posts published ${best.label} do best`,
          detail: `They get ${n(best.mean)} interactions on average, compared with ${n(rest)} for your other posts.`,
          evidence: [
            { label: `Posts ${best.label}`, value: String(best.posts) },
            { label: 'Average there', value: n(best.mean) },
            { label: 'Average of the rest', value: n(rest) },
          ],
        });
    }

    // Formats.
    const formats = [...Map.groupBy(posts, (p) => p.format)]
      .map(([format, list]) => ({
        format,
        posts: list.length,
        mean: avg(list.map((c) => c.engagements)),
      }))
      .filter((f) => f.posts >= 2)
      .sort((a, b) => b.mean - a.mean);
    if (formats.length >= 2 && formats[0]!.mean >= Math.max(0.1, formats[1]!.mean * CLEAR)) {
      const [a, b] = formats as [(typeof formats)[0], (typeof formats)[0]];
      findings.push({
        id: 'best-format',
        tone: 'pattern',
        section: 'content',
        area: 'content',
        title: `${insightFormatLabel(a.format)} is your strongest format`,
        detail: `${n(a.mean)} interactions per post on average. Next is ${insightFormatLabel(b.format)} with ${n(b.mean)}.`,
        evidence: formats.slice(0, 3).map((f) => ({
          label: `${insightFormatLabel(f.format)} (${f.posts} posts)`,
          value: n(f.mean),
        })),
      });
    } else if (formats.length < 2)
      gaps.push({
        id: 'best-format',
        section: 'content',
        title: 'Your strongest format',
        need: 'Publish at least 2 posts in each of 2 formats, for example photos and polls.',
        have: formats.length,
        target: 2,
      });

    // Topics.
    const topics = facts.social.topics ?? [];
    const overall = avg(posts.map((p) => p.engagements));
    const topic = topics
      .filter((t) => t.posts >= 2 && t.posts < posts.length)
      .toSorted((a, b) => b.avgEngagements - a.avgEngagements)[0];
    if (topic && posts.length >= MIN_POSTS && topic.avgEngagements >= overall * CLEAR)
      findings.push({
        id: 'best-topic',
        tone: 'pattern',
        section: 'content',
        area: 'content',
        title: `#${topic.tag} brings more interaction`,
        detail: `Your posts with it get ${n(topic.avgEngagements)} interactions on average; all your posts get ${n(overall)}.`,
        evidence: [
          { label: 'Posts with it', value: String(topic.posts) },
          { label: 'Average with it', value: n(topic.avgEngagements) },
          { label: 'Average overall', value: n(overall) },
        ],
      });
    else if (!topics.some((t) => t.posts >= 2))
      gaps.push({
        id: 'best-topic',
        section: 'content',
        title: 'Topics your audience likes',
        need: 'Use the same hashtag on at least 2 posts, so topics can be compared.',
        have: Math.max(0, ...topics.map((t) => t.posts)),
        target: 2,
      });

    // A post that brought followers, and one that started a discussion.
    const magnet = posts.toSorted((a, b) => b.follows - a.follows)[0];
    if (magnet && magnet.follows > 0)
      findings.push({
        id: 'follower-post',
        tone: 'up',
        section: 'content',
        area: 'growth',
        title: `One post brought ${magnet.follows} new ${magnet.follows === 1 ? 'follower' : 'followers'}`,
        detail: `${nameOf(magnet)} was the last post they saw before following you.`,
        evidence: [
          { label: 'Follows within 24 hours', value: String(magnet.follows) },
          { label: 'People reached', value: n(magnet.reach) },
        ],
      });
    const talk = posts.toSorted((a, b) => b.comments - a.comments)[0];
    if (talk && talk.comments >= 3)
      findings.push({
        id: 'discussed-post',
        tone: 'up',
        section: 'content',
        area: 'engagement',
        title: 'Your most discussed post',
        detail: `${nameOf(talk)} got ${talk.comments} comments and replies.`,
        evidence: [
          { label: 'Comments', value: String(talk.comments) },
          { label: 'Reactions', value: String(talk.reactions) },
        ],
      });

    // When the audience is around.
    const grid = facts.social.heatmaps.audience?.grid ?? [];
    const total = grid.flat().reduce((a, b) => a + b, 0);
    if (total >= 20) {
      let top = { d: 0, h: 0, v: 0 };
      grid.forEach((row, d) => row.forEach((v, h) => v > top.v && (top = { d, h, v })));
      const byHour = Array.from({ length: 24 }, (_, h) =>
        grid.reduce((a, row) => a + (row[h] ?? 0), 0),
      );
      const hour = byHour.indexOf(Math.max(...byHour));
      findings.push({
        id: 'audience-time',
        tone: 'pattern',
        section: 'audience',
        area: 'engagement',
        title: `People interact with you most around ${hourText(hour)}`,
        detail: `The single busiest hour is ${DAYS[top.d]} at ${hourText(top.h)}.`,
        evidence: [
          { label: `Around ${hourText(hour)}`, value: n(byHour[hour]!) },
          { label: 'All interactions', value: n(total) },
        ],
      });
    } else
      gaps.push({
        id: 'audience-time',
        section: 'audience',
        title: 'When your audience is active',
        need: 'This needs 20 interactions with your profile, posts or stories.',
        have: total,
        target: 20,
      });

    // Stories that lose people.
    const run = (facts.social.storyRuns ?? []).find(
      (x) => (x.frames[0]?.viewers ?? 0) >= 5 && x.frames.at(-1)!.retained !== null,
    );
    if (run) {
      const last = run.frames.at(-1)!;
      if (last.retained! < 60)
        findings.push({
          id: 'story-drop',
          tone: 'idea',
          section: 'stories',
          area: 'content',
          title: 'Viewers left before your last story',
          detail: `On ${dayText(run.day)}, ${n(last.retained!)}% of the people who saw your first story also saw the last of ${run.frames.length}. Fewer stories a day may keep more of them.`,
          evidence: [
            { label: 'Viewers of the first', value: String(run.frames[0]!.viewers) },
            { label: 'Still there at the last', value: `${n(last.retained!)}%` },
          ],
        });
    }
  }

  // Changes since the previous period. Small numbers swing too much to mean anything.
  const changes = WATCHED.flatMap(([id, area]) => {
    const m = metrics[id];
    if (!m || m.value === null || !m.previous || m.previous < 5) return [];
    const c = insightChange(m.value, m.previous);
    return c !== null && Math.abs(c) >= 20 ? [{ id, area, c, m }] : [];
  }).sort((a, b) => Math.abs(b.c) - Math.abs(a.c));
  for (const { id, area, c, m } of changes.slice(0, 4)) {
    const info = hubMetric(id);
    findings.push({
      id: `change-${id}`,
      tone: c > 0 ? 'up' : 'down',
      section: info.section,
      area,
      title: `${info.label} ${c > 0 ? 'up' : 'down'} ${Math.abs(c).toLocaleString('en')}%`,
      detail: `${hubValueText(m.value, info.unit)} in this period, ${hubValueText(m.previous, info.unit)} in the one before.`,
      evidence: [
        { label: 'This period', value: hubValueText(m.value, info.unit) },
        { label: 'Previous period', value: hubValueText(m.previous, info.unit) },
      ],
    });
  }

  // Messaging.
  const sending = facts.messaging.heatmaps.sending?.grid ?? [];
  const sent = sending.flat().reduce((a, b) => a + b, 0);
  if (sent >= 30) {
    const byHour = Array.from({ length: 24 }, (_, h) =>
      sending.reduce((a, row) => a + (row[h] ?? 0), 0),
    );
    const from = byHour.reduce(
      (best, _, h) =>
        h <= 21 &&
        byHour[h]! + byHour[h + 1]! + byHour[h + 2]! >
          byHour[best]! + byHour[best + 1]! + byHour[best + 2]!
          ? h
          : best,
      0,
    );
    const inside = byHour[from]! + byHour[from + 1]! + byHour[from + 2]!;
    findings.push({
      id: 'message-time',
      tone: 'pattern',
      section: 'communication',
      area: 'activity',
      title: `You message most between ${hourText(from)} and ${hourText((from + 3) % 24)}`,
      detail: `${n((inside / sent) * 100)}% of the messages you sent fall in those three hours.`,
      evidence: [
        { label: 'In those hours', value: n(inside) },
        { label: 'All sent', value: n(sent) },
      ],
    });
  } else
    gaps.push({
      id: 'message-time',
      section: 'communication',
      title: 'Your busiest messaging hours',
      need: 'This needs 30 messages sent in the period.',
      have: sent,
      target: 30,
    });
  const wait = metrics.responseTime;
  if (wait?.value && wait.previous) {
    const c = insightChange(wait.value, wait.previous)!;
    if (Math.abs(c) >= 20)
      findings.push({
        id: 'response-time',
        tone: c < 0 ? 'up' : 'down',
        section: 'communication',
        area: 'activity',
        title: c < 0 ? 'You reply faster than before' : 'Your replies take longer than before',
        detail: `${hubValueText(wait.value, 'duration')} on average, ${hubValueText(wait.previous, 'duration')} in the period before.`,
        evidence: [
          { label: 'This period', value: hubValueText(wait.value, 'duration') },
          { label: 'Previous period', value: hubValueText(wait.previous, 'duration') },
        ],
      });
  }

  // Calls.
  const incoming = val('callsIncoming');
  if (incoming >= 5 && val('callsMissed') / incoming >= 0.3)
    findings.push({
      id: 'missed-calls',
      tone: 'idea',
      section: 'calls',
      area: 'activity',
      title: `You missed ${n((val('callsMissed') / incoming) * 100)}% of incoming calls`,
      detail: 'Calls has them all, so you can return the ones that matter.',
      evidence: [
        { label: 'Incoming', value: n(incoming) },
        { label: 'Missed', value: n(val('callsMissed')) },
      ],
    });

  // Productivity by weekday.
  const week = facts.productivity.breakdowns.weekdays?.items ?? [];
  const actions = week.reduce((a, b) => a + b.count, 0);
  const topDay = week.toSorted((a, b) => b.count - a.count)[0];
  if (actions >= 30 && topDay && topDay.count >= (actions / 7) * 1.3)
    findings.push({
      id: 'best-weekday',
      tone: 'pattern',
      section: 'productivity',
      area: 'activity',
      title: `${topDay.label} is your most active day`,
      detail: `${n((topDay.count / actions) * 100)}% of what you completed happened on a ${topDay.label}.`,
      evidence: [
        { label: topDay.label, value: n(topDay.count) },
        { label: 'All completed actions', value: n(actions) },
      ],
    });

  // Streaks.
  const current = val('streakCurrent');
  if (current >= 3 && current >= val('streakLongest'))
    findings.push({
      id: 'streak-record',
      tone: 'record',
      section: 'streaks',
      area: 'activity',
      title: `Your ${n(current)}-day streak is your longest ever`,
      detail: 'Every day you keep it going sets a new record.',
      evidence: [{ label: 'Current streak', value: `${n(current)} days` }],
    });

  const order: Record<HubFinding['tone'], number> = {
    record: 0,
    up: 1,
    pattern: 2,
    down: 3,
    idea: 4,
  };
  return { findings: findings.sort((a, b) => order[a.tone] - order[b.tone]), gaps };
}
