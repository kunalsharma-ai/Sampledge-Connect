import { z } from 'zod';
import { nameWithoutInternalRole, titleWithoutInternalRole } from './internal-roles.js';
import { BILLING_INTERVALS } from './billing.js';
import { ConnectClientAppSchema, type ClientAppView } from './client-apps.js';
import { PartnerAppKeySchema } from './partner-apps.js';
import type { PlatformOrg } from './platform.js';

/**
 * New clients (docs/console-admin.md → New client). SampConnect's own team sells SampConnect:
 * they create each client's workspace in the console with the company, owner and plan, and
 * the owner gets an email to set a password and start adding members.
 */

const slug = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(48)
  .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/, 'lowercase letters, numbers and dashes');
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));
const optEmail = z
  .union([z.literal(''), z.string().trim().toLowerCase().email().max(254)])
  .nullish()
  .transform((v) => (v ? v : null));

export const COMPANY_SIZES = ['1-10', '11-50', '51-200', '201-1000', '1000+'] as const;
export type CompanySize = (typeof COMPANY_SIZES)[number];

export const ClientCompanySchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug,
  legalName: optText(160),
  industry: optText(80),
  size: z
    .enum(COMPANY_SIZES)
    .nullish()
    .transform((v) => v ?? null),
  country: optText(2),
  website: optText(200),
  address: optText(400),
  taxId: optText(60),
  notes: optText(1000),
});

export const CreateClientSchema = z.object({
  company: ClientCompanySchema,
  owner: z.object({
    name: z.string().trim().min(1).max(120).transform(nameWithoutInternalRole),
    email: z.string().trim().toLowerCase().email().max(254),
    phone: optText(32),
    title: optText(120).transform(titleWithoutInternalRole),
  }),
  billingContact: z
    .object({ name: optText(120), email: optEmail, phone: optText(32) })
    .default({ name: null, email: null, phone: null }),
  plan: z.object({
    planId: z.string().min(1).max(64).nullable(),
    /** Total users the client may have, whatever their roles (docs/hierarchy.md). */
    seats: z.number().int().min(1).max(100_000),
    interval: z.enum(BILLING_INTERVALS).default('month'),
    /** Days of free trial before billing starts; 0 = start now. */
    trialDays: z.number().int().min(0).max(365).default(0),
  }),
  /** Email the owner their "set your password" link (it can also be copied from the console). */
  sendInvite: z.boolean().default(true),
  /** Where the client uses the chat besides SampConnect itself (docs/client-apps.md). */
  connect: ConnectClientAppSchema.nullish(),
  /**
   * The Samp apps the client uses (Kunal 2026-12-28: picked while creating the client, nothing to do elsewhere). Each
   * joins this organization by itself when the app adds the client with the same Super Admin email.
   */
  apps: z.array(PartnerAppKeySchema).max(10).default([]),
});
export type CreateClientRequest = z.input<typeof CreateClientSchema>;

export interface ClientAccountProfile {
  legalName: string | null;
  industry: string | null;
  size: CompanySize | null;
  country: string | null;
  website: string | null;
  address: string | null;
  taxId: string | null;
  notes: string | null;
  billingContact: { name: string | null; email: string | null; phone: string | null };
  owner: { name: string; email: string; phone: string | null; title: string | null };
  createdByName: string | null;
  createdAt: string;
}

export interface OwnerInvite {
  /** One-time activation link, only when it was not emailed; valid until `expiresAt`. */
  link: string | null;
  expiresAt: string;
  /** False when email isn't set up (SMTP) or sending failed: copy the link instead. */
  emailed: boolean;
  /** Why it wasn't emailed, in plain words. */
  failureReason?: string | null;
}

/** POST /v1/platform/clients */
export interface CreatedClient {
  org: PlatformOrg;
  invite: OwnerInvite;
  /** The app connected in the last step, if any. */
  app: ClientAppView | null;
  /** Every app connected while creating the client: the Samp apps picked, then their own app. */
  apps: ClientAppView[];
}

/** Can companies create their own workspace at /register? */
export interface SignupPolicy {
  workspaceSignup: boolean;
  /** 'default' = nobody has chosen yet: closed in production, open in development and tests. */
  source: 'setting' | 'default';
  updatedAt: string | null;
  updatedByName: string | null;
}
export const SignupPolicySchema = z.object({ workspaceSignup: z.boolean() });

/** GET /v1/auth/signup-options (public). Personal Network accounts are always open. */
export interface SignupOptions {
  workspaceSignup: boolean;
}
