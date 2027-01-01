'use client';
import { searchFaqs } from '@sampledge/contracts';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { Search } from 'lucide-react';
import { Answers } from './answers';
import { AskUs } from './ask-us';
import { HELP_TOPICS, topicFaqs } from './help-topics';
import { Photo } from './phone';
import { SitePageFrame } from './site-page';

/** /faqs: every question of the app's Help, by topic, each once. */
export function FaqsPage() {
  const t = useT();
  const [q, setQ] = React.useState('');
  const found = q.trim().length > 1 ? new Set(searchFaqs(q).map((f) => f.id)) : null;
  const shown = new Set<string>();
  const groups = HELP_TOPICS.map((topic) => ({
    topic,
    items: topicFaqs(topic).filter((f) => {
      if (shown.has(f.id) || (found && !found.has(f.id))) return false;
      shown.add(f.id);
      return true;
    }),
  })).filter((g) => g.items.length);
  return (
    <SitePageFrame
      slug="faqs"
      title={msg('You ask, we answer')}
      lead={msg('Short answers in plain words. If yours is missing, ask our team.')}
      go={msg('See all questions')}
      art={<Photo name="cafe" />}
      next="help"
    >
      <section className="sc-sec" aria-labelledby="faq-title">
        <h2 id="faq-title" className="sc-h2">
          {t('All questions')}
        </h2>
        <label className="sc-find">
          <Search aria-hidden />
          <span className="sr-only">{t('Search the questions')}</span>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('Type a word')}
          />
        </label>
        <p role="status" className="mt-3 text-label font-normal text-text-muted">
          {t('{count} questions', { count: shown.size })}
        </p>
        {groups.map((g) => (
          <div key={g.topic.id} className="sc-answers mt-14">
            <h3 className="sc-h2 !text-[28px]">{t(g.topic.title)}</h3>
            <Answers items={g.items} />
          </div>
        ))}
      </section>
      <AskUs />
    </SitePageFrame>
  );
}
