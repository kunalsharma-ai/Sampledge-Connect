import { describe, expect, it } from 'vitest';
import { SAMPCONNECT_BRAND, deep, renderMail } from './layout.js';
import { inlinePictures, withPictures } from './mail-art.js';
import { emailTemplates, sampleMail } from './templates.js';

const sample = (id: string, color?: string) =>
  sampleMail(id, {
    to: { name: 'Kunal', email: 'kunal@x.test' },
    base: 'https://x.test',
    supportEmail: null,
    color,
  })!.mail;
const ids = emailTemplates().map((t) => t.id);

describe('email templates', () => {
  it('have their own ids and subjects', () => {
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(sample(id).subject, id).toMatch(/^\S.{5,}[^\n]$/);
    expect(
      sampleMail('nope', { to: { name: '', email: '' }, base: '', supportEmail: null }),
    ).toBeNull();
  });

  it.each(ids)('%s has pictures that exist, a text version and no leftovers', (id) => {
    const m = sample(id);
    const cids = new Set([...m.html.matchAll(/cid:([\w-]+)/g)].map((x) => x[1]));
    expect(
      inlinePictures(m.html)
        .map((p) => p.cid)
        .sort(),
    ).toEqual([...cids].sort());
    if (id !== 'campaign') expect(cids.size).toBe(2);
    expect(withPictures(m.html)).not.toContain('cid:');
    expect(m.text.length).toBeGreaterThan(40);
    expect(m.text).not.toMatch(/<\/?(p|td|br|a|div)\b/);
    expect(m.html + m.text + m.subject).not.toMatch(/undefined|\[object|NaN|Invalid Date/);
    // Gmail cuts longer emails off.
    expect(m.html.length).toBeLessThan(90_000);
  });

  it('escape everything people typed', () => {
    const x = '<img src=x onerror=alert(1)>"\'&';
    const { html } = renderMail(
      { name: x, email: 'a@b.test' },
      x,
      { ...SAMPCONNECT_BRAND, organizationName: x, appName: x, supportUrl: `https://x.test/${x}` },
      {
        art: 'sent',
        eyebrow: x,
        preview: x,
        title: x,
        paragraphs: [x],
        code: { value: x, caption: x },
        event: { title: x, startsAt: new Date(), timeZone: 'UTC', lines: [x] },
        quote: { label: x, text: x },
        choices: { label: x, items: [{ label: x, url: x, kind: 'no' }] },
        lists: [{ title: x, items: [x], kind: 'good' }],
        facts: [[x, x]],
        button: { label: x, url: x },
        links: { label: x, items: [{ label: x, url: x }], after: x },
        steps: [x],
        note: x,
        why: x,
      },
    );
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain(`"'&`);
  });

  it('keep white text readable on any brand colour', () => {
    for (const c of ['#FFFFFF', '#FFE600', '#F59E0B', '#22D3EE', '#12825C', '#000000']) {
      const [r, g, b] = [1, 3, 5]
        .map((i) => parseInt(deep(c).slice(i, i + 2), 16) / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      expect(1.05 / (0.2126 * r! + 0.7152 * g! + 0.0722 * b! + 0.05), c).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });

  it('leave our logo out for an organization that hides the SampConnect name', () => {
    const { html } = renderMail(
      { name: 'A', email: 'a@b.test' },
      'Hello',
      { ...SAMPCONNECT_BRAND, organizationName: 'Acme', logoUrl: null, poweredBy: false },
      { art: 'team', eyebrow: 'x', preview: 'x', title: 'x', paragraphs: [] },
    );
    expect(html).toContain('cid:sc-team-plain');
    expect(html).not.toContain('sc-logo');
    expect(html).not.toContain('SampConnect');
  });
});
