'use client';
import * as React from 'react';
import { usePathname } from 'next/navigation';
import { Lock } from 'lucide-react';
import { SAFETY_CATEGORY_INFO, SAFETY_SURFACE_LABELS } from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { useAuth } from '@/lib/auth';
import {
  dismissSafetyBlock,
  setSafetyLock,
  useSafetyBlock,
  useSafetyLock,
  type SafetyBlock,
} from '@/lib/safety-lock';
import { useSafetyApi } from '@/lib/safety';
import { HazardSign } from './art';
import { SuspensionScreen } from './suspension-screen';
import css from './safety.module.css';

/** Over everything, dialogs included, and nothing behind it can be used or reached by Tab. */
export function TopDialog({
  children,
  onEscape,
  ...rest
}: { onEscape?: () => void } & React.ComponentProps<'dialog'>) {
  const ref = React.useRef<HTMLDialogElement>(null);
  React.useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    // showModal() goes to the first button; React has no autofocus attribute that would tell it better.
    d.querySelector<HTMLElement>('[data-focus]')?.focus();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={css.dialog}
      onCancel={(e) => {
        e.preventDefault();
        onEscape?.();
      }}
      {...rest}
    >
      {children}
    </dialog>
  );
}

/**
 * One layer over the whole web app: the warning when something you wrote was blocked, and the
 * suspension screen while your account is locked (docs/safety.md).
 */
export function SafetyLayer() {
  const block = useSafetyBlock();
  const lock = useSafetyLock();
  const path = usePathname();
  const auth = useAuth();
  // The appeal page shows the same screen itself; the Console is never locked by a rule.
  if (path?.startsWith('/appeal') || path?.startsWith('/console')) return null;
  if (lock)
    return (
      <TopDialog aria-label="Account suspended" data-testid="suspension-screen">
        <SuspensionScreen
          key={lock.token}
          token={lock.token}
          onSignIn={() => {
            setSafetyLock(null);
            void auth.logout().then(() => window.location.assign('/login'));
          }}
        />
      </TopDialog>
    );
  return block ? <BlockWarning block={block} /> : null;
}

const days = (h: number) => (h % 24 === 0 && h >= 48 ? `${h / 24} days` : `${h} hours`);

const CHATS: SafetyBlock['surface'][] = ['chat_direct', 'chat_group', 'channel', 'community'];

export function BlockWarning({
  block: b,
  onClose = dismissSafetyBlock,
}: {
  block: SafetyBlock;
  onClose?: () => void;
}) {
  const t = useT();
  const soft = b.kind === 'reword' || b.kind === 'held';
  const id = React.useId();
  // Amber, orange, red: louder with every warning (docs/safety.md → Warnings).
  const w = b.warning;
  const stage = soft ? 0 : !w ? 3 : w.number >= w.of ? 3 : w.number === 1 ? 1 : 2;
  const tone = soft || stage === 1 ? 'amber' : stage === 2 ? 'orange' : 'red';
  const loud = !soft && b.style !== 'calm';
  const { acknowledge } = useSafetyApi();
  const close = () => {
    // The warning closes at once; if saving fails, Account standing still offers it.
    if (w) void acknowledge(w.id).catch(() => undefined);
    onClose();
  };
  const next =
    b.nextSuspendHours === null
      ? t('The next violation locks your account until a Console Admin has reviewed it.')
      : t('The next violation suspends your account for {time} on every device.', {
          time: days(b.nextSuspendHours),
        });
  return (
    <TopDialog
      role="alertdialog"
      aria-labelledby={`${id}t`}
      aria-describedby={`${id}d`}
      onEscape={w?.mustAcknowledge ? undefined : onClose}
      data-testid="safety-warning"
      data-stage={stage}
      data-kind={b.kind}
    >
      <div className={css.center}>
        <div className={`${css.card} ${tone === 'red' ? '' : css[tone]} ${loud ? css.danger : ''}`}>
          {loud ? <span className={css.tape} aria-hidden /> : null}
          <div className={css.art}>
            <span className={css.ring} />
            <span className={css.ring} />
            {loud && stage === 3 ? <span className={css.beacon} /> : null}
            <HazardSign tone={tone} />
          </div>
          <p className={css.label}>
            {t('Content Safety Warning!')} ·{' '}
            {soft
              ? t('Not sent')
              : w
                ? t('Warning {n} of {total}', { n: w.number, total: w.of })
                : t('Blocked')}
          </p>
          <h2 id={`${id}t`} className={`${css.title} ${soft ? '' : css.loud}`}>
            {t(b.title)}
          </h2>
          <p id={`${id}d`} className={css.text}>
            {t(b.text)}
          </p>
          <dl className={css.facts}>
            <div className={css.fact}>
              <dt>{t('Reason')}</dt>
              <dd>{t(SAFETY_CATEGORY_INFO[b.category].label)}</dd>
            </div>
            <div className={css.fact}>
              <dt>{t('Where')}</dt>
              <dd>{t(SAFETY_SURFACE_LABELS[b.surface])}</dd>
            </div>
            {b.caseNo ? (
              <div className={css.fact}>
                <dt>{t('Case number')}</dt>
                <dd>{b.caseNo}</dd>
              </div>
            ) : null}
          </dl>
          {b.kind === 'strike' ? (
            <>
              {w ? (
                <ol className={css.lamps} aria-hidden>
                  {Array.from({ length: Math.min(w.of, 10) }, (_, i) => (
                    <li
                      key={i}
                      className={css.lamp}
                      data-on={i < w.number}
                      data-now={i === w.number - 1}
                    >
                      {i + 1}
                    </li>
                  ))}
                  <li className={css.lamp} data-end>
                    <Lock className="size-5" />
                  </li>
                </ol>
              ) : null}
              <p className={css.next} data-testid="safety-next">
                {b.warningsLeft > 0
                  ? `${t('Warnings left before a suspension: {n}', { n: b.warningsLeft })}. ${t('After the final warning, the next violation suspends your account.')}`
                  : next}
              </p>
            </>
          ) : b.kind === 'mild' ? (
            <p className={css.next}>
              {t('This one doesn’t count against you, but repeating it does.')}
            </p>
          ) : null}
          {CHATS.includes(b.surface) ? (
            <p className={`${css.text} mt-3`}>
              {t('Your message is still in the chat, only for you. Edit it there or remove it.')}
            </p>
          ) : null}
          <button type="button" autoFocus className={`${css.button} ${css.wide}`} onClick={close}>
            {soft ? t('OK') : w ? t('I acknowledge this warning') : t('I understand')}
          </button>
        </div>
      </div>
    </TopDialog>
  );
}
