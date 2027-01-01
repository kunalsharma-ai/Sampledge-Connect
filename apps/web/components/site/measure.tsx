'use client';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { Button } from '@sampledge/ui';
import { SiteLink } from './page-film';

const KEY = 'sc.measure';
type Answer = 'yes' | 'no';
type Layer = { dataLayer?: unknown[] };

/**
 * Visitor numbers with Google Analytics or Tag Manager, only when the Console → Website has an id
 * and only after the visitor said yes. Nothing is asked from Google before that.
 */
export function Measure({ ga4, gtm }: { ga4: string; gtm: string }) {
  const t = useT();
  const [answer, setAnswer] = React.useState<Answer | null | undefined>(undefined);
  React.useEffect(() => {
    try {
      const a = localStorage.getItem(KEY);
      setAnswer(a === 'yes' || a === 'no' ? a : null);
    } catch {
      setAnswer('no');
    }
  }, []);
  React.useEffect(() => {
    if (answer !== 'yes' || document.getElementById(KEY)) return;
    const layer = ((window as Layer).dataLayer ??= []);
    const s = document.createElement('script');
    s.id = KEY;
    s.async = true;
    if (gtm) {
      layer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
      s.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtm)}`;
    } else {
      // gtag reads `arguments`, not an array.
      const gtag: (...a: unknown[]) => void = function () {
        // eslint-disable-next-line prefer-rest-params
        layer.push(arguments);
      };
      gtag('js', new Date());
      gtag('config', ga4);
      s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4)}`;
    }
    document.head.append(s);
  }, [answer, ga4, gtm]);
  if (answer !== null) return null;
  const say = (a: Answer) => {
    try {
      localStorage.setItem(KEY, a);
    } catch {
      /* asked again next time */
    }
    setAnswer(a);
  };
  return (
    <aside
      aria-label={t('Visitor numbers')}
      data-testid="measure-ask"
      className="fixed bottom-4 start-4 z-[39] max-w-[min(360px,calc(100vw-112px))] rounded-2xl border border-border bg-surface p-5 text-text shadow-xl"
    >
      <p className="text-label font-normal leading-relaxed">
        {t(
          'May we count your visit with Google Analytics? It helps us see which pages are useful. The website works the same without it.',
        )}{' '}
        <SiteLink href="/terms#privacy" className="underline underline-offset-4">
          {t('Privacy Policy')}
        </SiteLink>
      </p>
      <div className="mt-4 flex gap-2">
        <Button size="sm" variant="secondary" onClick={() => say('no')}>
          {t('No')}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => say('yes')}>
          {t('Yes, count me')}
        </Button>
      </div>
    </aside>
  );
}
