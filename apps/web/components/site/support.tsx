'use client';
import { useT } from '@sampledge/i18n/react';
import dynamic from 'next/dynamic';
import * as React from 'react';
import { MessageCircleQuestion, X } from 'lucide-react';
import type { SiteSettings } from '@sampledge/contracts';
import { SUPPORT_EVENT, type SupportView } from './support-events';
import './support.css';

const Panel = dynamic(() => import('./support-panel').then((m) => m.SupportPanel), { ssr: false });

const begun = (key: string) => {
  try {
    return !!JSON.parse(localStorage.getItem(`webchat:${key}`) ?? '{}').started;
  } catch {
    return false;
  }
};

/**
 * The support button of the public pages and the panel it opens (docs/public-site.md → Support).
 * The panel and the chat load when somebody presses it, or at once for a visitor whose chat is
 * still going on, so that the button can show a new answer.
 */
export function Support({ support, email }: { support: SiteSettings['support']; email: string }) {
  const t = useT();
  const [load, setLoad] = React.useState(false);
  const [view, setView] = React.useState<SupportView | null>(null);
  const [fresh, setFresh] = React.useState(0);
  const button = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    const open = (e: Event) => {
      setLoad(true);
      setView((e as CustomEvent<SupportView>).detail);
    };
    window.addEventListener(SUPPORT_EVENT, open);
    if (support.chatKey && begun(support.chatKey)) setLoad(true);
    return () => window.removeEventListener(SUPPORT_EVENT, open);
  }, [support.chatKey]);
  const close = React.useCallback(() => {
    setView(null);
    button.current?.focus({ preventScroll: true });
  }, []);
  const open = view !== null;
  return (
    <div className="sc-help" data-open={open || undefined}>
      {load ? (
        <Panel
          support={support}
          email={email}
          view={view}
          onView={setView}
          onClose={close}
          onFresh={setFresh}
        />
      ) : null}
      <button
        ref={button}
        type="button"
        className="sc-help__button"
        data-no-auto-tooltip
        aria-expanded={open}
        aria-label={
          open
            ? t('Close support')
            : fresh
              ? t('Support, {count} new', { count: fresh })
              : t('Support')
        }
        onClick={() => {
          setLoad(true);
          setView(open ? null : fresh ? 'chat' : 'home');
        }}
      >
        {open ? <X aria-hidden /> : <MessageCircleQuestion aria-hidden />}
        {fresh && !open ? <i>{fresh > 9 ? '9+' : fresh}</i> : null}
      </button>
    </div>
  );
}
