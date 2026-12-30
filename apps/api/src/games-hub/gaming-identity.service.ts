import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  cleanGamerName,
  gamerNameKey,
  gamingNameIdeas,
  gamingNameProblem,
  matchTextProblem,
  playerIdFrom,
  type GamingNameCheck,
  type GamingNameState,
  type PlayerCardPrefs,
} from '@sampledge/contracts';
import { MongoServerError } from 'mongodb';
import { AppError } from '../common/errors.js';
import type { GamingIdentityDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { EngagementService } from '../streaks/engagement.service.js';

export const NAME_TAKEN = 'Somebody already plays as that name. Pick another one';
const DAY_MS = 86_400_000;
const IDEAS = 4;
const isTwice = (e: unknown) => e instanceof MongoServerError && e.code === 11000;

/**
 * Gaming names and Player IDs (docs/gaming-profile.md → The name). The name itself is shown from
 * `game_prefs`; here is who owns it, over all workspaces. The unique index decides, not a look
 * beforehand.
 */
@Injectable()
export class GamingIdentityService {
  constructor(
    private readonly db: TenantDb,
    private readonly engagement: EngagementService,
  ) {}

  /** Made the first time somebody needs it. */
  async of(tenantId: string, userId: string): Promise<GamingIdentityDoc> {
    const t = this.db.for(tenantId);
    for (let i = 0; ; i++) {
      const have = await t.gaming_identities.findOne({ userId });
      if (have) return have;
      const now = new Date();
      try {
        return await t.gaming_identities.insertOne({
          userId,
          playerId: playerIdFrom(randomBytes(8)),
          changedAt: [],
          held: [],
          card: null,
          createdAt: now,
          updatedAt: now,
        });
      } catch (e) {
        if (!isTwice(e) || i > 4) throw e;
      }
    }
  }

  async rules() {
    return (await this.engagement.config()).gamingNames;
  }

  private changes(d: GamingIdentityDoc, days: number): Date[] {
    const since = Date.now() - days * DAY_MS;
    return d.changedAt.filter((x) => x.getTime() > since);
  }

  async state(d: GamingIdentityDoc, shown: string | null): Promise<GamingNameState> {
    const { changes, days } = await this.rules();
    const used = this.changes(d, days);
    const left = d.namedAt ? Math.max(0, changes - used.length) : Math.max(1, changes);
    // Fewer are left again once enough of them are old.
    const back = used[used.length - changes];
    return {
      own: shown,
      shared: !!shown && d.key !== gamerNameKey(shown),
      left,
      nextAt: left || !back ? null : new Date(back.getTime() + days * DAY_MS).toISOString(),
      rules: { changes, days },
    };
  }

  private async problem(name: string): Promise<string | null> {
    return gamingNameProblem(name, (await this.rules()).blocked) ?? matchTextProblem(name);
  }

  async check(tenantId: string, userId: string, raw: string): Promise<GamingNameCheck> {
    const name = cleanGamerName(raw).slice(0, 60);
    const d = await this.of(tenantId, userId);
    const problem = await this.problem(name);
    const key = gamerNameKey(name);
    const taken = !problem && (await this.db.gamingNamesTaken([key], d._id)).has(key);
    let ideas: string[] = [];
    if (problem || taken) {
      const { blocked } = await this.rules();
      const all = gamingNameIdeas(name, Math.floor(Math.random() * 1000)).filter(
        (n) => !gamingNameProblem(n, blocked) && !matchTextProblem(n),
      );
      const gone = await this.db.gamingNamesTaken(all.map(gamerNameKey), d._id);
      ideas = all.filter((n) => !gone.has(gamerNameKey(n))).slice(0, IDEAS);
    }
    return {
      name,
      free: !problem && !taken,
      problem: problem ?? (taken ? NAME_TAKEN : null),
      ideas,
    };
  }

  /** Takes a name for this person, or says why not. Returns how to give it back. */
  async claim(tenantId: string, userId: string, name: string): Promise<() => Promise<void>> {
    const problem = await this.problem(name);
    if (problem) throw new AppError('VALIDATION_FAILED', problem);
    const t = this.db.for(tenantId);
    const d = await this.of(tenantId, userId);
    const key = gamerNameKey(name);
    const now = new Date();
    const same = d.key === key; // only written differently
    const { changes, days, holdDays } = await this.rules();
    if (!same) {
      if (d.namedAt && this.changes(d, days).length >= changes) {
        const { nextAt } = await this.state(d, d.name ?? null);
        throw new AppError(
          'CONFLICT',
          nextAt
            ? `You can change your name ${changes === 1 ? 'once' : `${changes} times`} in ${days} days. The next change is possible on ${nextAt.slice(0, 10)}`
            : 'Player names can’t be changed at the moment',
        );
      }
      if ((await this.db.gamingNamesTaken([key], d._id)).has(key))
        throw new AppError('CONFLICT', NAME_TAKEN);
    }
    const held = [
      ...d.held.filter((h) => h.until > now && h.key !== key),
      ...(!same && d.key && holdDays
        ? [{ key: d.key, until: new Date(now.getTime() + holdDays * DAY_MS) }]
        : []),
    ];
    try {
      const saved = await t.gaming_identities.findOneAndUpdate(
        { _id: d._id, updatedAt: d.updatedAt },
        {
          $set: {
            name,
            key,
            namedAt: d.namedAt ?? now,
            changedAt: same || !d.namedAt ? d.changedAt : [...d.changedAt, now].slice(-50),
            held,
            updatedAt: new Date(Math.max(now.getTime(), d.updatedAt.getTime() + 1)),
          },
        },
        { returnDocument: 'after' },
      );
      if (!saved) throw new AppError('CONFLICT', 'Your name was just changed. Try again');
    } catch (e) {
      if (isTwice(e)) throw new AppError('CONFLICT', NAME_TAKEN);
      throw e;
    }
    return async () => {
      const { name: n, key: k, namedAt, changedAt } = d;
      await t.gaming_identities.updateOne({ _id: d._id, key }, {
        $set: {
          changedAt,
          held: d.held,
          updatedAt: new Date(),
          ...(k ? { name: n, key: k } : {}),
          ...(namedAt ? { namedAt } : {}),
        },
        ...(k && namedAt
          ? {}
          : {
              $unset: { ...(k ? {} : { name: '', key: '' }), ...(namedAt ? {} : { namedAt: '' }) },
            }),
      } as never);
    };
  }

  /** Plays without an own name again. The name stays theirs for a while. */
  async release(tenantId: string, userId: string): Promise<void> {
    const t = this.db.for(tenantId);
    const d = await t.gaming_identities.findOne({ userId });
    if (!d?.key) return;
    const { holdDays } = await this.rules();
    const now = new Date();
    const held = d.held.filter((h) => h.until > now && h.key !== d.key);
    if (holdDays) held.push({ key: d.key, until: new Date(now.getTime() + holdDays * DAY_MS) });
    await t.gaming_identities.updateOne(
      { _id: d._id },
      { $unset: { name: '', key: '' }, $set: { held, updatedAt: now } },
    );
  }

  async saveCard(tenantId: string, userId: string, card: PlayerCardPrefs): Promise<void> {
    const d = await this.of(tenantId, userId);
    await this.db.for(tenantId).gaming_identities.updateOne({ _id: d._id }, { $set: { card } });
  }
}
