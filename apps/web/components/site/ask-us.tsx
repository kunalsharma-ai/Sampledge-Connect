'use client';
import { useT } from '@sampledge/i18n/react';
import { MessageCircleQuestion } from 'lucide-react';
import { SiteLink } from './page-film';
import { openSupport } from './support-events';

/** The last words of a help page: a person is one press away. */
export function AskUs() {
  const t = useT();
  return (
    <section className="sc-sec !pt-0" aria-labelledby="ask-title">
      <div className="sc-card">
        <h2 id="ask-title" className="sc-h2 !text-[30px]">
          {t('Still looking?')}
        </h2>
        <p className="sc-lead mt-3">
          {t('Ask our team. You write to people, not to a robot that pretends to be one.')}
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <button type="button" className="sc-cta sc-cta--main" onClick={() => openSupport()}>
            <MessageCircleQuestion className="size-5" aria-hidden /> {t('Open support')}
          </button>
          <SiteLink href="/contact" film={t('Contact us')} className="sc-cta">
            {t('Contact us')}
          </SiteLink>
        </div>
      </div>
    </section>
  );
}
