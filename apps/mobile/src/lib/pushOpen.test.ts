import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const response = (id: string) => ({
  actionIdentifier: 'default',
  notification: { date: 1, request: { identifier: id, content: { data: { conversationId: id } } } },
});
let last: ReturnType<typeof response> | null = null;

vi.mock('expo-notifications', () => ({
  DEFAULT_ACTION_IDENTIFIER: 'default',
  AndroidImportance: {},
  setNotificationHandler: () => undefined,
  setNotificationCategoryAsync: async () => undefined,
  setNotificationChannelAsync: async () => undefined,
  getLastNotificationResponse: () => last,
  // Some systems keep handing the last tap out: the app must cope without this call.
  clearLastNotificationResponse: () => undefined,
  addNotificationResponseReceivedListener: () => ({ remove: () => undefined }),
}));
vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('expo-router', () => ({ router: {} }));
vi.mock('react-native', () => ({ Platform: { OS: 'android' }, AppState: {} }));

describe('a tapped notification', () => {
  // Reading the shared code for the first time takes seconds on a busy machine: not part of a test.
  beforeAll(async () => void (await import('./push')), 60_000);
  beforeEach(() => {
    vi.resetModules();
    last = null;
  });

  it('opens once, not again each time the accounts swap', async () => {
    const { onPushOpened } = await import('./push');
    last = response('chat-1');
    const opened: unknown[] = [];
    onPushOpened((d) => void opened.push(d.conversationId))();
    onPushOpened((d) => void opened.push(d.conversationId))();
    expect(opened).toEqual(['chat-1']);
    last = response('chat-2');
    onPushOpened((d) => void opened.push(d.conversationId));
    expect(opened).toEqual(['chat-1', 'chat-2']);
  });

  it('waits when the account it belongs to is still opening', async () => {
    const { onPushOpened } = await import('./push');
    last = response('chat-1');
    const opened: unknown[] = [];
    onPushOpened(() => 'later')();
    onPushOpened((d) => void opened.push(d.conversationId));
    expect(opened).toEqual(['chat-1']);
  });
});
