import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { SAMPCONNECT_BRAND, renderMail } from '../mail/layout.js';
import type { OutgoingMail } from '../mail/mailer.service.js';

/**
 * 6-digit one-time codes sent by email (console setup, console email sign-in codes). Only a
 * keyed hash is stored, bound to what the code is for (`scope`), so a code for one purpose or
 * person never works for another. Callers keep them short-lived, single use and limited in tries.
 */
export function newOneTimeCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

export function oneTimeCodeHash(scope: string, code: string): string {
  return createHmac('sha256', scope).update(code).digest('hex');
}

export function sameOneTimeHash(a: string, b: string): boolean {
  return a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

/** k•••@example.com: enough to recognise your own address, not to learn someone else's. */
export function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  return `${local.slice(0, 1)}•••@${domain}`;
}

/** The email carrying a one-time code. */
export function oneTimeCodeMail(p: {
  to: { name: string; email: string };
  code: string;
  purpose: 'setup' | 'sign-in';
  minutes: number;
}): OutgoingMail {
  const what =
    p.purpose === 'setup'
      ? 'finish setting up the SampConnect Console (first Console Admin)'
      : 'sign in to the SampConnect Console';
  const spaced = `${p.code.slice(0, 3)} ${p.code.slice(3)}`;
  return renderMail(p.to, `${spaced} is your SampConnect Console code`, SAMPCONNECT_BRAND, {
    art: 'code',
    tone: 'security',
    eyebrow: 'SampConnect Console',
    preview: `It works once, for ${p.minutes} minutes.`,
    title: p.purpose === 'setup' ? 'Finish setting up your console' : 'Your sign-in code',
    paragraphs: [`Use this one-time code to ${what}.`],
    code: { value: spaced, caption: `Works once, for ${p.minutes} minutes` },
    note:
      'Never share it: SampConnect will never ask you for it. ' +
      'If you didn’t ask for this code, someone may know your password. Change it.',
  });
}
