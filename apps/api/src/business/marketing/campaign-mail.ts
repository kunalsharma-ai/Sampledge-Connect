import { deep, esc, inkOn } from '../../mail/layout.js';

/** How a business's own campaign emails look: its name, logo and colour, never SampConnect's. */
export interface CampaignLook {
  name: string;
  /** Absolute https address, or null. */
  logoUrl: string | null;
  color: string;
}

export interface CampaignMail {
  look: CampaignLook;
  /** The message, already escaped, with its links. */
  bodyHtml: string;
  imageUrl: string | null;
  buttons: { label: string; url: string }[];
  /** Lines under the card: the footer text and the postal address. */
  footer: string[];
  /** Null for test sends. */
  unsubscribe: string | null;
  /** Open tracking, when the workspace switched it on. */
  pixel: string | null;
}

const FONT = "font-family:'Segoe UI',Roboto,'Helvetica Neue',Helvetica,Arial,sans-serif";
const TABLE = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';
const DARK =
  '.bg{background-color:#0B1220!important}.card{background-color:#151E2E!important}.t1{color:#F1F5F9!important}.t3{color:#94A3B8!important}.t1 a{color:#93C5FD!important}';

/** The frame around a Business broadcast or automation email (docs/broadcasts.md). */
export function campaignHtml(m: CampaignMail): string {
  const top = deep(m.look.color);
  const logo =
    m.look.logoUrl && /^https?:\/\//.test(m.look.logoUrl)
      ? `<td valign="middle" style="padding-right:12px"><table ${TABLE}><tr><td bgcolor="#FFFFFF" style="background-color:#FFFFFF;border-radius:10px;padding:5px"><img src="${esc(m.look.logoUrl)}" alt="${esc(m.look.name)}" height="34" style="display:block;border:0;height:34px;width:auto;max-width:160px"></td></tr></table></td>`
      : '';
  const buttons = m.buttons
    .map(
      (b, i) =>
        `<a href="${esc(b.url)}" class="btn" style="${FONT};display:inline-block;margin:0 8px 10px 0;padding:13px 28px;border-radius:12px;border:2px solid ${m.look.color};${i ? `color:${top};background-color:#FFFFFF` : `color:${inkOn(m.look.color)};background-color:${m.look.color}`};font-size:15px;line-height:22px;font-weight:700;text-decoration:none">${esc(b.label)}</a>`,
    )
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">
<style>@media (max-width:620px){.wrap{width:100%!important}.px{padding-left:22px!important;padding-right:22px!important}.btn{display:block!important;text-align:center!important;margin-right:0!important}}@media (prefers-color-scheme:dark){${DARK}}</style></head>
<body class="bg" style="margin:0;padding:0;background-color:#EEF2F7">
<table ${TABLE} width="100%" class="bg" bgcolor="#EEF2F7" style="background-color:#EEF2F7"><tr><td align="center" style="padding:28px 12px 36px">
<table ${TABLE} class="wrap" width="600" style="width:600px;max-width:600px">
<tr><td class="px" bgcolor="${top}" style="background-color:${top};background-image:linear-gradient(135deg,${m.look.color} 0%,${top} 100%);border-radius:18px 18px 0 0;padding:20px 32px"><table ${TABLE}><tr>${logo}<td valign="middle" style="${FONT};color:${inkOn(m.look.color)};font-size:20px;line-height:28px;font-weight:700">${esc(m.look.name)}</td></tr></table></td></tr>
${m.imageUrl ? `<tr><td class="card" bgcolor="#FFFFFF" style="background-color:#FFFFFF"><img src="${esc(m.imageUrl)}" alt="" width="600" style="display:block;border:0;width:100%;max-width:600px;height:auto"></td></tr>` : ''}
<tr><td class="card px t1" bgcolor="#FFFFFF" style="${FONT};background-color:#FFFFFF;${buttons ? '' : 'border-radius:0 0 18px 18px;'}padding:30px 32px;color:#1F2937;font-size:16px;line-height:26px;word-break:break-word">${m.bodyHtml}</td></tr>
${buttons ? `<tr><td class="card px" bgcolor="#FFFFFF" style="background-color:#FFFFFF;border-radius:0 0 18px 18px;padding:0 32px 24px">${buttons}</td></tr>` : ''}
<tr><td class="px t3" align="center" style="${FONT};padding:22px 32px 0;color:#64748B;font-size:12px;line-height:19px">${m.footer.map(esc).join('<br>')}<br>
${m.unsubscribe ? `<a class="t3" href="${esc(m.unsubscribe)}" style="color:#64748B">Unsubscribe</a>` : 'Test message: real sends have an unsubscribe link here.'}</td></tr>
</table></td></tr></table>${m.pixel ? `<img src="${esc(m.pixel)}" width="1" height="1" alt="">` : ''}</body></html>`;
}
