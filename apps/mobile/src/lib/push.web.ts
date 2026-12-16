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
  _cb: (data: Record<string, unknown>, action?: string) => void,
): () => void {
  return () => undefined;
}

/** No OS notifications on the web preview: nothing to route by account. */
export function setForegroundSpace(_space: 'work' | 'network' | null): void {}
export function showsWhileOpen(_data: Record<string, unknown> | undefined): boolean {
  return false;
}
