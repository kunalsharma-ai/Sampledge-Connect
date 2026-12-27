'use client';
import * as React from 'react';
import {
  DEFAULT_LEARN_POLICY,
  LearnPolicySchema,
  type LearnArticle,
  type LearnPolicy,
  type LearnPolicyView,
  type LearnTrend,
} from '@sampledge/contracts';
import type { LearnCall } from './me';

/** On `window`: the console changed the hub's look or its articles, or the connection is back. */
export const LEARN_CHANGED = 'learning:changed';
const KEY = 'sc.learn.policy';
const kept = (): LearnPolicy => {
  try {
    const r = LearnPolicySchema.safeParse(JSON.parse(localStorage.getItem(KEY) ?? '{}'));
    if (r.success) return r.data;
  } catch {
    // A private window: the standard look until the server answers.
  }
  return DEFAULT_LEARN_POLICY;
};

/**
 * What the SampConnect team decides about the hub (docs/learning-hub.md → Console): its look, its
 * own articles, and what was opened most. The look is kept on this device, so the right colours
 * are there from the first moment.
 */
export function useLearnDesk(call: LearnCall | null) {
  const [policy, setPolicy] = React.useState(kept);
  const [articles, setArticles] = React.useState<LearnArticle[]>([]);
  const [trending, setTrending] = React.useState<LearnTrend[]>([]);
  React.useEffect(() => {
    if (!call) return;
    let live = true;
    const load = () => {
      // Without an answer the hub still works with what it has.
      const get = <T>(path: string, then: (v: T) => void) =>
        void call<T>('GET', `/v1/learning/${path}`).then((v) => live && then(v), () => undefined); // prettier-ignore
      get<LearnPolicyView>('policy', ({ policy: p }) => {
        const r = LearnPolicySchema.safeParse(p);
        if (!r.success) return;
        setPolicy(r.data);
        try {
          localStorage.setItem(KEY, JSON.stringify(r.data));
        } catch {
          // Asked again next time.
        }
      });
      get<LearnArticle[]>('articles', setArticles);
      get<LearnTrend[]>('trending', setTrending);
    };
    load();
    window.addEventListener(LEARN_CHANGED, load);
    return () => {
      live = false;
      window.removeEventListener(LEARN_CHANGED, load);
    };
  }, [call]);
  /** Counts that something was opened; never who opened it. */
  const seen = React.useCallback(
    (topic: string) => {
      void call?.('POST', '/v1/learning/seen', { topic }).catch(() => undefined);
    },
    [call],
  );
  return { policy, articles, trending, seen };
}
