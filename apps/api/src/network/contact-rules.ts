import { Injectable } from '@nestjs/common';
import { SafetyPrivacySchema, type SafetyPrivacy } from '@sampledge/contracts';
import { AppError, forbidden } from '../common/errors.js';
import { TenantDb } from '../database/tenant-db.js';
import { lockActive } from '../safety/enforcement.js';
import { accountId, safetyCollections } from '../safety/store.js';
import type { Identity } from './linked-identity.js';

export interface SafetyPrivacyDoc extends Partial<SafetyPrivacy> {
  /** `tenantId:userId` */
  _id: string;
  tenantId: string;
  userId: string;
  updatedAt: Date;
}

/**
 * Personal blocks and My Safety & Privacy, in every workspace and in the personal network
 * (docs/safety.md → My Safety & Privacy). Only the person's own choice: it changes what reaches
 * them, never anyone's account. The other person is not told why.
 */
@Injectable()
export class ContactRules {
  constructor(private readonly db: TenantDb) {}

  get privacies() {
    return this.db.raw.collection<SafetyPrivacyDoc>('safety_privacy');
  }

  /** Whoever blocked whom, both ways. */
  async blocked(tenantId: string, a: string, b: string): Promise<'by_me' | 'by_them' | null> {
    const rows = await this.db
      .for(tenantId)
      .network_blocks.find({
        $or: [
          { userId: a, blockedUserId: b },
          { userId: b, blockedUserId: a },
        ],
      })
      .toArray();
    if (!rows.length) return null;
    return rows.some((r) => r.userId === a) ? 'by_me' : 'by_them';
  }

  /** The ones of these people who blocked `actor`: nothing `actor` does may notify or ring them. */
  async blockersOf(tenantId: string, actor: string, ids: string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const rows = await this.db
      .for(tenantId)
      .network_blocks.find(
        { blockedUserId: actor, userId: { $in: ids } },
        { projection: { userId: 1 } },
      )
      .toArray();
    return new Set(rows.map((r) => r.userId));
  }

  async privacy(who: Identity): Promise<SafetyPrivacy> {
    const d = await this.privacies.findOne({ _id: `${who.tenantId}:${who.userId}` });
    return SafetyPrivacySchema.parse(d ?? {});
  }

  /** The ones of these people who only want this from people they know, and don't know `actor`. */
  async closedTo(
    tenantId: string,
    actor: string,
    ids: string[],
    what: 'messagesFrom' | 'filesFrom' | 'callsFrom' | 'groupsFrom',
  ): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const strict = await this.privacies
      .find(
        { _id: { $in: ids.map((id) => `${tenantId}:${id}`) }, [what]: 'known' },
        { projection: { userId: 1 } },
      )
      .toArray();
    const out = new Set<string>();
    for (const { userId } of strict)
      if (!(await this.knows(tenantId, userId, actor))) out.add(userId);
    return out;
  }

  /** `me` has something to do with `other`, by my own doing or because we work for them. */
  private async knows(tenantId: string, me: string, other: string): Promise<boolean> {
    const t = this.db.for(tenantId);
    const [boss, mine, connected, follows, dms] = await Promise.all([
      t.memberships.findOne(
        { userId: other, role: { $in: ['owner', 'admin'] } },
        { projection: { _id: 1 } },
      ),
      t.users.findOne({ _id: me }, { projection: { contactFavourites: 1 } }),
      t.network_connections.findOne({ userId: me, otherUserId: other }),
      t.network_follows.findOne({ followerId: me, targetType: 'user', targetId: other }),
      t.conversations
        .find(
          { kind: 'dm', dmKey: { $regex: `^${[me, other].sort().join(':')}(:|$)` } },
          { projection: { _id: 1 } },
        )
        .toArray(),
    ]);
    if (boss || connected || follows || mine?.contactFavourites?.includes(other)) return true;
    return (
      dms.length > 0 &&
      !!(await t.messages.findOne(
        { conversationId: { $in: dms.map((d) => d._id) }, senderId: me },
        { projection: { _id: 1 } },
      ))
    );
  }

  /**
   * The ones whose account SampConnect locked or disabled (docs/safety.md → Suspended by
   * SampConnect). A suspended person still finds later what was written to them meanwhile.
   */
  async outOfUse(tenantId: string, ids: string[], disabledOnly = false): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const rows = await safetyCollections(this.db)
      .accounts.find(
        {
          _id: { $in: ids.map((id) => accountId(tenantId, id)) },
          ...(disabledOnly ? { banned: { $ne: null } } : {}),
        },
        { projection: { userId: 1, banned: 1, lock: 1 } },
      )
      .toArray();
    return new Set(rows.filter((a) => a.banned || lockActive(a.lock)).map((a) => a.userId));
  }

  /** Before writing to one person, or starting a chat with them. */
  async assertCanMessage(tenantId: string, me: string, other: string): Promise<void> {
    if ((await this.outOfUse(tenantId, [other], true)).size)
      throw new AppError('FORBIDDEN', 'SampConnect has permanently disabled this account.', {
        reason: 'account_disabled',
      });
    const b = await this.blocked(tenantId, me, other);
    if (b === 'by_me')
      throw new AppError('FORBIDDEN', 'You blocked this person. Unblock them to write to them.', {
        reason: 'blocked_by_you',
      });
    if (b) throw forbidden("You can't message this person");
    if ((await this.closedTo(tenantId, me, [other], 'messagesFrom')).size)
      throw forbidden('This person only gets messages from people they know');
  }

  async assertCanSendFiles(tenantId: string, me: string, other: string): Promise<void> {
    if ((await this.closedTo(tenantId, me, [other], 'filesFrom')).size)
      throw forbidden('This person only gets files from people they know');
  }

  /** The ones who may be rung by `caller`. */
  async callable(tenantId: string, caller: string, ids: string[]): Promise<string[]> {
    const [blocked, closed, out] = await Promise.all([
      this.blockersOf(tenantId, caller, ids),
      this.closedTo(tenantId, caller, ids, 'callsFrom'),
      this.outOfUse(tenantId, ids),
    ]);
    return ids.filter((id) => !blocked.has(id) && !closed.has(id) && !out.has(id));
  }

  /** Before adding people to a group. The answer is the same for a block and a setting. */
  async assertCanAdd(tenantId: string, me: string, ids: string[]): Promise<void> {
    const others = ids.filter((id) => id !== me);
    const [blocked, closed, out] = await Promise.all([
      this.blockersOf(tenantId, me, others),
      this.closedTo(tenantId, me, others, 'groupsFrom'),
      this.outOfUse(tenantId, others),
    ]);
    if (out.size)
      throw new AppError(
        'FORBIDDEN',
        'SampConnect has restricted an account you picked. You can add this person once the restriction is lifted.',
        { reason: 'account_restricted', userIds: [...out] },
      );
    const no = others.filter((id) => blocked.has(id) || closed.has(id));
    if (!no.length) return;
    const names = await this.db
      .for(tenantId)
      .users.find({ _id: { $in: no.slice(0, 5) } }, { projection: { displayName: 1 } })
      .toArray();
    throw new AppError(
      'FORBIDDEN',
      `${names.map((n) => n.displayName).join(', ')} can only be added to groups by people they know. Send them the invite link instead.`,
      { reason: 'group_privacy', userIds: no },
    );
  }
}
