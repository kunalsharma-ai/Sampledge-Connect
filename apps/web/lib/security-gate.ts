'use client';
import * as React from 'react';
import { isSecurityBlock, type SecurityNotice } from '@sampledge/contracts';

/**
 * What the server's security gate said about a file or link you sent (docs/security.md). Every
 * refused request passes here (lib/api.ts and the live connection), and one layer over the whole
 * app shows it (components/security). The decision itself is always the server's: this only
 * shows it, and passes on "Send anyway" for the mildest warnings.
 */
interface Shown {
  notice: SecurityNotice;
  /** Low risk: called with the person's answer. */
  answer?: (sendAnyway: boolean) => void;
}
let shown: Shown | null = null;
const listeners = new Set<() => void>();
const set = (s: Shown | null) => {
  // A question that is replaced or closed was not agreed to.
  const before = shown;
  shown = s;
  listeners.forEach((l) => l());
  before?.answer?.(false);
};

export const useSecurityNotice = () =>
  React.useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => shown,
    () => null,
  );

export const closeSecurityNotice = () => set(null);
export function showSecurityNotice(notice: SecurityNotice) {
  set({ notice });
}

/** Shows a low-risk warning; true when the person wants to send it anyway. */
export function askSecurity(notice: SecurityNotice): Promise<boolean> {
  return new Promise((resolve) => set({ notice, answer: resolve }));
}
export function answerSecurity(sendAnyway: boolean) {
  const s = shown;
  shown = null;
  listeners.forEach((l) => l());
  s?.answer?.(sendAnyway);
}

/** Opens a website somebody wrote, through the same question as a link that is pressed. */
export function openLink(url: string) {
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer nofollow';
  document.body.append(a);
  a.click();
  a.remove();
}

export const securityNoticeOf = (details: unknown): SecurityNotice | null =>
  isSecurityBlock(details) ? details.security : null;

/** Closes "verification pending" when that file's check has finished. */
export function securityFinished(item: string) {
  if (shown?.notice.level === 'pending' && shown.notice.item === item) set(null);
}
