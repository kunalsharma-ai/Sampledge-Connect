'use client';
import * as React from 'react';
import type { SystemStatus } from '@sampledge/contracts';
import { apiRequest } from '@/lib/api';
import {
  copyProtected,
  mayCopy,
  restoreCopyProtection,
  setCopyProtection,
} from '@/lib/copy-protection';
import { isEditable, selectionText } from '@/lib/select-all';

/**
 * Copy protection for the whole app (docs/copy-protection.md). Selecting is stopped in
 * globals.css; this stops copying, the right-click menu and dragging text, links and pictures
 * out. Things you move inside the app (draggable) still move.
 */
export function CopyGuard() {
  React.useEffect(() => {
    restoreCopyProtection();
    apiRequest<SystemStatus>('GET', '/v1/system/status')
      .then((s) => setCopyProtection(s.copyProtection !== false))
      .catch(() => undefined); // offline: what this browser last heard stands

    const from = (e: Event) =>
      e.target instanceof Element ? e.target : ((e.target as Node | null)?.parentElement ?? null);
    // First of all listeners: an editor that only shows a note answers "copy" by itself.
    const onCopy = (e: Event) => {
      if (!copyProtected() || isEditable(from(e)) || isEditable(document.activeElement)) return;
      if (selectionText(window.getSelection())) return; // a message: select-all.tsx copies it
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const onMenu = (e: Event) => {
      const el = from(e);
      if (!isEditable(el) && !mayCopy(el)) e.preventDefault();
    };
    const onDrag = (e: Event) => {
      const el = from(e);
      if (!isEditable(el) && !mayCopy(el) && !el?.closest('[draggable="true"]')) e.preventDefault();
    };
    window.addEventListener('copy', onCopy, true);
    document.addEventListener('contextmenu', onMenu);
    document.addEventListener('dragstart', onDrag);
    return () => {
      window.removeEventListener('copy', onCopy, true);
      document.removeEventListener('contextmenu', onMenu);
      document.removeEventListener('dragstart', onDrag);
    };
  }, []);
  return null;
}
