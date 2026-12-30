'use client';
import * as React from 'react';
import { usePathname } from 'next/navigation';
import {
  LINK_REPORT_REASONS,
  LINK_REPORT_REASON_LABELS,
  SECURITY_LEVEL_INFO,
  isTrustedLink,
  misleadingText,
  type LinkOpening,
  type LinkReportReason,
  type LinkVerdict,
  type SecurityLevel,
  type SecurityNotice,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { answerSecurity, closeSecurityNotice, useSecurityNotice } from '@/lib/security-gate';
import { WarnShield } from '../safety/art';
import { TopDialog } from '../safety/safety-layer';
import base from '../safety/safety.module.css';
import css from './security.module.css';

type Look = { tone: 'red' | 'amber' | 'blue'; sign: 'warning' | 'bug' | 'scan'; hue: string };
const LOOK = (level: SecurityLevel): Look =>
  level === 'critical'
    ? { tone: 'red', sign: 'bug', hue: '255 72 88' }
    : level === 'high'
      ? { tone: 'red', sign: 'warning', hue: '255 72 88' }
      : level === 'pending'
        ? { tone: 'blue', sign: 'scan', hue: '96 165 250' }
        : { tone: 'amber', sign: 'warning', hue: '255 176 46' };

/** Over the whole web app: the gate's warnings, and "where does this link go?" before opening it. */
export function SecurityLayer() {
  const shown = useSecurityNotice();
  return (
    <>
      <LeavingQuestion />
      {shown ? <NoticeCard notice={shown.notice} asks={!!shown.answer} /> : null}
    </>
  );
}

function Frame({
  look,
  children,
  ...rest
}: { look: Look; onEscape: () => void } & React.ComponentProps<typeof TopDialog>) {
  return (
    <TopDialog role="alertdialog" {...rest}>
      <div className={base.center}>
        <div
          className={`${base.card} ${look.tone === 'red' ? '' : base.amber} ${look.tone === 'blue' ? css.blue : ''}`}
          style={
            {
              '--hue': look.hue,
              ...(look.tone === 'blue'
                ? {
                    background:
                      'radial-gradient(120% 70% at 50% 0%, rgb(96 165 250 / 0.28), transparent 65%), linear-gradient(180deg, #0d1c33, #080f1c 70%)',
                  }
                : {}),
            } as React.CSSProperties
          }
        >
          <div className={`${base.art} ${css.shield}`}>
            <span className={base.ring} />
            <span className={base.ring} />
            <WarnShield tone={look.tone} sign={look.sign} />
          </div>
          {children}
        </div>
      </div>
    </TopDialog>
  );
}

export function NoticeCard({ notice: n, asks }: { notice: SecurityNotice; asks: boolean }) {
  const t = useT();
  const id = React.useId();
  const look = LOOK(n.level);
  // Everything else was sent; only this link was taken out.
  const removed = n.rule === 'removed';
  const status =
    n.level === 'pending'
      ? 'Scan running'
      : n.level === 'unverified'
        ? 'Scan incomplete'
        : 'Scan finished';
  return (
    <Frame
      look={look}
      aria-labelledby={`${id}t`}
      aria-describedby={`${id}d`}
      onEscape={closeSecurityNotice}
      data-testid="security-notice"
      data-level={n.level}
    >
      <p className={base.label}>{t(SECURITY_LEVEL_INFO[n.level].label)}</p>
      <h2 id={`${id}t`} className={base.title}>
        {t(n.title)}
      </h2>
      <p id={`${id}d`} className={base.text}>
        {t(n.text)}
      </p>
      <p className={css.item} data-testid="security-item">
        {n.item}
        {n.destination ? (
          <small>
            {t('Really opens:')} {n.destination}
          </small>
        ) : null}
      </p>
      {n.reasons.length && n.level !== 'pending' ? (
        <ul className={css.reasons}>
          {n.reasons.map((r) => (
            <li key={r}>{t(r)}</li>
          ))}
        </ul>
      ) : null}
      <dl className={base.facts}>
        <div className={base.fact}>
          <dt>{t('Status')}</dt>
          <dd>{t(removed ? 'Sent without the link' : status)}</dd>
        </div>
        {n.ref ? (
          <div className={base.fact}>
            <dt>{t('Reference')}</dt>
            <dd>{n.ref}</dd>
          </div>
        ) : null}
      </dl>
      <p className={base.next}>{t(n.advice)}</p>
      {removed && n.ref ? <MistakeButton refNo={n.ref} /> : null}
      <div className={css.actions}>
        <button type="button" data-focus className={base.button} onClick={closeSecurityNotice}>
          {asks
            ? t(
                n.subject === 'link'
                  ? 'Don’t send, remove the link'
                  : 'Don’t send, remove the file',
              )
            : n.level === 'pending'
              ? t('Keep waiting')
              : t('I understand')}
        </button>
        {asks ? (
          <button
            type="button"
            className={`${base.button} ${base.quiet}`}
            style={{ color: '#fff', background: 'rgb(255 255 255 / 0.1)' }}
            onClick={() => answerSecurity(true)}
          >
            {t('I know it, send anyway')}
          </button>
        ) : null}
      </div>
    </Frame>
  );
}

/** "This website is safe": waits for a person in MADP; nothing is sent again by itself. */
function MistakeButton({ refNo }: { refNo: string }) {
  const t = useT();
  const report = useReport();
  const [state, setState] = React.useState<'' | 'busy' | 'done' | 'failed'>('');
  if (state === 'done')
    return (
      <p className={css.told} role="status">
        {t('Thank you. The security team will look at it.')}
      </p>
    );
  return (
    <button
      type="button"
      className={css.link}
      disabled={state === 'busy'}
      data-testid="link-mistake"
      onClick={() => {
        setState('busy');
        report({ ref: refNo, reason: 'mistake' }).then(
          () => setState('done'),
          () => setState('failed'),
        );
      }}
    >
      {state === 'failed'
        ? t('Couldn’t send it. Try again.')
        : t('This was a mistake, the website is safe')}
    </button>
  );
}

function useReport() {
  const { getAccessToken } = useAuth();
  return React.useCallback(
    async (body: { url?: string; ref?: string; messageId?: string; reason: LinkReportReason }) =>
      apiRequest('POST', '/v1/security/reports', { token: await getAccessToken(), body }),
    [getAccessToken],
  );
}

/** "Report link" for everybody, wherever a link is opened from. */
function ReportLink({ url, messageId }: { url: string; messageId?: string }) {
  const t = useT();
  const report = useReport();
  const [state, setState] = React.useState<'' | 'ask' | 'busy' | 'done' | 'failed'>('');
  if (state === 'done')
    return (
      <p className={css.told} role="status">
        {t('Reported. Thank you. The security team will check it.')}
      </p>
    );
  if (!state)
    return (
      <button
        type="button"
        className={css.link}
        onClick={() => setState('ask')}
        data-testid="link-report"
      >
        {t('Report link')}
      </button>
    );
  return (
    <div className={css.report} role="group" aria-label={t('What is wrong with it?')}>
      <p>{state === 'failed' ? t('Couldn’t send it. Try again.') : t('What is wrong with it?')}</p>
      <div>
        {LINK_REPORT_REASONS.filter((r) => r !== 'mistake').map((r) => (
          <button
            key={r}
            type="button"
            disabled={state === 'busy'}
            data-testid={`link-report-${r}`}
            onClick={() => {
              setState('busy');
              report({ url, reason: r, ...(messageId ? { messageId } : {}) }).then(
                () => setState('done'),
                () => setState('failed'),
              );
            }}
          >
            {t(LINK_REPORT_REASON_LABELS[r])}
          </button>
        ))}
      </div>
    </div>
  );
}

const SETTINGS_FRESH_MS = 5 * 60_000;
/** What MADP decided about links. Until it is known, every link asks: the careful side. */
function useOpening(on: boolean) {
  const { getAccessToken } = useAuth();
  const now = React.useRef<LinkOpening>({ warn: true, reports: true, trusted: [] });
  React.useEffect(() => {
    if (!on) return;
    let stop = false;
    const load = () =>
      void getAccessToken()
        .then((token) => apiRequest<LinkOpening>('GET', '/v1/security/links/settings', { token }))
        .then(
          (o) => {
            if (!stop) now.current = o;
          },
          () => undefined,
        );
    load();
    const timer = setInterval(load, SETTINGS_FRESH_MS);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [on, getAccessToken]);
  return now;
}

// ─── "You are leaving SampConnect" ──────────────────────────────────────────

const TRUST_KEY = 'sampconnect.links.trusted';
const trusted = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(TRUST_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
};
/** Our own apps open without a question. */
const ours = (host: string) =>
  host === location.hostname || host === 'sampledge.com' || host.endsWith('.sampledge.com');

/**
 * A click on a link to another website first shows where it really goes, and asks the server what
 * it knows about it. Links someone chose to trust on this device open at once.
 */
function LeavingQuestion() {
  const t = useT();
  const { session, getAccessToken } = useAuth();
  const path = usePathname();
  const [url, setUrl] = React.useState<URL | null>(null);
  const [verdict, setVerdict] = React.useState<LinkVerdict | 'unknown' | null>(null);
  const [trust, setTrust] = React.useState(false);
  /** The words of the link name another website than it opens. */
  const [says, setSays] = React.useState<string | null>(null);
  const [messageId, setMessageId] = React.useState<string>();
  const on = !!session && !path?.startsWith('/console');

  const opening = useOpening(on);

  React.useEffect(() => {
    if (!on) return;
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || (e.button !== 0 && e.button !== 1)) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.hasAttribute('download') || !/^https?:$/.test(a.protocol)) return;
      if (ours(a.hostname)) return;
      const other = misleadingText(a.textContent ?? '', a.href);
      if (
        !other &&
        (!opening.current.warn ||
          trusted().includes(a.hostname) ||
          isTrustedLink(a.href, opening.current.trusted))
      )
        return;
      e.preventDefault();
      setSays(other);
      setMessageId(a.closest<HTMLElement>('[data-message-id]')?.dataset.messageId || undefined);
      setVerdict(null);
      setTrust(false);
      setUrl(new URL(a.href));
    };
    document.addEventListener('click', click);
    document.addEventListener('auxclick', click);
    return () => {
      document.removeEventListener('click', click);
      document.removeEventListener('auxclick', click);
    };
  }, [on, opening]);

  React.useEffect(() => {
    if (!url) return;
    let stale = false;
    void getAccessToken()
      .then((token) =>
        apiRequest<LinkVerdict>('POST', '/v1/security/links/check', {
          token,
          body: { url: url.href },
        }),
      )
      .then(
        (v) => !stale && setVerdict(v),
        () => !stale && setVerdict('unknown'),
      );
    return () => {
      stale = true;
    };
  }, [url, getAccessToken]);

  if (!url) return null;
  const close = () => setUrl(null);
  const known = verdict && verdict !== 'unknown' ? verdict : null;
  const level = known?.level ?? (verdict ? 'low' : 'pending');
  const danger = level === 'high' || level === 'critical';
  const look = level === 'safe' ? { ...LOOK('pending'), sign: 'warning' as const } : LOOK(level);
  const open = () => {
    if (trust && known?.level === 'safe')
      localStorage.setItem(TRUST_KEY, JSON.stringify([...trusted(), url.hostname].slice(-200)));
    window.open(url.href, '_blank', 'noopener,noreferrer');
    close();
  };
  return (
    <Frame
      look={look}
      aria-label={t('Open this link?')}
      onEscape={close}
      data-testid="link-question"
    >
      <p className={base.label}>
        {danger
          ? t('Dangerous link')
          : known?.trust === 'trusted' && !says
            ? t('You are leaving SampConnect')
            : t('This website is not verified')}
      </p>
      <h2 className={base.title}>
        {danger ? t('This link was not opened') : t('This link goes to')}
        <span className={css.host} data-testid="link-host">
          {known?.destination ?? url.hostname}
        </span>
      </h2>
      <p className={css.item}>
        {url.href.slice(0, 400)}
        {known?.destination && known.destination !== url.hostname ? (
          <small>
            {t('The link says {host}, but it opens another website.', { host: url.hostname })}
          </small>
        ) : null}
      </p>
      {says && !danger ? (
        <ul className={css.reasons} data-testid="link-says">
          <li>{t('The words say {host}, but the link opens another website.', { host: says })}</li>
        </ul>
      ) : null}
      {known?.reasons.length ? (
        <ul className={css.reasons}>
          {known.reasons.map((r) => (
            <li key={r}>{t(r)}</li>
          ))}
        </ul>
      ) : (
        <p className={base.next} style={{ marginTop: 14 }}>
          {verdict === null
            ? t('Checking the website…')
            : verdict === 'unknown'
              ? t('The website could not be checked right now. Open it only if you know it.')
              : t(
                  'We don’t know this website. That does not mean it is bad. Open it only if you trust the person, and never type a password or an OTP there.',
                )}
        </p>
      )}
      {opening.current.reports ? <ReportLink url={url.href} messageId={messageId} /> : null}
      {known?.level === 'safe' && !says ? (
        <label className={css.trust}>
          <input type="checkbox" checked={trust} onChange={(e) => setTrust(e.target.checked)} />
          {t('Don’t ask again for this website on this device')}
        </label>
      ) : null}
      <div className={css.actions}>
        <button type="button" data-focus className={base.button} onClick={close}>
          {t('Stay here')}
        </button>
        {danger ? null : (
          <button
            type="button"
            className={`${base.button} ${base.quiet}`}
            style={{ color: '#fff', background: 'rgb(255 255 255 / 0.1)' }}
            disabled={verdict === null}
            onClick={open}
            data-testid="link-open"
          >
            {t('Continue to the website')}
          </button>
        )}
      </div>
    </Frame>
  );
}
