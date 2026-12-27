import { voiceSectionOf } from '@sampledge/contracts';

/** Phone paths whose first word isn't the section's own id. */
const FIRST: Record<string, string> = {
  '': 'home',
  'your-day': 'home',
  conversation: 'messages',
  'conversation-info': 'messages',
  'conversation-shared': 'messages',
  'new-conversation': 'messages',
  'message-info': 'messages',
  'message-history': 'messages',
  forward: 'messages',
  pinned: 'messages',
  saved: 'messages',
  scheduled: 'messages',
  poll: 'messages',
  loop: 'messages',
  activity: 'notifications',
  calendar: 'meetings',
  meeting: 'meetings',
  'booking-pages': 'meetings',
  minutes: 'meetings',
  transcript: 'meetings',
  summary: 'meetings',
  task: 'tasks',
  approval: 'approvals',
  board: 'projects',
  'work-analytics': 'analytics',
  'work-insights': 'analytics',
  applications: 'apps',
  posts: 'feed',
  birthday: 'celebrations',
  greeting: 'celebrations',
  person: 'profile',
  myspace: 'profile',
  'people-list': 'people',
  'add-members': 'people',
  social: 'publishing',
  files: 'vault',
  'manage-storage': 'vault',
  inbox: 'business-inbox',
};
const SETTINGS: Record<string, string> = {
  'app-icon': 'appearance',
  'chat-theme': 'appearance',
  language: 'appearance',
  occasions: 'appearance',
  'notification-studio': 'notifications',
  'call-sounds': 'calls',
  'call-background': 'calls',
  'call-appearance': 'calls',
  'call-test': 'calls',
  'two-step': 'sign-in',
  'sign-in-methods': 'sign-in',
  password: 'sign-in',
  devices: 'sign-in',
  profile: 'profile',
  storage: 'vault',
  status: 'status',
};

/** The part of the app a phone screen belongs to, chosen for you in the feedback shortcut. */
export function voiceSectionOfPath(path: string): string | null {
  const [first = '', second = ''] = path.replace(/^\//, '').split('/');
  if (first === 'settings') return voiceSectionOf(SETTINGS[second] ?? `settings-${second}`);
  if (first === 'network')
    return voiceSectionOf(second === 'communities' || second === 'status' ? second : 'people');
  if (first === 'business')
    return voiceSectionOf(second === 'profile' ? 'business-profile' : second) ?? 'crm';
  return voiceSectionOf(FIRST[first] ?? first);
}
