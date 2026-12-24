import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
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

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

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
  return {
    to: p.to,
    subject: `${spaced} is your SampConnect Console code`,
    text:
      `Hi ${p.to.name},\n\nYour one-time code to ${what} is:\n\n    ${spaced}\n\n` +
      `It works once, for ${p.minutes} minutes. Never share it: SampConnect will never ask you ` +
      `for it.\nIf you didn't ask for this code, someone may know your password. Change it.\n`,
    html: `<!doctype html><html><body style="margin:0;background:#F6F8FC;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0F172A">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:480px;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 8px 24px rgba(15,23,42,.08)">
<tr><td style="height:6px;background:linear-gradient(90deg,#10B981,#3B82F6,#F59E0B)"></td></tr>
<tr><td style="padding:28px 28px 8px"><div style="font-size:18px;font-weight:700">Samp<span style="color:#64748B">Connect</span> <span style="color:#10B981;font-size:13px;letter-spacing:.2em">CONSOLE</span></div></td></tr>
<tr><td style="padding:8px 28px 0;font-size:15px;line-height:1.55">
<p>Hi ${esc(p.to.name)},</p>
<p>Your one-time code to ${esc(what)} is:</p>
<p style="text-align:center;margin:24px 0;font-size:34px;font-weight:700;letter-spacing:.28em;font-family:ui-monospace,Menlo,Consolas,monospace">${spaced}</p>
<p style="color:#64748B;font-size:13px">It works once, for ${p.minutes} minutes. Never share it: SampConnect will never ask you for it. If you didn't ask for this code, someone may know your password. Change it.</p>
</td></tr><tr><td style="padding:16px 28px 28px;color:#94A3B8;font-size:12px">SampConnect</td></tr></table>
</td></tr></table></body></html>`,
  };
}
