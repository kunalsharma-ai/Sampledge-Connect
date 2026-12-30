import { Injectable } from '@nestjs/common';
import {
  HUB_GAME_BY_ID,
  NEW_PLAYER,
  brainGame,
  sectionOfGame,
  skillTierFor,
  type RankStep,
  type HubGame,
  type PlayerCard,
  type PlayerRecord,
} from '@sampledge/contracts';
import { forbidden } from '../common/errors.js';
import { photoOf } from '../common/shown-user.js';
import type { TenantContext } from '../common/tenant-context.js';
import { EngagementService } from '../streaks/engagement.service.js';
import { TenantDb } from '../database/tenant-db.js';
import { NetworkService } from '../network/network.service.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { PanelAccess, sectionsFor } from '../panel-network/panel-access.js';
import { GamesHubService } from './games-hub.service.js';

export type GameSection = 'games' | 'brain';

/**
 * Who may play with people they don't know, who may meet whom, and what they see of each other
 * (docs/multiplayer.md). Asked when somebody starts looking, when a match is made, when both
 * accepted, in every room and while a game goes on.
 */
@Injectable()
export class MatchPeople {
  constructor(
    private readonly db: TenantDb,
    private readonly games: GamesHubService,
    private readonly network: NetworkTenant,
    private readonly people: NetworkService,
    private readonly panel: PanelAccess,
    private readonly engagement: EngagementService,
  ) {}

  isNetwork(tenantId: string) {
    return this.network.isNetwork(tenantId);
  }

  /**
   * The sections this person may be matched in; empty when they may not meet strangers at all.
   * MADP decides about the members of its panels: only listed adults, only sections that are on.
   */
  async sections(tenantId: string, userId: string): Promise<GameSection[]> {
    const t = this.db.for(tenantId);
    const u = await t.users.findOne({ _id: userId }, { projection: { status: 1 } });
    if (u?.status !== 'active') return [];
    let out: GameSection[] = ['games', 'brain'];
    if (await this.network.isNetwork(tenantId)) {
      const p = await t.network_profiles.findOne(
        { userId },
        { projection: { suspendedAt: 1, accountOff: 1 } },
      );
      if (!p || p.suspendedAt || p.accountOff) return [];
      const m = await this.panel.member(userId);
      if (m) {
        const s = await this.panel.settings();
        if (!s.enabled || m.audience !== 'adult' || m.state !== 'listed' || !m.terms) return [];
        const on = sectionsFor(s, m);
        out = [
          ...(on.includes('games') ? (['games'] as const) : []),
          ...(on.includes('brain-arena') ? (['brain'] as const) : []),
        ];
      }
    }
    if (out.includes('games') && !(await this.games.settings(tenantId)).enabled)
      out = out.filter((x) => x !== 'games');
    return out;
  }

  async assertMayMeet(ctx: TenantContext, game?: string): Promise<GameSection[]> {
    const s = await this.sections(ctx.tenantId, ctx.userId);
    if (!s.length) throw forbidden('Playing with other players is not open for this account');
    if (game && !s.includes(sectionOfGame(game))) throw forbidden('This section is switched off');
    return s;
  }

  /** People blocked either way with this person. */
  async blocked(tenantId: string, userId: string): Promise<string[]> {
    const rows = await this.db
      .for(tenantId)
      .network_blocks.find(
        { $or: [{ userId }, { blockedUserId: userId }] },
        { projection: { userId: 1, blockedUserId: 1 } },
      )
      .toArray();
    return [...new Set(rows.map((b) => (b.userId === userId ? b.blockedUserId : b.userId)))];
  }

  /** May these two be put together? Asked again right before it happens. */
  async mayPair(tenantId: string, a: string, b: string, game: string): Promise<boolean> {
    const section = sectionOfGame(game);
    const [x, y, blocked] = await Promise.all([
      this.sections(tenantId, a),
      this.sections(tenantId, b),
      this.blocked(tenantId, a),
    ]);
    if (!x.includes(section) || !y.includes(section) || blocked.includes(b)) return false;
    if (!(await this.network.isNetwork(tenantId))) return true;
    // An organization that keeps its people from others keeps them out of here as well.
    return this.people.mayMeet(a, b);
  }

  /** May these two be together at all, whatever they play? */
  async mayMeet(tenantId: string, a: string, b: string): Promise<boolean> {
    const [x, y, blocked] = await Promise.all([
      this.sections(tenantId, a),
      this.sections(tenantId, b),
      this.blocked(tenantId, a),
    ]);
    if (!x.some((s) => y.includes(s)) || blocked.includes(b)) return false;
    return !(await this.network.isNetwork(tenantId)) || this.people.mayMeet(a, b);
  }

  /** Is this game there for everybody of these people (Console, workspace settings)? */
  async mayPlay(tenantId: string, users: string[], game: string): Promise<HubGame | null> {
    const g = HUB_GAME_BY_ID[game] ?? (brainGame(game) as HubGame | null) ?? null;
    if (!g) return null;
    for (const userId of users)
      try {
        await this.games.assertGame({ tenantId, userId } as TenantContext, game);
      } catch {
        return null;
      }
    return g;
  }

  /** Do these two know each other? Then they see each other's names, as everywhere else. */
  async know(tenantId: string, a: string, b: string): Promise<boolean> {
    if (!(await this.network.isNetwork(tenantId))) return true; // colleagues
    return !!(await this.db
      .for(tenantId)
      .network_connections.findOne({ userId: a, otherUserId: b }, { projection: { _id: 1 } }));
  }

  async knownPairs(tenantId: string, users: string[]): Promise<[string, string][]> {
    const out: [string, string][] = [];
    for (const [i, a] of users.entries())
      for (const b of users.slice(i + 1)) if (await this.know(tenantId, a, b)) out.push([a, b]);
    return out;
  }

  async records(
    tenantId: string,
    users: string[],
    game: string,
  ): Promise<Map<string, PlayerRecord>> {
    const rows = await this.db
      .for(tenantId)
      .game_ratings.find({ userId: { $in: users }, game })
      .toArray();
    return new Map(
      rows.map((r) => [r.userId, recordOf(r, this.engagement.current().players.games)]),
    );
  }

  /** What other players see of these people: player name, avatar, results. */
  async cards(
    tenantId: string,
    users: string[],
    game: string | null,
  ): Promise<Map<string, PlayerCard>> {
    const ids = [...new Set(users)];
    const t = this.db.for(tenantId);
    const [prefs, studios, records] = await Promise.all([
      t.game_prefs
        .find(
          { userId: { $in: ids } },
          { projection: { userId: 1, gamerName: 1, 'prefs.showPhoto': 1 } },
        )
        .toArray(),
      t.avatar_studios
        .find(
          { userId: { $in: ids }, avatar: { $ne: null } },
          { projection: { userId: 1, avatar: 1, 'privacy.visibility': 1 } },
        )
        .toArray(),
      game ? this.records(tenantId, ids, game) : new Map<string, PlayerRecord>(),
    ]);
    const photos = prefs.filter((p) => p.prefs?.showPhoto).map((p) => p.userId);
    const users_ = photos.length
      ? await t.users
          .find(
            { _id: { $in: photos } },
            { projection: { avatarKey: 1, linkedAvatarUrl: 1, tenantId: 1 } },
          )
          .toArray()
      : [];
    return new Map(
      ids.map((id) => {
        const made = this.games.mask.madeUp(id);
        const p = prefs.find((x) => x.userId === id);
        const a = studios.find((x) => x.userId === id);
        const u = users_.find((x) => x._id === id);
        return [
          id,
          {
            name: p?.gamerName ?? made.name,
            avatar: {
              ...made.avatar,
              // The nameplate can hold a real name.
              ...(a?.avatar && (a.privacy?.visibility ?? 'everyone') === 'everyone'
                ? { spec: { ...a.avatar, nameplate: null } }
                : {}),
              ...(u ? { photo: photoOf(u, u.tenantId) } : {}),
            },
            record: records.get(id) ?? NEW_PLAYER,
          },
        ];
      }),
    );
  }
}

export const recordOf = (
  r: {
    rating: number;
    games: number;
    wins: number;
    losses: number;
    draws: number;
  },
  ladder: readonly RankStep[],
): PlayerRecord => ({
  rating: r.rating,
  tier: skillTierFor(r.rating, ladder),
  played: r.games,
  wins: r.wins,
  losses: r.losses,
  draws: r.draws,
});
