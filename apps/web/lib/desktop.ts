'use client';
/**
 * The SampConnect desktop app (apps/desktop, Electron) puts a small bridge on
 * `window.sampconnectDesktop`. In a browser it is missing and everything here does nothing.
 * Shape kept in step with apps/desktop/src/shared/ipc.ts (docs/desktop-app.md).
 */
export interface DesktopNotification {
  title: string;
  body?: string;
  tag?: string;
  /** App link opened on click, e.g. /app?c=123. */
  url?: string;
  silent?: boolean;
  requireInteraction?: boolean;
  urgent?: boolean;
}

export type DesktopMuteChoice = '15m' | '1h' | '8h' | 'tomorrow' | '1w' | 'forever' | 'off';

export interface DesktopBridge {
  readonly isDesktop: true;
  readonly info: { version: string; platform: string };
  notify(n: DesktopNotification): void;
  closeNotification(tag: string): void;
  setBadge(count: number): void;
  setMuteState(s: { until: string | null; forever: boolean }): void;
  onMuteRequest(cb: (choice: DesktopMuteChoice) => void): () => void;
  onOpen(cb: (url: string) => boolean): () => void;
  /** Opened again after it was closed to the tray. Newer desktop apps only. */
  onShown?(cb: () => void): () => void;
  /** The company's name for the tray tooltip (null outside a company). Newer desktop apps only. */
  setWorkspace?(name: string | null): void;
}

/** The desktop app's bridge, or null in a browser. */
export function desktopApp(): DesktopBridge | null {
  if (typeof window === 'undefined') return null;
  const b = (window as Window & { sampconnectDesktop?: DesktopBridge }).sampconnectDesktop;
  return b?.isDesktop ? b : null;
}
