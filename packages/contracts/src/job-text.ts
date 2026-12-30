import { z } from 'zod';

/**
 * The formatted words of a job (docs/jobs.md): headings, paragraphs, two kinds of list, bold and links.
 * Kept as data and drawn by our own code, so there is no HTML that has to be cleaned.
 */

const LINK = /^https?:\/\/[^\s<>"'\\]{3,500}$/i;
/** An address somebody typed as a link; null when it can't be one. */
export function jobLink(raw: string): string | null {
  const v = raw.trim();
  const url = /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`;
  if (!LINK.test(url)) return null;
  try {
    const u = new URL(url);
    return u.hostname.includes('.') && !u.username && !u.password ? u.toString() : null;
  } catch {
    return null;
  }
}

const Span = z
  .object({
    t: z
      .string()
      .max(5000)
      // eslint-disable-next-line no-control-regex
      .refine((v) => !/[\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/.test(v), {
        message: 'Use plain text',
      }),
    b: z.literal(true).optional(),
    href: z
      .string()
      .refine((v) => jobLink(v) === v, 'This link can’t be used')
      .optional(),
  })
  .strict();
const Line = z.array(Span).max(200);
export const JobTextSchema = z
  .array(z.object({ k: z.enum(['h', 'p', 'ul', 'ol']), lines: z.array(Line).max(100) }).strict())
  .max(200);
export type JobText = z.infer<typeof JobTextSchema>;
export type JobTextSpan = JobText[number]['lines'][number][number];

/** The words alone: for search, reports and "is there anything". */
export const jobTextPlain = (v: JobText): string =>
  v
    .flatMap((b) => b.lines.map((l) => l.map((s) => s.t).join('')))
    .join('\n')
    .trim();
/** Plain words as paragraphs. */
export const jobTextOf = (v: string): JobText =>
  v
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => ({ k: 'p', lines: p.split('\n').map((t) => [{ t }]) }));
