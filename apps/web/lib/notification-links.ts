/** Links from browser notifications (api push-provider.ts webUrl → public/sw.js → workspace). */
export type PushTarget = Record<string, unknown>;

/** Push types the workspace opens by type (games hub rooms, publishing, celebrations...). */
const OPEN_TYPES = ['game', 'social', 'celebration', 'presence.online', 'support'];

export function targetFromQuery(q: URLSearchParams): PushTarget | null {
  const t: PushTarget = {};
  const map: [string, string][] = [
    ['c', 'conversationId'],
    ['m', 'messageId'],
    ['call', 'callId'],
    ['post', 'postId'],
    ['status', 'statusId'],
    ['meeting', 'meetingId'],
    ['task', 'taskId'],
    ['approval', 'approvalId'],
    ['rec', 'callRecordId'],
    ['person', 'actorId'],
    ['n', 'notificationId'],
    ['k', 'kind'],
    ['space', 'space'],
    ['answer', 'answer'],
    ['room', 'roomId'],
    ['uid', 'userId'],
  ];
  for (const [from, to] of map) {
    const v = q.get(from);
    if (v) t[to] = v;
  }
  if (q.get('open') === 'calls') t.type = 'call.missed';
  else if (t.callId) t.type = 'call';
  else if (t.conversationId) t.type = 'message';
  else if (t.meetingId) t.type = 'meeting';
  else if (t.taskId || t.approvalId) t.type = 'work';
  else if (t.actorId || t.postId || t.statusId) t.type = 'network';
  // Kinds opened by type: games hub rooms, publishing jobs, celebrations, "X is online now",
  // help questions (push-provider.ts webUrl).
  const type = q.get('t');
  if (type && OPEN_TYPES.includes(type)) t.type = type;
  return Object.keys(t).length ? t : null;
}
