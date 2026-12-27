import { describe, expect, it } from 'vitest';
import { learnAnswer, readLearnAsk } from './learnBridge';

const ask = (o: object) => readLearnAsk(JSON.stringify({ id: 1, method: 'GET', ...o }));

describe('what the Learning Hub page may ask the app', () => {
  it('takes the hub’s own addresses', () => {
    expect(ask({ path: '/v1/learning/me?day=2026-12-27' })?.path).toBe(
      '/v1/learning/me?day=2026-12-27',
    );
    expect(ask({ path: '/v1/learning/me/saved/thing%3AQ243', method: 'DELETE' })).not.toBeNull();
    expect(
      ask({ path: '/v1/learning/me/saved/city%3AParis%7CFR', method: 'DELETE' }),
    ).not.toBeNull();
  });
  it('takes nothing else', () => {
    for (const path of [
      '/v1/me',
      '/v1/learning/../me',
      '/v1/learning/%2e%2e/me',
      '/v1/learning/%2E./me',
      'https://example.com/v1/learning/me',
      '/v1/learningx',
      '/v1/learning/me#x',
      '/v1/learning//x',
    ])
      // prettier-ignore
      expect(ask({ path }), path).toBeNull();
    expect(ask({ path: '/v1/learning/me', method: 'PUT' })).toBeNull();
    expect(readLearnAsk('games')).toBeNull();
    expect(readLearnAsk('null')).toBeNull();
  });
  it('answers with a script that can’t be broken by the data', () => {
    const seen: unknown[] = [];
    const window = { dispatchEvent: (e: { detail: unknown }) => seen.push(e.detail) };
    class CustomEvent {
      detail: unknown;
      constructor(_: string, o: { detail: unknown }) {
        this.detail = o.detail;
      }
    }
    const data = { name: `'); alert(1); //\u2028"` };
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    new Function('window', 'CustomEvent', learnAnswer(7, true, data))(window, CustomEvent);
    expect(seen).toEqual([{ id: 7, ok: true, data }]);
  });
});
