'use client';
import type { SiteSettings } from '@sampledge/contracts';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import { MessageCircle } from 'lucide-react';
import { SiteLink } from './page-film';
import { Photo } from './phone';
import { RequestForm } from './request-form';
import { SitePageFrame } from './site-page';
import { openSupport } from './support-events';

/** /contact: only ways that work. Details nobody entered in the Console are not shown. */
export function ContactPage({
  contact: c,
  support,
}: {
  contact: SiteSettings['contact'];
  support: SiteSettings['support'];
}) {
  const t = useT();
  const rows = [
    c.company && { label: msg('Company'), value: c.company },
    c.email && { label: msg('Email'), value: c.email, href: `mailto:${c.email}` },
    c.phone && { label: msg('Phone'), value: c.phone, href: `tel:${c.phone.replace(/[^+\d]/g, '')}` }, // prettier-ignore
    c.address && { label: msg('Address'), value: c.address },
    c.hours && { label: msg('Opening hours'), value: c.hours },
    support.answerTime && { label: msg('When we answer'), value: support.answerTime },
  ].filter((r) => !!r);
  return (
    <SitePageFrame
      slug="contact"
      title={msg('Talk to a person')}
      lead={msg(
        'A question, an idea or something that does not work: tell us what happened, and we help you from there.',
      )}
      go={msg('Ways to reach us')}
      art={<Photo name="window" />}
      next="safety"
    >
      <section className="sc-sec" aria-labelledby="reach-title">
        <div className="sc-reach">
          <div>
            <h2 id="reach-title" className="sc-h2">
              {t('Ways to reach us')}
            </h2>
            {support.chatKey ? (
              <div className="mt-7">
                <p className="sc-lead">
                  {t(
                    'Chat with our team right here. Your conversation is kept, so you can close the page and come back to it.',
                  )}
                </p>
                <button
                  type="button"
                  className="nx-btn nx-btn--main mt-5"
                  onClick={() => openSupport('chat')}
                >
                  <MessageCircle className="size-5" aria-hidden /> {t('Start a chat')}
                </button>
              </div>
            ) : null}
            {rows.length ? (
              <dl>
                {rows.map((r) => (
                  <div key={r.label}>
                    <dt>{t(r.label)}</dt>
                    <dd>{'href' in r ? <a href={r.href}>{r.value}</a> : r.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            <p className="sc-lead mt-8">
              {t(
                'Already have an account? Your Voice in the app reaches the same team, and every question there keeps its own history.',
              )}{' '}
              <SiteLink href="/login" className="text-text underline underline-offset-4">
                {t('Sign in')}
              </SiteLink>
            </p>
            <p className="sc-lead mt-4">
              {t('For privacy requests and formal complaints, the right contact is in our')}{' '}
              <SiteLink href="/terms#privacy" className="text-text underline underline-offset-4">
                {t('Privacy Policy')}
              </SiteLink>
              .
            </p>
          </div>
          {support.desk ? (
            <div className="sc-card">
              <h2 className="sc-h2 mb-6 !text-[28px]">{t('Send a request')}</h2>
              <RequestForm desk={support.desk} />
            </div>
          ) : (
            <div className="sc-card">
              <h2 className="sc-h2 !text-[28px]">{t('The quickest answer')}</h2>
              <p className="sc-lead mt-3">
                {t('Most questions are answered in the Help Centre, by topic and with steps.')}
              </p>
              <SiteLink href="/help" film={t('Help Centre')} className="nx-btn mt-6">
                {t('Open the Help Centre')}
              </SiteLink>
            </div>
          )}
        </div>
      </section>
    </SitePageFrame>
  );
}
