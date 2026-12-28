'use client';
import * as React from 'react';
import { usePathname } from 'next/navigation';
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

const days = (h: number) => (h % 24 === 0 && h >= 72 ? `${h / 24} days` : `${h} hours`);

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
  const total = b.strikes + b.warningsLeft + 1;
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
      onEscape={onClose}
      data-testid="safety-warning"
      data-kind={b.kind}
    >
      <div className={css.center}>
        <div className={`${css.card} ${soft ? css.amber : ''}`}>
          <div className={css.art}>
            <span className={css.ring} />
            <span className={css.ring} />
            <HazardSign tone={soft ? 'amber' : 'red'} />
          </div>
          <p className={css.label}>{soft ? t('Not sent') : t('Blocked')}</p>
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
              <div className={css.steps} aria-hidden>
                {Array.from({ length: Math.min(total, 12) }, (_, i) => (
                  <span key={i} className={css.step} data-on={i < b.strikes} />
                ))}
              </div>
              <p className={css.next} data-testid="safety-next">
                {b.warningsLeft > 0
                  ? t('Warnings left before a suspension: {n}', { n: b.warningsLeft })
                  : next}
              </p>
            </>
          ) : b.kind === 'mild' ? (
            <p className={css.next}>
              {t('This one doesn’t count against you, but repeating it does.')}
            </p>
          ) : null}
          <button type="button" autoFocus className={`${css.button} ${css.wide}`} onClick={onClose}>
            {soft ? t('OK') : t('I understand')}
          </button>
        </div>
      </div>
    </TopDialog>
  );
}
