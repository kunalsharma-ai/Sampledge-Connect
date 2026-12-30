import type { GuardKind } from '@sampledge/contracts';

/**
 * Finds what members may not send each other (docs/safety.md → Links, numbers and codes). Plain rules,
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
const SPACED = /[\p{L}\p{N}-]{2,}(?:\s+\.\s*|\s*\.\s+)(?:com|net|org|xyz)(?![\p{L}\p{N}])/giu;
/** Ways into another app that carry no "//". */
const DEEP = /(?<![\p{L}\p{N}])(?:mailto|tel|sms|upi|intent|whatsapp|tg):[^\s]{3,}/giu;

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

/** The first untrusted link, and the text without the trusted ones (their numbers mean nothing). */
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
    rest = rest.replace(BARE, (m: string, host: string, tld: string, path: string) => {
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
  return { bad: bad as string | null, rest };
}

// ─── e-mail and payment ──────────────────────────────────────────────────────

const DOMAIN = '[\\p{L}\\p{N}-]{1,63}(?:\\s?\\.\\s?[\\p{L}\\p{N}-]{1,63}){0,4}\\s?\\.\\s?';
const EMAIL = new RegExp(
  [
    `[\\p{L}\\p{N}._%+-]{1,64}@\\s?${DOMAIN}\\p{L}{2,}`,
    // "thanks @mia.chen" is somebody's Connect ID; "mia @chen.com" is an address.
    `[\\p{L}\\p{N}._%+-]{1,64}\\s@\\s?${DOMAIN}(?:com|net|org|info|biz|edu|gov|co|in|io|uk|us|au|ca|eu|de|fr)(?![\\p{L}\\p{N}.-])`,
    '[\\w.+-]{2,64}\\s{0,3}(?:[([{]\\s?at\\s?[)\\]}]|\\sat\\s)\\s{0,3}[\\w-]{1,63}(?:\\s{0,3}[([{]\\s?dot\\s?[)\\]}]\\s{0,3}|\\sdot\\s|\\.)[a-z]{2,}\\b',
    '[\\w.+-]{2,64}\\s{0,3}@?\\s{0,3}(?:at\\s+)?(?:gmail|yahoo|hotmail|outlook|rediffmail|protonmail|icloud)\\s?(?:\\.|\\sdot\\s)\\s?com\\b',
  ].join('|'),
  'iu',
);
const UPI =
  /[\w.-]{2,64}\s?@\s?(?:ok(?:axis|sbi|icici|hdfcbank)|ybl|ibl|axl|apl|yapl|rapl|upi|paytm|pt(?:axis|hdfc|sbi|yes)|sbi|hdfcbank|icici|axisbank|axisb|kotak|kmbl|barodampay|pnb|cnrb|unionbank|idfcbank|idfcfirst|indus|yesbank|yesbankltd|rbl|federal|jupiteraxis|fam|freecharge|ikwik|waaxis|wahdfcbank|waicici|wasbi|airtel|postbank|jio|slice|timecosmos|tapicici|superyes|naviaxis|abfspay|dbs|hsbc|citi|aubank)\b/i;
const IFSC = /(?<![A-Z0-9])[A-Z]{4}0[A-Z0-9]{6}(?![A-Z0-9])/;
const ACCOUNT =
  /(?:\ba\/?c\b|\bacc(?:oun)?t\b|\baccount\s*(?:no|number)|खाता)[^\d\n]{0,24}\d[\d -]{5,}/iu;
const WALLET =
  /(?<![A-Za-z0-9])(?:0x[a-fA-F0-9]{40}|bc1[a-z0-9]{25,60}|T[1-9A-HJ-NP-Za-km-z]{33}|[13](?=[a-km-zA-HJ-NP-Z1-9]*\d)(?=[a-km-zA-HJ-NP-Z1-9]*[a-z])(?=[a-km-zA-HJ-NP-Z1-9]*[A-Z])[a-km-zA-HJ-NP-Z1-9]{25,34})(?![A-Za-z0-9])/;
const IBAN = /(?<![A-Z0-9])[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?(?![A-Z0-9])/g;
function isIban(raw: string): boolean {
  const v = raw.replace(/ /g, '');
  if (v.length < 15 || v.length > 34) return false;
  let rest = 0;
  for (const c of v.slice(4) + v.slice(0, 4))
    for (const d of String(Number.parseInt(c, 36))) rest = (rest * 10 + Number(d)) % 97;
  return rest === 1;
}

// ─── numbers ─────────────────────────────────────────────────────────────────

const SPOKEN: Record<string, string> = {};
for (const [d, words] of [
  '0 zero shunya शून्य जीरो ज़ीरो',
  '1 one ek एक वन',
  '2 two दो टू',
  '3 three teen तीन थ्री',
  '4 four char chaar चार फोर',
  '5 five paanch panch पांच पाँच फाइव',
  '6 six chhe che chhah छह छः छ सिक्स',
  '7 seven saat सात सेवन',
  '8 eight aath आठ एट',
  '9 nine nau नौ नाइन',
].map((l) => [l[0]!, l.slice(2).split(' ')] as const))
  for (const w of words) SPOKEN[w.normalize('NFKC')] = d;
SPOKEN.do = '2';

const rising = (d: string) => '012345678910111213141516171819'.includes(d);
/** "nau aath ek do …": a number written in words, or half in words. */
function spokenNumber(text: string): string | null {
  let digits = '';
  let words = 0;
  let from = 0;
  let to = 0;
  const done = () => words >= 3 && digits.length >= 8 && !rising(digits);
  for (const m of text.matchAll(/[\p{L}\p{M}]+|\d+|[^\p{L}\p{M}\d\s,.-]+/gu)) {
    const d = /^\d+$/.test(m[0]) ? m[0] : SPOKEN[m[0].toLowerCase()];
    if (d === undefined) {
      if (done()) break;
      digits = '';
      words = 0;
      continue;
    }
    if (!digits) from = m.index;
    if (d !== m[0]) words++;
    digits += d;
    to = m.index + m[0].length;
  }
  return done() ? text.slice(from, to) : null;
}

const DATES =
  /(?<!\d)(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}:\d{2}(?::\d{2})?|(?:19|20)\d{2}\s?-\s?(?:19|20)?\d{2})(?!\d)/g;
const NUMBER = /\+?\(?\d(?:[\s().\-/*_~]{0,3}\d){6,}/g;
const ASKED =
  /\b(?:call|phone|mobile|mob|whats\s?app|wa|contact|number|no|tel|sms|text|dial|ring)\b|नंबर|नम्बर|फोन|कॉल/iu;

function luhn(d: string): boolean {
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    let n = Number(d[d.length - 1 - i]);
    if (i % 2) n = n > 4 ? n * 2 - 9 : n * 2;
    sum += n;
  }
  return sum % 10 === 0;
}

function numberIn(text: string): GuardHit | null {
  const t = text.replace(DATES, ' ; ');
  for (const m of t.matchAll(NUMBER)) {
    const piece = m[0].trim();
    const d = piece.replace(/\D/g, '');
    if (rising(d) || /^(\d)\1+$/.test(d)) continue;
    if (d.length >= 13 && d.length <= 19 && luhn(d)) return { kind: 'payment', piece };
    // Several amounts or marks beside each other: "120 450 300 210".
    const groups = piece.split(/[\s/]+/);
    if (groups.length > 2 && groups.every((g) => /^\d{1,3}$/.test(g)) && !/^\+/.test(piece)) {
      if (!groups.every((g) => g.length <= 2) || d.length < 10) continue;
    }
    if (d.length > 15) return { kind: 'payment', piece };
    if (d.length >= 10 || (piece.startsWith('+') && d.length >= 8)) return { kind: 'phone', piece };
    if (d.length >= 7 && ASKED.test(t.slice(Math.max(0, m.index - 30), m.index)))
      return { kind: 'phone', piece };
  }
  const spoken = spokenNumber(t);
  return spoken ? { kind: 'phone', piece: spoken } : null;
}

// ─── codes and commands ──────────────────────────────────────────────────────

const CODE_WORD =
  '(?:otp|o\\.t\\.p|one[ -]?time[ -]?(?:password|code)|passcode|pass\\s?word|mpin|cvv|cvc|upi\\s?pin|atm\\s?pin|pin|verification|code|कोड|ओटीपी|पासवर्ड|पिन)';
const NOT_A_CODE =
  /\b(?:pin|zip|post(?:al)?|area|country|std|dress|bar|qr|colou?r|error|course|subject|stock|hsn)[ -]?code\b|\bpincode\b/giu;
const NEAR_CODE = new RegExp(
  `(?<![\\p{L}])${CODE_WORD}(?![\\p{L}\\p{M}])[^\\d\\n]{0,24}(?<![\\d.,])(\\d[ -]?){3,7}\\d(?![\\d])|(?<![\\d.,])(\\d[ -]?){3,7}\\d(?!\\d)[^\\d\\n]{0,16}(?<![\\p{L}])${CODE_WORD}(?![\\p{L}\\p{M}])`,
  'iu',
);
/** "code AB12-CD34": letters and numbers mixed. */
const MIXED = new RegExp(
  `(?<![\\p{L}])${CODE_WORD}(?![\\p{L}\\p{M}])[\\s:=-]{0,4}(?:is|hai|है)?[\\s:=-]{0,3}(?=[A-Z0-9-]*\\d)(?=[A-Z0-9-]*[A-Z])[A-Z0-9][A-Z0-9-]{4,}`,
  'iu',
);
const VOUCHER =
  /(?<![A-Z0-9-])(?=[A-Z0-9-]*\d)(?=[A-Z0-9-]*[A-Z])[A-Z0-9]{4,6}(?:-[A-Z0-9]{4,6}){2,5}(?![A-Z0-9-])/;
const SCRIPT =
  /<\s*\/?\s*(?:script|iframe|object|embed|svg|img|link|meta|form|style|base)\b|\bjavascript\s*:|\bvbscript\s*:|\bdata:[\w/+.-]+[;,]|\b(?:curl|wget|iwr|invoke-webrequest)\b.*\|\s*(?:sudo\s+)?(?:ba|z)?sh\b|\bpowershell(?:\.exe)?\s+-|\brm\s+-rf\b|\bmshta\b|\beval\s*\(|\bdocument\.(?:cookie|write)|\bon(?:error|load|click)\s*=|\bunion\s+select\b|\bdrop\s+table\b/i;

function codeIn(text: string): string | null {
  const t = text.replace(DATES, ' ; ').replace(NOT_A_CODE, ' ; ');
  const near = NEAR_CODE.exec(t) ?? VOUCHER.exec(t) ?? MIXED.exec(t);
  if (near) return near[0].trim();
  // Six digits and nothing else is how a one-time code is passed on. 150000 is an amount.
  const only = /^\D{0,3}(\d{3}[ -]?\d{3})\D{0,3}$/.exec(t.trim());
  return only && !only[1]!.endsWith('00') ? only[1]! : null;
}

export interface GuardRules {
  trusted: readonly string[];
  /** Job applications: people have to be able to call each other. */
  contactAllowed?: boolean;
  /** Only the links: for a request whose words are checked later. */
  linksOnly?: boolean;
}

/** The app's own ids travel with the words of a form, and their digits can look like a phone number. */
const OWN_ID = /^(?:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|(?=.*[a-f])[0-9a-f]{24})$/i;

/** The first thing that may not be sent, or null. */
export function guardText(text: string, rules: GuardRules): GuardHit | null {
  if (OWN_ID.test(text)) return null;
  const t = plain(text);
  if (!rules.linksOnly) {
    const script = SCRIPT.exec(t);
    if (script) return { kind: 'script', piece: script[0] };
    const email = EMAIL.exec(t.replace(SCHEMED, ' '));
    if (email && !rules.contactAllowed) return { kind: 'email', piece: email[0].trim() };
  }
  const { bad, rest } = linksIn(
    rules.contactAllowed ? t.replace(new RegExp(EMAIL, 'giu'), ' ') : t,
    rules.trusted,
  );
  if (bad) return { kind: 'link', piece: bad };
  if (rules.linksOnly) return null;
  const pay = UPI.exec(rest) ?? IFSC.exec(rest) ?? ACCOUNT.exec(rest) ?? WALLET.exec(rest);
  if (pay) return { kind: 'payment', piece: pay[0].trim() };
  for (const m of rest.matchAll(IBAN)) if (isIban(m[0])) return { kind: 'payment', piece: m[0] };
  const number = numberIn(rest);
  if (number && !(rules.contactAllowed && number.kind === 'phone')) return number;
  const code = codeIn(rest);
  if (code && !(rules.contactAllowed && /^\d{3}[ -]?\d{3}$/.test(code)))
    return { kind: 'code', piece: code };
  return null;
}

/** A short message of nothing but numbers: the next one may be the rest of a phone number. */
export const numberPiece = (text: string): string | null => {
  const t = plain(text).trim();
  return t.length <= 24 && /^[+\d][\d\s().-]*$/.test(t) ? t.replace(/\D/g, '') : null;
};
