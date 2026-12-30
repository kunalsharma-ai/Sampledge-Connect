/**
 * SampConnect's own animated icons (Iconverse Studio, docs/iconverse.md), drawn for this app on
 * the same 24 × 24 grid as the icon library. Each part has a role, so the art takes every style,
 * and optionally a small motion of its own (typing dots, a ringing receiver, a growing chart).
 * The web plays part motions with CSS; the phone moves the whole icon instead.
 */
export type IconRole = 'b' | 'l' | 'd';
/** Motions a single part can have; the number is its place in the sequence. */
export type PartMotion =
  | 'pop0'
  | 'pop1'
  | 'pop2'
  | 'blink0'
  | 'blink1'
  | 'blink2'
  | 'wave0'
  | 'wave1'
  | 'wave2'
  | 'grow0'
  | 'grow1'
  | 'grow2'
  | 'grow3'
  | 'ring'
  | 'spin'
  | 'unspin'
  | 'tick'
  | 'page'
  | 'bob'
  | 'beat'
  | 'slide'
  | 'flick'
  | 'lift';
type Shape = [role: IconRole, d: string, motion?: PartMotion];

const c = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const box = (x: number, y: number, w: number, h: number, r = 1.5) =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`;

export interface IconArt {
  id: string;
  name: string;
  /** Library categories (icon-library.ts). */
  cats: string[];
  words: string;
  parts: Shape[];
  /** How the whole icon moves on the phone, where single parts can't. */
  phone: 'ring' | 'pulse' | 'bounce' | 'float' | 'rotate';
}

const a = (
  id: string,
  name: string,
  cats: string,
  words: string,
  phone: IconArt['phone'],
  parts: Shape[],
): IconArt => ({ id, name, cats: cats.split(' '), words, phone, parts });

const BUBBLE =
  'M5 3.5h14A2.5 2.5 0 0 1 21.5 6v8a2.5 2.5 0 0 1-2.5 2.5h-7L7 21v-4.500H5A2.500 2.500 0 0 1 2.500 14V6A2.500 2.500 0 0 1 5 3.500z';
const HANDSET =
  'M8.200 4.200 5.700 3.300C4.300 3.700 3.200 5 3.200 6.600c0 7.700 6.300 14 14 14 1.600 0 2.900-1 3.300-2.500l-.9-2.500a1.500 1.500 0 0 0-1-.9l-2.800-.6a1.500 1.500 0 0 0-1.500.6l-.9 1.200a12 12 0 0 1-5.500-5.500l1.200-.9a1.500 1.500 0 0 0 .6-1.500l-.6-2.800a1.500 1.500 0 0 0-.9-1z';
const FOLDER =
  'M4 5h5l2 2.500h9A1.500 1.500 0 0 1 21.500 9v9A2 2 0 0 1 19.500 20h-15a2 2 0 0 1-2-2V6.500A1.500 1.500 0 0 1 4 5z';
const HEART =
  'M12 20.500C6 16.300 2.500 13 2.500 8.900A4.900 4.900 0 0 1 12 6.800a4.900 4.900 0 0 1 9.500 2.100c0 4.100-3.500 7.400-9.500 11.600z';
const STAR =
  'M12 2.800l2.800 5.800 6.400.9-4.600 4.400 1.100 6.300L12 17.200l-5.700 3 1.100-6.300L2.800 9.500l6.400-.9z';
const SHIELD = 'M12 2.500l8 3v6c0 5-3.300 8.300-8 10-4.700-1.700-8-5-8-10v-6z';
const CASE = box(2.5, 7.5, 19, 12.5, 2);

export const ICON_ART: IconArt[] = [
  a('chat-typing', 'Typing bubble', 'communication', 'message conversation dots', 'pulse', [
    ['b', BUBBLE],
    ['d', c(8, 10, 0.9), 'pop0'],
    ['d', c(12, 10, 0.9), 'pop1'],
    ['d', c(16, 10, 0.9), 'pop2'],
  ]),
  a('chat-duo', 'Conversation', 'communication', 'messages bubbles talk', 'float', [
    [
      'b',
      'M4 3h9a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H7.500L4 15v-3a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
      'pop0',
    ],
    [
      'b',
      'M11 10.500h9a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2V22l-3.500-2.500H11a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2z',
      'pop1',
    ],
    ['d', 'M12.500 15h6', 'pop2'],
  ]),
  a('chat-lines', 'Message arriving', 'communication', 'text chat new', 'bounce', [
    ['b', BUBBLE],
    ['d', 'M7 8.200h10', 'tick'],
    ['d', 'M7 12h6', 'tick'],
  ]),
  a('chat-heart', 'Loved message', 'communication social', 'like chat love', 'pulse', [
    ['b', BUBBLE],
    [
      'd',
      'M12 13.600c-2.400-1.700-3.600-3-3.600-4.500a1.900 1.900 0 0 1 3.600-.8 1.900 1.900 0 0 1 3.600.8c0 1.500-1.200 2.800-3.600 4.500z',
      'beat',
    ],
  ]),
  a('chat-ping', 'Message with a ping', 'communication', 'notification unread badge', 'pulse', [
    [
      'b',
      'M5 5h10v3.500a3 3 0 0 0 3 3h3.500V14a2.500 2.500 0 0 1-2.500 2.500h-7L7 21v-4.500H5A2.500 2.500 0 0 1 2.500 14V7.500A2.500 2.500 0 0 1 5 5z',
    ],
    ['b', c(19, 5.5, 2.7), 'beat'],
    ['d', 'M7 10.700h6'],
  ]),
  a('mail-open-letter', 'Letter opening', 'communication', 'email envelope', 'float', [
    ['l', 'M6 11V3.500h12V11', 'lift'],
    ['b', 'M2.500 9.500 12 15.500l9.500-6V19a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2z'],
    ['l', 'M9 7h6', 'lift'],
  ]),
  a('plane-send', 'Paper plane', 'communication', 'send message', 'float', [
    ['b', 'M21.500 2.500 2.500 9.800l7.200 3.500 3.500 7.200z', 'bob'],
    ['d', 'M21.500 2.500 9.700 13.300', 'bob'],
    ['l', 'M3 17.500l2-2', 'blink0'],
    ['l', 'M5.500 21l2.500-2.500', 'blink1'],
  ]),
  a(
    'megaphone-live',
    'Megaphone',
    'communication business',
    'broadcast announce campaign',
    'ring',
    [
      ['b', 'M3 9.500h4l9-5v14l-9-5H3z'],
      ['l', 'M6.500 13.500l1.300 6h2.700l-1.200-5'],
      ['l', 'M18.700 9a3.500 3.500 0 0 1 0 5', 'wave0'],
      ['l', 'M20.800 6.500a7 7 0 0 1 0 10', 'wave1'],
    ],
  ),
  a('phone-ringing', 'Ringing phone', 'calls', 'call telephone receiver', 'ring', [
    ['b', HANDSET, 'ring'],
    ['l', 'M14 7.200A3.500 3.500 0 0 1 16.800 10', 'wave0'],
    ['l', 'M14 3.500a7.200 7.200 0 0 1 6.500 6.500', 'wave1'],
  ]),
  a('phone-waves', 'Call waves', 'calls', 'telephone voice signal', 'pulse', [
    ['b', HANDSET],
    ['l', 'M13.800 9.800l.1.100', 'wave0'],
    ['l', 'M14 6.700A4 4 0 0 1 17.300 10', 'wave1'],
    ['l', 'M14 3.300A7.400 7.400 0 0 1 20.700 10', 'wave2'],
  ]),
  a('video-live', 'Video call', 'calls', 'camera meeting live', 'pulse', [
    ['b', box(2.5, 6, 13, 12, 2.5)],
    ['b', 'M15.500 10.500 21.500 7v10l-6-3.500z'],
    ['d', c(6, 9.3, 0.9), 'blink0'],
  ]),
  a('voice-bars', 'Voice', 'calls', 'audio sound microphone equalizer', 'pulse', [
    ['l', 'M3 10v4', 'grow0'],
    ['l', 'M7.500 6.500v11', 'grow1'],
    ['l', 'M12 3v18', 'grow2'],
    ['l', 'M16.500 7.500v9', 'grow3'],
    ['l', 'M21 10.500v3', 'grow0'],
  ]),
  a('mic-live', 'Live microphone', 'calls', 'record voice', 'pulse', [
    ['b', 'M12 2.500a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0v-6a3 3 0 0 1 3-3z', 'beat'],
    ['l', 'M5.500 11.500a6.500 6.500 0 0 0 13 0'],
    ['l', 'M12 18v3.500'],
    ['l', 'M8.500 21.500h7'],
  ]),
  a('headset-care', 'Headset', 'calls business', 'support help desk', 'ring', [
    ['l', 'M4 13v-1.500a8 8 0 0 1 16 0V13'],
    ['b', box(2.5, 12.5, 4.5, 6.5, 1.8)],
    ['b', box(17, 12.5, 4.5, 6.5, 1.8)],
    ['l', 'M19.500 19c0 1.700-1.500 2.500-3.500 2.500h-2.500', 'tick'],
  ]),
  a(
    'network-nodes',
    'Connected people',
    'people social',
    'connect network community links',
    'float',
    [
      ['l', 'M12 12 5.500 6M12 12l6.500-6M12 12l-6 6.500M12 12l6 6.500', 'tick'],
      ['b', c(12, 12, 3)],
      ['b', c(4.7, 5.3, 2), 'pop0'],
      ['b', c(19.3, 5.3, 2), 'pop1'],
      ['b', c(5.2, 19, 2), 'pop2'],
      ['b', c(18.8, 19, 2), 'pop0'],
    ],
  ),
  a('people-circle', 'Community', 'people social', 'group team users', 'pulse', [
    ['b', c(12, 8, 3.2)],
    ['b', 'M6 20a6 6 0 0 1 12 0z'],
    ['l', 'M5.700 5.500a2.500 2.500 0 0 0-.7 4.700', 'pop0'],
    ['l', 'M18.300 5.500a2.500 2.500 0 0 1 .7 4.700', 'pop1'],
    ['l', 'M2 17.500a5 5 0 0 1 3-4', 'pop0'],
    ['l', 'M22 17.500a5 5 0 0 0-3-4', 'pop1'],
  ]),
  a('people-wave', 'Hello', 'people social', 'person greet user', 'bounce', [
    ['b', c(10, 7, 3.5)],
    ['b', 'M3 20.500a7 7 0 0 1 14 0z'],
    ['l', 'M17.500 9.500l1.800-3', 'ring'],
    ['l', 'M20 11l2.200-1.500', 'wave0'],
  ]),
  a('contact-card', 'Contact card', 'people', 'address book person id', 'float', [
    ['b', box(3.5, 3, 16, 18, 2.5)],
    ['d', c(11.5, 9, 2.3)],
    ['d', 'M7.500 16.500a4 4 0 0 1 8 0'],
    ['l', 'M21.500 7v2.500', 'blink0'],
    ['l', 'M21.500 12v2.500', 'blink1'],
  ]),
  a('handshake-deal', 'Deal', 'people business', 'handshake partner crm agreement', 'pulse', [
    [
      'b',
      'M2.500 7.500 7 6l5 1.500L17 6l4.500 1.500v8L18 17l-5 3.500a1.700 1.700 0 0 1-2 0L6 17l-3.500-1.500z',
    ],
    ['d', 'M12 7.500 8.800 11a1.400 1.400 0 0 0 2 2l2-1.500 4.700 4', 'tick'],
  ]),
  a('briefcase-shine', 'Briefcase', 'work business', 'job office portfolio', 'bounce', [
    ['b', CASE],
    ['l', 'M8.500 7.500V5.500A1.500 1.500 0 0 1 10 4h4a1.500 1.500 0 0 1 1.500 1.500v2'],
    ['d', 'M2.500 12.500 10 14.500M14 14.500l7.500-2'],
    ['d', box(10, 12.8, 4, 3.4, 0.8), 'beat'],
  ]),
  a(
    'briefcase-rise',
    'Briefcase with growth',
    'work business',
    'portfolio career profit',
    'float',
    [
      ['b', CASE],
      ['l', 'M8.500 7.500V5.500A1.500 1.500 0 0 1 10 4h4a1.500 1.500 0 0 1 1.500 1.500v2'],
      ['d', 'M6.500 16.500l3.500-3 2.500 2 5-4.500', 'tick'],
      ['d', 'M14.500 11h3v3', 'pop1'],
    ],
  ),
  a('workspace-desk', 'Workspace', 'work', 'desk computer productivity', 'float', [
    ['b', box(4, 3, 16, 11, 2)],
    ['d', 'M7.500 10.500V8.500', 'grow0'],
    ['d', 'M12 10.500v-4', 'grow1'],
    ['d', 'M16.500 10.500V7.500', 'grow2'],
    ['l', 'M12 14v3.500M2.500 17.500h19M5 17.500V21M19 17.500V21'],
  ]),
  a('office-tower', 'Office tower', 'work business', 'building company corporate', 'float', [
    ['b', 'M4.500 21V5l8-2.500V21z'],
    ['b', 'M12.500 9.500h7V21h-7z'],
    ['d', 'M7.500 8h2', 'blink0'],
    ['d', 'M7.500 12h2', 'blink1'],
    ['d', 'M7.500 16h2', 'blink2'],
    ['d', 'M15.500 13h1.500', 'blink1'],
    ['d', 'M15.500 17h1.500', 'blink0'],
    ['l', 'M2 21h20'],
  ]),
  a(
    'dashboard-live',
    'Live dashboard',
    'work analytics',
    'widgets overview productivity',
    'pulse',
    [
      ['b', box(3, 3, 8, 10, 1.8), 'pop0'],
      ['b', box(13, 3, 8, 6, 1.8), 'pop1'],
      ['b', box(13, 11, 8, 10, 1.8), 'pop2'],
      ['b', box(3, 15, 8, 6, 1.8), 'pop1'],
    ],
  ),
  a('gears-turning', 'Gears', 'work', 'settings automation process', 'rotate', [
    [
      'b',
      'M10.500 4.500h3l.5 2.200 1.700.8 2-1.200 2 2-1.200 2 .8 1.700 2.200.5v3l-2.200.500-.8 1.700 1.200 2-2 2-2-1.200-1.700.8-.500 2.200h-3l-.500-2.200-1.700-.8-2 1.200-2-2 1.200-2-.8-1.700L2.500 15.500v-3l2.200-.500.8-1.700-1.200-2 2-2 2 1.200 1.700-.8z',
      'spin',
    ],
    ['d', c(12, 14, 2.8)],
  ]),
  a('workflow-run', 'Running workflow', 'work', 'automation flow steps', 'pulse', [
    ['b', box(2.5, 3, 7, 6, 1.6), 'pop0'],
    ['b', box(14.5, 9, 7, 6, 1.6), 'pop1'],
    ['b', box(2.5, 15, 7, 6, 1.6), 'pop2'],
    ['l', 'M9.500 6h5a3.500 3.500 0 0 1 3.500 3', 'tick'],
    ['l', 'M18 15a3.500 3.500 0 0 1-3.500 3h-5', 'tick'],
  ]),
  a('idea-glow', 'Bright idea', 'work knowledge', 'lightbulb tip', 'pulse', [
    [
      'b',
      'M12 4.500a5.500 5.500 0 0 1 3.300 9.900c-.8.600-1.300 1.300-1.300 2.100v.5h-4v-.5c0-.8-.500-1.500-1.300-2.100A5.500 5.500 0 0 1 12 4.500z',
    ],
    ['l', 'M10 20h4'],
    ['l', 'M12 1.500v.3', 'wave0'],
    ['l', 'M4 4.500l1 1M20 4.500l-1 1', 'wave1'],
    ['l', 'M1.800 11.500h1.200M22.200 11.500H21', 'wave2'],
  ]),
  a('rocket-launch', 'Rocket', 'work games', 'launch start growth', 'float', [
    [
      'b',
      'M12 2c3.500 2.500 4.800 6 4.500 10l-1.500 4H9l-1.500-4C7.200 8 8.500 4.500 12 2z',
      'bob',
    ],
    ['d', c(12, 9, 1.7), 'bob'],
    ['l', 'M7.500 11.500 4.500 15v3l3.500-1.500M16.500 11.500l3 3.500v3L16 16.500', 'bob'],
    ['l', 'M10.500 18.500v2M13.500 18.500v2M12 19v3', 'flick'],
  ]),
  a('board-flow', 'Project board', 'work tasks', 'kanban columns project', 'float', [
    ['b', box(2.5, 3.5, 19, 17, 2.5)],
    ['d', box(5.3, 7, 3.4, 4, 0.8), 'pop0'],
    ['d', box(10.3, 7, 3.4, 9.5, 0.8), 'pop1'],
    ['d', box(15.3, 7, 3.4, 6, 0.8), 'pop2'],
  ]),
  a('board-progress', 'Project progress', 'work tasks', 'timeline gantt plan', 'float', [
    ['b', box(2.5, 3.5, 19, 17, 2.5)],
    ['d', 'M6 8h7', 'tick'],
    ['d', 'M9 12h8', 'tick'],
    ['d', 'M7 16h6', 'tick'],
  ]),
  a('task-tick', 'Task done', 'tasks', 'check complete todo', 'bounce', [
    ['b', box(3, 3, 18, 18, 4)],
    ['d', 'M7.500 12.500l3 3 6-6.500', 'tick'],
  ]),
  a('task-list-live', 'Task list', 'tasks', 'todo checklist', 'float', [
    ['b', box(4, 3.5, 16, 17.5, 2.5)],
    ['l', 'M9 2h6v3H9z'],
    ['d', 'M7.500 9.800l1 1 1.700-2', 'tick'],
    ['d', 'M13 10h3.500'],
    ['d', 'M7.500 15.800l1 1 1.700-2', 'tick'],
    ['d', 'M13 16h3.500'],
  ]),
  a('stamp-approve', 'Approval stamp', 'tasks business', 'approve sign', 'bounce', [
    [
      'b',
      'M9.500 9.500C9 7.500 8 7 8 5.300a4 4 0 0 1 8 0C16 7 15 7.500 14.500 9.500V12H18a2 2 0 0 1 2 2v2.500H4V14a2 2 0 0 1 2-2h3.500z',
      'bob',
    ],
    ['l', 'M4.500 20.500h15', 'blink0'],
  ]),
  a('target-hit', 'Target', 'tasks business', 'goal aim campaign', 'pulse', [
    ['b', c(11, 13, 8.5)],
    ['d', c(11, 13, 4.8)],
    ['d', c(11, 13, 1.3), 'beat'],
    ['l', 'M11 13l7-7M18 6V3l3-.500L20.500 6H18z', 'lift'],
  ]),
  a('calendar-flip', 'Calendar page', 'time', 'date schedule month', 'float', [
    ['b', box(3, 4.5, 18, 16.5, 2.5)],
    ['l', 'M8 2.500v4M16 2.500v4'],
    ['d', 'M3 9.500h18'],
    ['d', box(7, 12.5, 4, 4, 0.8), 'page'],
    ['d', 'M14 13h3M14 16.500h3', 'blink1'],
  ]),
  a('calendar-date', 'Date highlight', 'time', 'meeting event day', 'pulse', [
    ['b', box(3, 4.5, 18, 16.5, 2.5)],
    ['l', 'M8 2.500v4M16 2.500v4'],
    ['d', 'M3 9.500h18'],
    ['d', c(8, 13, 0.8), 'blink0'],
    ['d', c(12, 13, 0.8), 'blink1'],
    ['d', c(16, 13, 0.8), 'blink2'],
    ['d', c(8, 17, 0.8), 'blink1'],
    ['d', c(12, 17, 0.8), 'beat'],
  ]),
  a('calendar-love', 'My calendar', 'time social', 'personal date heart', 'pulse', [
    ['b', box(3, 4.5, 18, 16.5, 2.5)],
    ['l', 'M8 2.500v4M16 2.500v4'],
    ['d', 'M3 9.500h18'],
    [
      'd',
      'M12 18.500c-2.500-1.800-3.700-3-3.700-4.400a1.900 1.900 0 0 1 3.700-.7 1.900 1.900 0 0 1 3.700.7c0 1.400-1.200 2.600-3.700 4.400z',
      'beat',
    ],
  ]),
  a(
    'sprout-grow',
    'Growing sprout',
    'time social',
    'journey habit goal growth plant garden',
    'bounce',
    [
      ['b', 'M12 13c0-4 2.500-7 8-7.500C20 10.500 17 13 12 13z', 'beat'],
      ['l', 'M12 10.500C11.700 7 9 4.800 4.500 4.500 4.800 8.700 7.500 10.800 12 10.500z', 'beat'],
      ['d', 'M12 21v-10.500'],
      ['d', 'M6 21c1.500-1.700 3.500-2.500 6-2.500s4.500.8 6 2.500'],
    ],
  ),
  a('clock-run', 'Running clock', 'time', 'time hours', 'rotate', [
    ['b', c(12, 12, 9)],
    ['d', 'M12 12V6.500', 'spin'],
    ['d', 'M12 12l3.500 2'],
  ]),
  a('hourglass-flow', 'Hourglass', 'time', 'wait timer', 'ring', [
    [
      'b',
      'M6 3h12v2.500c0 3-3 4.500-4.500 6.500 1.500 2 4.500 3.500 4.500 6.500V21H6v-2.500c0-3 3-4.500 4.500-6.500C9 10 6 8.500 6 5.500z',
    ],
    ['d', 'M9.500 7h5', 'blink0'],
    ['d', 'M9 18.500h6', 'grow1'],
  ]),
  a('radar-sweep', 'Radar', 'time analytics people', 'status presence team online', 'rotate', [
    ['b', c(12, 12, 9.3)],
    ['d', c(12, 12, 5)],
    ['d', 'M12 12l6.500-6', 'spin'],
    ['d', c(8, 9, 0.8), 'blink0'],
    ['d', c(15.5, 15.5, 0.8), 'blink1'],
  ]),
  a('book-open-live', 'Open book', 'knowledge', 'read learn knowledge', 'float', [
    ['b', 'M12 6.500C10 4.800 6.500 4.300 2.500 4.500V18c4-.2 7.500.3 9.500 2z'],
    ['b', 'M12 6.500c2-1.700 5.500-2.200 9.500-2V18c-4-.2-7.500.3-9.500 2z'],
    ['d', 'M12 6.500C13.500 5.500 16 5 18 5V17.500', 'page'],
  ]),
  a('book-spark', 'Knowledge', 'knowledge', 'book ideas particles wisdom', 'float', [
    ['b', 'M12 10.500c-2-1.500-5.500-2-9.500-1.800V19.500c4-.2 7.500.3 9.500 2z'],
    ['b', 'M12 10.500c2-1.500 5.500-2 9.500-1.800V19.500c-4-.2-7.500.3-9.500 2z'],
    ['l', 'M12 1.500v3M10.500 3h3', 'lift'],
    ['l', c(7, 5, 0.5), 'blink0'],
    ['l', c(17, 5, 0.5), 'blink1'],
  ]),
  a('library-shelf', 'Library', 'knowledge files', 'books shelf', 'float', [
    ['b', box(3, 4, 4.5, 16, 1), 'pop0'],
    ['b', box(8.5, 7, 4.5, 13, 1), 'pop1'],
    ['b', 'M14.500 5.500l4-1 3.300 14.500-4 1z', 'pop2'],
    ['d', 'M5.300 8v3'],
    ['l', 'M2 21.500h20'],
  ]),
  a('learn-cap', 'Graduation', 'knowledge', 'learn study degree', 'bounce', [
    ['b', 'M12 4 1.500 9 12 14l10.500-5z', 'bob'],
    ['l', 'M6 11.500V17c3 2.500 9 2.500 12 0v-5.500'],
    ['l', 'M21 10v6', 'ring'],
  ]),
  a('brain-spark', 'Brain', 'knowledge games', 'mind intelligence skills', 'pulse', [
    [
      'b',
      'M12 4.500a3 3 0 0 0-5.500 1A3.500 3.500 0 0 0 4 10.500a3.700 3.700 0 0 0 .8 5.500A3.500 3.500 0 0 0 9 20a3 3 0 0 0 3-1.500z',
      'beat',
    ],
    [
      'b',
      'M12 4.500a3 3 0 0 1 5.500 1 3.500 3.500 0 0 1 2.500 5 3.700 3.700 0 0 1-.8 5.500A3.500 3.500 0 0 1 15 20a3 3 0 0 1-3-1.500z',
      'beat',
    ],
    ['d', 'M8 9.500c1.500 0 2 1 2 2', 'blink0'],
    ['d', 'M16 9.500c-1.500 0-2 1-2 2', 'blink1'],
    ['d', 'M8 15.500h1.500M16 15.500h-1.500', 'blink2'],
  ]),
  a('atom-orbit', 'Atom', 'knowledge', 'science research', 'rotate', [
    [
      'l',
      'M12 7.500c5.500 0 10 2 10 4.500s-4.500 4.500-10 4.500S2 14.500 2 12s4.500-4.500 10-4.500z',
      'spin',
    ],
    [
      'l',
      'M12 2c2.500 0 4.500 4.500 4.500 10S14.500 22 12 22s-4.500-4.500-4.500-10S9.500 2 12 2z',
      'spin',
    ],
    ['b', c(12, 12, 1.9), 'beat'],
  ]),
  a('chart-grow', 'Growing chart', 'analytics business', 'report analytics bars sales', 'float', [
    ['l', 'M3 3v18h18'],
    ['b', box(6, 12, 3.6, 6.5, 0.9), 'grow0'],
    ['b', box(11.2, 8.5, 3.6, 10, 0.9), 'grow1'],
    ['b', box(16.4, 4.5, 3.6, 14, 0.9), 'grow2'],
  ]),
  a('chart-trend', 'Trend line', 'analytics business', 'growth increase profit', 'float', [
    ['b', box(2.5, 3, 19, 18, 2.5)],
    ['d', 'M6 15.500l4-4.500 3 3 5-6', 'tick'],
    ['d', 'M14.500 8H18v3.500', 'pop1'],
  ]),
  a('chart-pie-slice', 'Pie chart', 'analytics', 'share report', 'rotate', [
    ['b', 'M10.500 4.500a8.500 8.500 0 1 0 9 9h-9z'],
    ['b', 'M14 2.500a7.500 7.500 0 0 1 7.500 7.500H14z', 'lift'],
  ]),
  a('gauge-live', 'Gauge', 'analytics', 'performance speed', 'ring', [
    ['b', 'M3.500 18.500a9.500 9.500 0 1 1 17 0z'],
    ['d', 'M12 14.500l4-5', 'ring'],
    ['d', c(12, 14.5, 1.3)],
    ['d', 'M6.500 13h.1M9 8.800h.1', 'blink1'],
  ]),
  a('city-growth', 'Business growth', 'business analytics', 'building company increase', 'float', [
    ['b', box(3, 12, 5, 9, 0.8), 'grow0'],
    ['b', box(9.5, 8, 5, 13, 0.8), 'grow1'],
    ['b', box(16, 4, 5, 17, 0.8), 'grow2'],
    ['l', 'M2.500 8 9 3l3 2 3-2.500', 'tick'],
    ['d', 'M18.500 8v.1M18.500 12v.1M12 12v.1M12 16v.1', 'blink0'],
  ]),
  a('coins-stack', 'Coins', 'business', 'money finance payment', 'bounce', [
    ['b', 'M3 14.500h12v5a1.500 1.500 0 0 1-1.500 1.500h-9A1.500 1.500 0 0 1 3 19.500z'],
    ['d', 'M3 17.800h12'],
    ['b', c(16, 7.5, 5), 'bob'],
    ['d', 'M16 5v5', 'bob'],
    ['l', 'M5 11h5', 'blink0'],
  ]),
  a('wallet-pay', 'Wallet', 'business', 'finance money billing', 'bounce', [
    ['l', 'M6 7l9-4 2 4', 'lift'],
    ['b', box(2.5, 7, 19, 13.5, 2.5)],
    ['d', box(15, 11.5, 6.5, 4.5, 1.5)],
    ['d', c(17.8, 13.75, 0.5), 'beat'],
  ]),
  a('shop-front', 'Shop front', 'business', 'store business sales', 'float', [
    [
      'b',
      'M4 3.500h16l1.500 5a2.700 2.700 0 0 1-4.800 1.200 3 3 0 0 1-4.700 0 3 3 0 0 1-4.700 0A2.700 2.700 0 0 1 2.500 8.500z',
    ],
    ['l', 'M4 12v7.500A1.500 1.500 0 0 0 5.500 21h13a1.500 1.500 0 0 0 1.500-1.500V12'],
    ['b', box(9.5, 14, 5, 7, 0.8), 'page'],
  ]),
  a('inbox-drop', 'Inbox', 'business communication', 'business inbox enquiries', 'bounce', [
    [
      'b',
      'M2.500 13H8l1.500 3h5l1.500-3h5.500v5.500A2.500 2.500 0 0 1 19 21H5a2.500 2.500 0 0 1-2.500-2.500z',
    ],
    ['l', 'M12 2.500V9M9 6.500l3 3 3-3', 'bob'],
  ]),
  a('shield-check-live', 'Protected', 'security', 'admin safe compliance', 'pulse', [
    ['b', SHIELD],
    ['d', 'M8.500 12l2.500 2.500 4.500-5', 'tick'],
  ]),
  a('lock-close', 'Lock', 'security', 'private secure', 'bounce', [
    ['l', 'M7.500 10.500V7a4.500 4.500 0 0 1 9 0v3.500', 'lift'],
    ['b', box(4, 10.5, 16, 11, 2.5)],
    ['d', 'M12 14.500v3', 'beat'],
  ]),
  a('vault-dial', 'Vault', 'security files', 'safe files storage', 'rotate', [
    ['b', box(2.5, 3, 19, 16.5, 2.5)],
    ['d', c(12, 11.2, 4.2)],
    ['d', 'M12 7v8.400M7.800 11.200h8.400', 'spin'],
    ['l', 'M6 19.500v2M18 19.500v2'],
  ]),
  a('key-turn', 'Key', 'security', 'password access', 'ring', [
    ['b', c(8, 15, 5), 'ring'],
    ['d', c(7, 16, 1.2), 'ring'],
    ['l', 'M11.500 11.500 20.500 2.500M16 7l3 3', 'ring'],
  ]),
  a('folder-sheets', 'Folder', 'files', 'documents files', 'float', [
    ['l', 'M7 6V2.500h10V8', 'lift'],
    ['b', FOLDER],
    ['d', 'M6.500 13h7', 'tick'],
  ]),
  a('cloud-sync-live', 'Cloud', 'files devices', 'sync upload backup', 'float', [
    ['b', 'M7 18.500a4.500 4.500 0 0 1-.6-9A6 6 0 0 1 18 10.500a4 4 0 0 1 0 8z'],
    ['d', 'M12 16v-5M9.800 12.800 12 10.500l2.200 2.300', 'bob'],
  ]),
  a('flame-streak', 'Streak flame', 'games', 'fire streak rewards hot', 'pulse', [
    [
      'b',
      'M12 2c.5 3.500 6.500 6 6.500 12a6.500 6.500 0 0 1-13 0c0-2.500 1-4 2.500-5.500.2 1.800 1 2.700 2 3C9.500 8 10 4.500 12 2z',
      'flick',
    ],
    [
      'd',
      'M12 13c.5 1.500 2.500 2.300 2.500 4.300a2.500 2.500 0 0 1-5 0c0-2 2-2.800 2.500-4.300z',
      'flick',
    ],
  ]),
  a('trophy-win', 'Trophy', 'games', 'achievement award winner rewards', 'bounce', [
    ['b', 'M7 3h10v6.500a5 5 0 0 1-10 0z'],
    ['l', 'M7 5H3.500v1.500A3.500 3.500 0 0 0 7 10M17 5h3.500v1.500A3.500 3.500 0 0 1 17 10'],
    ['l', 'M12 14.500V18M8 21h8M9.500 18h5v3h-5z'],
    ['d', 'M12 5.500v3.500M10.300 7.200h3.500', 'beat'],
  ]),
  a('gift-open', 'Gift', 'games', 'reward voucher benefits present wallet', 'bounce', [
    ['b', 'M4 11h16v8.500a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 19.500z'],
    ['l', 'M12 11v10'],
    ['b', 'M3 7h18v4H3z', 'bob'],
    [
      'l',
      'M12 7C10.500 3 6.500 2.500 6.500 5c0 1.500 2 2 5.500 2zM12 7c1.500-4 5.500-4.500 5.500-2 0 1.500-2 2-5.500 2z',
      'bob',
    ],
  ]),
  a('medal-shine', 'Medal', 'games', 'badge achievement award', 'ring', [
    ['l', 'M8 2l3 7M16 2l-3 7'],
    ['b', c(12, 15, 6.5)],
    [
      'd',
      'M12 11.800l1 2.100 2.300.3-1.700 1.600.4 2.300-2-1.100-2 1.100.4-2.300-1.700-1.600 2.300-.3z',
      'beat',
    ],
  ]),
  a('gamepad-play', 'Game pad', 'games', 'play controller', 'ring', [
    [
      'b',
      'M7 6.500h10c3 0 5 4 5 8.500 0 2-1 3.500-2.500 3.500-1.800 0-2.500-2.500-4-2.500h-7c-1.500 0-2.200 2.500-4 2.500C3 18.500 2 17 2 15c0-4.500 2-8.500 5-8.500z',
    ],
    ['d', 'M8 9v4M6 11h4'],
    ['d', c(15.5, 12, 0.8), 'pop0'],
    ['d', c(18, 10, 0.8), 'pop1'],
  ]),
  a('star-sparkle', 'Star', 'games social', 'favourite rating', 'pulse', [
    ['b', STAR, 'beat'],
    ['l', 'M20.500 2.500v2.600M19.200 3.800h2.600', 'blink0'],
    ['l', 'M3 18.500v2M2 19.500h2', 'blink1'],
  ]),
  a('gift-pop', 'Gift', 'games social', 'reward celebration present', 'bounce', [
    ['b', box(4, 11.5, 16, 9.5, 1.5)],
    ['b', box(2.5, 7.5, 19, 4.5, 1.2), 'lift'],
    ['d', 'M12 11.500V21'],
    [
      'l',
      'M12 7.500C9 7.500 7 6.500 7 4.800A2 2 0 0 1 9 3c2 0 3 2.500 3 4.500 0-2 1-4.500 3-4.500a2 2 0 0 1 2 1.800c0 1.700-2 2.700-5 2.700z',
      'lift',
    ],
  ]),
  a('heart-beat', 'Heartbeat', 'social', 'love like health', 'pulse', [
    ['b', HEART, 'beat'],
    ['d', 'M5 11.500h3.500l1.500-3 3 6 1.500-3H19', 'tick'],
  ]),
  a('feed-scroll', 'Social feed', 'social', 'posts news timeline', 'float', [
    ['b', box(3.5, 2.5, 17, 19, 2.5)],
    ['d', c(7.5, 6.8, 1.3)],
    ['d', 'M11 6.800h6'],
    ['d', box(6.5, 10.5, 11, 5.5, 1), 'page'],
    ['d', 'M7 19h.1M10.500 19h.1', 'beat'],
  ]),
  a('party-burst', 'Celebration', 'social', 'party birthday confetti', 'ring', [
    ['b', 'M8 9l7 7-12 5z', 'ring'],
    ['l', 'M13 7c1-1 1-2.500 0-4', 'wave0'],
    ['l', 'M17 11c1-1 2.500-1 4 0', 'wave1'],
    ['l', 'M16 7.500 20 3.500', 'wave0'],
    ['l', c(9, 4, 0.5), 'blink0'],
    ['l', c(20.5, 15.5, 0.5), 'blink1'],
  ]),
  a('cake-candle', 'Birthday cake', 'social', 'celebration birthday', 'float', [
    ['b', 'M3.500 13a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v7.500h-17z'],
    [
      'd',
      'M3.500 15.500c1.400 1.500 2.800 1.500 4.200 0s2.900-1.500 4.300 0 2.900 1.500 4.300 0 2.800-1.500 4.200 0',
    ],
    ['l', 'M12 11V7.500'],
    [
      'b',
      'M12 2c1.300 1.500 1.800 2.200 1.800 3.200a1.800 1.800 0 0 1-3.600 0C10.200 4.200 10.700 3.500 12 2z',
      'flick',
    ],
  ]),
  a('palette-mix', 'Palette', 'social', 'colours theme design appearance', 'rotate', [
    [
      'b',
      'M12 2.500a9.500 9.500 0 1 0 0 19c1.500 0 2.200-1 1.800-2.200-.6-1.700.5-3 2.200-3h2.500a3 3 0 0 0 3-3C21.500 7 17.500 2.500 12 2.500z',
    ],
    ['d', c(7, 12, 0.9), 'pop0'],
    ['d', c(9.5, 7.5, 0.9), 'pop1'],
    ['d', c(14.5, 7, 0.9), 'pop2'],
  ]),
  a('music-dance', 'Music', 'social', 'song audio note', 'ring', [
    ['l', 'M9 17.500V5l11-2.500V15'],
    ['b', c(6.2, 17.8, 2.8), 'bob'],
    ['b', c(17.2, 15.3, 2.8), 'lift'],
  ]),
  a('planet-orbit', 'Planet', 'nature', 'galaxy space universe', 'rotate', [
    ['b', c(12, 12, 6)],
    [
      'l',
      'M6.500 15.500c-3 2-4.500 3.500-4 4.300 1 1.500 7-1.500 12-5.500s8.500-8.500 7.300-10c-.700-.8-2.800 0-5.300 1.300',
      'tick',
    ],
    ['d', c(10, 10, 0.8), 'blink0'],
    ['l', c(4, 4, 0.5), 'blink1'],
  ]),
  a('globe-spin', 'World', 'nature travel social', 'earth internet global', 'rotate', [
    ['b', c(12, 12, 9.5)],
    ['d', 'M2.500 12h19'],
    ['d', 'M12 2.500c5 5 5 14 0 19c-5-5-5-14 0-19z', 'page'],
  ]),
  a('sun-shine', 'Sunshine', 'nature time', 'light day', 'rotate', [
    ['b', c(12, 12, 4.5), 'beat'],
    [
      'l',
      'M12 2v2.500M12 19.500V22M2 12h2.500M19.500 12H22M5 5l1.700 1.700M17.300 17.300 19 19M19 5l-1.700 1.700M6.700 17.300 5 19',
      'spin',
    ],
  ]),
  a('bell-ringing', 'Ringing bell', 'communication', 'notification alert', 'ring', [
    [
      'b',
      'M5.500 9.500a6.500 6.500 0 0 1 13 0c0 5 2 6 2 7.500h-17c0-1.500 2-2.500 2-7.500z',
      'ring',
    ],
    ['l', 'M9.500 20a2.700 2.700 0 0 0 5 0', 'ring'],
    ['l', 'M2 8a9 9 0 0 1 2-4.500', 'wave0'],
    ['l', 'M22 8a9 9 0 0 0-2-4.500', 'wave0'],
  ]),
  a('app-tiles', 'App tiles', 'devices work', 'applications apps launcher', 'pulse', [
    ['b', box(3, 3, 7.5, 7.5, 2), 'pop0'],
    ['b', box(13.5, 3, 7.5, 7.5, 2), 'pop1'],
    ['b', box(3, 13.5, 7.5, 7.5, 2), 'pop2'],
    ['b', c(17.25, 17.25, 3.75), 'beat'],
  ]),
  a('robot-blink', 'Assistant', 'devices', 'bot ai robot', 'bounce', [
    ['b', box(4, 7.5, 16, 12.5, 3)],
    ['l', 'M12 7.500V4'],
    ['b', c(12, 3, 1.3), 'beat'],
    ['d', 'M9 12.500v1.500M15 12.500v1.500', 'blink0'],
    ['d', 'M9.500 17h5'],
    ['l', 'M1.800 12.500v3M22.200 12.500v3'],
  ]),
  a('plug-connect', 'Connection', 'devices', 'integration plug', 'pulse', [
    ['b', 'M6 8h12v3.500a6 6 0 0 1-12 0z'],
    ['l', 'M9 8V3M15 8V3', 'lift'],
    ['l', 'M12 17.500V22', 'tick'],
  ]),
  a('home-warm', 'Home', 'symbols social', 'house myspace', 'pulse', [
    ['b', 'M3.500 10.500 12 3l8.500 7.500V19a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z'],
    [
      'd',
      'M12 17c-2.300-1.600-3.400-2.800-3.400-4.100a1.800 1.800 0 0 1 3.400-.7 1.800 1.800 0 0 1 3.400.7c0 1.300-1.100 2.500-3.400 4.100z',
      'beat',
    ],
  ]),
  a('compass-find', 'Compass', 'travel knowledge', 'explore discover find', 'rotate', [
    ['b', c(12, 12, 9.5)],
    ['d', 'M15.800 8.200l-2.300 5.300-5.300 2.300 2.300-5.300z', 'ring'],
  ]),
  a('search-scan', 'Search', 'symbols', 'find look', 'ring', [
    ['b', c(10.5, 10.5, 7.5)],
    ['l', 'M16 16l5.500 5.500'],
    ['d', 'M7 10.500a3.500 3.500 0 0 1 3.500-3.500', 'tick'],
  ]),
];
