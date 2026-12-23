import { Injectable } from '@nestjs/common';
import {
  DEFAULT_KH_POLICY,
  KH_MAX_PAGE_DEPTH,
  KhPolicySchema,
  khStrongest,
  type KhPolicy,
  type KhRole,
} from '@sampledge/contracts';
import type { Filter } from 'mongodb';
import type { TenantContext } from '../common/tenant-context.js';
import type { KhItemDoc, KhShareEntry } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { NetworkRules } from '../network/network-rules.js';
import { NetworkTenant } from '../network/network-tenant.js';

/** Who someone is, for shares: their groups, chats and whether "everyone" includes them. */
export interface KhPrincipals {
  userId: string;
  groups: Set<string>;
  chats: Set<string>;
  everyone: boolean;
  /** People with a block between them and this person: nothing of theirs is shared with them. */
  blocked: Set<string>;
}

export interface KhAccess {
  role: KhRole | null;
  shared: boolean;
}

type Shared = Pick<KhItemDoc, '_id' | 'ownerId' | 'shares' | 'parentId' | 'notebookId'> & {
  deletedAt?: Date | null;
};
const SHARE_FIELDS = { ownerId: 1, shares: 1, parentId: 1, notebookId: 1, deletedAt: 1 } as const;

/**
 * Who may open a Knowledge Hub item (docs/knowledge-hub.md → Sharing). The owner always may.
 * Anyone else only through a share of the item, its notebook or a page above it; the strongest
 * one counts. There is no admin path: a workspace admin who wasn't given a note can't open it.
 */
@Injectable()
export class KnowledgeAccess {
  constructor(
    private readonly db: TenantDb,
    private readonly network: NetworkTenant,
    private readonly rules: NetworkRules,
  ) {}

  async policy(tenantId: string): Promise<KhPolicy> {
    const t = await this.db.tenants.findOne(
      { _id: tenantId },
      { projection: { knowledgePolicy: 1 } },
    );
    const r = KhPolicySchema.safeParse(t?.knowledgePolicy ?? {});
    return r.success ? r.data : DEFAULT_KH_POLICY;
  }

  /** Null while sharing is turned off: everyone is back to their own notes. */
  async principals(ctx: TenantContext): Promise<KhPrincipals | null> {
    const [policy, isNetwork] = await Promise.all([
      this.policy(ctx.tenantId),
      this.network.isNetwork(ctx.tenantId),
    ]);
    if (!policy.sharing) return null;
    const t = this.db.for(ctx.tenantId);
    const [groups, chats, blocks] = await Promise.all([
      isNetwork
        ? []
        : t.member_groups.find({ memberIds: ctx.userId }, { projection: { _id: 1 } }).toArray(),
      t.conversation_members
        .find({ userId: ctx.userId }, { projection: { conversationId: 1 } })
        .toArray(),
      isNetwork
        ? t.network_blocks
            .find({ $or: [{ userId: ctx.userId }, { blockedUserId: ctx.userId }] })
            .toArray()
        : [],
    ]);
    return {
      userId: ctx.userId,
      groups: new Set(groups.map((g) => g._id)),
      chats: new Set(chats.map((c) => c.conversationId)),
      everyone: !isNetwork && policy.shareEveryone && ctx.role !== 'guest',
      blocked: new Set(
        blocks.map((b) => (b.userId === ctx.userId ? b.blockedUserId : b.userId)) as string[],
      ),
    };
  }

  private applies(s: KhShareEntry, p: KhPrincipals) {
    return s.type === 'user'
      ? s.id === p.userId
      : s.type === 'group'
        ? p.groups.has(s.id)
        : s.type === 'chat'
          ? p.chats.has(s.id)
          : p.everyone;
  }

  /** Items shared with this person directly (not what is inside a shared notebook). */
  sharedFilter(p: KhPrincipals): Filter<KhItemDoc> {
    const any: object[] = [{ type: 'user', id: p.userId }];
    if (p.groups.size) any.push({ type: 'group', id: { $in: [...p.groups] } });
    if (p.chats.size) any.push({ type: 'chat', id: { $in: [...p.chats] } });
    if (p.everyone) any.push({ type: 'everyone' });
    return {
      shares: { $elemMatch: { $or: any } },
      ownerId: { $nin: [p.userId, ...p.blocked] },
    } as Filter<KhItemDoc>;
  }

  /** Each item with everything above it: its notebook and the pages it sits under. */
  private async chains(tenantId: string, docs: Shared[]): Promise<Map<string, Shared[]>> {
    const known = new Map<string, Shared>(docs.map((d) => [d._id, d]));
    const col = this.db.for(tenantId).kh_items;
    let need = docs.flatMap((d) => [d.notebookId, d.parentId]);
    for (let i = 0; i <= KH_MAX_PAGE_DEPTH; i++) {
      const ids = [...new Set(need.filter((x): x is string => !!x && !known.has(x)))];
      if (!ids.length) break;
      const rows = await col.find({ _id: { $in: ids } }, { projection: SHARE_FIELDS }).toArray();
      rows.forEach((r) => known.set(r._id, r));
      need = rows.map((r) => r.parentId);
    }
    return new Map(
      docs.map((d) => {
        const chain: Shared[] = [d];
        for (let p = d.parentId, i = 0; p && i <= KH_MAX_PAGE_DEPTH; i++) {
          const up = known.get(p);
          if (!up) break;
          chain.push(up);
          p = up.parentId;
        }
        const nb = d.notebookId ? known.get(d.notebookId) : undefined;
        if (nb) chain.push(nb);
        // Only the owner's own shares count, wherever an item was moved.
        return [d._id, chain.filter((c) => c.ownerId === d.ownerId)];
      }),
    );
  }

  async rolesFor(
    ctx: TenantContext,
    docs: Shared[],
    who?: KhPrincipals | null,
  ): Promise<Map<string, KhAccess>> {
    const out = new Map<string, KhAccess>();
    if (!docs.length) return out;
    const chains = await this.chains(ctx.tenantId, docs);
    const p =
      who !== undefined
        ? who
        : docs.some((d) => d.ownerId !== ctx.userId)
          ? await this.principals(ctx)
          : null;
    for (const d of docs) {
      const shares = chains.get(d._id)!.flatMap((c) => c.shares ?? []);
      let role: KhRole | null = d.ownerId === ctx.userId ? 'owner' : null;
      if (!role && p && !d.deletedAt && !p.blocked.has(d.ownerId))
        for (const s of shares) if (this.applies(s, p)) role = khStrongest(role, s.role);
      out.set(d._id, { role, shared: shares.length > 0 });
    }
    return out;
  }

  /** Shares of an item, and those it gets from its notebook or the pages above it. */
  async sharesOf(tenantId: string, d: KhItemDoc) {
    const [own, ...above] = (await this.chains(tenantId, [d])).get(d._id)!;
    return { own: own!.shares ?? [], above };
  }

  /** Everyone who can open these items: user ids, or everyone in the workspace. */
  async audience(
    tenantId: string,
    docs: Shared[],
  ): Promise<{ userIds: string[]; everyone: boolean }> {
    const chains = await this.chains(tenantId, docs);
    const users = new Set<string>(docs.map((d) => d.ownerId));
    const shares = [...chains.values()].flat().flatMap((c) => c.shares ?? []);
    if (!shares.length) return { userIds: [...users], everyone: false };
    return {
      userIds: [...new Set([...users, ...(await this.people(tenantId, shares))])],
      everyone: shares.some((s) => s.type === 'everyone'),
    };
  }

  /** The people behind shares (`everyone` is left out). */
  async people(tenantId: string, shares: Pick<KhShareEntry, 'type' | 'id'>[]): Promise<string[]> {
    const t = this.db.for(tenantId);
    const of = (type: string) => shares.filter((s) => s.type === type).map((s) => s.id);
    const [groups, members] = await Promise.all([
      of('group').length
        ? t.member_groups
            .find({ _id: { $in: of('group') } }, { projection: { memberIds: 1 } })
            .toArray()
        : [],
      of('chat').length
        ? t.conversation_members
            .find({ conversationId: { $in: of('chat') } }, { projection: { userId: 1 } })
            .toArray()
        : [],
    ]);
    return [
      ...new Set([
        ...of('user'),
        ...groups.flatMap((g) => g.memberIds),
        ...members.map((m) => m.userId),
      ]),
    ];
  }

  async isNetwork(tenantId: string) {
    return this.network.isNetwork(tenantId);
  }
  connected(a: string, b: string) {
    return this.rules.connected(a, b);
  }
  blockedBetween(a: string, b: string) {
    return this.rules.blockedBetween(a, b);
  }
}
