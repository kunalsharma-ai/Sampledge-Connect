import type { PartnerProduct } from '@sampledge/contracts';

/** Room names always embed the tenant, so a room can never span tenants. */
export const userRoom = (tenantId: string, userId: string) => `t:${tenantId}:u:${userId}`;
export const conversationRoom = (tenantId: string, conversationId: string) =>
  `t:${tenantId}:c:${conversationId}`;
/** Everyone who has a Knowledge Hub note open right now. */
export const knowledgeRoom = (tenantId: string, itemId: string) => `t:${tenantId}:kh:${itemId}`;
/** Everyone watching a broadcast (docs/vibelive.md). */
export const liveRoom = (tenantId: string, liveId: string) => `t:${tenantId}:live:${liveId}`;
export const tenantRoom = (tenantId: string) => `t:${tenantId}:all`;
/** Console Admins with the moderation permission, across tenants: the Network moderation queue. */
export const moderatorsRoom = () => 'platform:moderators';
/** Every Console Admin, across tenants: the SampConnect Console. */
export const platformRoom = () => 'platform:admins';
/** Connections opened inside one Samp app (docs/app-chats.md): left out of other apps' chats. */
export const viaRoom = (tenantId: string, app: PartnerProduct) => `t:${tenantId}:via:${app}`;
