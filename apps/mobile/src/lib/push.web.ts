export type PushPermission = 'granted' | 'denied' | 'undetermined' | 'unsupported';

/** The web preview has no push; these report it as unsupported. */
export function easProjectId(): string | null {
  return null;
}

export async function pushPermission(): Promise<PushPermission> {
  return 'unsupported';
}

export async function requestPushPermission(): Promise<PushPermission> {
  return 'unsupported';
}

export async function expoPushToken(): Promise<string | null> {
  return null;
}

export async function setupCallNotifications(): Promise<void> {}

export async function setupToneChannels(): Promise<void> {}

export function onPushOpened(
  _cb: (data: Record<string, unknown>, action?: string) => void | 'later',
): () => void {
  return () => undefined;
}

/**
 * Same API as push.ts (the web build has no OS notifications). Missing exports here left the
 * phone app's web build on a blank screen ("setForegroundSpace is not a function").
 */
export function setForegroundSpace(_space: 'work' | 'network' | null): void {}

export function showsWhileOpen(_data: Record<string, unknown> | undefined): boolean {
  return false;
}

export function onLivePush(_cb: () => void): () => void {
  return () => undefined;
}
