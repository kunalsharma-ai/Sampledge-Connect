'use client';
import * as React from 'react';
import { inConnect } from '@/lib/connect-mode';
import type { LearnArticle, LearnCountry } from '@sampledge/contracts';
import { StateView } from '@sampledge/ui';
import { Flag } from '../brain/geo/geo-visuals';
import { ArticleCard } from './home';
import { LearnPage, Reveal } from './kit';
import { Out, ReportButton, SaveButton } from './library';

/** What the SampConnect team wrote (docs/learning-hub.md → Console): always with its source. */
export function ArticlePage({
  article: a,
  byCode,
  onBack,
  onCountry,
}: {
  article: LearnArticle;
  byCode: Map<string, LearnCountry>;
  onBack: () => void;
  onCountry: (code: string) => void;
}) {
  return (
    <LearnPage
      category={a.category}
      title={a.title}
      text={a.summary}
      onBack={onBack}
      tools={
        <SaveButton onDark item={{ kind: 'article', id: a.id, name: a.title, shelf: a.category }} />
      }
    >
      <article className="lh-card mx-auto max-w-3xl space-y-4 p-6 md:p-9">
        {a.year ? <p className="lh-text text-label">{a.year}</p> : null}
        {a.body.split(/\n\s*\n/).map((p, i) => (
          <Reveal key={i}>
            <p className="whitespace-pre-line text-body text-text">{p}</p>
          </Reveal>
        ))}
        {a.countries.length ? (
          <ul className="flex flex-wrap gap-2">
            {a.countries.map((c) =>
              byCode.has(c) ? (
                <li key={c}>
                  <button
                    type="button"
                    onClick={() => onCountry(c)}
                    className="flex items-center gap-2 rounded-full border border-border bg-surface-raised px-3 py-1.5 text-label text-text hover:border-border-strong"
                  >
                    <Flag code={c} className="w-6 rounded-sm" alt="" /> {byCode.get(c)!.name}
                  </button>
                </li>
              ) : null,
            )}
          </ul>
        ) : null}
        <p className="border-t border-border pt-4 text-meta font-normal text-text-subtle">
          Source: <Out href={a.source.url}>{a.source.name}</Out> ({a.source.licence}). Compared with
          it on{' '}
          {new Date(`${a.source.checked}T12:00:00`).toLocaleDateString('en', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
          {inConnect('. Written by the SampConnect team.')}
        </p>
        <ReportButton about={a.title} item={`article:${a.id}`} />
      </article>
    </LearnPage>
  );
}

/** A category made in the console. */
export function OwnCategoryPage({
  id,
  articles,
  onBack,
  onArticle,
}: {
  id: string;
  articles: LearnArticle[];
  onBack: () => void;
  onArticle: (id: string) => void;
}) {
  const list = articles.filter((a) => a.category === id);
  return (
    <LearnPage category={id} onBack={onBack}>
      {list.length ? (
        <ArticleList list={list} onArticle={onArticle} />
      ) : (
        <StateView
          state="empty"
          title="Nothing here yet"
          description={inConnect(
            'The SampConnect team hasn’t published anything in this category.',
          )}
        />
      )}
    </LearnPage>
  );
}
export const ArticleList = ({
  list,
  onArticle,
}: {
  list: LearnArticle[];
  onArticle: (id: string) => void;
}) => (
  <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
    {list.map((a, i) => (
      <Reveal as="li" key={a.id} i={i % 3} className="flex">
        <ArticleCard a={a} onOpen={() => onArticle(a.id)} />
      </Reveal>
    ))}
  </ul>
);
