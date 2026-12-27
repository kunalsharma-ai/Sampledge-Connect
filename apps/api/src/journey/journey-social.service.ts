import { Injectable } from '@nestjs/common';
import {
  CheerSchema,
  CreateChallengeSchema,
  InviteSchema,
  JOURNEY_XP,
  JoinChallengeSchema,
  JourneyCircleSchema,
  ShareSchema,
  addDays,
  daysByHabit,
  journeyBadge,
  journeyDays,
  rate,
  readJourneyPrefs,
  refreshJourney,
  sumDays,
  type JourneyChallenge,
  type JourneyCircle,
  type JourneyPerson,
  type JourneyShare,
  type JourneyState,
  type VisionBoard,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  JourneyChallengeDoc,
  JourneyCircleDoc,
  JourneyFileDoc,
  JourneyHabitDoc,
  JourneyShareDoc,
} from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { RateLimitService } from '../redis/redis.module.js';
import {
  StreakPeople,
  ownerFrom,
  ownerKey,
  type Owner,
  type PersonCard,
} from '../streaks/people.service.js';
import { JourneyPolicyService } from './journey-policy.service.js';
import { JourneyStore, goalOut, type Me } from './journey-store.js';

const invalid = (message: string) => new AppError('VALIDATION_FAILED', message);
const MAX_PEOPLE = 500;
const PAGE = 30;
type Cards = Map<string, PersonCard>;

/**
 * What a person shares from My Journey (docs/my-journey.md → Sharing). Nothing is visible to
 * anyone until its owner names who sees it. A share holds only what it points at: what it says is
 * read from the owner's records each time, so making something private or deleting it ends it at
 * once. People are kept as owner keys because connections can be in any organization.
 */
@Injectable()
export class JourneySocial {
  constructor(
    private readonly db: TenantDb,
    private readonly store: JourneyStore,
    private readonly people: StreakPeople,
    private readonly network: NetworkTenant,
    private readonly policy: JourneyPolicyService,
    private readonly rateLimit: RateLimitService,
  ) {}

  private get col() {
    return this.db.journeyShared;
  }
  private person = (key: string, cards: Cards): JourneyPerson => {
    const c = cards.get(key);
    return {
      key,
      name: c && !c.gone ? c.name : 'Someone who left',
      avatarUrl: c && !c.gone ? c.avatarUrl : null,
    };
  };

  // ── Who can be asked ──

  /** Connections and colleagues: nobody else can be invited or shown anything. */
  async circleOf(ctx: TenantContext): Promise<JourneyPerson[]> {
    const me = await this.store.me(ctx);
    const v = await this.people.viewer(ctx, me.o);
    const netId = await this.network.id();
    const keys = new Set([...v.connected].slice(0, MAX_PEOPLE).map((id) => `${netId}:${id}`));
    if (v.home) {
      const [members, linked] = await Promise.all([
        this.db
          .for(v.home)
          .memberships.find({ role: { $ne: 'guest' } } as never, {
            projection: { userId: 1 },
            limit: MAX_PEOPLE,
          })
          .toArray(),
        (await this.network.scoped()).network_profiles
          .find({ homeTenantId: v.home }, { projection: { userId: 1, homeUserId: 1 } })
          .toArray(),
      ]);
      const net = new Map(linked.map((p) => [p.homeUserId, p.userId]));
      for (const m of members) {
        const id = net.get(m.userId);
        keys.add(id ? `${netId}:${id}` : `${v.home}:${m.userId}`);
      }
    }
    keys.delete(me.key);
    const cards = await this.people.cards([...keys]);
    return [...cards.values()]
      .filter((c) => !c.gone && !v.hidden.has(c.owner.userId))
      .map((c) => this.person(c.key, cards))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async assertInvitable(ctx: TenantContext, me: Me, keys: readonly string[]): Promise<void> {
    if (!keys.length) return;
    await this.rateLimit.consume('journey_social', me.key);
    const v = await this.people.viewer(ctx, me.o);
    const cards = await this.people.cards([...keys]);
    for (const k of keys) {
      const c = cards.get(k);
      const f = c && this.people.facts(v, c);
      if (!f || f.self || f.blocked || !(f.connected || f.colleague))
        throw invalid('Choose people you are connected to, or your colleagues');
    }
  }

  private async tell(
    me: Me,
    keys: readonly string[],
    subject: string,
    title: string,
    body: string,
  ): Promise<void> {
    const from = await this.people.card(me.o);
    for (const k of keys) {
      const o = ownerFrom(k);
      const p = await this.store.t(o).journey_profiles.findOne({ userId: o.userId });
      if (!readJourneyPrefs(p?.prefs).notify.social) continue;
      const actor = {
        userId: o.tenantId === me.o.tenantId ? me.o.userId : o.userId,
        name: from?.name ?? '',
        avatarUrl: from?.avatarUrl ?? null,
      };
      await this.store.notify(o, 'journey_social', subject, title, body, actor);
    }
  }
  private async ping(keys: Iterable<string>): Promise<void> {
    await Promise.all(
      [...new Set(keys)].slice(0, 100).map((k) => this.store.ping(ownerFrom(k), 'social')),
    );
  }

  // ── Challenges ──

  /** For the overview: what waits for an answer, and how the running ones go. */
  async brief(me: Me): Promise<{ invites: number; challenges: JourneyChallenge[] }> {
    const [challenges, circles] = await Promise.all([
      this.col.challenges
        .find({ 'people.key': me.key, endDate: { $gte: addDays(me.today, -30) } })
        .limit(60)
        .toArray(),
      this.col.circles.countDocuments({
        people: { $elemMatch: { key: me.key, status: 'invited' } },
      }),
    ]);
    const all = challenges.map((c) => this.challengeOut(c, me, new Map()));
    return {
      invites: circles + all.filter((c) => c.status === 'invited' && c.endDate >= me.today).length,
      challenges: all.filter((c) => c.status === 'joined'),
    };
  }

  private challengeOut(c: JourneyChallengeDoc, me: Me, cards: Cards): JourneyChallenge {
    const mine = c.people.find((p) => p.key === me.key)!;
    const owner = c.ownerKey === me.key;
    const joined = c.people.filter((p) => p.status === 'joined');
    const shown = c.people.filter(
      (p) =>
        p.key === me.key ||
        (p.status === 'joined' && c.leaderboard) ||
        // Whoever invited sees who still has to answer.
        (p.status === 'invited' && owner),
    );
    return {
      challengeId: c._id,
      title: c.title,
      description: c.description,
      icon: c.icon,
      color: c.color,
      days: c.days,
      startDate: c.startDate,
      endDate: c.endDate,
      needDays: c.needDays,
      habit: c.habit,
      leaderboard: c.leaderboard,
      mine: owner,
      status: mine.status,
      habitId: mine.habitId,
      anonymous: mine.anonymous,
      myDays: mine.days,
      finished: !!mine.finishedAt,
      joined: joined.length,
      people: shown
        .map((p) => {
          const self = p.key === me.key;
          const hidden = p.anonymous && !self;
          const who = hidden
            ? { key: null, name: 'Somebody', avatarUrl: null }
            : this.person(p.key, cards);
          return {
            ...who,
            me: self,
            days: p.days,
            finished: !!p.finishedAt,
            status: p.status,
          };
        })
        .sort((a, b) => b.days - a.days || a.name.localeCompare(b.name)),
    };
  }
  async challenges(ctx: TenantContext): Promise<JourneyChallenge[]> {
    const me = await this.store.me(ctx);
    const rows = await this.col.challenges
      .find({ people: { $elemMatch: { key: me.key, status: { $in: ['invited', 'joined'] } } } })
      .sort({ endDate: -1 })
      .limit(100)
      .toArray();
    const cards = await this.people.cards(
      rows.flatMap((c) =>
        c.people.filter((p) => !p.anonymous || p.key === me.key).map((p) => p.key),
      ),
    );
    return rows.map((c) => this.challengeOut(c, me, cards));
  }
  async mineOne(me: Me, id: string): Promise<JourneyChallengeDoc> {
    const c = await this.col.challenges.findOne({ _id: id, 'people.key': me.key });
    if (!c) throw notFound('Challenge');
    return c;
  }
  async challenge(ctx: TenantContext, id: string): Promise<JourneyChallenge> {
    const me = await this.store.me(ctx);
    const c = await this.mineOne(me, id);
    return this.challengeOut(c, me, await this.people.cards(c.people.map((p) => p.key)));
  }
  async exists(id: string, me: Me): Promise<boolean> {
    const c = await this.col.challenges.findOne({ _id: id });
    if (c && c.ownerKey !== me.key) throw new AppError('CONFLICT', 'Try again');
    return !!c;
  }

  readChallenge(body: unknown, me: Me) {
    const c = parse(CreateChallengeSchema, body);
    if (c.startDate < addDays(me.today, -1) || c.startDate > addDays(me.today, 366))
      throw invalid('Start it today or later');
    return { ...c, invite: [...new Set(c.invite)].filter((k) => k !== me.key) };
  }
  readAnswer = (body: unknown) => parse(JoinChallengeSchema, body);

  async assertRoom(me: Me, max: number, others: number, people: number): Promise<void> {
    const running = await this.col.challenges.countDocuments({
      endDate: { $gte: me.today },
      people: { $elemMatch: { key: me.key, status: 'joined' } },
    });
    if (running >= max)
      throw invalid(`You can take part in up to ${max} challenges at once. Leave one first.`);
    if (others + 1 > people && others) throw invalid(`Up to ${people} people can take part`);
  }

  async createChallenge(
    me: Me,
    c: ReturnType<JourneySocial['readChallenge']>,
    habitId: string,
  ): Promise<void> {
    const { challengeId, invite, anonymous, habitId: own, ...rest } = c;
    void own;
    await this.col.challenges.insertOne({
      ...rest,
      _id: challengeId,
      tenantId: me.o.tenantId,
      ownerKey: me.key,
      endDate: addDays(c.startDate, c.days - 1),
      people: [
        { key: me.key, status: 'joined', anonymous, habitId, days: 0, finishedAt: null },
        ...invite.map((key) => ({
          key,
          status: 'invited' as const,
          anonymous: false,
          habitId: null,
          days: 0,
          finishedAt: null,
        })),
      ],
      createdAt: me.now,
    });
    await this.tell(
      me,
      invite,
      `journey:challenge:${challengeId}`,
      'Challenge',
      `Join me: ${c.title}`,
    );
    await this.ping(invite);
  }

  async invite(ctx: TenantContext, id: string, body: unknown): Promise<JourneyChallenge> {
    const { people } = parse(InviteSchema, body);
    const me = await this.store.me(ctx);
    const c = await this.mineOne(me, id);
    if (c.ownerKey !== me.key) throw notFound('Challenge');
    if (c.endDate < me.today) throw invalid('This challenge is over');
    const fresh = [...new Set(people)].filter(
      (k) =>
        k !== me.key &&
        !c.people.some((p) => p.key === k && p.status !== 'declined' && p.status !== 'left'),
    );
    const { people: max } = await this.policy.limits(ctx);
    const there = c.people.filter((p) => p.status === 'joined' || p.status === 'invited').length;
    if (there + fresh.length > max) throw invalid(`Up to ${max} people can take part`);
    await this.assertInvitable(ctx, me, fresh);
    for (const key of fresh) {
      await this.col.challenges.updateOne({ _id: id }, { $pull: { people: { key } } } as never);
      await this.col.challenges.updateOne({ _id: id, 'people.key': { $ne: key } }, {
        $push: {
          people: {
            key,
            status: 'invited',
            anonymous: false,
            habitId: null,
            days: 0,
            finishedAt: null,
          },
        },
      } as never);
    }
    await this.tell(me, fresh, `journey:challenge:${id}`, 'Challenge', `Join me: ${c.title}`);
    await this.ping([...fresh, me.key]);
    return this.challenge(ctx, id);
  }

  private setMine(id: string, me: Me, set: Record<string, unknown>) {
    return this.col.challenges.updateOne({ _id: id, 'people.key': me.key }, {
      $set: Object.fromEntries(Object.entries(set).map(([k, v]) => [`people.$.${k}`, v])),
    } as never);
  }
  async join(me: Me, c: JourneyChallengeDoc, habitId: string, anonymous: boolean): Promise<void> {
    await this.setMine(c._id, me, { status: 'joined', habitId, anonymous });
    await this.ping(c.people.map((p) => p.key));
  }
  async setAnonymous(me: Me, id: string, anonymous: boolean): Promise<void> {
    await this.setMine(id, me, { anonymous });
  }
  async leave(me: Me, c: JourneyChallengeDoc, answer: 'decline' | 'leave'): Promise<void> {
    await this.setMine(c._id, me, { status: answer === 'leave' ? 'left' : 'declined' });
    await this.unlink(me.o, c._id);
    await this.ping(c.people.filter((p) => p.status === 'joined').map((p) => p.key));
  }
  private unlink(o: Owner, challengeId: string) {
    return this.store
      .t(o)
      .journey_habits.updateMany({ userId: o.userId, challengeIds: challengeId }, {
        $pull: { challengeIds: challengeId },
      } as never);
  }
  async removeChallenge(ctx: TenantContext, id: string): Promise<void> {
    const me = await this.store.me(ctx);
    const c = await this.col.challenges.findOne({ _id: id, ownerKey: me.key });
    if (!c) return;
    await this.col.challenges.deleteOne({ _id: id });
    for (const p of c.people) if (p.habitId) await this.unlink(ownerFrom(p.key), id);
    await this.ping(c.people.map((p) => p.key));
  }

  /** Counts the person's finished days in each challenge the habit is part of. */
  async progress(me: Me, h: JourneyHabitDoc): Promise<void> {
    if (!h.challengeIds.length) return;
    const rows = await this.col.challenges
      .find({
        _id: { $in: h.challengeIds },
        people: { $elemMatch: { key: me.key, status: 'joined', habitId: h._id } },
      })
      .toArray();
    for (const c of rows) {
      const days = await this.store.t(me.o).journey_habit_days.countDocuments({
        habitId: h._id,
        done: true,
        date: { $gte: c.startDate, $lte: c.endDate },
      });
      const mine = c.people.find((p) => p.key === me.key)!;
      const finished = days >= c.needDays;
      if (days === mine.days && finished === !!mine.finishedAt) continue;
      await this.setMine(c._id, me, {
        days,
        finishedAt: finished ? (mine.finishedAt ?? me.now) : null,
      });
      const key = `challenge:${c._id}`;
      if (finished && !mine.finishedAt) {
        const fresh = await this.store.count(me, {
          key,
          title: c.title,
          icon: c.icon,
          xp: JOURNEY_XP.challenge,
          counts: { challenge: 1 },
          day: me.today,
        });
        if (fresh)
          await this.store.celebrate(me, {
            id: key,
            kind: 'challenge',
            title: 'Challenge finished',
            text: c.title,
            icon: c.icon,
          });
      } else if (!finished && mine.finishedAt) await this.store.uncount(me, key);
      if (c.leaderboard)
        await this.ping(
          c.people.filter((p) => p.status === 'joined' && p.key !== me.key).map((p) => p.key),
        );
    }
  }

  // ── Circles ──

  private circleOut(c: JourneyCircleDoc, me: Me, cards: Cards): JourneyCircle {
    return {
      circleId: c._id,
      name: c.name,
      icon: c.icon,
      mine: c.ownerKey === me.key,
      status: c.people.find((p) => p.key === me.key)?.status ?? 'invited',
      people: c.people.map((p) => ({ ...this.person(p.key, cards), status: p.status })),
    };
  }
  async circles(ctx: TenantContext): Promise<JourneyCircle[]> {
    const me = await this.store.me(ctx);
    const rows = await this.col.circles.find({ 'people.key': me.key }).limit(50).toArray();
    const cards = await this.people.cards(rows.flatMap((c) => c.people.map((p) => p.key)));
    return rows.map((c) => this.circleOut(c, me, cards));
  }
  /** New, or changed by its owner: people taken off no longer see what was shared to it. */
  async saveCircle(ctx: TenantContext, id: string | null, body: unknown): Promise<JourneyCircle[]> {
    const r = parse(JourneyCircleSchema, body);
    const me = await this.store.me(ctx);
    const had = id ? await this.col.circles.findOne({ _id: id, ownerKey: me.key }) : null;
    if (id && !had) throw notFound('Group');
    const want = [...new Set(r.people)].filter((k) => k !== me.key);
    const { people: max } = await this.policy.limits(ctx);
    if (want.length + 1 > max) throw invalid(`A group holds up to ${max} people`);
    if (!had && (await this.col.circles.countDocuments({ ownerKey: me.key })) >= 20)
      throw invalid('You can have up to 20 groups');
    const fresh = want.filter((k) => !had?.people.some((p) => p.key === k));
    await this.assertInvitable(ctx, me, fresh);
    const people: JourneyCircleDoc['people'] = [
      { key: me.key, status: 'joined' },
      ...want.map(
        (key) => had?.people.find((p) => p.key === key) ?? { key, status: 'invited' as const },
      ),
    ];
    const _id = had?._id ?? newId();
    if (had)
      await this.col.circles.updateOne({ _id }, { $set: { name: r.name, icon: r.icon, people } });
    else
      await this.col.circles.insertOne({
        _id,
        tenantId: me.o.tenantId,
        ownerKey: me.key,
        name: r.name,
        icon: r.icon,
        people,
        createdAt: me.now,
      });
    await this.tell(me, fresh, `journey:circle:${_id}`, 'Accountability group', `Join ${r.name}`);
    await this.ping([...people, ...(had?.people ?? [])].map((p) => p.key));
    return this.circles(ctx);
  }
  async answerCircle(ctx: TenantContext, id: string, join: boolean): Promise<void> {
    const me = await this.store.me(ctx);
    const c = await this.col.circles.findOne({ _id: id, 'people.key': me.key });
    if (!c) throw notFound('Group');
    if (join)
      await this.col.circles.updateOne({ _id: id, 'people.key': me.key }, {
        $set: { 'people.$.status': 'joined' },
      } as never);
    else if (c.ownerKey === me.key) await this.dropCircle(c);
    else
      await this.col.circles.updateOne({ _id: id }, {
        $pull: { people: { key: me.key } },
      } as never);
    await this.ping(c.people.map((p) => p.key));
  }
  private async dropCircle(c: JourneyCircleDoc) {
    await this.col.circles.deleteOne({ _id: c._id });
    await this.col.shares.updateMany({ circles: c._id }, { $pull: { circles: c._id } } as never);
    await this.col.shares.deleteMany({ people: { $size: 0 }, circles: { $size: 0 } } as never);
  }

  // ── Shares ──

  private async mineCircles(me: Me): Promise<string[]> {
    return (
      await this.col.circles
        .find(
          { people: { $elemMatch: { key: me.key, status: 'joined' } } },
          { projection: { _id: 1 } },
        )
        .toArray()
    ).map((c) => c._id);
  }
  private async visible(me: Me, extra: object = {}) {
    return {
      $or: [
        { fromKey: me.key },
        { people: me.key },
        { circles: { $in: await this.mineCircles(me) } },
      ],
      ...extra,
    };
  }
  private async hidden(ctx: TenantContext, me: Me): Promise<Set<string>> {
    return (await this.people.viewer(ctx, me.o)).hidden;
  }

  /** What a share says right now, or null when its owner took it back in any way. */
  private async read(
    s: JourneyShareDoc,
    owners: Map<string, Promise<JourneyState | null>>,
  ): Promise<Pick<JourneyShare, 'title' | 'detail' | 'icon' | 'color' | 'percent'> | null> {
    const o = ownerFrom(s.fromKey);
    if (s.kind === 'board') {
      const b = await this.store
        .t(o)
        .journey_boards.findOne({ _id: s.ref, userId: o.userId, visibility: 'shared' });
      return b
        ? { title: b.title, detail: 'Vision board', icon: '🖼️', color: '#8b5cf6', percent: null }
        : null;
    }
    let p = owners.get(s.fromKey);
    if (!p) owners.set(s.fromKey, (p = this.publicState(o)));
    const st = await p;
    if (!st) return null;
    const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
    switch (s.kind) {
      case 'habit': {
        const h = st.habits.find((x) => x.habitId === s.ref && x.visibility === 'shared');
        if (!h) return null;
        const { current, total, unit } = h.streak;
        return {
          title: h.name,
          detail: `${plural(current, unit)} in a row, done ${plural(total, 'time')}`,
          icon: h.icon,
          color: h.color,
          percent: null,
        };
      }
      case 'goal': {
        const g = st.goals.find((x) => x.goalId === s.ref && x.visibility === 'shared');
        if (!g) return null;
        const done = g.milestones.filter((m) => m.done).length;
        return {
          title: g.title,
          detail:
            g.status === 'done'
              ? 'Goal reached'
              : g.milestones.length
                ? `${done} of ${plural(g.milestones.length, 'milestone')}`
                : 'Goal in progress',
          icon: g.icon,
          color: g.color,
          percent: g.progress,
        };
      }
      case 'badge': {
        const b = journeyBadge(s.ref);
        if (!b || !st.badges.some((x) => x.id === b.id)) return null;
        return { title: b.name, detail: b.how, icon: b.icon, color: b.color, percent: null };
      }
      case 'streak':
        return {
          title: `${st.streak.current}-day streak`,
          detail: `Longest: ${plural(st.streak.longest, 'day')}`,
          icon: '🔥',
          color: '#f97316',
          percent: null,
        };
      case 'progress': {
        const rows = journeyDays(
          st.habits,
          daysByHabit(st.days),
          addDays(st.today, -6),
          st.today,
          st.today,
          st.prefs.restDays,
        );
        const sum = sumDays(rows);
        return {
          title: 'My last 7 days',
          detail: `${sum.done} of ${plural(sum.planned, 'habit')} done`,
          icon: '📈',
          color: '#10b981',
          percent: rate(sum.done, sum.planned),
        };
      }
      case 'wrapped': {
        const [r] = await this.store
          .t(o)
          .journey_events.aggregate<{ habits: number; goals: number }>([
            {
              $match: {
                userId: o.userId,
                off: false,
                day: { $gte: `${s.ref}-01-01`, $lte: `${s.ref}-12-31` },
              },
            },
            {
              $group: {
                _id: null,
                habits: { $sum: '$counts.habit' },
                goals: { $sum: '$counts.goal' },
              },
            },
          ])
          .toArray();
        return {
          title: `My Year Wrapped ${s.ref}`,
          detail: `${plural(r?.habits ?? 0, 'habit day')}, ${plural(r?.goals ?? 0, 'goal')} reached`,
          icon: '🎁',
          color: '#d4a017',
          percent: null,
        };
      }
    }
  }
  /** Only what the switch above reads; nothing else of a person leaves this service. */
  private async publicState(o: Owner): Promise<JourneyState | null> {
    if (!(await this.store.t(o).journey_profiles.findOne({ userId: o.userId }))) return null;
    const me = await this.store.of(o);
    const [docs, days, goals] = await Promise.all([
      this.store.habits(o),
      this.store.days(o, this.store.recentFrom(me.today)),
      this.store.goals(o),
    ]);
    const by = daysByHabit(days);
    const habits = docs.map((d) => this.store.liveHabit(d, by.get(d._id) ?? new Map(), me));
    return refreshJourney({
      today: me.today,
      prefs: me.prefs,
      habits,
      days,
      goals: goals.map(goalOut),
      streak: this.store.liveStreak(me, habits, days),
      badges: me.profile.badges.map((b) => ({ id: b.id, at: '' })),
    } as unknown as JourneyState);
  }

  async shares(
    ctx: TenantContext,
    q: Record<string, unknown>,
  ): Promise<{ items: JourneyShare[]; next: string | null }> {
    const me = await this.store.me(ctx);
    const before = typeof q.before === 'string' ? new Date(q.before) : null;
    const rows = await this.col.shares
      .find(
        await this.visible(
          me,
          before && !Number.isNaN(before.getTime()) ? { createdAt: { $lt: before } } : {},
        ),
      )
      .sort({ createdAt: -1 })
      .limit(PAGE)
      .toArray();
    return {
      items: await this.sharesOut(ctx, me, rows),
      next: rows.length === PAGE ? rows.at(-1)!.createdAt.toISOString() : null,
    };
  }
  private async sharesOut(
    ctx: TenantContext,
    me: Me,
    rows: JourneyShareDoc[],
  ): Promise<JourneyShare[]> {
    const [hidden, cards] = await Promise.all([
      this.hidden(ctx, me),
      this.people.cards(rows.flatMap((s) => [s.fromKey, ...s.cheers.map((c) => c.key)])),
    ]);
    const owners = new Map<string, Promise<JourneyState | null>>();
    const out: JourneyShare[] = [];
    for (const s of rows) {
      const from = cards.get(s.fromKey);
      if (!from || from.gone || hidden.has(from.owner.userId)) continue;
      const what = await this.read(s, owners);
      if (!what) continue;
      const mine = s.fromKey === me.key;
      out.push({
        ...what,
        shareId: s._id,
        kind: s.kind,
        ref: s.ref,
        from: this.person(s.fromKey, cards),
        mine,
        message: s.message,
        cheers: s.cheers
          .filter((c) => !hidden.has(ownerFrom(c.key).userId))
          .map((c) => ({
            person: this.person(c.key, cards),
            emoji: c.emoji,
            text: c.text,
            me: c.key === me.key,
          })),
        sentTo: mine ? s.people.length + s.circles.length : 0,
        createdAt: s.createdAt.toISOString(),
      });
    }
    return out;
  }

  async share(ctx: TenantContext, body: unknown): Promise<JourneyShare> {
    const r = parse(ShareSchema, body);
    const me = await this.store.me(ctx);
    const again = await this.col.shares.findOne({ _id: r.shareId });
    if (again) {
      if (again.fromKey !== me.key) throw new AppError('CONFLICT', 'Try again');
      return (await this.sharesOut(ctx, me, [again]))[0]!;
    }
    const people = [...new Set(r.people)].filter((k) => k !== me.key);
    const circles = [...new Set(r.circles)];
    const { people: max } = await this.policy.limits(ctx);
    if (people.length > max) throw invalid(`Choose up to ${max} people`);
    const mineCircles = await this.mineCircles(me);
    if (circles.some((c) => !mineCircles.includes(c))) throw invalid('Choose one of your groups');
    if (!people.length && !circles.length) throw invalid('Choose who sees it');
    await this.assertInvitable(ctx, me, people);
    const t = this.store.t(me.o);
    const own = { _id: r.ref, userId: me.o.userId };
    // Sharing something is what makes it visible; its owner can make it private again any time.
    const open = { $set: { visibility: 'shared' as const } };
    if (r.kind === 'habit' || r.kind === 'goal' || r.kind === 'board') {
      const u =
        r.kind === 'habit'
          ? await t.journey_habits.updateOne(own, open)
          : r.kind === 'goal'
            ? await t.journey_goals.updateOne(own, open)
            : await t.journey_boards.updateOne(own, open);
      if (!u.matchedCount) throw notFound('That');
    }
    if (r.kind === 'badge' && !me.profile.badges.some((b) => b.id === r.ref))
      throw invalid('You have not earned that badge yet');
    if (r.kind === 'wrapped' && (!/^20\d\d$/.test(r.ref) || r.ref > me.today.slice(0, 4)))
      throw invalid('Choose a year');
    const doc: JourneyShareDoc = {
      _id: r.shareId,
      tenantId: me.o.tenantId,
      fromKey: me.key,
      kind: r.kind,
      ref: r.kind === 'streak' || r.kind === 'progress' ? '' : r.ref,
      message: r.message,
      people,
      circles,
      cheers: [],
      createdAt: me.now,
    };
    await this.col.shares.insertOne(doc);
    const [out] = await this.sharesOut(ctx, me, [doc]);
    if (!out) throw notFound('That');
    const to = await this.receivers(doc);
    await this.tell(
      me,
      to,
      `journey:share:${doc._id}`,
      'Shared with you',
      `${out.icon} ${out.title}`,
    );
    await this.ping([...to, me.key]);
    return out;
  }
  private async receivers(s: JourneyShareDoc): Promise<string[]> {
    const circles = s.circles.length
      ? await this.col.circles.find({ _id: { $in: s.circles } }).toArray()
      : [];
    return [
      ...new Set([
        ...s.people,
        ...circles.flatMap((c) => c.people.filter((p) => p.status === 'joined').map((p) => p.key)),
      ]),
    ].filter((k) => k !== s.fromKey);
  }
  private async one(ctx: TenantContext, me: Me, id: string): Promise<JourneyShareDoc> {
    const s = await this.col.shares.findOne(await this.visible(me, { _id: id }));
    if (!s || (await this.hidden(ctx, me)).has(ownerFrom(s.fromKey).userId))
      throw notFound('Share');
    return s;
  }
  /** One share with its board, for whoever it was shared with. */
  async open(
    ctx: TenantContext,
    id: string,
  ): Promise<{ share: JourneyShare; board: VisionBoard | null }> {
    const me = await this.store.me(ctx);
    const s = await this.one(ctx, me, id);
    const [share] = await this.sharesOut(ctx, me, [s]);
    if (!share) throw notFound('Share');
    if (s.kind !== 'board') return { share, board: null };
    const o = ownerFrom(s.fromKey);
    const b = await this.store
      .t(o)
      .journey_boards.findOne({ _id: s.ref, userId: o.userId, visibility: 'shared' });
    return {
      share,
      board: b && {
        boardId: b._id,
        title: b.title,
        layout: b.layout,
        // Which goals the pictures belong to stays with the owner.
        items: b.items.map((i) => ({ ...i, goalId: null })),
        visibility: b.visibility,
        createdAt: b.createdAt.toISOString(),
        updatedAt: b.updatedAt.toISOString(),
      },
    };
  }
  async cheer(ctx: TenantContext, id: string, body: unknown): Promise<JourneyShare> {
    const { emoji, text } = parse(CheerSchema, body);
    const me = await this.store.me(ctx);
    await this.rateLimit.consume('journey_social', me.key);
    const s = await this.one(ctx, me, id);
    if (s.fromKey === me.key) throw invalid('Cheers are for the people you share with');
    await this.col.shares.updateOne({ _id: id }, { $pull: { cheers: { key: me.key } } } as never);
    if (emoji) {
      await this.col.shares.updateOne({ _id: id, 'cheers.key': { $ne: me.key } }, {
        $push: { cheers: { key: me.key, emoji, text, at: me.now } },
      } as never);
      await this.tell(
        me,
        [s.fromKey],
        `journey:cheer:${id}`,
        'Cheered you on',
        text ? `${emoji} ${text}` : emoji,
      );
    }
    await this.ping([s.fromKey, me.key]);
    const [out] = await this.sharesOut(ctx, me, [await this.one(ctx, me, id)]);
    if (!out) throw notFound('Share');
    return out;
  }
  /** Its owner takes it back from everyone; anyone else only removes it for themselves. */
  async unshare(ctx: TenantContext, id: string): Promise<void> {
    const me = await this.store.me(ctx);
    const s = await this.col.shares.findOne(await this.visible(me, { _id: id }));
    if (!s) return;
    if (s.fromKey === me.key) {
      await this.col.shares.deleteOne({ _id: id });
      await this.ping([...(await this.receivers(s)), me.key]);
    } else {
      if (!s.people.includes(me.key))
        throw invalid('This came through a group. Leave the group to stop seeing it.');
      await this.col.shares.updateOne({ _id: id }, { $pull: { people: me.key } } as never);
    }
  }

  /** A picture on a board that is shared with the caller at this moment. */
  async maySeeFile(ctx: TenantContext, me: Me, f: JourneyFileDoc): Promise<boolean> {
    const boardId = f.ref?.startsWith('board:') ? f.ref.slice(6) : null;
    if (!boardId) return false;
    const o = { tenantId: f.tenantId, userId: f.userId };
    if ((await this.hidden(ctx, me)).has(o.userId)) return false;
    const [share, board] = await Promise.all([
      this.col.shares.findOne(
        await this.visible(me, { kind: 'board', ref: boardId, fromKey: ownerKey(o) }),
      ),
      this.store.t(o).journey_boards.findOne({
        _id: boardId,
        userId: o.userId,
        visibility: 'shared',
      }),
    ]);
    return !!share && !!board;
  }

  /** The person leaves everything; what others still use goes on without them. */
  async forget(key: string): Promise<void> {
    await this.col.shares.deleteMany({ fromKey: key });
    await this.col.shares.updateMany(
      { $or: [{ people: key }, { 'cheers.key': key }] } as never,
      { $pull: { people: key, cheers: { key } } } as never,
    );
    for (const c of await this.col.challenges.find({ 'people.key': key }).toArray()) {
      const next = c.people.find((p) => p.key !== key && p.status === 'joined');
      if (c.ownerKey === key && !next) await this.col.challenges.deleteOne({ _id: c._id });
      else
        await this.col.challenges.updateOne({ _id: c._id }, {
          $pull: { people: { key } },
          ...(c.ownerKey === key ? { $set: { ownerKey: next!.key } } : {}),
        } as never);
    }
    for (const c of await this.col.circles.find({ 'people.key': key }).toArray()) {
      const next = c.people.find((p) => p.key !== key && p.status === 'joined');
      if (c.ownerKey === key && !next) await this.dropCircle(c);
      else
        await this.col.circles.updateOne({ _id: c._id }, {
          $pull: { people: { key } },
          ...(c.ownerKey === key ? { $set: { ownerKey: next!.key } } : {}),
        } as never);
    }
  }
}
