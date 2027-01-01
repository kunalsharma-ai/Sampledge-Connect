'use client';
import { searchFaqs } from '@sampledge/contracts';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import {
  Briefcase,
  Compass,
  KeyRound,
  MessageCircle,
  Palette,
  Search,
  ShieldCheck,
  Users,
  Video,
} from 'lucide-react';
import { Answers } from './answers';
import { AskUs } from './ask-us';
import { HELP_TOPICS, topicFaqs, topicGuides } from './help-topics';
import { Photo } from './phone';
import { SitePageFrame } from './site-page';

const ICONS = {
  account: KeyRound,
  start: Compass,
  messages: MessageCircle,
  calls: Video,
  people: Users,
  safety: ShieldCheck,
  look: Palette,
  work: Briefcase,
} as Record<string, typeof KeyRound>;

/** /help: search, topics with their questions and guides, and the ways to reach a person. */
export function HelpPage() {
  const t = useT();
  const [q, setQ] = React.useState('');
  const [open, setOpen] = React.useState(HELP_TOPICS[0]!.id);
  const list = React.useRef<HTMLDivElement>(null);
  // A link such as /help#calls opens its topic.
  React.useEffect(() => {
    const go = () => {
      const id = location.hash.slice(1);
      if (HELP_TOPICS.some((x) => x.id === id)) pick(id);
    };
    go();
    window.addEventListener('hashchange', go);
    return () => window.removeEventListener('hashchange', go);
  }, []);
  const pick = (id: string) => {
    setOpen(id);
    requestAnimationFrame(() => list.current?.scrollIntoView({ block: 'start' }));
  };
  const searching = q.trim().length > 1;
  const found = searching ? searchFaqs(q) : [];
  const topic = HELP_TOPICS.find((x) => x.id === open)!;
  const guides = topicGuides(topic);
  return (
    <SitePageFrame
      slug="help"
      title={msg('What can we help you with?')}
      lead={msg(
        'Search for an answer, open a topic, or ask a person from our team. The answers are the same ones you find inside the app.',
      )}
      go={msg('Find an answer')}
      art={<Photo name="laptop" />}
      next="contact"
    >
      <section className="sc-sec" aria-labelledby="help-find">
        <h2 id="help-find" className="sc-h2">
          {t('Find an answer')}
        </h2>
        <label className="sc-find">
          <Search aria-hidden />
          <span className="sr-only">{t('Search the help')}</span>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('Try “password” or “record a call”')}
          />
        </label>
        {searching ? (
          <div role="status" className="sc-answers mt-8">
            <p className="text-text-muted">
              {found.length
                ? t('{count} answers', { count: found.length })
                : t('Nothing with these words. Try others, or ask our team below.')}
            </p>
            <Answers items={found} />
          </div>
        ) : (
          <>
            <ul className="sc-topics">
              {HELP_TOPICS.map((x) => {
                const Icon = ICONS[x.id]!;
                return (
                  <li key={x.id}>
                    <button
                      type="button"
                      aria-expanded={open === x.id}
                      aria-controls="help-topic"
                      onClick={() => pick(x.id)}
                    >
                      <Icon aria-hidden />
                      <b>{t(x.title)}</b>
                      <span>{t(x.line)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div ref={list} id="help-topic" className="sc-answers scroll-mt-20 pt-14">
              <h2 className="sc-h2">{t(topic.title)}</h2>
              <Answers items={topicFaqs(topic)} />
              {guides.length ? (
                <div className="sc-list">
                  <h3>{t('Guides')}</h3>
                  <ul className="!grid-cols-1">
                    {guides.map((g) => (
                      <li key={g.id}>
                        <details>
                          <summary>
                            <b>{t(g.title)}</b>
                            <span>{t(g.summary)}</span>
                          </summary>
                          <p>{t(g.what)}</p>
                          <ol className="mb-5 list-decimal space-y-1.5 ps-5 text-text-muted">
                            {g.how.map((s) => (
                              <li key={s} className="!border-0">
                                {t(s)}
                              </li>
                            ))}
                          </ol>
                        </details>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </>
        )}
      </section>
      <AskUs />
    </SitePageFrame>
  );
}
