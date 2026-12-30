import type { GuardKind } from '@sampledge/contracts';

/**
 * Finds what members may not send each other (docs/safety.md → Unknown links). Plain rules,
 * no lookups: the same text always gets the same answer.
 */
export interface GuardHit {
  kind: GuardKind;
  /** The piece that was found, as the writer sees it in the answer. */
  piece: string;
}

const HIDDEN =
  /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f\u20e3\ufe00-\ufe0f\ufeff\u{e0000}-\u{e007f}]/gu;
const isDigit = (cp: number) => /^\p{Nd}$/u.test(String.fromCodePoint(cp));
/** ९८१२ and ٩٨١٢ are numbers too. Every script's digits stand in one row from 0 to 9. */
const asciiDigit = (d: string) => {
  const cp = d.codePointAt(0)!;
  let n = 0;
  while (n < 9 && isDigit(cp - n - 1)) n++;
  return String(n);
};
export const plain = (text: string) =>
  text
    .normalize('NFKC')
    .replace(HIDDEN, '')
    .replace(/[。｡․]/g, '.')
    .replace(/[‐-―−]/g, '-')
    .replace(/\p{Nd}/gu, (d) => (d <= '9' ? d : asciiDigit(d)));

// ─── links ───────────────────────────────────────────────────────────────────

/** Endings that make "name.ending" a website even without https. */
const TLD =
  'com|net|org|info|biz|xyz|top|site|online|shop|store|club|vip|live|link|click|app|dev|page|pro|icu|buzz|cyou|sbs|cfd|bond|lol|fun|win|bet|casino|loan|loans|work|works|world|today|space|website|tech|cloud|digital|agency|email|support|services|center|finance|money|cash|crypto|network|social|chat|games|gift|gifts|deals|sale|promo|bid|trade|market|review|rest|quest|monster|cam|zip|mov|mobi|asia|name|tel|gle|ly|gl|gg|io|ai|co|in|uk|de|fr|es|eu|ca|au|nz|cn|ru|jp|kr|br|mx|za|ng|ke|gh|pk|bd|lk|np|ae|sa|id|ph|vn|th|sg|hk|tw|tr|pl|nl|ch|cc|tv|ws|tk|ml|ga|cf|gq|pw|su|to|me|sh|la|vc|fm|st|gd|ac|edu|gov';
/** Also words: "aana.me" may be a missing space. They count with a path, a number or a hyphen. */
const WORDY = new Set([
  'me',
  'to',
  'no',
  'la',
  'id',
  'st',
  'de',
  'es',
  'name',
  'work',
  'pro',
  'ch',
]);
const LABEL = '[\\p{L}\\p{N}][\\p{L}\\p{M}\\p{N}-]{0,62}';
const SCHEMED =
  /(?<![\p{L}\p{N}])[a-z][a-z0-9+.-]{1,20}:\/\/+[^\s<>"'`]+|(?<![\p{L}\p{N}])www\.[^\s<>"'`]+/giu;
const BARE = new RegExp(
  `(?<![\\p{L}\\p{N}@._/-])((?:${LABEL}\\.)+(${TLD}|xn--[a-z0-9-]+))(?![\\p{L}\\p{N}@-]|\\.[\\p{L}\\p{N}])((?::\\d{2,5})?(?:[/?#][^\\s<>"'\`]*)?)`,
  'giu',
);
const IP = /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?::\d{2,5}(?:\/\S*)?|\/\S*)/g;
const SPELLED = new RegExp(
  `[\\p{L}\\p{M}\\p{N}-]{2,63}\\s*(?:[([{]\\s*(?:dot|\\.|डॉट)\\s*[)\\]}]|\\s(?:dot|डॉट)\\s)\\s*(?:${TLD}|कॉम|इन)(?![\\p{L}\\p{N}])`,
  'giu',
);
const SPACED =
  /(?<![\p{L}\p{N}-])[\p{L}\p{N}-]{2,}(?:\s{1,9}\.\s{0,9}|\s{0,9}\.\s{1,9})(?:com|net|org|xyz)(?![\p{L}\p{N}])/giu;
/** Ways into another app that carry no "//". */
const DEEP = /(?<![\p{L}\p{N}])(?:upi|intent|whatsapp|tg):[^\s]{3,}/giu;

const tidy = (s: string) => s.replace(/[.,;:!?)\]}'"]+$/u, '');
const onList = (host: string, trusted: readonly string[]) =>
  trusted.some((d) => host === d || host.endsWith(`.${d}`));

/** A website of the trusted list that does not pass the reader on to another one. */
function isTrusted(raw: string, trusted: readonly string[], depth: number): boolean {
  let u: URL;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port) return false;
  if (!onList(u.hostname.toLowerCase(), trusted)) return false;
  let rest = `${u.pathname}${u.search}${u.hash}`;
  for (let i = 0; i < 3; i++)
    try {
      rest = decodeURIComponent(rest);
    } catch {
      break;
    }
  return (
    depth > 0 ||
    !linksIn(
      rest.replace(/[/?#&=]+(?=\S)/g, (m) => `${m} `),
      trusted,
      depth + 1,
    ).bad
  );
}

/** The first untrusted link. */
function linksIn(text: string, trusted: readonly string[], depth = 0) {
  let bad: string | null = null;
  const look = (m: string) => {
    const link = tidy(m);
    if (isTrusted(link, trusted, depth)) return ' ';
    bad ??= link;
    return m;
  };
  let rest = text.replace(SCHEMED, look);
  if (!bad)
    rest = rest
      .replace(EMAIL, ' ')
      .replace(AT_WEBSITE, ' ')
      .replace(BARE, (m: string, host: string, tld: string, path: string) => {
        const end = tld.toLowerCase();
        const label = host.slice(0, -tld.length - 1);
        if (!/\p{L}/u.test(label)) return m;
        // "Theek hai.In the morning": a new sentence, not a website.
        if (/^\p{Lu}\p{Ll}+$/u.test(tld) && !/^(com|net|org|xyz)$/.test(end) && !path) return m;
        if (WORDY.has(end) && !path && !/[\d-]/.test(label) && m.trim() !== text.trim()) return m;
        return look(m);
      });
  if (!bad) {
    const found = [IP, DEEP, SPELLED, SPACED].map((re) => rest.match(re)?.[0]).find(Boolean);
    if (found) {
      const written = found
        .replace(/\s*[([{]?\s*(?:dot|डॉट|\.)\s*[)\]}]?\s*/giu, '.')
        .replace(/कॉम$/u, 'com');
      if (!isTrusted(written, trusted, depth)) bad = tidy(found);
    }
  }
  return { bad: bad as string | null };
}

// ─── e-mail addresses ────────────────────────────────────────────────────────

const MAIL =
  '(?:gmail|googlemail|yahoo|hotmail|outlook|live|rediffmail|protonmail|proton|icloud|zoho)';
/** "a@b.com" and "a at gmail dot com" may be sent. "a@b.com/x" opens b.com, so it is a link. */
const EMAIL = new RegExp(
  [
    '[\\p{L}\\p{N}._%+-]{1,64}@(?:[\\p{L}\\p{N}-]{1,63}\\.){1,5}\\p{L}{2,24}(?![\\p{L}\\p{N}@-]|\\.[\\p{L}\\p{N}]|[/?#]\\S|:\\d)',
    `(?:@|[([{]\\s?at\\s?[)\\]}]|\\bat\\b)\\s{0,3}${MAIL}\\s{0,3}(?:\\.|dot|[([{]\\s?(?:dot|\\.)\\s?[)\\]}])\\s{0,3}(?:com|in|me|co\\.in)(?![\\p{L}\\p{N}/?#:-])`,
  ].join('|'),
  'giu',
);
/** "@evil.com" is a website; "@mia.chen" is somebody's Connect ID. */
const AT_WEBSITE =
  /@(?=(?:[\p{L}\p{N}-]{1,63}\.){1,5}(?:(?:com|net|org|xyz|info|top|site|online|shop|link|click)(?![\p{L}\p{N}.-])|\p{L}{2,24}(?:[/?#]\S|:\d)))/giu;

// ─── commands ────────────────────────────────────────────────────────────────

const SCRIPT =
  /<\s{0,9}\/?\s{0,9}(?:script|iframe|object|embed|svg|img|link|meta|form|style|base)\b|\bjavascript\s*:|\bvbscript\s*:|\bdata:[\w/+.-]+[;,]|\b(?:curl|wget|iwr|invoke-webrequest)\b.{0,300}\|\s{0,9}(?:sudo\s+)?(?:ba|z)?sh\b|\bpowershell(?:\.exe)?\s+-|\brm\s+-rf\b|\bmshta\b|\beval\s*\(|\bdocument\.(?:cookie|write)|\bon(?:error|load|click)\s*=|\bunion\s+select\b|\bdrop\s+table\b/i;

export interface GuardRules {
  trusted: readonly string[];
}

/** The first thing that may not be sent, or null. */
export function guardText(text: string, rules: GuardRules): GuardHit | null {
  const t = plain(text);
  const script = SCRIPT.exec(t);
  if (script) return { kind: 'script', piece: script[0] };
  const { bad } = linksIn(t, rules.trusted);
  return bad ? { kind: 'link', piece: bad } : null;
}
