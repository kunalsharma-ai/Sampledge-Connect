import { z } from 'zod';

/**
 * What people may not write to each other in the shared network (docs/safety.md → Unknown links): links
 * to websites MADP does not trust, and program code. Phone numbers, e-mail addresses, payment details
 * and codes are theirs to share. MADP switches it and keeps the list of trusted websites.
 */
export const GUARD_KINDS = ['link', 'script'] as const;
export type GuardKind = (typeof GUARD_KINDS)[number];
export const GUARD_KIND_LABELS: Record<GuardKind, string> = {
  link: 'A link to a website that is not on the trusted list',
  script: 'Program code or a command',
};

/** Our own websites, the social ones people share their posts from, and a few everybody knows. */
export const DEFAULT_TRUSTED_WEBSITES = [
  'sampledge.com',
  'turn2opinion.com',
  'myfrequentrewards.com',
  'myhealthopinions.com',
  'youtube.com',
  'youtu.be',
  'instagram.com',
  'facebook.com',
  'fb.com',
  'fb.watch',
  'linkedin.com',
  'x.com',
  'twitter.com',
  'threads.com',
  'threads.net',
  'pinterest.com',
  'pin.it',
  'snapchat.com',
  'reddit.com',
  'quora.com',
  'sharechat.com',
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
