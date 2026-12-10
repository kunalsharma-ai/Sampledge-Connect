import type { Ionicons } from '@expo/vector-icons';
import type { SectionId } from '@sampledge/design-tokens';
import { Emitter } from './emitter';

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
];

export const CREATE_GROUPS: Record<CreateAction['group'], string> = {
  share: 'Share',
  connect: 'Connect',
  work: 'Work',
};

export function createActionsFor(space: 'work' | 'network', demo = false): CreateAction[] {
  return CREATE_ACTIONS.filter(
    // The offline demo has no server for stories.
    (a) => a.spaces.includes(space) && !(demo && a.href.startsWith('/network/')),
  );
}

/** The Create sheet is opened from the tab bar and from Home; one emitter keeps it single. */
export const createSheet = new Emitter<{ open: void }>();
export const openCreateSheet = () => createSheet.emit('open', undefined);
