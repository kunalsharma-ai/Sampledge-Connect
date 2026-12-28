import { strToU8, zipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import { libraryEmoji } from './emoji-library.js';
import { emojiArtPath } from './creative-base.js';
import {
  HTML_CARD_MAX,
  HtmlCardSchema,
  fillHtml,
  htmlCardDocument,
  htmlCardEmail,
  htmlCardMedia,
  htmlCardText,
} from './html-card.js';
import {
  HTML_START,
  HTML_TEMPLATES,
  buildHtmlCard,
  cleanHtml,
  htmlParts,
  importHtml,
  searchHtmlTemplates,
  setHtmlColor,
  setHtmlImage,
  setHtmlText,
} from './html-studio.js';

const MEDIA = `/v1/creative/media/${'a'.repeat(32)}/${'b'.repeat(24)}.${'c'.repeat(24)}`;
const draw = { site: 'https://chat.test', media: (p: string) => `https://chat.test/api${p}` };

describe('cleaning HTML', () => {
  it('leaves nothing that could run, load or lead somewhere', () => {
    const attacks = [
      '<script>alert(1)</script><p>x</p>',
      '<p onclick="alert(1)" onmouseover=alert(1)>x</p>',
      '<img src=x onerror=alert(1)>',
      '<img src="https://evil.example/t.gif">',
      '<img src="//evil.example/t.gif" srcset="https://evil.example/2x.png 2x">',
      '<a href="javascript:alert(1)">x</a><a href="https://evil.example">y</a>',
      '<svg><script>alert(1)</script></svg><svg/onload=alert(1)>',
      '<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=1 onerror=alert(1)&gt;">',
      '<svg></p><style><a id="</style><img src=1 onerror=alert(1)>">',
      '<noscript><p title="</noscript><img src=x onerror=alert(1)>">',
      '<iframe src="https://evil.example"></iframe><iframe srcdoc="<script>alert(1)</script>">',
      '<object data="evil.swf"></object><embed src=evil><video src=//evil.example poster=//evil.example>',
      '<form action="https://evil.example"><input type=password name=p><input type=submit><textarea></textarea></form>',
      '<meta http-equiv=refresh content="0;url=https://evil.example"><base href="https://evil.example/">',
      '<link rel=stylesheet href="https://evil.example/x.css">',
      '<style>@import url(https://evil.example/x.css);@import "//evil.example/x.css";p{color:red}</style><p>x</p>',
      '<style>@font-face{font-family:x;src:url(https://evil.example/f.woff)}</style>',
      '<style>p{background:url(https://evil.example/a)}p{background:url("//evil.example/a")}</style>',
      '<style>p{background:u\\72l(https://evil.example/a)}p{background:\\75\\72\\6c(//evil.example)}</style>',
      '<style>p{background:u/**/rl(//evil.example/a)}p{background:image-set("https://evil.example/a" 1x)}</style>',
      '<style>p{width:expression(alert(1));behavior:url(x.htc);-moz-binding:url(x)}</style>',
      '<style>p{--x:url(//evil.example/a);background:var(--x)}</style>',
      '<style>input[value^="a"]{background:url(https://evil.example/a)}</style>',
      '<style></sty</style>le><script>alert(1)</script></style>',
      '<style>p{content:"\\3c/style\\3e\\3cscript\\3e alert(1)"}</style>',
      '<p style="background:url(https://evil.example/a)">x</p>',
      '<p style="background:url(&quot;https://evil.example/a&quot;);color:red">x</p>',
      '<p title="x&quot;><img src=x onerror=alert(1)>">y</p>',
      '<table background="https://evil.example/a"><tr><td background="//evil.example">x</table>',
      '<template><img src=x onerror=alert(1)></template><!--><img src=x onerror=alert(1)>-->',
      '<plaintext><script>alert(1)</script>',
    ];
    for (const a of attacks) {
      const { html } = cleanHtml(a);
      // Words inside a quoted title are only words.
      expect(html.replace(/ title="[^"]*"/g, ''), a).not.toMatch(
        /<(?:script|svg|math|iframe|object|embed|video|form|meta|base|link|template|noscript|textarea)|\son[a-z]+=|href|javascript:|evil\.example|@import|@font-face|expression\(|behavior|url\((?!\/)|type="(?:password|submit|text)"/i,
      );
      expect(cleanHtml(html).html, a).toBe(html);
    }
  });

  it('keeps what makes a card nice, and says what it left out', () => {
    const r = cleanHtml(
      `<title>Hi</title><style>@media (max-width: 500px){.c > p{color:#abcdef !important}}@keyframes up{from{opacity:0}50%{opacity:.5}}.c::before{content:"★"}.c{background:linear-gradient(red,#fff),url('${MEDIA}');animation:up 1s}</style><body bgcolor="#eeeeee" style="margin:0"><div class=c><input type=checkbox id=o><label for=o>Open</label><p>A &amp; B &lt;3</p><img src="${MEDIA}" alt="us"></div><script>1</script><a href="https://x.example">site</a>`,
    );
    expect(r.title).toBe('Hi');
    expect(r.removed.sort()).toEqual(['links', 'scripts']);
    for (const part of [
      '@media (max-width: 500px){.c > p{color:#abcdef !important}}',
      '@keyframes up{from{opacity:0}50%{opacity:.5}}',
      'content:"★"',
      `url(${MEDIA})`,
      'bgcolor="#eeeeee"',
      '<input type="checkbox" id="o"><label for="o">Open</label>',
      'A &amp; B &lt;3',
      '<a>site</a>',
    ])
      expect(r.html).toContain(part);
    expect(htmlCardMedia({ html: r.html })).toEqual([MEDIA]);
  });

  it('survives pages made to choke it', () => {
    expect(cleanHtml('<div>'.repeat(5000) + 'x').html.length).toBeLessThan(5000);
    const slow = Date.now();
    cleanHtml(`<style>${'{'.repeat(20000)}${'a{b:url('.repeat(5000)}</style>${'<b'.repeat(9000)}`);
    fillHtml('<p>{name'.repeat(6000), {});
    expect(Date.now() - slow).toBeLessThan(4000);
  });
});

describe('HTML templates', () => {
  it('are plenty, valid, already clean, and use art that exists', () => {
    expect(HTML_TEMPLATES.length).toBeGreaterThan(1000);
    for (const t of HTML_TEMPLATES) {
      const card = buildHtmlCard(t.occasion.id, t.layout!, { to: 'Asha', from: 'Kunal' });
      expect(HtmlCardSchema.safeParse(card).error?.issues, t.id).toBeUndefined();
      expect(card.html, t.id).not.toMatch(/NaN|undefined/);
      if (['diwali', 'birthday', 'condolence'].includes(t.occasion.id)) {
        const clean = cleanHtml(card.html);
        expect(clean.removed, t.id).toEqual([]);
        expect(clean.html.match(/<img/g)?.length, t.id).toBe(card.html.match(/<img/g)?.length);
        expect(clean.html.length, t.id).toBeGreaterThan(card.html.length * 0.9);
        const text = htmlCardText({ ...card, html: clean.html });
        expect(text, t.id).toContain('Dear Asha,');
        expect(text, t.id).toContain(card.title);
      }
    }
    expect(emojiArtPath(libraryEmoji('🎉')!.e, '3d')).toContain('1f389');
    expect(cleanHtml(HTML_START).removed).toEqual([]);
    expect(searchHtmlTemplates(HTML_TEMPLATES, 'rakhi 3d flip')[0]?.id).toBe('raksha-bandhan.flip');
  });

  it('puts names in safely and leaves out lines that greet nobody', () => {
    const { html } = buildHtmlCard('birthday', 'letter');
    const evil = '<img src=x onerror=alert(1)>$&"';
    expect(fillHtml(html, { to: evil, from: evil })).not.toContain('<img src=x');
    expect(fillHtml(html, {})).not.toMatch(/Dear|\{/);
  });

  it('shows it behind a policy, and writes a page for email', () => {
    const card = { ...buildHtmlCard('diwali', 'banner', { to: 'Asha' }) };
    card.html = card.html.replace(/\/creative\/emoji\/3d\/[\da-f-]+\.webp/, MEDIA);
    const doc = htmlCardDocument(card, draw);
    expect(doc).toContain('default-src &#39;none&#39;');
    expect(doc).toContain(`https://chat.test/api${MEDIA}`);
    const mail = htmlCardEmail(card, draw);
    expect(mail).toMatch(/^<!DOCTYPE html>/);
    expect(mail).not.toMatch(/src="\//);
    expect(mail).toContain('Dear Asha,');
  });
});

describe('editing and uploading', () => {
  it('changes words, pictures and colours without touching the rest', () => {
    const html = cleanHtml(buildHtmlCard('birthday', 'banner').html).html;
    const parts = htmlParts(html);
    const i = parts.texts.findIndex((t) => t.startsWith('Happy'));
    expect(htmlParts(setHtmlText(html, i, 'Go <b>Asha</b>')).texts[i]).toBe('Go <b>Asha</b>');
    expect(htmlParts(setHtmlText(html, i, '')).texts.length).toBe(parts.texts.length);
    expect(htmlParts(setHtmlImage(html, 1, MEDIA)).images[1]!.src).toBe(MEDIA);
    const [first] = parts.colors;
    expect(htmlParts(setHtmlColor(html, first!, '#010203')).colors).toContain('#010203');
    expect(setHtmlColor(html, first!, '#010203')).not.toContain(first);
  });

  it('reads a ZIP with a page, its styles and pictures', async () => {
    const png = new Uint8Array([137, 80, 78, 71]);
    const zip = zipSync({
      'card/index.html': strToU8(
        '<link rel="stylesheet" href="css/a.css"><h1>Hello</h1><img src="./img/a%20b.png"><img src="https://evil.example/x.png"><img src="data:image/png;base64,iVBORw==">',
      ),
      'card/css/a.css': strToU8('h1{color:#ff0000;background:url(../img/a%20b.png)}'),
      'card/img/a b.png': png,
      'card/evil.exe': strToU8('no'),
      '__MACOSX/card/._index.html': strToU8('no'),
    });
    const store = vi.fn(async () => MEDIA);
    const r = await importHtml([{ name: 'card.zip', bytes: zip }], store);
    expect(store).toHaveBeenCalledTimes(2);
    expect(r.html).toContain(`background:url(${MEDIA})`);
    expect(r.html.match(/<img/g)).toHaveLength(2);
    expect(r.removed).toEqual(['pictures from other places']);
    await expect(importHtml([{ name: 'a.png', bytes: png }], store)).rejects.toThrow('HTML file');
    const bomb = zipSync({ 'a.html': new Uint8Array(21 * 1024 * 1024) });
    await expect(importHtml([{ name: 'b.zip', bytes: bomb }], store)).rejects.toThrow('20 MB');
  });

  it('refuses HTML that is too long', () => {
    const long = { title: 'x', html: 'x'.repeat(HTML_CARD_MAX + 1) };
    expect(HtmlCardSchema.safeParse(long).success).toBe(false);
  });
});
