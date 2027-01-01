'use client';
import { searchFaqs, type HelpFaq, type SiteSettings, type WebchatConfig } from '@sampledge/contracts'; // prettier-ignore
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import {
  ArrowLeft,
  ChevronRight,
  CircleAlert,
  LifeBuoy,
  Mail,
  MessageCircle,
  Search,
  Send,
} from 'lucide-react';
import { AnimatedLogo } from '@/components/brand';
import { apiRequest } from '@/lib/api';
import { Answers } from './answers';
import { HELP_TOPICS, topicFaqs } from './help-topics';
import { SiteLink } from './page-film';
import { RequestForm } from './request-form';
import type { SupportView } from './support-events';

const FIRST = ['account', 'start', 'messages', 'calls', 'safety', 'work'];
const ASKED = ['sign-up', 'cannot-sign-in', 'forgot-password'];

/**
 * Inside the support button: answers first, then a person. The chat is the Website Chat of the
 * SampConnect team's own workspace (docs/website-chat.md): the team answers in its Business Inbox,
 * conversations are kept, and a request becomes a numbered ticket.
 */
export function SupportPanel({
  support,
  email,
  view,
  onView,
  onClose,
  onFresh,
}: {
  support: SiteSettings['support'];
  email: string;
  view: SupportView | null;
  onView: (v: SupportView) => void;
  onClose: () => void;
  onFresh: (n: number) => void;
}) {
  const t = useT();
  const open = view !== null;
  const { chatKey, desk } = support;
  const [chat, setChat] = React.useState<WebchatConfig | null>(null);
  const [topic, setTopic] = React.useState<string | null>(null);
  const [q, setQ] = React.useState('');
  const box = React.useRef<HTMLElement>(null);
  const body = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!chatKey || !open) return;
    apiRequest<WebchatConfig>('GET', `/v1/webchat/${encodeURIComponent(chatKey)}`).then(
      setChat,
      () => setChat(null),
    );
  }, [chatKey, open]);
  const [began, setBegan] = React.useState(false);
  React.useEffect(() => {
    if (view === 'chat') setBegan(true);
    if (open) box.current?.focus({ preventScroll: true });
    body.current?.scrollTo(0, 0);
  }, [view, open, topic]);
  React.useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [open, onClose]);

  const here = HELP_TOPICS.find((x) => x.id === topic);
  const back = view !== 'home' || here ? () => { setTopic(null); onView('home'); } : null; // prettier-ignore
  const answers: HelpFaq[] =
    q.trim().length > 1 ? searchFaqs(q).slice(0, 8) : here ? topicFaqs(here).slice(0, 12) : [];
  const title =
    view === 'chat'
      ? t('Chat with our team')
      : view === 'request'
        ? t('Send a request')
        : here
          ? t(here.title)
          : t('How can we help?');
  return (
    <section
      ref={box}
      tabIndex={-1}
      role="dialog"
      aria-label={t('SampConnect support')}
      className="sc-help__panel"
      hidden={!open}
      data-testid="support-panel"
    >
      <header>
        {back ? (
          <button type="button" aria-label={t('Back')} onClick={back}>
            <ArrowLeft className="rtl:rotate-180" aria-hidden />
          </button>
        ) : (
          <span className="size-9 shrink-0">
            <AnimatedLogo mode="intro" tile={false} className="size-full" />
          </span>
        )}
        <div>
          <p>{t('SampConnect support')}</p>
          <h2>{title}</h2>
        </div>
      </header>
      {chatKey && (began || !open) ? (
        <ChatFrame chatKey={chatKey} shown={view === 'chat'} onFresh={onFresh} />
      ) : null}
      {view === 'chat' && !chatKey ? <p className="p-5">{t('The chat is closed.')}</p> : null}
      {view === 'request' && desk ? (
        <div ref={body} className="sc-help__body">
          <RequestForm desk={desk} compact />
        </div>
      ) : null}
      {view === 'home' ? (
        <div ref={body} className="sc-help__body">
          <label className="sc-help__find">
            <Search aria-hidden />
            <span className="sr-only">{t('Search the help')}</span>
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('Search for an answer')}
            />
          </label>
          {answers.length ? <Answers items={answers} /> : null}
          {q.trim().length > 1 && !answers.length ? (
            <p role="status" className="mt-4 text-text-muted">
              {t('Nothing with these words. Ask our team below.')}
            </p>
          ) : null}
          {!answers.length && q.trim().length < 2 ? (
            <ul className="sc-help__topics">
              {HELP_TOPICS.filter((x) => FIRST.includes(x.id)).map((x) => (
                <li key={x.id}>
                  <button type="button" onClick={() => setTopic(x.id)}>
                    {t(x.title)} <ChevronRight className="rtl:rotate-180" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <h3>{t('Ask a person')}</h3>
          <ul className="sc-help__ways">
            {chat ? (
              <li>
                <button type="button" onClick={() => onView('chat')}>
                  <MessageCircle aria-hidden />
                  <span>
                    <b>{t('Chat with our team')}</b>
                    <span>
                      <i data-on={chat.online || undefined} aria-hidden />
                      {chat.online
                        ? t('Somebody is here now')
                        : t('We are away. Write, and the answer waits here for you')}
                    </span>
                  </span>
                </button>
              </li>
            ) : null}
            {desk ? (
              <li>
                <button type="button" onClick={() => onView('request')}>
                  <Send aria-hidden />
                  <span>
                    <b>{t('Send a request')}</b>
                    <span>{t('With a page where you follow it')}</span>
                  </span>
                </button>
              </li>
            ) : null}
            {desk ? (
              <li>
                <button type="button" onClick={() => onView('request')}>
                  <CircleAlert aria-hidden />
                  <span>
                    <b>{t('Report a problem')}</b>
                    <span>{t('Something broken, or somebody breaking the rules')}</span>
                  </span>
                </button>
              </li>
            ) : null}
            {email ? (
              <li>
                <a href={`mailto:${email}`}>
                  <Mail aria-hidden />
                  <span>
                    <b>{t('Write an email')}</b>
                    <span>{email}</span>
                  </span>
                </a>
              </li>
            ) : null}
            <li>
              <SiteLink href={chat || desk || email ? '/help' : '/contact'} onClick={onClose}>
                <LifeBuoy aria-hidden />
                <span>
                  <b>{chat || desk || email ? t('Help Centre') : t('Contact us')}</b>
                  <span>
                    {chat || desk || email
                      ? t('All topics, with steps')
                      : t('Every way to reach the team')}
                  </span>
                </span>
              </SiteLink>
            </li>
          </ul>
          {support.answerTime ? (
            <p className="mt-4 text-label font-normal text-text-muted">{support.answerTime}</p>
          ) : null}
          {!answers.length && q.trim().length < 2 ? (
            <>
              <h3>{t('Often asked')}</h3>
              <Answers items={topicFaqs(HELP_TOPICS[0]!).filter((f) => ASKED.includes(f.id))} />
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/** The chat itself, in its frame. It stays while hidden, so an answer is noticed. */
function ChatFrame({
  chatKey,
  shown,
  onFresh,
}: {
  chatKey: string;
  shown: boolean;
  onFresh: (n: number) => void;
}) {
  const t = useT();
  const frame = React.useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== frame.current?.contentWindow) return;
      const m = e.data as { type?: string; fresh?: number };
      if (m.type === 'webchat:fresh') return onFresh(m.fresh ?? 0);
      if (m.type !== 'webchat:size') return;
      setReady(true);
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [onFresh]);
  React.useEffect(() => {
    if (!ready) return;
    const tell = (m: object) => frame.current?.contentWindow?.postMessage(m, location.origin);
    tell({ type: 'webchat:page', page: location.origin + location.pathname });
    tell({ type: 'webchat:full', full: true, bare: true });
    tell({ type: 'webchat:open', open: shown });
  }, [ready, shown]);
  return (
    <iframe
      ref={frame}
      src={`/w/${encodeURIComponent(chatKey)}?embed=1`}
      title={t('Chat with our team')}
      className="sc-help__chat"
      hidden={!shown}
    />
  );
}
