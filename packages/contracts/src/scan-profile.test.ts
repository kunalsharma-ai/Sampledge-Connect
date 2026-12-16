import { describe, expect, it } from 'vitest';
import { Resvg } from '@resvg/resvg-js';
import jsqrModule from 'jsqr';

// jsqr is CommonJS: the callable is the default export at run time.
type JsQr = (
  data: Uint8ClampedArray,
  w: number,
  h: number,
  o?: { inversionAttempts?: 'dontInvert' },
) => { data: string } | null;
const jsQR = ((jsqrModule as unknown as { default?: JsQr }).default ??
  jsqrModule) as unknown as JsQr;
import {
  QR_CHECK_SIZES,
  QR_EYE_BALLS,
  cropToCode,
  QR_EYE_FRAMES,
  QR_FRAMES,
  QR_MODULE_STYLES,
  QR_TEMPLATES,
  QrDesignSchema,
  buildVCard,
  checkScannability,
  contrastRatio,
  jpegToPdf,
  parseScannedText,
  qrFileName,
  renderQrCard,
  shareLinks,
  type QrDesign,
} from './scan-profile.js';

// A tiny photo (2×2 PNG) for the centre.
const PHOTO =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==';

/** Draw the code the way the apps check it (tile only, camera-like size), and try to read it. */
function decodeCard(card: ReturnType<typeof renderQrCard>): string | null {
  const results = QR_CHECK_SIZES.map((w) => decode(cropToCode(card), w));
  return results.every((r) => r === results[0]) ? results[0]! : null;
}
function decode(svg: string, width = 420): string | null {
  const png = new Resvg(svg, {
    fitTo: { mode: 'width', value: width },
    background: 'white',
  }).render();
  const data = new Uint8ClampedArray(png.pixels);
  const r = jsQR(data, png.width, png.height, { inversionAttempts: 'dontInvert' });
  return r?.data ?? null;
}

const URL_SHORT = 'https://connect.example.com/p/ab3k9mxq2z?s=q';
const URL_LONG = 'https://sampconnect.some-long-company-name.example.org/p/ab3k9mxq2z?s=q';

describe('QR templates', () => {
  it('are valid designs with unique ids', () => {
    expect(new Set(QR_TEMPLATES.map((t) => t.id)).size).toBe(QR_TEMPLATES.length);
    expect(QR_TEMPLATES.length).toBeGreaterThanOrEqual(15);
    for (const t of QR_TEMPLATES) expect(QrDesignSchema.safeParse(t.design).success).toBe(true);
  });

  it.each(QR_TEMPLATES.map((t) => [t.id, t.design] as const))(
    '%s passes the design rules and decodes from pixels',
    (_id, design) => {
      expect(checkScannability(design).ok).toBe(true);
      for (const url of [URL_SHORT, URL_LONG]) {
        const card = renderQrCard({ url, design, name: 'Ava Patel', photo: PHOTO });
        expect(decodeCard(card)).toBe(url);
      }
    },
  );

  it('the whole classic card also decodes without cropping', () => {
    const card = renderQrCard({ url: URL_SHORT, design: QR_TEMPLATES[4]!.design, name: 'Ava' });
    expect(decode(card.svg)).toBe(URL_SHORT);
  });

  it('every module, eye and frame style decodes', () => {
    const base = QR_TEMPLATES[0]!.design;
    const variants: QrDesign[] = [
      ...QR_MODULE_STYLES.map((moduleStyle) => ({ ...base, moduleStyle })),
      ...QR_EYE_FRAMES.map((eyeFrame) => ({ ...base, eyeFrame })),
      ...QR_EYE_BALLS.map((eyeBall) => ({ ...base, eyeBall })),
      ...QR_FRAMES.map((frame) => ({ ...base, frame })),
      ...(['none', 'photo', 'logo', 'initials'] as const).map((center) => ({ ...base, center })),
    ];
    for (const d of variants) {
      const card = renderQrCard({ url: URL_LONG, design: d, name: 'Ben', photo: PHOTO });
      expect(
        decodeCard(card),
        JSON.stringify([d.moduleStyle, d.eyeFrame, d.eyeBall, d.frame, d.center]),
      ).toBe(URL_LONG);
    }
    // ~30 full card renders + pixel decodes: about 3 s locally, over 5 s on CI runners.
  }, 30_000);
});

describe('checkScannability', () => {
  const base = QR_TEMPLATES[4]!.design; // Classic black on white
  it('refuses light codes on dark tiles and low contrast', () => {
    expect(
      checkScannability({
        ...base,
        code: { type: 'solid', colors: ['#FFFFFF', '#FFFFFF'], angle: 0 },
        tile: '#000000',
      }).ok,
    ).toBe(false);
    const low = checkScannability({
      ...base,
      code: { type: 'solid', colors: ['#B0B0B0', '#B0B0B0'], angle: 0 },
    });
    expect(low.ok).toBe(false);
    expect(low.issues[0]!.field).toBe('code');
    // One gradient stop too light is enough to fail.
    expect(
      checkScannability({
        ...base,
        code: { type: 'linear', colors: ['#000000', '#DDDDDD'], angle: 0 },
      }).ok,
    ).toBe(false);
    expect(
      checkScannability({ ...base, eyeColor: '#EEEEEE' }).issues.some(
        (i) => i.field === 'eyeColor',
      ),
    ).toBe(true);
  });
  it('warns between 3.2:1 and 4.5:1 but allows it', () => {
    const mid = checkScannability({
      ...base,
      code: { type: 'solid', colors: ['#7A7A7A', '#7A7A7A'], angle: 0 },
    });
    expect(contrastRatio('#7A7A7A', '#FFFFFF')).toBeGreaterThan(3.2);
    expect(mid.ok).toBe(true);
    expect(mid.issues[0]!.level).toBe('warning');
  });
  it('a design that fails the rules also fails to decode (rules are not too loose)', () => {
    const bad = {
      ...base,
      code: {
        type: 'solid' as const,
        colors: ['#E5E5E5', '#E5E5E5'] as [string, string],
        angle: 0,
      },
    };
    expect(checkScannability(bad).ok).toBe(false);
    expect(decodeCard(renderQrCard({ url: URL_SHORT, design: bad, name: '' }))).toBeNull();
  });
});

describe('parseScannedText', () => {
  it('reads card links from any SampConnect address, bare codes and network profiles', () => {
    expect(parseScannedText('https://x.example/p/AB3K9MXQ2Z?s=q')).toEqual({
      kind: 'card',
      code: 'ab3k9mxq2z',
      origin: 'https://x.example',
    });
    expect(parseScannedText('ab3k9mxq2z')).toMatchObject({ kind: 'card', code: 'ab3k9mxq2z' });
    expect(parseScannedText('sampconnect://p/ab3k9mxq2z')).toMatchObject({ kind: 'card' });
    expect(parseScannedText('https://x.example/n/@ava.p')).toMatchObject({
      kind: 'network',
      handle: 'ava.p',
    });
    expect(parseScannedText('https://other.example/menu')).toEqual({
      kind: 'link',
      url: 'https://other.example/menu',
    });
    expect(parseScannedText('WIFI:S:home;;')).toMatchObject({ kind: 'text' });
    expect(parseScannedText('javascript:alert(1)')).toMatchObject({ kind: 'text' });
  });
});

describe('sharing helpers', () => {
  it('builds share links that carry the message and the link', () => {
    const l = shareLinks('https://x.example/p/ab3k9mxq2z', 'Hi there', 'Ava');
    expect(decodeURIComponent(l.whatsapp)).toContain('Hi there https://x.example/p/ab3k9mxq2z');
    expect(l.sms.startsWith('sms:')).toBe(true);
    expect(l.linkedin).toContain(encodeURIComponent('https://x.example/p/ab3k9mxq2z'));
    expect(decodeURIComponent(l.email)).toContain('Ava on SampConnect');
    expect(qrFileName('Ava  Patel!', 'png')).toBe('Ava-Patel-SampConnect-QR.png');
  });

  it('writes a vCard 3.0 with escaped values', () => {
    const v = buildVCard(
      {
        displayName: 'Ava Patel',
        headline: 'Head of Research, EMEA',
        title: null,
        organizationName: 'Acme; Ltd',
        email: 'ava@acme.example',
        phone: '+44 7700 900123',
        location: 'London',
        bio: 'Line one\nLine two',
        socials: [{ network: 'linkedin', value: 'avapatel' }],
        url: 'https://x.example/p/ab3k9mxq2z',
      },
      null,
      (s) => `https://www.linkedin.com/in/${s.value}`,
    );
    expect(v).toContain('BEGIN:VCARD\r\nVERSION:3.0\r\nN:Patel;Ava;;;\r\nFN:Ava Patel');
    expect(v).toContain('ORG:Acme\\; Ltd');
    expect(v).toContain('TITLE:Head of Research\\, EMEA');
    expect(v).toContain('NOTE:Line one\\nLine two');
    expect(v).toContain('URL;TYPE=linkedin:https://www.linkedin.com/in/avapatel');
    expect(v.endsWith('END:VCARD\r\n')).toBe(true);
  });

  it('wraps a JPEG in a valid one-page PDF', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const pdf = new TextDecoder('latin1').decode(jpegToPdf(jpeg, 100, 125, 'Ava (QR)'));
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf).toContain('/Filter /DCTDecode /Length 4');
    expect(pdf).toContain('/Title (Ava \\(QR\\))');
    const xref = Number(/startxref\n(\d+)/.exec(pdf)![1]);
    expect(pdf.slice(xref, xref + 4)).toBe('xref');
  });
});
