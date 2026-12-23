/** Room names always embed the tenant, so a room can never span tenants. */
export const userRoom = (tenantId: string, userId: string) => `t:${tenantId}:u:${userId}`;
export const conversationRoom = (tenantId: string, conversationId: string) =>
  `t:${tenantId}:c:${conversationId}`;
/** Everyone who has a Knowledge Hub note open right now. */
export const knowledgeRoom = (tenantId: string, itemId: string) => `t:${tenantId}:kh:${itemId}`;
export const tenantRoom = (tenantId: string) => `t:${tenantId}:all`;
/** Platform admins with the moderation permission, across tenants: the Network moderation queue. */
export const moderatorsRoom = () => 'platform:moderators';
/** Every platform admin, across tenants: the super admin console. */
export const platformRoom = () => 'platform:admins';
