'use client';
import { AnimatedLogo } from '../brand';
import * as React from 'react';
import { FileText, ImagePlus, Loader2, Mail, X } from 'lucide-react';
import {
  SAFETY_APPEAL_FILE_BYTES,
  SAFETY_APPEAL_FILE_TYPES,
  SAFETY_APPEAL_MAX_FILES,
  SAFETY_APPEAL_OPEN,
  SAFETY_APPEAL_STATUS_LABELS,
  SAFETY_CATEGORY_INFO,
  type SafetyAppealFile,
  type SafetyAppealView,
  type SafetyPortal,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { PortalError, safetyPortal, setSafetyLock } from '@/lib/safety-lock';
import { LockShield } from './art';
import css from './safety.module.css';

const REFRESH_MS = 30_000;
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/**
 * Everything a locked account can still open (docs/safety.md → Suspended accounts): why, until
 * when, and the appeal. It asks the server again every half minute, so an approval shows by itself.
 */
export function SuspensionScreen({ token, onSignIn }: { token: string; onSignIn: () => void }) {
  const t = useT();
  const [p, setP] = React.useState<SafetyPortal | null>(null);
  const [problem, setProblem] = React.useState<PortalError | null>(null);
  const load = React.useCallback(
    () =>
      safetyPortal.open(token).then(
        (v) => (setP(v), setProblem(null)),
        (e: PortalError) => setProblem(e),
      ),
    [token],
  );
  React.useEffect(() => {
    void load();
    const on = () => document.visibilityState === 'visible' && void load();
    const timer = setInterval(on, REFRESH_MS);
    document.addEventListener('visibilitychange', on);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', on);
    };
  }, [load]);
  const active = p?.state === 'active';
  React.useEffect(() => {
    // Unlocked: nothing is remembered on this device any more once they leave this screen.
    if (active) return () => setSafetyLock(null);
  }, [active]);

  return (
    <div className={css.screen} data-state={p?.state ?? 'suspended'}>
      <div className={css.sky} aria-hidden>
        <div className={css.grid} />
      </div>
      <div className={css.page}>
        <header className={css.top}>
          <span className={css.brand}>
            <img src="/icon.svg" alt="" /> SampConnect
          </span>
          {active ? null : (
            <button type="button" className={css.link} onClick={onSignIn}>
              {t('Use another account')}
            </button>
          )}
        </header>
        {!p ? (
          <main className={css.center}>
            {problem ? (
              <div className={css.panel} role="alert">
                <h2>{problem.gone ? t('This page has expired') : t('Can’t load this page')}</h2>
                <p style={{ margin: '8px 0 16px' }}>{t(problem.message)}</p>
                <button
                  type="button"
                  className={css.button}
                  onClick={problem.gone ? onSignIn : () => void load()}
                >
                  {problem.gone ? t('Sign in') : t('Try again')}
                </button>
              </div>
            ) : (
              <AnimatedLogo className="size-14" />
            )}
          </main>
        ) : active ? (
          <main className={css.center}>
            <div className={css.lead} style={{ textAlign: 'center' }} data-testid="safety-restored">
              <div className={css.art} style={{ margin: '0 auto 10px' }}>
                <span className={css.ring} />
                <span className={css.ring} />
                <LockShield open />
              </div>
              <h1>{t('Your account is open again')}</h1>
              <p className={css.text}>
                {t('Sign in with your usual email and password. Your chats are as you left them.')}
              </p>
              <button
                type="button"
                className={`${css.button} ${css.good}`}
                style={{ marginTop: 20 }}
                onClick={onSignIn}
              >
                {t('Sign in')}
              </button>
            </div>
          </main>
        ) : (
          <main className={css.columns}>
            <Why p={p} />
            <Appeal token={token} p={p} onChange={setP} />
          </main>
        )}
        {p && !active ? (
          <footer className={css.foot}>
            {p.supportEmail ? (
              <span>
                <Mail className="mr-1.5 inline size-4" aria-hidden />
                {t('Console support')}:{' '}
                <a
                  className={css.link}
                  data-testid="support-email"
                  href={`mailto:${p.supportEmail}?subject=${encodeURIComponent(`Suspended account${p.caseNo ? ` ${p.caseNo}` : ''}`)}`}
                >
                  {p.supportEmail}
                </a>
              </span>
            ) : null}
            <span>{t('Your chats and files are kept safe.')}</span>
          </footer>
        ) : null}
      </div>
    </div>
  );
}

function Why({ p }: { p: SafetyPortal }) {
  const t = useT();
  const over = !!p.until && Date.parse(p.until) <= Date.now();
  return (
    <section className={css.lead}>
      <div className={css.art}>
        <span className={css.ring} />
        <span className={css.ring} />
        <LockShield />
      </div>
      <span className={css.pill}>
        <i />
        {p.state === 'banned'
          ? t('Permanently restricted')
          : over || !p.until
            ? t('Waiting for a Console Admin')
            : t('Suspended')}
      </span>
      <h1>{t(p.title)}</h1>
      <p className={css.text}>{t(p.text)}</p>
      {p.until && !over ? <Countdown until={p.until} /> : null}
      <dl className={css.facts}>
        <Fact label={t('Account')} value={p.email} />
        {p.category ? (
          <Fact label={t('Reason')} value={t(SAFETY_CATEGORY_INFO[p.category].label)} />
        ) : null}
        {p.since ? <Fact label={t('Since')} value={when(p.since)} /> : null}
        {p.until ? (
          <Fact label={p.needsApproval ? t('Earliest return') : t('Ends')} value={when(p.until)} />
        ) : null}
        {p.caseNo ? <Fact label={t('Case number')} value={p.caseNo} /> : null}
      </dl>
      {p.needsApproval ? (
        <p className={css.text}>{t('Only a Console Admin can open the account again.')}</p>
      ) : null}
    </section>
  );
}

const Fact = ({ label, value }: { label: string; value: string }) => (
  <div className={css.fact}>
    <dt>{label}</dt>
    <dd>{value}</dd>
  </div>
);

function Countdown({ until }: { until: string }) {
  const t = useT();
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const s = Math.max(0, Math.floor((Date.parse(until) - now) / 1000));
  const parts: [number, string][] = [
    [Math.floor(s / 86_400), t('days')],
    [Math.floor(s / 3600) % 24, t('hours')],
    [Math.floor(s / 60) % 60, t('minutes')],
    [s % 60, t('seconds')],
  ];
  return (
    <div className={css.clock} role="timer" aria-live="off">
      {parts.map(([n, l]) => (
        <div key={l} className={css.unit}>
          <b>{String(n).padStart(2, '0')}</b>
          <span>{l}</span>
        </div>
      ))}
    </div>
  );
}

function Appeal({
  token,
  p,
  onChange,
}: {
  token: string;
  p: SafetyPortal;
  onChange: (p: SafetyPortal) => void;
}) {
  const t = useT();
  const a = p.appeals[0];
  const open = !!a && SAFETY_APPEAL_OPEN.includes(a.status);
  return (
    <section className={css.panel} data-testid="appeal-panel">
      {a ? <AppealStatus a={a} token={token} /> : null}
      {open || p.canAppeal ? (
        <Write
          key={a?.status ?? 'new'}
          token={token}
          first={!open}
          title={
            a?.status === 'info_required'
              ? t('Answer the Console Admin')
              : open
                ? t('Add something')
                : a
                  ? t('Appeal again')
                  : t('Appeal this decision')
          }
          help={open ? null : t(p.appealHelp)}
          onSent={onChange}
        />
      ) : a?.status === 'rejected' ? (
        <p>{t('You can appeal again 24 hours after the decision.')}</p>
      ) : null}
    </section>
  );
}

function AppealStatus({ a, token }: { a: SafetyAppealView; token: string }) {
  const t = useT();
  const decided = !SAFETY_APPEAL_OPEN.includes(a.status);
  return (
    <div data-testid="appeal-status" data-status={a.status}>
      <h2>
        {t('Appeal')} {a.appealNo}
      </h2>
      <ol className={css.track}>
        <li data-on>{t('Submitted')}</li>
        <li data-on={a.status !== 'submitted'}>
          {a.status === 'info_required'
            ? t(SAFETY_APPEAL_STATUS_LABELS.info_required)
            : t('Under review')}
        </li>
        <li data-on={decided} data-tone={a.status === 'approved' ? 'good' : undefined}>
          {decided ? t(SAFETY_APPEAL_STATUS_LABELS[a.status]) : t('Decision')}
        </li>
      </ol>
      <div className={css.thread} tabIndex={0} role="log" aria-label={t('Messages')}>
        {a.thread.map((m, i) => (
          <div key={i} className={css.bubble} data-from={m.from}>
            <small>
              {m.from === 'console' ? t('Console Admin') : t('You')} · {when(m.at)}
            </small>
            {m.text}
            {m.files.length ? (
              <div className={css.files}>
                {m.files.map((f) => (
                  <button
                    key={f.fileId}
                    type="button"
                    className={css.file}
                    onClick={() => void safetyPortal.file(token, f).catch(() => undefined)}
                  >
                    <FileText className="size-4 shrink-0" aria-hidden />
                    <span>{f.name}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function Write({
  token,
  first,
  title,
  help,
  onSent,
}: {
  token: string;
  first: boolean;
  title: string;
  help: string | null;
  onSent: (p: SafetyPortal) => void;
}) {
  const t = useT();
  const id = React.useId();
  const [text, setText] = React.useState('');
  const [files, setFiles] = React.useState<SafetyAppealFile[]>([]);
  const [busy, setBusy] = React.useState<'upload' | 'send' | null>(null);
  const [over, setOver] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const add = async (list: FileList | null) => {
    if (!list?.length || busy) return;
    setError(null);
    setBusy('upload');
    let have = files;
    for (const f of Array.from(list)) {
      if (have.length >= SAFETY_APPEAL_MAX_FILES) {
        setError(t('You can add {n} files at most', { n: SAFETY_APPEAL_MAX_FILES }));
        break;
      }
      if (f.size > SAFETY_APPEAL_FILE_BYTES) {
        setError(t('{name} is larger than 10 MB', { name: f.name }));
        continue;
      }
      try {
        have = [...have, await safetyPortal.upload(token, f)];
        setFiles(have);
      } catch (e) {
        setError((e as Error).message);
      }
    }
    setBusy(null);
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy('send');
    try {
      onSent(
        await safetyPortal.send(
          token,
          text.trim(),
          files.map((f) => f.fileId),
        ),
      );
      setText('');
      setFiles([]);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(null);
  };
  return (
    <form onSubmit={(e) => void send(e)} data-testid="appeal-form">
      <h2>{title}</h2>
      {help ? <p style={{ marginTop: 6 }}>{help}</p> : null}
      <label className={css.field} htmlFor={id}>
        {first ? t('What happened?') : t('Your message')}
      </label>
      <textarea
        id={id}
        className={css.input}
        value={text}
        maxLength={3000}
        onChange={(e) => setText(e.target.value)}
        placeholder={t('Explain it in your own words')}
      />
      <div
        className={css.drop}
        data-over={over}
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void add(e.dataTransfer.files);
        }}
      >
        {busy === 'upload' ? (
          <Loader2 className="size-5 shrink-0 animate-spin" aria-hidden />
        ) : (
          <ImagePlus className="size-5 shrink-0" aria-hidden />
        )}
        <span>
          <b>{t('Add screenshots or documents')}</b>
          <br />
          {t('PNG, JPG, WebP or PDF, up to 5 files of 10 MB')}
        </span>
        <input
          type="file"
          multiple
          accept={SAFETY_APPEAL_FILE_TYPES.join(',')}
          aria-label={t('Add screenshots or documents')}
          onChange={(e) => {
            const input = e.target;
            void add(input.files).then(() => (input.value = ''));
          }}
        />
      </div>
      {files.length ? (
        <div className={css.files}>
          {files.map((f) => (
            <div key={f.fileId} className={css.file}>
              <FileText className="size-4 shrink-0" aria-hidden />
              <span>{f.name}</span>
              <button
                type="button"
                aria-label={t('Remove {name}', { name: f.name })}
                onClick={() => setFiles(files.filter((x) => x !== f))}
              >
                <X className="size-4" />
              </button>
            </div>
          ))}
        </div>
      ) : null}
      {error ? (
        <p className={css.error} role="alert">
          {t(error)}
        </p>
      ) : null}
      <button
        type="submit"
        className={`${css.button} ${css.wide}`}
        disabled={!!busy || text.trim().length < 10}
      >
        {busy === 'send' ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
        {first ? t('Send appeal') : t('Send')}
      </button>
    </form>
  );
}
