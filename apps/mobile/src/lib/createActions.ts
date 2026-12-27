import type { Ionicons } from '@expo/vector-icons';
import type { SectionId } from '@sampledge/design-tokens';
import { Emitter } from './emitter';
import { POST_CREATE_ACTIONS } from './posts';

/**
 * Everything the Create (+) button can start, in one list. Each entry opens a real screen;
 * features add their own entries here (posts add Text, Photo, Video, Poll, Article...), so the
 * sheet, the Create tab page and Home's quick chips stay in step without dead buttons.
 */
export interface CreateAction {
  id: string;
  title: string;
  /** One short line under the title. */
  hint: string;
  icon: keyof typeof Ionicons.glyphMap;
  section: SectionId;
  /** Route to open (a string so features can pass query params). */
  href: string;
  /** Which spaces it appears in. Common features belong in both. */
  spaces: readonly ('work' | 'network')[];
  /** Group heading in the sheet. */
  group: 'share' | 'connect' | 'work';
  /** Shown as a quick chip on Home's "What's happening?" card. */
  quick?: boolean;
}

const BOTH = ['work', 'network'] as const;

const POST_HINTS: Partial<Record<string, string>> = {
  photo: 'Share photos with a caption',
  video: 'Upload a video post',
  reel: 'A short vertical video',
  carousel: 'Several photos or slides',
  text: 'Write an update',
  article: 'A long read with a cover',
  poll: 'Ask your network a question',
  event: 'Invite people to an event',
  celebration: 'Celebrate an achievement',
  document: 'Share a PDF or document',
  audio: 'Share a voice or audio post',
  link: 'Share a link with your take',
};

export const CREATE_ACTIONS: CreateAction[] = [
  {
    id: 'story',
    title: 'Story',
    hint: 'Photo, video or text for 24 hours',
    icon: 'radio-outline',
    section: 'statuses',
    href: '/network/status/new',
    spaces: BOTH,
    group: 'share',
    quick: true,
  },
  {
    id: 'live',
    title: 'Go live',
    hint: 'Broadcast with your camera',
    icon: 'radio-outline',
    section: 'statuses',
    href: '/live/new',
    spaces: ['network'],
    group: 'share',
  },
  {
    id: 'chat',
    title: 'New chat',
    hint: 'Message a person or a group',
    icon: 'chatbubble-ellipses-outline',
    section: 'messages',
    href: '/new-conversation',
    spaces: BOTH,
    group: 'connect',
    quick: true,
  },
  // The feedback shortcut of the tab screens, whose headers are full (docs/your-voice.md). The
  // grid adds the section you are in.
  {
    id: 'feedback',
    title: 'Feedback',
    hint: 'Ask, report a problem or share an idea',
    icon: 'chatbox-ellipses-outline',
    section: 'network',
    href: '/voice/new?quick=1',
    spaces: BOTH,
    group: 'connect',
  },
  {
    id: 'community',
    title: 'Community',
    hint: 'Bring groups together around a topic',
    icon: 'people-circle-outline',
    section: 'communities',
    href: '/network/communities/new',
    spaces: ['network'],
    group: 'connect',
  },
  {
    id: 'invite',
    title: 'Invite',
    hint: 'Bring someone to SampConnect',
    icon: 'person-add-outline',
    section: 'network',
    href: '/network/invite',
    spaces: ['network'],
    group: 'connect',
  },
  {
    id: 'meeting',
    title: 'Meeting',
    hint: 'Schedule a call with your team',
    icon: 'videocam-outline',
    section: 'meetings',
    href: '/meetings/new',
    spaces: ['work'],
    group: 'work',
    quick: true,
  },
  {
    id: 'task',
    title: 'Task',
    hint: 'Assign work with a due date',
    icon: 'checkbox-outline',
    section: 'tasks',
    href: '/task/new',
    spaces: ['work'],
    group: 'work',
  },
  {
    id: 'approval',
    title: 'Approval',
    hint: 'Ask someone to sign off',
    icon: 'shield-checkmark-outline',
    section: 'approvals',
    href: '/approval/new',
    spaces: ['work'],
    group: 'work',
  },
  // Posts (docs/posts.md): every format opens the composer; the everyday ones are quick chips.
  ...POST_CREATE_ACTIONS.map((p): CreateAction => ({
    id: p.key,
    title: p.label,
    hint: POST_HINTS[p.format] ?? 'Share a post with your network',
    icon: p.icon as CreateAction['icon'],
    section: 'home',
    href: p.href,
    spaces: BOTH,
    group: 'share',
    quick: p.quick,
  })),
];

export const CREATE_GROUPS: Record<CreateAction['group'], string> = {
  share: 'Share',
  connect: 'Connect',
  work: 'Work',
};

export function createActionsFor(space: 'work' | 'network', demo = false): CreateAction[] {
  return CREATE_ACTIONS.filter(
    // The offline demo has no server for stories or feedback.
    (a) => a.spaces.includes(space) && !(demo && /^\/(network|voice)\//.test(a.href)),
  );
}

/** The Create sheet is opened from the tab bar and from Home; one emitter keeps it single. */
export const createSheet = new Emitter<{ open: void }>();
export const openCreateSheet = () => createSheet.emit('open', undefined);
