import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SampAppLogo, SampConnectLink } from './samp-app-logo';
import { AppLogo } from './apps/app-logo';

const html = (el: React.ReactElement) => renderToStaticMarkup(el);
const h = React.createElement as (t: unknown, p: object) => React.ReactElement;

describe('SampAppLogo', () => {
  it('shows the official animated icon with a still picture for reduced motion', () => {
    const out = html(h(SampAppLogo, { app: 'SampForce', size: 40 }));
    expect(out).toContain('src="/apps/sampforce/icon.svg"');
    expect(out).toContain('media="(prefers-reduced-motion: reduce)"');
    expect(out).toContain('srcSet="/apps/sampforce/icon.png"');
    expect(out).toContain('alt="SampForce logo"');
    expect(out).toContain('width:40px;height:40px');
  });

  it('sizes the full logo from its artwork and picks the light-background file by default', () => {
    const out = html(h(SampAppLogo, { app: 'sampledge.samptrek', variant: 'logo', size: 48 }));
    expect(out).toContain('src="/apps/samptrek/logo-light.svg"');
    expect(out).toContain(`width:${Math.round((48 * 1434) / 384)}px`);
    expect(out).toContain('alt="SampTrek by Sampledge"');
    expect(html(h(SampAppLogo, { app: 'SampBidX', variant: 'logo', on: 'dark' }))).toContain(
      '/apps/sampbidx/logo-dark.svg',
    );
  });

  it('can be still, decorative, and renders nothing for other apps', () => {
    const out = html(h(SampAppLogo, { app: 'talk2tax', still: true, decorative: true }));
    expect(out).toContain('src="/apps/talk2tax/icon.png"');
    expect(out).not.toContain('<source');
    expect(out).toContain('alt=""');
    expect(out).toContain('aria-hidden="true"');
    expect(html(h(SampAppLogo, { app: 'Slack' }))).toBe('');
  });

  it('App tiles use the official logo unless an admin uploaded their own', () => {
    expect(html(h(AppLogo, { name: 'SampCrew', logo: '/apps/sampcrew.svg' }))).toContain(
      '/apps/sampcrew/icon.svg',
    );
    const custom = html(h(AppLogo, { name: 'SampCrew', logo: 'https://cdn.example.com/crew.png' }));
    expect(custom).toContain('https://cdn.example.com/crew.png');
    expect(custom).not.toContain('/apps/sampcrew/icon.svg');
  });

  it('writes the name beside an app that only has a mark', () => {
    const out = html(h(SampAppLogo, { app: 'madp', variant: 'logo', size: 40 }));
    expect(out).toContain('src="/apps/madp/icon.svg"');
    expect(out).toContain('aria-label="MADP by Sampledge"');
    expect(out).toContain('>MADP</span>');
    expect(html(h(AppLogo, { name: 'Samp360 DIY', logo: '/apps/samp360diy/icon.svg' }))).toContain(
      'srcSet="/apps/samp360diy/icon.png"',
    );
  });

  it('uses the simpler SampBuzz mark at small sizes', () => {
    expect(html(h(SampAppLogo, { app: 'sampbuzz', size: 18 }))).toContain('icon-small.svg');
    const big = html(h(SampAppLogo, { app: 'sampbuzz', size: 40 }));
    expect(big).toContain('src="/apps/sampbuzz/icon.svg"');
    expect(big).not.toContain('icon-small');
  });

  it('labels the connect banner', () => {
    expect(html(h(SampConnectLink, { app: 'sampcode', connected: true }))).toContain(
      'aria-label="SampConnect connected to SampCode"',
    );
  });
});
