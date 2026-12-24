import type { OutgoingMail } from './mailer.service.js';
import type { MailArt } from './mail-art.js';

/** Whose name, logo and colour an email carries. */
export interface MailBrand {
  /** "SampConnect", or the organization's own app name. */
  appName: string;
  /** null for personal accounts and the console. */
  organizationName: string | null;
  /** An https address or `cid:` picture; null: the name is written instead. */
  logoUrl: string | null;
  color: string;
  supportEmail: string | null;
  supportUrl: string | null;
  /** False = the organization hides the SampConnect name (white-label). */
  poweredBy: boolean;
}

/** SampConnect's own green; an organization's colour is used once they chose one. */
export const BRAND_GREEN = '#12825C';
/** The official logo, sent inside the email (see mail-art.ts). */
export const LOGO_CID = 'cid:sc-logo';

export const SAMPCONNECT_BRAND: MailBrand = {
  appName: 'SampConnect',
  organizationName: null,
  logoUrl: LOGO_CID,
  color: BRAND_GREEN,
  supportEmail: null,
  supportUrl: null,
  poweredBy: true,
};

type To = { name: string; email: string };

/**
 * The mood of the coloured top. `security`, `meeting` and `social` have a colour of their own
 * only in SampConnect's look; an organization's own colour is used for them once it chose one.
 */
export type MailTone =
  'brand' | 'security' | 'meeting' | 'social' | 'good' | 'warn' | 'danger' | 'muted';
const TONES: Record<Exclude<MailTone, 'brand'>, string> = {
  security: '#1D4F91',
  meeting: '#4338CA',
  social: '#0E7490',
  good: '#0B7A55',
  warn: '#A8480C',
  danger: '#B4233F',
  muted: '#475569',
};

export interface MailEvent {
  title: string;
  startsAt: Date;
  timeZone: string;
  /** Written out under the title: when, how often, where. */
  lines: string[];
  cancelled?: boolean;
}

export interface MailContent {
  art: MailArt;
  tone?: MailTone;
  /** Small label over the title, e.g. "Security". */
  eyebrow: string;
  /** The grey line inboxes show after the subject. */
  preview: string;
  title: string;
  paragraphs: string[];
  /** A one-time code, large and easy to copy. */
  code?: { value: string; caption: string };
  event?: MailEvent;
  /** Text someone wrote (a meeting's agenda); line breaks are kept. */
  quote?: { label: string; text: string };
  /** Side by side answers. */
  choices?: {
    label: string;
    items: { label: string; url: string; kind: 'yes' | 'maybe' | 'no' }[];
  };
  lists?: { title: string; items: string[]; kind: 'danger' | 'good' }[];
  facts?: [string, string][];
  button?: { label: string; url: string };
  links?: { label: string; items: { label: string; url: string }[]; after?: string };
  steps?: string[];
  /** Tinted box under everything else: how long a link works, what to do if it wasn't you. */
  note?: string;
  /** Last grey line: why this email was sent. */
  why?: string;
}

export const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
/** Names go into subjects: no line breaks. */
export const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();

// ─── colours ────────────────────────────────────────────────────────────────

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255] as const;
};
const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map((c) => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
/** `share` of `to` mixed into `hex`. */
const mix = (hex: string, to: string, share: number) => {
  const b = rgb(to);
  return `#${rgb(hex)
    .map((c, i) =>
      Math.round(c + (b[i]! - c) * share)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase()}`;
};
/** Black or white, whichever reads better on the colour. */
export const inkOn = (hex: string) => (luminance(hex) > 0.2 ? '#0F172A' : '#FFFFFF');
/** The colour, darkened until white text on it is easy to read (5:1). */
export function deep(hex: string): string {
  let c = hex;
  while (1.05 / (luminance(c) + 0.05) < 5) c = mix(c, '#000000', 0.08);
  return c;
}

// ─── parts ──────────────────────────────────────────────────────────────────

const FONT = "font-family:'Segoe UI',Roboto,'Helvetica Neue',Helvetica,Arial,sans-serif";
const MONO = "font-family:ui-monospace,Menlo,Consolas,'Courier New',monospace";
const TABLE = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';

/** Text and surfaces in the dark look; the light one is inline, for apps that drop styles. */
const DARK: [string, string][] = [
  ['.bg', 'background-color:#0B1220!important'],
  ['.card', 'background-color:#151E2E!important'],
  ['.t1', 'color:#F1F5F9!important'],
  ['.t2', 'color:#CBD5E1!important'],
  ['.t3', 'color:#94A3B8!important'],
  ['.box', 'background-color:#1D293C!important;border-color:#33435A!important'],
  ['.list', 'background-color:#1D293C!important'],
  ['.line', 'border-color:#33435A!important'],
  ['.lnk', 'color:#93C5FD!important'],
  [
    '.quiet',
    'background-color:#1D293C!important;border-color:#4B5D78!important;color:#F1F5F9!important',
  ],
];
const STYLE = `<style>
:root{color-scheme:light dark;supported-color-schemes:light dark}
@media (max-width:620px){.wrap{width:100%!important}.px{padding-left:22px!important;padding-right:22px!important}.btn{display:block!important;text-align:center!important}.h1{font-size:25px!important;line-height:32px!important}.k{width:96px!important;padding-left:14px!important;padding-right:4px!important}.v{padding-right:14px!important}.code{font-size:32px!important;letter-spacing:6px!important}}
@media (prefers-color-scheme:dark){${DARK.map(([s, d]) => `${s}{${d}}`).join('')}}
${DARK.map(([s, d]) => `[data-ogsc] ${s}{${d}}`).join('')}
</style>`;

const row = (inner: string, pad = '0 40px 20px', cls = '', style = '') =>
  `<tr><td class="px ${cls}" style="${FONT};padding:${pad};${style}">${inner}</td></tr>`;

/** A button that Outlook on Windows draws too (VML). */
function solidButton(label: string, url: string, color: string) {
  const ink = inkOn(color);
  const width = Math.min(500, Math.max(200, 72 + label.length * 9));
  return `<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${esc(url)}" style="height:52px;v-text-anchor:middle;width:${width}px" arcsize="24%" stroke="f" fillcolor="${color}"><w:anchorlock/><center style="color:${ink};font-family:Segoe UI,Arial,sans-serif;font-size:16px;font-weight:bold">${esc(label)}</center></v:roundrect><![endif]-->
<!--[if !mso]><!--><a href="${esc(url)}" class="btn" style="${FONT};display:inline-block;background-color:${color};color:${ink};font-size:16px;font-weight:700;line-height:24px;text-decoration:none;padding:14px 36px;border-radius:12px;box-shadow:0 8px 18px ${color}47">${esc(label)}</a><!--<![endif]-->`;
}

function eventCard(e: MailEvent, color: string) {
  const part = (o: Intl.DateTimeFormatOptions) =>
    esc(new Intl.DateTimeFormat('en-GB', { timeZone: e.timeZone, ...o }).format(e.startsAt));
  const strike = e.cancelled ? ';text-decoration:line-through' : '';
  return row(
    `<table ${TABLE} width="100%" class="box" style="background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:14px;border-collapse:separate"><tr>
<td valign="top" width="72" style="padding:18px 0 18px 18px"><table ${TABLE} width="72" style="border-collapse:separate">
<tr><td align="center" bgcolor="${color}" style="${FONT};background-color:${color};border-radius:10px 10px 0 0;color:#FFFFFF;font-size:12px;line-height:22px;font-weight:700;letter-spacing:1px;text-transform:uppercase">${part({ month: 'short' })}</td></tr>
<tr><td align="center" bgcolor="#FFFFFF" style="${FONT};background-color:#FFFFFF;color:#0F172A;font-size:28px;line-height:36px;font-weight:800;padding-top:2px${strike}">${part({ day: 'numeric' })}</td></tr>
<tr><td align="center" bgcolor="#FFFFFF" style="${FONT};background-color:#FFFFFF;border-radius:0 0 10px 10px;color:#64748B;font-size:12px;line-height:16px;padding-bottom:7px">${part({ weekday: 'short' })}</td></tr></table></td>
<td valign="top" style="${FONT};padding:18px"><div class="t1" style="color:#0F172A;font-size:18px;line-height:25px;font-weight:700;word-break:break-word${strike}">${esc(e.title)}</div>
${e.lines.map((l) => `<div class="t2" style="color:#475569;font-size:14px;line-height:21px;padding-top:4px;word-break:break-word">${esc(l)}</div>`).join('\n')}</td>
</tr></table>`,
  );
}

const CHOICE = {
  yes: { mark: '✓ ', css: 'background-color:#0B7A55;border-color:#0B7A55;color:#FFFFFF', cls: '' },
  maybe: {
    mark: '',
    css: 'background-color:#FFFFFF;border-color:#CBD5E1;color:#334155',
    cls: 'quiet',
  },
  no: {
    mark: '✕ ',
    css: 'background-color:#FFFFFF;border-color:#CBD5E1;color:#334155',
    cls: 'quiet',
  },
};

/**
 * The one layout of every SampConnect email (docs/email.md → Templates). Tables, inline styles
 * and a 600px column that shrinks on phones, so Gmail, Outlook and Apple Mail show the same
 * thing; Outlook on Windows gets plain colours where it can't draw gradients. The pictures
 * travel inside the email, so they show without "download images". All text is escaped here.
 */
export function renderMail(
  to: To,
  subject: string,
  brand: MailBrand,
  c: MailContent,
  /** Plain-text version, when the one made from the content isn't enough. */
  ownText?: string,
): OutgoingMail {
  const tone = c.tone ?? 'brand';
  const custom = brand.color.toUpperCase() !== BRAND_GREEN;
  const themed = tone === 'security' || tone === 'meeting' || tone === 'social';
  const top = deep(tone === 'brand' || (themed && custom) ? brand.color : TONES[tone]);
  const accent = themed && !custom ? top : brand.color;
  const link = deep(accent);
  const name = brand.organizationName ?? brand.appName;
  const { sentBy, support } = footerText(brand);
  const supportHtml = brand.supportEmail
    ? `<a class="lnk" href="mailto:${esc(brand.supportEmail)}" style="color:${link};font-weight:600;text-decoration:none">${esc(brand.supportEmail)}</a>`
    : support
      ? `<a class="lnk" href="${esc(support)}" style="color:${link};font-weight:600;text-decoration:none">${esc(support)}</a>`
      : null;
  // Only real addresses and pictures sent along: most mail apps block data: images.
  const logo =
    brand.logoUrl && /^(https?:\/\/|cid:)/.test(brand.logoUrl)
      ? `<td valign="middle" style="padding-right:12px"><table ${TABLE}><tr><td bgcolor="#FFFFFF" style="background-color:#FFFFFF;border-radius:10px;padding:4px"><img src="${esc(brand.logoUrl)}" alt="${esc(name)}" height="36" style="display:block;border:0;height:36px;width:auto;max-width:180px"></td></tr></table></td>`
      : '';

  const parts: string[] = [];
  parts.push(
    row(
      `<p class="t1" style="margin:0 0 10px;color:#0F172A;font-weight:600">Hi ${esc(to.name)},</p>${c.paragraphs.map((p) => `<p class="t2" style="margin:0 0 10px;color:#334155">${esc(p)}</p>`).join('')}`,
      '30px 40px 12px',
      '',
      'font-size:16px;line-height:25px',
    ),
  );
  if (c.code)
    parts.push(
      row(
        `<table ${TABLE} width="100%"><tr><td align="center" class="box" style="background-color:#F8FAFC;border:2px dashed #CBD5E1;border-radius:14px;padding:22px 12px"><div class="code t1" style="${MONO};color:#0F172A;font-size:40px;line-height:48px;font-weight:700;letter-spacing:9px;white-space:nowrap">${esc(c.code.value)}</div><div class="t3" style="${FONT};color:#64748B;font-size:13px;line-height:20px;padding-top:6px">${esc(c.code.caption)}</div></td></tr></table>`,
      ),
    );
  if (c.event) parts.push(eventCard(c.event, top));
  if (c.quote)
    parts.push(
      row(
        `<table ${TABLE} width="100%"><tr><td class="t2" style="${FONT};border-left:4px solid ${top};padding:2px 0 2px 16px;color:#475569;font-size:14px;line-height:22px"><b class="t1" style="color:#0F172A">${esc(c.quote.label)}</b><br><span style="white-space:pre-wrap;word-break:break-word">${esc(c.quote.text)}</span></td></tr></table>`,
      ),
    );
  for (const l of c.lists ?? []) {
    const color = l.kind === 'danger' ? '#DC2F4B' : '#0F9D6B';
    parts.push(
      row(
        `<table ${TABLE} width="100%" class="list" style="background-color:#F8FAFC;border:1px solid #E2E8F0;border-left:5px solid ${color};border-radius:12px;border-collapse:separate"><tr><td style="${FONT};padding:16px 18px"><div class="t1" style="color:#0F172A;font-size:15px;line-height:22px;font-weight:700">${esc(l.title)}</div>${l.items.map((i) => `<div class="t2" style="color:#334155;font-size:15px;line-height:23px;padding-top:6px"><span style="color:${color}">&#9679;</span>&nbsp; ${esc(i)}</div>`).join('')}</td></tr></table>`,
      ),
    );
  }
  if (c.facts?.length)
    parts.push(
      row(
        `<table ${TABLE} width="100%" class="box" style="background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:14px;border-collapse:separate">
${c.facts
  .map(([k, v], i) => {
    const line = i ? ';border-top:1px solid #E2E8F0' : '';
    return `<tr><td class="k t3 line" valign="top" width="140" style="${FONT};padding:12px 8px 12px 20px;font-size:14px;line-height:20px;color:#64748B${line}">${esc(k)}</td><td class="v t1 line" valign="top" style="${FONT};padding:12px 20px 12px 8px;font-size:14px;line-height:20px;color:#0F172A;font-weight:600;word-break:break-word${line}">${esc(v)}</td></tr>`;
  })
  .join('\n')}
</table>`,
      ),
    );
  if (c.choices)
    parts.push(
      row(
        `<div class="t1" style="color:#0F172A;font-size:15px;line-height:22px;font-weight:700;padding-bottom:10px">${esc(c.choices.label)}</div><table ${TABLE}><tr>${c.choices.items
          .map((x) => {
            const k = CHOICE[x.kind];
            return `<td style="padding-right:8px"><a href="${esc(x.url)}" class="${k.cls}" style="${FONT};display:inline-block;${k.css};border-width:1px;border-style:solid;border-radius:10px;font-size:14px;line-height:20px;font-weight:600;text-decoration:none;padding:9px 16px;white-space:nowrap">${k.mark}${esc(x.label)}</a></td>`;
          })
          .join('')}</tr></table>`,
      ),
    );
  if (c.button)
    parts.push(
      row(
        solidButton(c.button.label, c.button.url, accent),
        '6px 40px 24px',
        '',
        'text-align:center',
      ),
    );
  if (c.links)
    parts.push(
      row(
        `${esc(c.links.label)} ${c.links.items.map((x) => `<a class="lnk" href="${esc(x.url)}" style="color:${link};font-weight:600;text-decoration:none">${esc(x.label)}</a>`).join(' &nbsp;·&nbsp; ')}${c.links.after ? `<br>${esc(c.links.after)}` : ''}`,
        '0 40px 20px',
        't3',
        'color:#64748B;font-size:13px;line-height:21px;text-align:center',
      ),
    );
  if (c.steps?.length)
    parts.push(
      row(
        `<div class="t1" style="color:#0F172A;font-size:16px;line-height:24px;font-weight:700;padding-bottom:6px">What to do</div><table ${TABLE} width="100%">${c.steps
          .map(
            (s, i) =>
              `<tr><td valign="top" width="40" style="padding:7px 0"><table ${TABLE}><tr><td align="center" width="28" height="28" bgcolor="${top}" style="${FONT};width:28px;height:28px;background-color:${top};border-radius:14px;color:#FFFFFF;font-size:14px;line-height:28px;font-weight:700">${i + 1}</td></tr></table></td><td class="t2" valign="top" style="${FONT};padding:9px 0 7px;font-size:15px;line-height:23px;color:#334155">${esc(s)}</td></tr>`,
          )
          .join('')}</table>`,
      ),
    );
  if (c.note)
    parts.push(
      row(
        `<table ${TABLE} width="100%"><tr><td class="box t2" style="${FONT};background-color:${mix(top, '#FFFFFF', 0.92)};border:1px solid ${mix(top, '#FFFFFF', 0.8)};border-radius:12px;padding:14px 18px;font-size:14px;line-height:21px;color:#334155">${esc(c.note)}</td></tr></table>`,
      ),
    );
  if (c.button)
    parts.push(
      row(
        `If the button doesn&#39;t work, open this address:<br><a class="lnk" href="${esc(c.button.url)}" style="color:${link};word-break:break-all">${esc(c.button.url)}</a>`,
        '16px 40px 24px',
        't3 line',
        'border-top:1px solid #E2E8F0;font-size:12px;line-height:19px;color:#64748B',
      ),
    );

  const html = `<!doctype html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(oneLine(subject))}</title>
<!--[if mso]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]-->
${STYLE}</head>
<body class="bg" style="margin:0;padding:0;background-color:#EEF2F7">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${esc(c.preview)}${'&#847;&zwnj;&nbsp;'.repeat(60)}</div>
<table ${TABLE} width="100%" class="bg" bgcolor="#EEF2F7" style="background-color:#EEF2F7"><tr><td align="center" style="padding:28px 12px 36px">
<table ${TABLE} class="wrap" width="600" style="width:600px;max-width:600px">
<tr><td style="padding:0 6px 18px"><table ${TABLE}><tr>${logo}<td class="t1" valign="middle" style="${FONT};font-size:18px;line-height:26px;font-weight:700;color:#0F172A">${esc(name)}</td></tr></table></td></tr>
<tr><td align="center" bgcolor="${top}" style="background-color:${top};background-image:linear-gradient(135deg,${top} 0%,${mix(top, '#000000', 0.42)} 100%);border-radius:20px 20px 0 0;padding:20px 24px 30px">
<img src="cid:sc-${artFor(c.art, brand)}" width="336" height="210" alt="" style="display:block;border:0;width:336px;max-width:100%;height:auto;margin:0 auto">
<div style="${FONT};color:#FFFFFF;font-size:12px;line-height:18px;font-weight:700;letter-spacing:2px;text-transform:uppercase;padding-top:10px;opacity:.85">${esc(c.eyebrow)}</div>
<h1 class="h1" style="${FONT};margin:6px 0 0;color:#FFFFFF;font-size:30px;line-height:38px;font-weight:800;word-break:break-word">${esc(c.title)}</h1></td></tr>
<tr><td class="card" bgcolor="#FFFFFF" style="background-color:#FFFFFF;border-radius:0 0 20px 20px"><table ${TABLE} width="100%">
${parts.join('\n')}
</table></td></tr>
<tr><td class="px t3" align="center" style="${FONT};padding:24px 40px 0;font-size:13px;line-height:21px;color:#64748B">${supportHtml ? `Need help? ${supportHtml}<br>` : ''}${esc(sentBy)}${c.why ? `<br>${esc(c.why)}` : ''}</td></tr>
</table></td></tr></table></body></html>`;

  return { to, subject: oneLine(subject), text: ownText ?? plainText(to, brand, c), html };
}

/** Drawings with the SampConnect logo have a twin for organizations that hide the name. */
function artFor(art: MailArt, brand: MailBrand): MailArt {
  if (brand.poweredBy) return art;
  if (art === 'team') return 'team-plain';
  return art === 'invitation-new' ? 'invitation-new-plain' : art;
}

function footerText(brand: MailBrand) {
  return {
    support: brand.supportEmail ?? brand.supportUrl,
    sentBy: !brand.organizationName
      ? `Sent by ${brand.appName}`
      : !brand.poweredBy && brand.appName === 'SampConnect'
        ? `Sent by ${brand.organizationName}`
        : `Sent by ${brand.appName} for ${brand.organizationName}${brand.poweredBy && brand.appName !== 'SampConnect' ? ' · with SampConnect' : ''}`,
  };
}

function plainText(to: To, brand: MailBrand, c: MailContent): string {
  const { support, sentBy } = footerText(brand);
  const blocks = [
    `Hi ${to.name},`,
    ...c.paragraphs,
    ...(c.code ? [`${c.code.value}\n${c.code.caption}`] : []),
    ...(c.facts?.length ? [c.facts.map(([k, v]) => `${k}: ${v}`).join('\n')] : []),
    ...(c.button ? [`${c.button.label}:\n${c.button.url}`] : []),
    ...(c.steps?.length ? [c.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')] : []),
    ...(c.note ? [c.note] : []),
    [...(support ? [`Need help? ${support}`] : []), sentBy, ...(c.why ? [c.why] : [])].join('\n'),
  ];
  return `${blocks.join('\n\n')}\n`;
}

/** An organization's colour for its emails: SampConnect's green until it chose its own. */
export const mailColor = (primary: string) =>
  primary.toUpperCase() === '#2563EB' ? BRAND_GREEN : primary;
