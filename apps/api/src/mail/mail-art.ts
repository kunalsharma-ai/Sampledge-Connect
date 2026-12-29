import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The pictures in assets/email, drawn by scripts/render-email-art.mjs. */
export const MAIL_ART = [
  'active',
  'admin',
  'booking',
  'code',
  'confirm-email',
  'connect',
  'console',
  'guest',
  'invitation-ended',
  'invitation-new-plain',
  'invitation-new',
  'meeting-cancelled',
  'meeting-changed',
  'meeting-code',
  'meeting-soon',
  'meeting',
  'new-device',
  'organization',
  'password-new',
  'password',
  'paused',
  'problem',
  'recovered',
  'reminder',
  'restored',
  'safety-alert',
  'safety-appeal',
  'safety-banned',
  'safety-locked',
  'safety-restored',
  'safety-warning',
  'sent',
  'super-admin',
  'team-plain',
  'team',
] as const;
export type MailArt = (typeof MAIL_ART)[number];

const NAMES: ReadonlySet<string> = new Set([...MAIL_ART, 'logo']);
const files = new Map<string, Buffer>();
/** The logo moves (its first and last frame are the whole logo, for apps that show one frame). */
const kind = (name: string) => (name === 'logo' ? 'gif' : 'png');
/** src/mail or dist/mail → apps/api/assets/email */
function picture(name: string): Buffer {
  let file = files.get(name);
  if (!file) {
    file = readFileSync(
      fileURLToPath(new URL(`../../assets/email/${name}.${kind(name)}`, import.meta.url)),
    );
    files.set(name, file);
  }
  return file;
}
const used = (html: string) =>
  [...new Set([...html.matchAll(/src="cid:sc-([a-z-]+)"/g)].map((m) => m[1]!))].filter((n) =>
    NAMES.has(n),
  );

/**
 * The pictures an email refers to as `cid:sc-…`, attached when it is sent. They show without the
 * reader allowing images, and also when this server can't be reached from the internet.
 */
export const inlinePictures = (html: string) =>
  used(html).map((name) => ({
    filename: `${name}.${kind(name)}`,
    content: picture(name),
    contentType: `image/${kind(name)}`,
    cid: `sc-${name}`,
    contentDisposition: 'inline' as const,
  }));

/** The same email for a browser: the pictures are part of the page. */
export const withPictures = (html: string) =>
  used(html).reduce(
    (h, name) =>
      h.replaceAll(
        `src="cid:sc-${name}"`,
        `src="data:image/${kind(name)};base64,${picture(name).toString('base64')}"`,
      ),
    html,
  );
