import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Loadable, LogoLoader, LogoSpinner } from './components/loader.js';
import { Button } from './components/button.js';

const html = renderToStaticMarkup;

describe('the one loader', () => {
  it('says what it loads and waits a moment before it shows', () => {
    const out = html(<LogoLoader label="Loading games…" />);
    expect(out).toContain('role="status"');
    expect(out).toContain('Loading games…');
    expect(out).toContain('sc-wait-in');
    expect(html(<LogoLoader now />)).not.toContain('sc-wait-in');
  });

  it('is decoration beside words, and speaks when it stands alone', () => {
    expect(html(<LogoSpinner />)).toContain('aria-hidden="true"');
    expect(html(<LogoSpinner label="Searching" />)).toContain('role="status"');
  });

  it('is what a busy button shows', () => {
    expect(html(<Button loading>Save</Button>)).toContain('sc-wait');
    expect(html(<Button>Save</Button>)).not.toContain('sc-wait');
  });

  it('shows content, a failure with a way on, a skeleton or the logo', () => {
    const at = (p: Partial<React.ComponentProps<typeof Loadable>>) =>
      html(
        <Loadable ready={false} {...p}>
          content
        </Loadable>,
      );
    expect(at({ ready: true, error: 'No connection' })).toBe('content');
    expect(at({ error: 'No connection', onRetry: () => {} })).toMatch(/alert[\s\S]*Try again/);
    expect(at({ error: 'No connection' })).not.toContain('Try again');
    expect(at({ skeleton: <i>shape</i> })).toContain('shape');
    expect(at({})).toContain('data-logo-loader');
  });
});
