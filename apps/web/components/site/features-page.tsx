'use client';
import {
  FEATURE_HELP,
  FEATURE_HELP_CATEGORIES,
  FEATURE_HELP_CATEGORY_LABELS,
} from '@sampledge/contracts';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { Search } from 'lucide-react';
import { themeToCssVars } from '@sampledge/design-tokens';
import { useTheme } from '@sampledge/ui';
import { FeaturesBento, MakeItYours } from '@/components/public/landing-sections';
import { Photo } from './phone';
import { SitePageFrame } from './site-page';

/** What the app itself says about its features: the same guides as in its Help. */
const GUIDES = FEATURE_HELP.filter((f) => f.audience === 'everyone' && f.category !== 'clients');

export function FeaturesPage() {
  const t = useT();
  const { theme } = useTheme();
  const [q, setQ] = React.useState('');
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = GUIDES.filter((f) => {
    const all = `${t(f.title)} ${t(f.summary)} ${f.title} ${f.what}`.toLowerCase();
    return words.every((w) => all.includes(w));
  });
  return (
    <SitePageFrame
      slug="features"
      title={msg('Everything it can do')}
      lead={msg(
        'No small print and no “coming soon”. These are the features in the app today, in the words of its own guide.',
      )}
      cta={msg('Create your free account')}
      art={<Photo name="talk" />}
      next="why-sampconnect"
    >
      <section className="sc-sec" aria-labelledby="list-title">
        <h2 id="list-title" className="sc-h2">
          {t('Find a feature')}
        </h2>
        <label className="sc-find">
          <Search aria-hidden />
          <span className="sr-only">{t('Search the features')}</span>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('Try “calls” or “notes”')}
          />
        </label>
        <p role="status" className="mt-3 text-label font-normal text-text-muted">
          {t('{count} features', { count: found.length })}
        </p>
        {FEATURE_HELP_CATEGORIES.map((c) => {
          const list = found.filter((f) => f.category === c);
          return list.length ? (
            <div key={c} className="sc-list">
              <h3>{t(FEATURE_HELP_CATEGORY_LABELS[c])}</h3>
              <ul>
                {list.map((f) => (
                  <li key={f.id}>
                    <details>
                      <summary>
                        <b>{t(f.title)}</b>
                        <span>{t(f.summary)}</span>
                      </summary>
                      <p>{t(f.what)}</p>
                      <p>{t(f.why)}</p>
                    </details>
                  </li>
                ))}
              </ul>
            </div>
          ) : null;
        })}
        {found.length ? null : (
          <p className="mt-10">{t('Nothing with these words. Try a shorter one.')}</p>
        )}
      </section>
      <FeaturesBento />
      {/* The one place that wears the visitor's own theme: here they choose it. */}
      <div
        className="bg-bg text-text"
        style={{ ...themeToCssVars(theme), colorScheme: theme.mode } as React.CSSProperties}
        suppressHydrationWarning
      >
        <MakeItYours />
      </div>
    </SitePageFrame>
  );
}
