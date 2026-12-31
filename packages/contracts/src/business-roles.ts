import { z } from 'zod';
import {
  BUSINESS_MODULE_KEYS,
  BusinessModuleKeySchema,
  type BusinessModuleKey,
} from './business.js';

/**
 * Roles in Business (docs/business-roles.md): what somebody may do in each section, on three
 * levels. The server holds every request to it, not the screens.
 */

export const BUSINESS_LEVELS = ['view', 'work', 'manage'] as const;
export type BusinessLevel = (typeof BUSINESS_LEVELS)[number];
export const BUSINESS_LEVEL_LABELS: Record<BusinessLevel, string> = {
  view: 'Look',
  work: 'Work',
  manage: 'Manage',
};
export const BUSINESS_LEVEL_HINTS: Record<BusinessLevel, string> = {
  view: 'Sees everything in the section, changes nothing',
  work: 'Does the daily work',
  manage: 'Also changes settings, approves, exports and refunds',
};
export type BusinessLevels = Partial<Record<BusinessModuleKey, BusinessLevel>>;
const LevelsSchema = z.partialRecord(BusinessModuleKeySchema, z.enum(BUSINESS_LEVELS));

export interface BusinessRole {
  id: string;
  name: string;
  hint: string;
  levels: BusinessLevels;
  /** Made by SampConnect: can be given, not changed. */
  ready: boolean;
  people: number;
}

type Ready = Omit<BusinessRole, 'people' | 'ready'>;
const all = (level: BusinessLevel): BusinessLevels =>
  Object.fromEntries(BUSINESS_MODULE_KEYS.map((k) => [k, level]));

export const READY_BUSINESS_ROLES: readonly Ready[] = [
  {
    id: 'admin',
    name: 'Business administrator',
    hint: 'Everything in Business, except who has access',
    levels: all('manage'),
  },
  {
    id: 'marketing_manager',
    name: 'Marketing manager',
    hint: 'Campaigns, broadcasts, automation, loyalty and the website',
    levels: {
      campaigns: 'manage',
      broadcasts: 'manage',
      automation: 'manage',
      loyalty: 'manage',
      integrations: 'manage',
      webchat: 'manage',
      chatbot: 'manage',
      crm: 'work',
      catalog: 'work',
      profile: 'manage',
      analytics: 'work',
    },
  },
  {
    id: 'campaign_manager',
    name: 'Campaign manager',
    hint: 'Prepares and approves campaigns and broadcasts',
    levels: {
      campaigns: 'manage',
      broadcasts: 'manage',
      automation: 'work',
      crm: 'view',
      analytics: 'view',
    },
  },
  {
    id: 'sales_manager',
    name: 'Sales manager',
    hint: 'Customers, products, orders and bookings with their settings',
    levels: {
      crm: 'manage',
      catalog: 'manage',
      orders: 'manage',
      bookings: 'manage',
      inbox: 'work',
      loyalty: 'work',
      support: 'work',
      analytics: 'work',
    },
  },
  {
    id: 'sales',
    name: 'Sales executive',
    hint: 'Daily work with customers, orders and bookings',
    levels: { crm: 'work', orders: 'work', bookings: 'work', inbox: 'work', catalog: 'view' },
  },
  {
    id: 'support_manager',
    name: 'Support manager',
    hint: 'Conversations, tickets, help articles and the chatbot with their settings',
    levels: {
      inbox: 'manage',
      support: 'manage',
      chatbot: 'manage',
      webchat: 'manage',
      crm: 'work',
      orders: 'view',
      bookings: 'work',
      loyalty: 'work',
      analytics: 'work',
    },
  },
  {
    id: 'support',
    name: 'Support executive',
    hint: 'Answers conversations and tickets',
    levels: { inbox: 'work', support: 'work', crm: 'work', orders: 'view', bookings: 'view' },
  },
  {
    id: 'analyst',
    name: 'Analyst',
    hint: 'Sees every section and the reports, changes nothing',
    levels: all('view'),
  },
];

export const BusinessRoleInputSchema = z.object({
  name: z.string().trim().min(2, 'Name the role').max(60),
  hint: z.string().trim().max(160).default(''),
  levels: LevelsSchema.refine((l) => Object.keys(l).length > 0, 'Choose at least one section'),
});
export type BusinessRoleInput = z.input<typeof BusinessRoleInputSchema>;
export const MAX_BUSINESS_ROLES = 20;

/** A person: a role, or sections one by one. */
export const SetBusinessPersonSchema = z.object({
  seat: z.boolean(),
  /** Given: the sections come from the role, also when the role changes later. */
  roleId: z.string().max(40).nullable().default(null),
  modules: z.array(BusinessModuleKeySchema).max(BUSINESS_MODULE_KEYS.length).default([]),
  /** For `modules`; a section without one is "work". */
  levels: LevelsSchema.default({}),
});
export type SetBusinessPersonRequest = z.input<typeof SetBusinessPersonSchema>;

export const managesBusiness = (
  me: { canManage: boolean; levels?: BusinessLevels },
  module: BusinessModuleKey,
) => me.canManage || me.levels?.[module] === 'manage';

// ─── activity ─────────────────────────────────────────────────────────────

/**
 * What is written down, by request ("<name> <words>"). null: nothing worth a line, or it has a
 * history of its own (messages of a conversation). A test holds this list to the server's routes.
 */
export const BUSINESS_ACTIVITY: Record<string, string | null> = {
  'PUT access/:userId': 'changed who has Business',
  'POST access/roles': 'made a role',
  'PUT access/roles/:id': 'changed a role',
  'DELETE access/roles/:id': 'deleted a role',
  'PUT profile': 'changed the business profile',
  'POST crm/contacts': 'added a contact',
  'POST crm/contacts/merge': 'joined two contacts',
  'PATCH crm/contacts/:id': 'changed a contact',
  'DELETE crm/contacts/:id': 'deleted a contact',
  'PUT crm/pipeline/stages': 'changed the pipeline',
  'POST crm/deals': 'made a deal',
  'PATCH crm/deals/:id': 'changed a deal',
  'DELETE crm/deals/:id': 'deleted a deal',
  'POST crm/activities': null,
  'PUT crm/activities/:id/done': null,
  'DELETE crm/activities/:id': 'deleted an entry in the history of a contact',
  'POST integrations/keys': 'made an API key',
  'DELETE integrations/keys/:id': 'removed an API key',
  'POST integrations/hooks': 'added an address for events',
  'PUT integrations/hooks/:id': 'changed an address for events',
  'DELETE integrations/hooks/:id': 'deleted an address for events',
  'POST integrations/hooks/:id/test': null,
  'POST integrations/hooks/:id/deliveries/:delivery': 'sent an event again',
  'POST integrations/forms': 'made an enquiry form',
  'PUT integrations/forms/:id': 'changed an enquiry form',
  'DELETE integrations/forms/:id': 'deleted an enquiry form',
  'POST integrations/enquiries/:id/done': 'marked an enquiry',
  'PUT integrations/page': 'changed the links page',
  'PUT loyalty/settings': 'changed the points programme',
  'PUT loyalty/feedback-settings': 'changed what customers are asked',
  'POST loyalty/members': 'added a member',
  'POST loyalty/members/:id/points': 'changed points by hand',
  'POST loyalty/members/:id/rewards': 'gave a reward',
  'POST loyalty/rewards/:id/given': 'handed a gift over',
  'POST loyalty/rewards/:id/cancel': 'cancelled a reward',
  'POST loyalty/feedback/:id/done': 'marked feedback',
  'PUT broadcasts/settings': 'changed channels and rules',
  'POST broadcasts/audiences': 'made an audience',
  'POST broadcasts/audiences/import': 'imported contacts',
  'PATCH broadcasts/audiences/:id': 'changed an audience',
  'PUT broadcasts/audiences/:id/members': 'changed the people of an audience',
  'DELETE broadcasts/audiences/:id': 'deleted an audience',
  'POST broadcasts/suppressions': 'added somebody to the "no messages" list',
  'DELETE broadcasts/suppressions/:id': 'took somebody off the "no messages" list',
  'POST broadcasts/templates': 'made a template',
  'POST broadcasts/templates/sync': null,
  'PATCH broadcasts/templates/:id': 'changed a template',
  'DELETE broadcasts/templates/:id': 'deleted a template',
  'POST broadcasts/templates/:id/submit': 'sent a template to WhatsApp for approval',
  'POST broadcasts/templates/:id/test': 'sent a test message',
  'POST broadcasts': 'made a broadcast',
  'PATCH broadcasts/:id': 'changed a broadcast',
  'DELETE broadcasts/:id': 'deleted a broadcast',
  'POST broadcasts/:id/duplicate': 'copied a broadcast',
  'POST broadcasts/:id/submit': 'sent a broadcast on its way',
  'POST broadcasts/:id/review': 'answered a broadcast that waited for approval',
  'POST broadcasts/:id/pause': 'paused a broadcast',
  'POST broadcasts/:id/resume': 'resumed a broadcast',
  'POST broadcasts/:id/cancel': 'cancelled a broadcast',
  'POST campaigns': 'made a campaign',
  'PATCH campaigns/:id': 'changed a campaign',
  'DELETE campaigns/:id': 'deleted a campaign',
  'POST campaigns/:id/items': 'added to a campaign',
  'DELETE campaigns/:id/items/:kind/:itemId': 'took something out of a campaign',
  'POST campaigns/:id/duplicate': 'copied a campaign',
  'POST campaigns/:id/pause': 'paused a campaign',
  'POST campaigns/:id/resume': 'resumed a campaign',
  'POST campaigns/links': 'made a tracked link',
  'PATCH campaigns/links/:id': 'changed a tracked link',
  'DELETE campaigns/links/:id': 'deleted a tracked link',
  'POST automation/workflows': 'made a workflow',
  'PATCH automation/workflows/:id': 'changed a workflow',
  'DELETE automation/workflows/:id': 'deleted a workflow',
  'POST automation/workflows/:id/duplicate': 'copied a workflow',
  'POST automation/workflows/:id/activate': 'switched a workflow on',
  'POST automation/workflows/:id/versions/:version/restore': 'went back to an older workflow',
  'POST automation/workflows/:id/pause': 'paused a workflow',
  'POST automation/workflows/:id/test': null,
  'POST automation/workflows/:id/enrol': 'put contacts into a workflow',
  'POST automation/workflows/:id/runs/:runId/stop': 'stopped a workflow for one person',
  'POST chatbots': 'made a chatbot',
  'PATCH chatbots/:id': 'changed a chatbot',
  'DELETE chatbots/:id': 'deleted a chatbot',
  'POST chatbots/:id/copy': 'copied a chatbot',
  'POST chatbots/:id/publish': 'published a chatbot',
  'PUT chatbots/:id/live': 'switched a chatbot on or off',
  'PUT chatbots/:id/sampconnect': 'changed where a chatbot answers',
  'POST chatbots/:id/versions/:version/restore': 'went back to an older chatbot',
  'POST webchat': 'added a website chat',
  'PATCH webchat/:id': 'changed a website chat',
  'DELETE webchat/:id': 'deleted a website chat',
  'PUT shop/settings': 'changed the shop',
  'PUT shop/collections': 'changed the collections of the shop',
  'POST shop/pictures': null,
  'POST shop/products': 'added a product',
  'PUT shop/products/:id': 'changed a product',
  'PATCH shop/products/:id': 'changed a product',
  'DELETE shop/products/:id': 'deleted a product',
  'POST shop/coupons': 'made a coupon',
  'PUT shop/coupons/:id': 'changed a coupon',
  'DELETE shop/coupons/:id': 'deleted a coupon',
  'POST orders': 'made an order',
  'PATCH orders/:id': 'changed an order',
  'POST orders/:id/payments': 'recorded a payment or refund',
  'POST orders/:id/return': 'answered a return',
  'PUT bookings/settings': 'changed the booking settings',
  'POST bookings/services': 'added a service',
  'PUT bookings/services/:id': 'changed a service',
  'DELETE bookings/services/:id': 'deleted a service',
  'POST bookings': 'made a booking',
  'PATCH bookings/:id': 'changed a booking',
  'POST bookings/:id/move': 'moved a booking',
  'POST bookings/:id/order': 'made an order from a booking',
  'POST reports/saved': 'saved a report',
  'PUT reports/saved/:id': 'changed a saved report',
  'DELETE reports/saved/:id': 'deleted a saved report',
  'POST reports/saved/:id/send': 'sent a report by email',
  'PUT support/settings': 'changed the support settings',
  'POST support/tickets': 'made a ticket',
  'PATCH support/tickets/:id': 'changed a ticket',
  'DELETE support/tickets/:id': 'deleted a ticket',
  'POST support/tickets/:id/reply': null,
  'POST support/tickets/:id/note': null,
  'POST support/tickets/:id/escalate': 'escalated a ticket',
  'POST support/tickets/:id/files': null,
  'POST support/articles': 'wrote a help article',
  'PUT support/articles/:id': 'changed a help article',
  'DELETE support/articles/:id': 'deleted a help article',
};

export interface BusinessActivityRow {
  id: string;
  at: string;
  who: { userId: string; name: string };
  /** The section, or null for access and roles. */
  module: BusinessModuleKey | null;
  words: string;
  /** What it is called, where that is not a customer. */
  about: string;
}
/** GET /v1/business/activity: managers of Analytics & Reports. */
export interface BusinessActivityPage {
  rows: BusinessActivityRow[];
  next: string | null;
  people: { userId: string; name: string }[];
}
/** Days a line is kept. */
export const BUSINESS_ACTIVITY_DAYS = 365;
