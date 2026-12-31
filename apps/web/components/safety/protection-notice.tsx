'use client';
import * as React from 'react';
import { Ban, Flag, Repeat2, ShieldAlert } from 'lucide-react';
import {
  SAFETY_HIDDEN_LABELS,
  SAFETY_REPORT_REASONS,
  SAFETY_REPORT_REASON_LABELS,
  SAFETY_SEVERITY_LABELS,
  reportReasonFor,
  type SafetyNotice,
  type SafetyReportReason,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { Avatar } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { useMySafety, useMySafetyActions, useMySafetySync } from '@/lib/my-safety';
import { useSafetyLock } from '@/lib/safety-lock';
import { avatarUrl } from '../workspace/helpers';
import { ProtectionArt } from './protection-art';
import css from './protection.module.css';

/**
 * "Your Safety Matters" over the whole workspace (docs/safety.md): something meant for you was
 * hidden. In a direct chat it is a dialog; in a group a card in the corner. One at a time.
 */
export function ProtectionNotices() {
  useMySafetySync();
  const s = useMySafety();
  const lock = useSafetyLock();
  /** The one on screen stays until it is closed, also after it was dealt with. */
  const [open, setOpen] = React.useState<SafetyNotice | null>(null);
  const [closed, setClosed] = React.useState<ReadonlySet<string>>(new Set());
  const waiting = s?.notices.filter((n) => n.state === 'new' && !closed.has(n.id)) ?? [];
  const next = waiting.at(-1) ?? null;
  React.useEffect(() => {
    if (!open && next) setOpen(next);
  }, [open, next]);
  if (!open || lock || !s) return null;
  const fresh = s.notices.find((n) => n.id === open.id);
  return (
    <ProtectionNotice
      key={open.id}
      notice={fresh ?? open}
      still={!s.privacy.animations}
      more={waiting.filter((n) => n.id !== open.id).length}
      onClose={() => {
        setClosed((c) => new Set(c).add(open.id));
        setOpen(null);
      }}
    />
  );
}

export function ProtectionPreview({
  look,
  title,
  text,
  onClose,
}: Pick<SafetyNotice, 'look' | 'title' | 'text'> & { onClose: () => void }) {
  return (
    <ProtectionNotice
      sample
      still={false}
      onClose={onClose}
      notice={{
        id: 'preview',
        reference: 'SI-EXAMPLE',
        at: '',
        sender: { userId: '', name: 'Example Person', avatarUrl: null },
        group: null,
        surface: 'chat_direct',
        category: 'harassment',
        severity: look === 'alert' ? 4 : 3,
        hidden: look === 'scan' ? 'video' : look === 'glass' ? 'image' : 'text',
        count: 1,
        repeated: look === 'alert',
        look,
        title,
        text,
        state: 'new',
        blocked: false,
        reported: false,
        canTellAdmins: false,
      }}
    />
  );
}

type Done = { blocked: boolean; caseNo: string | null };

export function ProtectionNotice({
  notice: n,
  still,
  more = 0,
  sample = false,
  onClose,
}: {
  notice: SafetyNotice;
  still: boolean;
  more?: number;
  /** A preview in the Console: every button only closes it. */
  sample?: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const { act, setBlocked } = useMySafetyActions();
  const id = React.useId();
  const [step, setStep] = React.useState<'choose' | 'report'>('choose');
  const [done, setDone] = React.useState<Done | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [reason, setReason] = React.useState<SafetyReportReason>(reportReasonFor(n.category));
  const [details, setDetails] = React.useState('');
  const [tellAdmins, setTellAdmins] = React.useState(false);
  const run = async (fn: () => Promise<Done | null>) => {
    if (sample) return onClose();
    setBusy(true);
    setError(null);
    try {
      const d = await fn();
      if (d) setDone(d);
      else onClose();
    } catch (e) {
      setError(
        e instanceof ApiFailure
          ? e.error.message
          : t('That didn’t work. Check your connection and try again.'),
      );
    } finally {
      setBusy(false);
    }
  };
  const send = (action: 'block' | 'report' | 'block_report') =>
    run(async () => {
      const r = await act(n.id, { action, reason, details, tellAdmins });
      return { blocked: action !== 'report', caseNo: action === 'block' ? null : r.caseNo };
    });
  // Closing without a choice dismisses it: nothing is blocked or reported.
  // It closes at once: a slow or failing server must never keep the app covered. If saving fails,
  // the notice is simply there again next time.
  const dismiss = () => {
    if (!sample && !busy) void act(n.id, { action: 'dismiss' }).catch(() => undefined);
    onClose();
  };
  const where = n.group
    ? n.group.name
    : n.surface === 'comment'
      ? t('On your post')
      : t('Direct message');

  const body = (
    <div
      className={`${css.card} ${still ? css.still : ''}`}
      data-look={n.look}
      data-done={!!done}
      data-testid="protection-notice"
    >
      <ProtectionArt look={done ? 'done' : n.look} />
      {done ? (
        <div role="status" data-testid="protection-done">
          <h2 id={`${id}t`} className={css.title}>
            {done.blocked && done.caseNo
              ? t('Blocked and reported')
              : done.blocked
                ? t('{name} is blocked', { name: n.sender.name })
                : t('Report sent')}
          </h2>
          <p id={`${id}d`} className={css.text}>
            {done.blocked
              ? t(
                  '{name} can no longer message you, call you, send you files or add you to groups. They are not told. You can undo this in My Safety & Privacy.',
                  { name: n.sender.name },
                )
              : t('SampConnect’s moderators will look at it. {name} never learns who reported.', {
                  name: n.sender.name,
                })}
          </p>
          {done.caseNo ? (
            <p className={css.foot}>
              {t('Case number')}: <b>{done.caseNo}</b>
            </p>
          ) : null}
          <div className={css.actions}>
            {done.blocked ? (
              <button
                type="button"
                className={css.button}
                disabled={busy}
                onClick={() => run(async () => (await setBlocked(n.sender.userId, false), null))}
              >
                {t('Undo the block')}
              </button>
            ) : (
              <button
                type="button"
                className={css.button}
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await setBlocked(n.sender.userId, true);
                    return { ...done, blocked: true };
                  })
                }
              >
                <Ban className="size-4" /> {t('Block too')}
              </button>
            )}
            <button
              type="button"
              autoFocus
              className={`${css.button} ${css.main}`}
              onClick={onClose}
            >
              {t('Done')}
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className={css.label}>{t('Hidden before you saw it')}</p>
          <h2 id={`${id}t`} className={css.title}>
            {step === 'report' ? t('Report {name}', { name: n.sender.name }) : t(n.title)}
          </h2>
          {step === 'choose' ? (
            <p id={`${id}d`} className={css.text}>
              {t(n.text)}
            </p>
          ) : null}
          <div className={css.person}>
            <Avatar
              name={n.sender.name}
              who={n.sender.userId}
              src={avatarUrl(n.sender.avatarUrl)}
            />
            <div className="min-w-0">
              <b>{n.sender.name}</b>
              <small>
                {t(SAFETY_HIDDEN_LABELS[n.hidden])} · {where}
              </small>
            </div>
          </div>
          <div className={css.meter}>
            <ShieldAlert className="size-4" aria-hidden />
            <span>
              {t('Risk')}: {t(SAFETY_SEVERITY_LABELS[n.severity])}
            </span>
            <span className={css.bars} aria-hidden>
              {[1, 2, 3, 4, 5].map((i) => (
                <i key={i} data-on={i <= n.severity} />
              ))}
            </span>
          </div>
          {step === 'choose' ? (
            <>
              {n.repeated ? (
                <p className={css.repeat}>
                  <Repeat2 className="size-4 shrink-0" aria-hidden />
                  {t(
                    'This person has tried this with you before. We recommend blocking and reporting them.',
                  )}
                </p>
              ) : null}
              <div className={css.actions}>
                <button
                  type="button"
                  className={css.button}
                  disabled={busy}
                  onClick={() => send('block')}
                >
                  <Ban className="size-4" /> {t('Block User')}
                </button>
                <button
                  type="button"
                  className={css.button}
                  disabled={busy}
                  onClick={() => setStep('report')}
                >
                  <Flag className="size-4" /> {t('Report User')}
                </button>
                <button
                  type="button"
                  className={`${css.button} ${css.strong}`}
                  disabled={busy}
                  onClick={() => send('block_report')}
                >
                  {t('Block & Report')}
                </button>
                <button type="button" className={`${css.button} ${css.plain}`} onClick={dismiss}>
                  {t('Dismiss')}
                </button>
              </div>
            </>
          ) : (
            <form
              className={css.form}
              onSubmit={(e) => {
                e.preventDefault();
                void send('report');
              }}
            >
              <label>
                {t('What is it about?')}
                <select
                  autoFocus
                  value={reason}
                  onChange={(e) => setReason(e.target.value as SafetyReportReason)}
                >
                  {SAFETY_REPORT_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {t(SAFETY_REPORT_REASON_LABELS[r])}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t('Anything else we should know (optional)')}
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                />
              </label>
              {n.canTellAdmins ? (
                <label className={css.check}>
                  <input
                    type="checkbox"
                    checked={tellAdmins}
                    onChange={(e) => setTellAdmins(e.target.checked)}
                  />
                  {t('Also tell the admins of this group. They don’t learn that it was you.')}
                </label>
              ) : null}
              <p className={css.foot}>
                {t('The hidden content is attached for the moderators. You never have to see it.')}
              </p>
              <div className={css.actions} style={{ marginTop: 0 }}>
                <button
                  type="button"
                  className={css.button}
                  disabled={busy}
                  onClick={() => setStep('choose')}
                >
                  {t('Back')}
                </button>
                <button type="submit" className={`${css.button} ${css.main}`} disabled={busy}>
                  {t('Send report')}
                </button>
              </div>
            </form>
          )}
          <p className={css.foot}>
            {t('Reference')} {n.reference}
            {more ? ` · ${t('{n} more waiting', { n: more })}` : ''}
          </p>
        </>
      )}
      {error ? (
        <p role="alert" className={css.error}>
          {error}
        </p>
      ) : null}
    </div>
  );
  const close = done ? onClose : dismiss;
  return n.group ? (
    <section
      ref={keepToItself}
      className={css.corner}
      role="alertdialog"
      aria-labelledby={`${id}t`}
      aria-live="polite"
    >
      {body}
    </section>
  ) : (
    <Modal labelledBy={`${id}t`} describedBy={`${id}d`} still={still} onEscape={close}>
      {body}
    </Modal>
  );
}

/**
 * A window open under the notice takes every press and focus outside itself as "close me" or "back
 * to me". Those on the notice stay with the notice, so that window is still there afterwards.
 */
function keepToItself(el: HTMLElement | null) {
  if (!el) return;
  const stop = (e: Event) => e.stopPropagation();
  const kinds = ['pointerdown', 'focusin'];
  kinds.forEach((k) => el.addEventListener(k, stop));
  // The window hears of focus leaving it for the notice first, on its own element.
  const leaving = (e: FocusEvent) => {
    if (e.relatedTarget instanceof Node && el.contains(e.relatedTarget)) e.stopPropagation();
  };
  window.addEventListener('focusout', leaving, true);
  return () => {
    kinds.forEach((k) => el.removeEventListener(k, stop));
    window.removeEventListener('focusout', leaving, true);
  };
}

function Modal({
  labelledBy,
  describedBy,
  still,
  onEscape,
  children,
}: {
  labelledBy: string;
  describedBy: string;
  still: boolean;
  onEscape: () => void;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDialogElement>(null);
  React.useEffect(() => {
    const d = ref.current!;
    const release = keepToItself(d);
    if (!d.open) d.showModal();
    return () => {
      d.close();
      release?.();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className={`${css.host} ${still ? css.still : ''}`}
      onCancel={(e) => {
        e.preventDefault();
        onEscape();
      }}
    >
      {children}
    </dialog>
  );
}
