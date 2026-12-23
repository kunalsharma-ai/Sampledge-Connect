/**
 * The messages between the SampConnect web app (through the preload bridge) and the desktop
 * shell. The web app finds the bridge as `window.sampconnectDesktop` (apps/web/lib/desktop.ts
 * keeps the same shape); everything else in the page runs exactly as in a browser.
 */
export const IPC = {
  /** page → main: show a native notification. */
  notify: 'desktop:notify',
  /** page → main: close the notifications with this tag (a call stopped ringing). */
  closeNotification: 'desktop:close-notification',
  /** page → main: unread count for the tray, dock and taskbar. */
  badge: 'desktop:badge',
  /** page → main: the synced mute (mutedUntil) changed, so the tray menu can show it. */
  muteState: 'desktop:mute-state',
  /** page → main: the company's name for the tray tooltip (null outside a company). */
  workspace: 'desktop:workspace',
  /** main → page: the tray menu asked to mute or unmute (applied as the header mute does). */
  muteRequest: 'desktop:mute-request',
  /** main → page: the window is on screen again after it was closed to the tray. */
  shown: 'desktop:shown',
  /** main → page: open an app link inside the running app. Reply on openAck. */
  open: 'desktop:open',
  openAck: 'desktop:open-ack',
  /** page → main (sync): version and platform. */
  info: 'desktop:info',
  /** setup page → main. */
  setupSave: 'desktop:setup-save',
  setupCheck: 'desktop:setup-check',
  setupCurrent: 'desktop:setup-current',
  /** screen picker → main. */
  pickerSources: 'desktop:picker-sources',
  pickerChoose: 'desktop:picker-choose',
  /** find bar → main: search the page ({ text, forward }); close the bar. */
  findQuery: 'desktop:find-query',
  findClose: 'desktop:find-close',
  /** main → find bar: match count, and focus the box when the bar opens. */
  findResult: 'desktop:find-result',
  findFocus: 'desktop:find-focus',
} as const;

export interface DesktopNotification {
  title: string;
  body?: string;
  /** Same tag replaces the earlier notification (and closeNotification removes it). */
  tag?: string;
  /** App link opened on click, e.g. /app?c=123. Only links inside the server are followed. */
  url?: string;
  silent?: boolean;
  /** Stays until clicked (incoming calls). */
  requireInteraction?: boolean;
  /** Calls and other urgent kinds. */
  urgent?: boolean;
}

export type MuteChoice = '15m' | '1h' | '8h' | 'tomorrow' | '1w' | 'forever' | 'off';

export interface MuteState {
  /** ISO time the mute ends, or null when not muted. */
  until: string | null;
  forever: boolean;
}

export interface DesktopInfo {
  version: string;
  platform: 'win32' | 'darwin' | 'linux' | string;
}

/** What the preload puts on `window.sampconnectDesktop`. */
export interface DesktopBridge {
  readonly isDesktop: true;
  readonly info: DesktopInfo;
  notify(n: DesktopNotification): void;
  closeNotification(tag: string): void;
  setBadge(count: number): void;
  setMuteState(s: MuteState): void;
  /** Returns an unsubscribe function. */
  onMuteRequest(cb: (choice: MuteChoice) => void): () => void;
  /** The callback returns true when it opened the link itself (no page reload). */
  onOpen(cb: (url: string) => boolean): () => void;
  /** The person opened the app again after closing it to the tray. Returns an unsubscribe. */
  onShown(cb: () => void): () => void;
  /** The company's (renamed) name follows into the tray tooltip. */
  setWorkspace(name: string | null): void;
}
