'use client';
import * as React from 'react';
import {
  LEGAL_DOCS,
  LEGAL_LANGS,
  LEGAL_LANG_LABELS,
  type LegalLang,
  type LegalLive,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { useLegal, useLegalLang } from '@/lib/legal';

const date = (d: string) =>
  new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** Terms, Network offers and the privacy policy, as published (docs/legal-texts.md). */
export function LegalTextsView() {
  const legal = useLegal();
  const own = useLegalLang();
  const [picked, setPicked] = React.useState<LegalLang | null>(null);
  React.useEffect(() => {
    const l = new URLSearchParams(window.location.search).get('lang');
    if (LEGAL_LANGS.includes(l as LegalLang)) setPicked(l as LegalLang);
  }, []);
  // The text arrives after the page, so the browser could not go to /terms#privacy by itself.
  React.useEffect(() => {
    if (legal && window.location.hash)
      document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, [legal]);
  if (!legal)
    return <div className="h-96 animate-pulse rounded-2xl bg-surface-sunken" aria-busy="true" />;
  const lang = picked ?? own;
  return (
    <LegalDocs
      legal={legal}
      lang={lang}
      switcher={
        <div
          className="flex gap-1 rounded-xl border border-border p-1"
          role="group"
          aria-label="Language"
        >
          {LEGAL_LANGS.map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={l === lang}
              onClick={() => setPicked(l)}
              className={cn(
                'rounded-lg px-3 py-1.5 text-label',
                l === lang ? 'bg-accent text-accent-fg' : 'text-text-muted hover:text-text',
              )}
            >
              {LEGAL_LANG_LABELS[l]}
            </button>
          ))}
        </div>
      }
    />
  );
}

function LegalDocs({
  legal,
  lang,
  switcher,
}: {
  legal: LegalLive;
  lang: LegalLang;
  switcher: React.ReactNode;
}) {
  const texts = legal.texts[lang];
  return (
    <div data-testid="legal-texts" lang={lang === 'hinglish' ? 'hi-Latn' : 'en'}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-meta text-text-muted">
          Version {legal.version}
          {legal.publishedAt ? `, ${date(legal.publishedAt)}` : ''}
        </p>
        {switcher}
      </div>
      <nav className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-label" aria-label="On this page">
        {LEGAL_DOCS.map((d) => (
          <a key={d} href={`#${d}`} className="font-semibold text-accent hover:underline">
            {texts[d].title}
          </a>
        ))}
      </nav>
      {LEGAL_DOCS.map((d, i) => {
        const H = i ? 'h2' : 'h1';
        return (
          <section key={d} id={d} className="scroll-mt-24 pt-10">
            <H className={cn('font-display text-text', i ? 'text-h2' : 'text-h1')}>
              {texts[d].title}
            </H>
            <p className="mt-3 text-body text-text-muted">{texts[d].intro}</p>
            {texts[d].sections.map((s, n) => (
              <section key={n} className="mt-5">
                <h3 className="text-label font-semibold text-text">
                  {n + 1}. {s.title}
                </h3>
                <ul className="mt-1.5 list-disc space-y-1.5 ps-5 text-label font-normal text-text-muted marker:text-accent">
                  {s.points.map((p, k) => (
                    <li key={k}>{p}</li>
                  ))}
                </ul>
              </section>
            ))}
          </section>
        );
      })}
    </div>
  );
}
