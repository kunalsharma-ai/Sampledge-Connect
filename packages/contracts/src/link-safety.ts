import { linkHref } from './links.js';

/**
 * Links in three levels (docs/security.md → Links), shared by the server, the web app and the phone:
 * trusted websites open at once, unknown ones ask first, dangerous ones are taken out of what
 * somebody wrote. Everything else people write (numbers, e-mail addresses, codes) passes untouched.
 */
export const LINK_TRUST = ['trusted', 'unknown', 'dangerous'] as const;
export type LinkTrust = (typeof LINK_TRUST)[number];

/** Our own websites and the ones everybody knows. MADP and the Console change the list. */
export const DEFAULT_TRUSTED_WEBSITES = [
  'sampledge.com',
  'turn2opinion.com',
  'myfrequentrewards.com',
  'myhealthopinions.com',
  // social
  'youtube.com',
  'youtu.be',
  'instagram.com',
  'instagr.am',
  'facebook.com',
  'fb.com',
  'fb.me',
  'fb.watch',
  'm.me',
  'messenger.com',
  'linkedin.com',
  'x.com',
  'twitter.com',
  'threads.com',
  'threads.net',
  'whatsapp.com',
  'wa.me',
  'telegram.org',
  'telegram.me',
  't.me',
  'pinterest.com',
  'pin.it',
  'snapchat.com',
  'reddit.com',
  'quora.com',
  'sharechat.com',
  // maps, apps and meetings; not all of google.com, where anybody can put up a form
  'maps.google.com',
  'maps.app.goo.gl',
  'play.google.com',
  'meet.google.com',
  'calendar.google.com',
  'apps.apple.com',
  'zoom.us',
  'teams.microsoft.com',
  // knowledge and news
  'wikipedia.org',
  'who.int',
  'un.org',
  'bbc.com',
  'bbc.co.uk',
  'reuters.com',
  'thehindu.com',
  'indiatimes.com',
  'ndtv.com',
  'hindustantimes.com',
  'indianexpress.com',
  // education
  'coursera.org',
  'khanacademy.org',
  'udemy.com',
  // shops and payments
  'amazon.com',
  'amazon.in',
  'amazon.co.uk',
  'flipkart.com',
  'myntra.com',
  'meesho.com',
  'paytm.com',
  'phonepe.com',
  'razorpay.com',
  'paypal.com',
  // work
  'naukri.com',
  'indeed.com',
  'microsoft.com',
  'apple.com',
];

/** Names only a government, its military or an accredited school can register. */
const OFFICIAL =
  /(^|\.)((gov|mil)(\.[a-z]{2})?|edu|(edu|ac)\.(in|uk|au|nz|za|jp|kr|sg|my|bd|lk|np|pk)|nic\.in|nhs\.uk|europa\.eu|gouv\.fr|canada\.ca)$/;

export const onWebsite = (host: string, list: readonly string[]) => {
  const h = host.toLowerCase().replace(/\.$/, '');
  return list.some((d) => h === d || h.endsWith(`.${d}`));
};

/** An address inside another one: "facebook.com/l.php?u=https%3A%2F%2F…" opens somewhere else. */
function passesOn(u: URL): boolean {
  let rest = `${u.pathname}${u.search}${u.hash}`;
  for (let i = 0; i < 3 && /%[0-9a-f]{2}/i.test(rest); i++)
    try {
      rest = decodeURIComponent(rest);
    } catch {
      break;
    }
  return (
    /(^|[^a-z])(https?:)?[\\/]{2,}[\w-]+(\.[\w-]+)+/i.test(rest) ||
    /[?&](u|url|uri|to|q|target|dest|destination|redirect\w*|next|continue|goto|link|out)=(www\.|[\w-]+\.)+[a-z]{2,}/i.test(
      rest,
    )
  );
}

/** Known from the address alone. Dangerous ones only the server knows. */
export function isTrustedLink(raw: string, trusted: readonly string[]): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port) return false;
  const host = u.hostname.toLowerCase();
  return (onWebsite(host, trusted) || OFFICIAL.test(host)) && !passesOn(u);
}

/** "evil.example/login" without https is not opened by a tap, but a listed website is still removed. */
const BARE =
  /(?<![\p{L}\p{N}@._/:%=?&#+-])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){1,5}[a-z]{2,24}(?![\p{L}\p{N}@_-]|\.[\p{L}\p{N}])(?:[/?#][^\s<>"'`]{0,2000}[^\s<>"'`.,;:!?)\]}])?/giu;
export function bareAddresses(text: string): { text: string; url: string }[] {
  return [...text.matchAll(BARE)].flatMap((m) => {
    const url = linkHref(`https://${m[0]}`);
    return url ? [{ text: m[0], url }] : [];
  });
}

/** What a hyperlink shows when that is an address of another website than the one it opens. */
export function misleadingText(shown: string, opens: string): string | null {
  const first = shown.trim().split(/\s/)[0] ?? '';
  const url = /^https?:\/\//i.test(first)
    ? linkHref(first)
    : (bareAddresses(first)[0]?.url ?? null);
  if (!url) return null;
  const bare = (u: string) => new URL(u).hostname.replace(/^www\./, '').toLowerCase();
  try {
    const [a, b] = [bare(url), bare(opens)];
    return a === b || b.endsWith(`.${a}`) || a.endsWith(`.${b}`) ? null : a;
  } catch {
    return null;
  }
}

/**
 * What stands where a dangerous link was. Plain words, so that every app, e-mail and notification
 * shows it, also a phone app from before this existed. Newer ones draw it as a sign.
 */
export const REMOVED_LINKS = {
  fake: '⛔ [Link removed: fake or fraud website]',
  program: '⛔ [Link removed: it downloads a program]',
  listed: '⛔ [Link removed: dangerous website]',
} as const;
export type RemovedLink = keyof typeof REMOVED_LINKS;
export const REMOVED_LINK_TEXT: Record<RemovedLink, { label: string; why: string }> = {
  fake: {
    label: 'Link removed: fake or fraud website',
    why: 'This link opened a website that pretends to be another one to steal passwords or money.',
  },
  program: {
    label: 'Link removed: it downloads a program',
    why: 'This link downloaded a program that could harm a phone or computer.',
  },
  listed: {
    label: 'Link removed: dangerous website',
    why: 'This website is known for fraud or for harming phones and computers.',
  },
};
const MARKS = Object.entries(REMOVED_LINKS) as [RemovedLink, string][];

/** Splits text around the signs of removed links. */
export function splitRemoved(text: string): { text: string; removed?: RemovedLink }[] {
  let parts: { text: string; removed?: RemovedLink }[] = [{ text }];
  for (const [kind, mark] of MARKS)
    parts = parts.flatMap((p) =>
      p.removed || !p.text.includes(mark)
        ? [p]
        : p.text
            .split(mark)
            .flatMap((t, i) => [
              ...(i ? [{ text: mark, removed: kind }] : []),
              ...(t ? [{ text: t }] : []),
            ]),
    );
  return parts;
}

const SECRET =
  /\b(otp|one[- ]?time (?:pass(?:word|code)?|code|pin)|cvv|upi[- ]?pin|atm[- ]?pin|m-?pin|card pin|verification code|login code)\b|ओटीपी|यूपीआई पिन|सीवीवी/i;
const ASKS =
  /\b(share|send|tell|give|forward|provide|need|read out|what(?:'s|’s| is)|bata(?:o|iye|na|do| do)|bhej(?:o|iye|na|do| do)|de ?do|dijiye|bolo|chahiye)\b|बताओ|बताइए|बता दो|भेजो|भेजिए|भेज दो|दे दो|दीजिए|चाहिए/i;
const WARNS = /\b(never|don['’]?t|do not|mat|kisi ko)\b|मत|किसी को/i;
/** Somebody asks for a one-time code or a PIN. It is delivered; the reader gets a reminder. */
export const asksForSecret = (text: string): boolean =>
  SECRET.test(text) && ASKS.test(text) && !WARNS.test(text);
