import { z } from 'zod';

/**
 * What people may not write to each other in the shared network (docs/safety.md → Links, numbers and
 * codes): links to websites MADP does not trust, ways to be reached outside, bank details and codes.
 * MADP switches it and keeps the list of trusted websites.
 */
export const GUARD_KINDS = ['link', 'email', 'phone', 'payment', 'code', 'script'] as const;
export type GuardKind = (typeof GUARD_KINDS)[number];
export const GUARD_KIND_LABELS: Record<GuardKind, string> = {
  link: 'A link to a website that is not on the trusted list',
  email: 'An email address',
  phone: 'A phone number',
  payment: 'A UPI ID, card number or bank details',
  code: 'A code, such as an OTP or a gift card code',
  script: 'Program code or a command',
};

/** Our own websites and a few that everybody knows and nobody else can put a page on. */
export const DEFAULT_TRUSTED_WEBSITES = [
  'sampledge.com',
  'turn2opinion.com',
  'myfrequentrewards.com',
  'myhealthopinions.com',
  'youtube.com',
  'youtu.be',
  'wikipedia.org',
  'who.int',
];

/** "https://www.Example.com/page" is saved as "example.com". */
export const TrustedWebsiteSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((s) =>
    s
      .replace(/^[a-z]+:\/\//, '')
      .replace(/[/?#].*$/, '')
      .replace(/^(\*?\.|www\.)+/, ''),
  )
  .pipe(
    z
      .string()
      .max(253)
      .regex(/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/, {
        message: 'Use a website name like example.com',
      }),
  );

export const TextGuardSettingsSchema = z
  .object({
    enabled: z.boolean(),
    trusted: z
      .array(TrustedWebsiteSchema)
      .max(500)
      .transform((l) => [...new Set(l)].sort()),
  })
  .strict();
export type TextGuardSettings = z.output<typeof TextGuardSettingsSchema>;
export const DEFAULT_TEXT_GUARD: TextGuardSettings = {
  enabled: true,
  trusted: [...DEFAULT_TRUSTED_WEBSITES].sort(),
};

/** GET /v1/panel-network/admin/text-guard: how often it stopped somebody. Never what they wrote. */
export interface TextGuardReport {
  days: number;
  total: number;
  byKind: Record<GuardKind, number>;
  people: {
    /** MADP's id, or null for somebody who is not from a panel. */
    personId: string | null;
    name: string;
    count: number;
    byKind: Partial<Record<GuardKind, number>>;
    lastAt: string;
  }[];
}
