import type {
  AvatarAnimation,
  AvatarExpression,
  AvatarHeadwear,
  AvatarPose,
  AvatarFestival,
} from './avatar.js';

/**
 * Avatar reaction library (docs/avatar-studio.md → Reaction library).
 *
 * Every reaction is a recipe (expression + pose + effect + caption) drawn on the device with
 * the person's own avatar, so ~130 personalised stickers cost nothing to store or deliver.
 * About a third move (`motion`); the rest are still, as the brief asks for a balance.
 * Ids never change: sent messages refer to them. Only add, never rename or remove.
 */

/** Decoration drawn around the avatar. */
export type AvatarStickerEffect =
  | 'none'
  | 'sparkles'
  | 'hearts'
  | 'confetti'
  | 'zzz'
  | 'question'
  | 'tears'
  | 'steam'
  | 'music'
  | 'fire'
  | 'exclaim'
  | 'sweat'
  | 'idea'
  | 'check'
  | 'cross'
  | 'clock'
  | 'dizzy'
  | 'snow'
  | 'fireworks'
  | 'balloons'
  | 'sun'
  | 'moon'
  | 'flowers'
  | 'anger'
  | 'rain'
  | 'boom'
  | 'stars';

export interface AvatarStickerInfo {
  id: string;
  caption: string;
  emoji: string;
  expression: AvatarExpression;
  pose: AvatarPose;
  effect: AvatarStickerEffect;
  /** One of AVATAR_REACTION_CATEGORIES. */
  category: AvatarReactionCategoryId;
  /** Packs it appears in (AVATAR_STICKER_PACKS). */
  packs: readonly AvatarStickerPackId[];
  /** Extra words people search with. */
  keywords: readonly string[];
  /** How it moves when animations are on; null = a still sticker. */
  motion: Exclude<AvatarAnimation, 'none'> | null;
  /** Hat worn just for this sticker (birthday, Christmas...). Your saved avatar is unchanged. */
  hat?: AvatarHeadwear;
  /** Festival decorations just for this sticker. */
  festival?: Exclude<AvatarFestival, 'none'>;
  /** Tilts the whole figure (degrees), e.g. falling over. */
  tilt?: number;
}

export const AVATAR_REACTION_CATEGORIES = [
  { id: 'emotions', name: 'Emotions', icon: '😊' },
  { id: 'chat', name: 'Conversation', icon: '💬' },
  { id: 'hands', name: 'Hand gestures', icon: '👍' },
  { id: 'love', name: 'Love & friendship', icon: '❤️' },
  { id: 'work', name: 'Work', icon: '💼' },
  { id: 'fun', name: 'Fun', icon: '🎉' },
  { id: 'daily', name: 'Daily greetings', icon: '🌅' },
] as const;
export type AvatarReactionCategoryId = (typeof AVATAR_REACTION_CATEGORIES)[number]['id'];

export const AVATAR_STICKER_PACKS = [
  { id: 'everyday', name: 'Everyday Reactions', icon: '🙂' },
  { id: 'funny', name: 'Funny Moments', icon: '🤣' },
  { id: 'office', name: 'Office Life', icon: '💻' },
  { id: 'friendship', name: 'Friendship', icon: '🤝' },
  { id: 'love', name: 'Love & Care', icon: '💞' },
  { id: 'celebration', name: 'Celebration', icon: '🥳' },
  { id: 'emotional', name: 'Emotional Reactions', icon: '🥹' },
  { id: 'professional', name: 'Professional Communication', icon: '📊' },
  { id: 'festival', name: 'Festival Greetings', icon: '🪔' },
  { id: 'weekend', name: 'Weekend Vibes', icon: '🏖️' },
  { id: 'motivation', name: 'Motivation', icon: '💪' },
  { id: 'gaming', name: 'Gaming Reactions', icon: '🎮' },
] as const;
export type AvatarStickerPackId = (typeof AVATAR_STICKER_PACKS)[number]['id'];
export const AVATAR_STICKER_PACK_IDS = AVATAR_STICKER_PACKS.map((p) => p.id) as [
  AvatarStickerPackId,
  ...AvatarStickerPackId[],
];

type Extra = Pick<AvatarStickerInfo, 'hat' | 'festival' | 'tilt'>;
const r = (
  category: AvatarReactionCategoryId,
  id: string,
  emoji: string,
  caption: string,
  expression: AvatarExpression,
  pose: AvatarPose,
  effect: AvatarStickerEffect,
  packs: string,
  keywords: string,
  motion: AvatarStickerInfo['motion'] = null,
  extra: Extra = {},
): AvatarStickerInfo => ({
  id,
  caption,
  emoji,
  expression,
  pose,
  effect,
  category,
  packs: packs.split(' ') as AvatarStickerPackId[],
  keywords: keywords ? keywords.split(' ') : [],
  motion,
  ...extra,
});

/** Every avatar reaction (web and phone draw the same). The first 16 shipped in stage 1. */
// prettier-ignore
export const AVATAR_STICKERS: readonly AvatarStickerInfo[] = [
  // Stage 1 stickers (ids kept; categories and packs added).
  r('hands', 'hi', '👋', 'Hi!', 'happy', 'wave', 'none', 'everyday friendship', 'hello hey wave waving', 'wave'),
  r('chat', 'thanks', '🙏', 'Thank you', 'happy', 'heart', 'hearts', 'everyday professional', 'thank you thanks grateful', 'bounce'),
  r('chat', 'yes', '👍', 'Yes!', 'confident', 'thumbs', 'sparkles', 'everyday professional', 'yes ok agree thumbs up', 'nod'),
  r('chat', 'lol', '😂', 'LOL', 'laughing', 'portrait', 'tears', 'everyday funny', 'laugh laughing haha funny tears joy', 'sway'),
  r('chat', 'wow', '😮', 'WOW!', 'surprised', 'portrait', 'sparkles', 'everyday emotional', 'wow amazing surprised'),
  r('work', 'hmm', '🤔', 'Hmm…', 'thinking', 'think', 'question', 'office professional', 'thinking think wonder'),
  r('fun', 'party', '🎉', 'Let’s party!', 'excited', 'celebrate', 'confetti', 'celebration weekend', 'party celebrate fun', 'jump'),
  r('love', 'love', '❤️', 'Love it', 'happy', 'heart', 'hearts', 'love friendship', 'love heart like', 'bounce'),
  r('hands', 'peace', '✌️', 'Peace', 'wink', 'peace', 'music', 'everyday weekend', 'peace sign chill'),
  r('daily', 'congrats', '🥳', 'Congrats!', 'laughing', 'celebrate', 'confetti', 'celebration professional', 'congratulations congrats well done', 'jump'),
  r('chat', 'idk', '🤷', 'I don’t know', 'curious', 'shrug', 'question', 'everyday', 'dont know idk no idea shrug'),
  r('emotions', 'aww', '🥺', 'Aww', 'sad', 'portrait', 'tears', 'emotional love', 'aww cute touched'),
  r('emotions', 'grr', '😤', 'Grr', 'angry', 'portrait', 'steam', 'emotional', 'angry mad annoyed grr', 'shake'),
  r('daily', 'night', '🌙', 'Good night', 'relaxed', 'portrait', 'zzz', 'everyday', 'good night sleep gn', 'idle'),
  r('work', 'onit', '💪', 'On it!', 'confident', 'thumbs', 'none', 'office professional motivation', 'on it doing working'),
  r('chat', 'welcome', '🤗', 'Welcome!', 'excited', 'wave', 'sparkles', 'everyday professional', 'welcome hello new', 'wave'),

  // Basic emotions
  r('emotions', 'happy', '😊', 'Happy', 'happy', 'portrait', 'sparkles', 'everyday emotional', 'happy glad joy'),
  r('emotions', 'sad', '😔', 'Sad', 'sad', 'portrait', 'rain', 'emotional', 'sad down unhappy'),
  r('emotions', 'angry', '😠', 'Angry', 'angry', 'portrait', 'anger', 'emotional', 'angry mad furious', 'shake'),
  r('emotions', 'laughing', '😆', 'Haha', 'laughing', 'portrait', 'none', 'everyday funny emotional', 'laughing laugh haha funny', 'bounce'),
  r('emotions', 'crying', '😭', 'Crying', 'crying', 'portrait', 'tears', 'emotional', 'crying cry sob tears sad', 'shake'),
  r('emotions', 'smiling', '🙂', 'Smiling', 'relaxed', 'portrait', 'none', 'everyday', 'smile smiling content'),
  r('emotions', 'excited', '🤩', 'So excited!', 'excited', 'celebrate', 'stars', 'emotional celebration', 'excited thrilled yay', 'jump'),
  r('emotions', 'surprised', '😯', 'Surprised', 'surprised', 'portrait', 'exclaim', 'emotional', 'surprised surprise'),
  r('emotions', 'shocked', '😱', 'Shocked', 'shocked', 'portrait', 'exclaim', 'emotional funny', 'shocked shock omg scared', 'shake'),
  r('emotions', 'confused', '😕', 'Confused', 'confused', 'shrug', 'question', 'emotional', 'confused puzzled what'),
  r('emotions', 'embarrassed', '😳', 'Embarrassed', 'embarrassed', 'portrait', 'sweat', 'emotional funny', 'embarrassed blush shy awkward'),
  r('emotions', 'nervous', '😬', 'Nervous', 'nervous', 'portrait', 'sweat', 'emotional', 'nervous anxious worried'),
  r('emotions', 'sleepy', '😪', 'Sleepy', 'sleepy', 'portrait', 'zzz', 'emotional', 'sleepy tired yawn'),
  r('emotions', 'bored', '😑', 'Bored', 'bored', 'portrait', 'none', 'emotional', 'bored meh boring'),
  r('emotions', 'frustrated', '😫', 'Ugh!', 'frustrated', 'portrait', 'anger', 'emotional office', 'frustrated ugh annoyed', 'shake'),
  r('emotions', 'disappointed', '😞', 'Disappointed', 'sad', 'portrait', 'rain', 'emotional', 'disappointed let down'),

  // Conversational reactions
  r('chat', 'omg', '😱', 'OMG', 'shocked', 'portrait', 'boom', 'everyday funny', 'omg oh my god shocked', 'shake'),
  r('chat', 'seriously', '🤨', 'Seriously?', 'confused', 'portrait', 'question', 'everyday funny', 'seriously really doubt'),
  r('chat', 'no-way', '😲', 'No way!', 'shocked', 'stop', 'exclaim', 'everyday funny', 'no way unbelievable'),
  r('chat', 'really', '🧐', 'Really?', 'curious', 'think', 'question', 'everyday', 'really sure doubt'),
  r('chat', 'awesome', '🤘', 'Awesome!', 'excited', 'thumbs', 'stars', 'everyday motivation', 'awesome great cool', 'bounce'),
  r('chat', 'perfect', '👌', 'Perfect!', 'confident', 'thumbs', 'sparkles', 'everyday professional', 'perfect great exactly'),
  r('chat', 'got-it', '✅', 'Got it!', 'confident', 'thumbs', 'check', 'professional office', 'got it understood noted ok'),
  r('chat', 'okay', '🆗', 'Okay!', 'happy', 'thumbs', 'none', 'everyday professional', 'okay ok fine sure'),
  r('chat', 'sorry', '🙏', 'Sorry!', 'sad', 'namaste', 'none', 'everyday emotional', 'sorry apologise apology'),
  r('chat', 'my-bad', '🤦', 'My bad!', 'embarrassed', 'facepalm', 'sweat', 'everyday funny', 'my bad oops mistake'),
  r('chat', 'agree', '🤝', 'I agree', 'happy', 'handshake', 'check', 'professional office', 'agree agreed deal yes'),
  r('chat', 'disagree', '🙅', 'I disagree', 'frustrated', 'stop', 'cross', 'professional', 'disagree no nope'),
  r('chat', 'absolutely', '💯', 'Absolutely!', 'excited', 'point', 'stars', 'everyday professional', 'absolutely definitely yes 100', 'nod'),
  r('chat', 'not-interested', '🙄', 'Not interested', 'eye-roll', 'stop', 'none', 'everyday funny', 'not interested no thanks pass'),
  r('chat', 'lets-go', '🚀', 'Let’s go!', 'excited', 'point', 'fire', 'motivation gaming', 'lets go start go', 'jump'),

  // Hand gestures
  r('hands', 'thumbs-up', '👍', 'Thumbs up', 'happy', 'thumbs', 'none', 'everyday professional', 'thumbs up like good yes'),
  r('hands', 'thumbs-down', '👎', 'Thumbs down', 'frustrated', 'thumbs-down', 'none', 'everyday', 'thumbs down dislike bad no'),
  r('hands', 'victory', '✌️', 'Victory!', 'excited', 'peace', 'confetti', 'celebration gaming', 'victory win won', 'jump'),
  r('hands', 'namaste', '🙏', 'Namaste', 'relaxed', 'namaste', 'none', 'everyday professional festival', 'namaste greet thanks pray'),
  r('hands', 'high-five', '🙌', 'High five!', 'excited', 'high-five', 'stars', 'friendship celebration', 'high five teamwork', 'bounce'),
  r('hands', 'handshake', '🤝', 'Deal!', 'confident', 'handshake', 'none', 'professional office', 'handshake deal agree partnership'),
  r('hands', 'clapping', '👏', 'Clap clap', 'happy', 'clap', 'stars', 'celebration professional', 'clapping clap applause bravo', 'pulse'),
  r('hands', 'facepalm', '🤦', 'Facepalm', 'frustrated', 'facepalm', 'none', 'funny office', 'facepalm ugh mistake oops'),
  r('hands', 'pointing', '👉', 'Look!', 'curious', 'point', 'none', 'everyday', 'pointing point look there'),
  r('hands', 'finger-heart', '🫰', 'Finger heart', 'wink', 'finger-heart', 'hearts', 'love friendship', 'finger heart love cute'),
  r('hands', 'heart-hands', '🫶', 'Heart hands', 'happy', 'heart', 'hearts', 'love friendship', 'heart hands love', 'pulse'),
  r('hands', 'stop', '✋', 'Stop!', 'angry', 'stop', 'exclaim', 'everyday', 'stop wait hold on'),

  // Love & friendship
  r('love', 'blow-kiss', '😘', 'Mwah!', 'kiss', 'blow-kiss', 'hearts', 'love', 'kiss blowing kiss mwah love', 'bounce'),
  r('love', 'sending-hearts', '💕', 'Sending hearts', 'happy', 'heart', 'hearts', 'love friendship', 'hearts sending love', 'pulse'),
  r('love', 'hug', '🤗', 'Hugs!', 'happy', 'hug', 'hearts', 'love friendship', 'hug hugging hugs cuddle'),
  r('love', 'heart-eyes', '😍', 'Heart eyes', 'heart-eyes', 'portrait', 'hearts', 'love emotional', 'heart eyes love crush adore', 'pulse'),
  r('love', 'romantic-smile', '🥰', 'Sweet', 'relaxed', 'portrait', 'hearts', 'love', 'romantic smile sweet love'),
  r('love', 'best-friends', '👯', 'Best friends', 'laughing', 'hug', 'stars', 'friendship', 'best friends bff buddy'),
  r('love', 'missing-you', '🥺', 'Missing you', 'sad', 'hug', 'rain', 'love emotional friendship', 'miss missing you'),
  r('love', 'sending-love', '💖', 'Sending love', 'kiss', 'heart', 'hearts', 'love', 'sending love care'),
  r('love', 'thankful', '🙏', 'Thankful', 'relaxed', 'namaste', 'flowers', 'love professional', 'thankful grateful thanks'),
  r('love', 'supportive-hug', '🫂', 'Here for you', 'sad', 'hug', 'hearts', 'love friendship emotional', 'support supportive hug care there for you'),

  // Workplace & professional
  r('work', 'working', '💻', 'Working', 'confident', 'laptop', 'none', 'office professional', 'working laptop work computer'),
  r('work', 'meeting', '📅', 'In a meeting', 'neutral', 'documents', 'clock', 'office professional', 'meeting busy call'),
  r('work', 'busy', '⛔', 'Busy', 'frustrated', 'laptop', 'clock', 'office', 'busy occupied later'),
  r('work', 'on-call', '📞', 'On a call', 'happy', 'phone', 'none', 'office professional', 'on a call phone calling'),
  r('work', 'working-hard', '🔥', 'Working hard', 'nervous', 'laptop', 'sweat', 'office motivation', 'working hard grind busy', 'shake'),
  r('work', 'thinking', '💭', 'Let me think', 'thinking', 'think', 'idea', 'office professional', 'thinking think idea'),
  r('work', 'reviewing', '📄', 'Reviewing', 'curious', 'documents', 'none', 'office professional', 'reviewing review documents reading'),
  r('work', 'deadline', '⏰', 'Deadline!', 'shocked', 'laptop', 'clock', 'office', 'deadline stress urgent due', 'shake'),
  r('work', 'approved', '✅', 'Approved', 'confident', 'thumbs', 'check', 'office professional', 'approved accept yes ok'),
  r('work', 'rejected', '❌', 'Rejected', 'frustrated', 'thumbs-down', 'cross', 'office professional', 'rejected decline no'),
  r('work', 'well-done', '🏆', 'Well done!', 'happy', 'clap', 'stars', 'office professional celebration', 'well done bravo great', 'pulse'),
  r('work', 'lets-discuss', '🗣️', 'Let’s discuss', 'curious', 'point', 'question', 'office professional', 'discuss talk meeting sync'),
  r('work', 'good-job', '👏', 'Good job!', 'excited', 'thumbs', 'sparkles', 'office professional motivation', 'good job nice work', 'nod'),
  r('work', 'keep-going', '💪', 'Keep going!', 'confident', 'celebrate', 'fire', 'motivation office', 'keep going motivation push'),
  r('work', 'coffee-break', '☕', 'Coffee break', 'relaxed', 'coffee', 'none', 'office weekend', 'coffee break tea pause'),

  // Funny & entertainment
  r('fun', 'dancing', '💃', 'Dancing!', 'excited', 'dance', 'music', 'funny weekend celebration', 'dancing dance party groove', 'sway'),
  r('fun', 'rofl', '🤣', 'ROFL', 'laughing', 'portrait', 'tears', 'funny', 'rofl lol laughing out loud', 'sway', { tilt: -16 }),
  r('fun', 'falling', '😵', 'Oops!', 'shocked', 'shrug', 'dizzy', 'funny', 'falling down fall oops', null, { tilt: 24 }),
  r('fun', 'popcorn', '🍿', 'Popcorn time', 'curious', 'popcorn', 'none', 'funny weekend', 'popcorn watching drama movie'),
  r('fun', 'coffee', '☕', 'Coffee time', 'happy', 'coffee', 'none', 'everyday weekend', 'coffee tea drink morning'),
  r('fun', 'sleeping', '😴', 'Zzz', 'sleepy', 'sleep', 'zzz', 'funny weekend', 'sleeping sleep tired nap', 'idle'),
  r('fun', 'partying', '🪩', 'Party time', 'laughing', 'dance', 'balloons', 'celebration weekend', 'partying party night', 'sway', { hat: 'party-hat' }),
  r('fun', 'celebrating', '🎊', 'Woohoo!', 'excited', 'celebrate', 'fireworks', 'celebration', 'celebrating celebrate woohoo', 'jump'),
  r('fun', 'mind-blown', '🤯', 'Mind blown', 'shocked', 'portrait', 'boom', 'funny emotional', 'mind blown wow amazing'),
  r('fun', 'eye-roll', '🙄', 'Whatever', 'eye-roll', 'portrait', 'none', 'funny', 'eye roll whatever rolling eyes'),
  r('fun', 'dramatic', '😩', 'Nooo!', 'crying', 'celebrate', 'rain', 'funny emotional', 'dramatic drama nooo'),
  r('fun', 'silly', '😜', 'Hehe', 'silly', 'peace', 'stars', 'funny friendship', 'silly goofy cheeky tongue'),

  // Gaming
  r('fun', 'game-on', '🎮', 'Game on!', 'excited', 'gamepad', 'fire', 'gaming weekend', 'game on gaming play', 'bounce'),
  r('fun', 'gg', '🕹️', 'GG', 'confident', 'gamepad', 'stars', 'gaming', 'gg good game'),
  r('fun', 'i-won', '🏆', 'I won!', 'laughing', 'trophy', 'confetti', 'gaming celebration motivation', 'won win winner trophy champion', 'jump'),
  r('fun', 'rage-quit', '😤', 'Rage quit', 'frustrated', 'gamepad', 'anger', 'gaming funny', 'rage quit lost angry'),
  r('fun', 'one-more', '🔁', 'One more game?', 'wink', 'gamepad', 'none', 'gaming', 'one more game again rematch'),

  // Weekend & motivation
  r('fun', 'weekend', '🏖️', 'Weekend!', 'happy', 'celebrate', 'sun', 'weekend', 'weekend holiday friday', 'jump'),
  r('fun', 'chilling', '😎', 'Chilling', 'relaxed', 'coffee', 'sun', 'weekend', 'chilling chill relax'),
  r('fun', 'tgif', '🙌', 'TGIF!', 'laughing', 'dance', 'confetti', 'weekend office', 'tgif friday weekend', 'sway'),
  r('work', 'you-got-this', '💥', 'You got this!', 'confident', 'point', 'fire', 'motivation friendship', 'you got this motivation believe'),
  r('work', 'never-give-up', '🔥', 'Never give up', 'confident', 'celebrate', 'fire', 'motivation', 'never give up keep trying strong'),
  r('work', 'proud', '🌟', 'So proud!', 'happy', 'clap', 'stars', 'motivation friendship', 'proud of you great'),

  // Daily greetings
  r('daily', 'good-morning', '🌅', 'Good morning', 'happy', 'coffee', 'sun', 'everyday', 'good morning gm morning'),
  r('daily', 'nice-day', '🌞', 'Have a nice day', 'happy', 'wave', 'sun', 'everyday', 'have a nice day good day', 'wave'),
  r('daily', 'see-you', '👋', 'See you!', 'wink', 'wave', 'none', 'everyday friendship', 'see you bye goodbye later', 'wave'),
  r('daily', 'take-care', '🤍', 'Take care', 'relaxed', 'heart', 'hearts', 'everyday love', 'take care care'),
  r('daily', 'happy-birthday', '🎂', 'Happy birthday!', 'excited', 'cake', 'balloons', 'celebration friendship', 'happy birthday bday cake', 'bounce', { hat: 'party-hat' }),
  r('daily', 'all-the-best', '🍀', 'All the best!', 'confident', 'thumbs', 'stars', 'motivation professional', 'all the best good luck'),
  r('daily', 'get-well', '🌷', 'Get well soon', 'sad', 'heart', 'flowers', 'love emotional', 'get well soon sick health'),
  r('daily', 'merry-christmas', '🎄', 'Merry Christmas', 'happy', 'wave', 'snow', 'festival celebration', 'merry christmas xmas', 'wave', { hat: 'santa-hat', festival: 'christmas' }),
  r('daily', 'happy-new-year', '🎆', 'Happy New Year', 'excited', 'celebrate', 'fireworks', 'festival celebration', 'happy new year', 'jump', { hat: 'party-hat', festival: 'new-year' }),
  r('daily', 'happy-diwali', '🪔', 'Happy Diwali', 'happy', 'namaste', 'sparkles', 'festival', 'happy diwali deepavali lights', null, { festival: 'diwali' }),
  r('daily', 'happy-holi', '🎨', 'Happy Holi', 'laughing', 'celebrate', 'confetti', 'festival', 'happy holi colours', 'jump', { festival: 'holi' }),
  r('daily', 'eid-mubarak', '🌙', 'Eid Mubarak', 'happy', 'namaste', 'moon', 'festival', 'eid mubarak', null, { festival: 'eid' }),
  r('daily', 'happy-navratri', '🪘', 'Happy Navratri', 'excited', 'dance', 'sparkles', 'festival', 'navratri garba dandiya', 'sway', { festival: 'navratri' }),
  r('daily', 'happy-onam', '🌼', 'Happy Onam', 'happy', 'namaste', 'flowers', 'festival', 'onam', null, { festival: 'onam' }),
  r('daily', 'lunar-new-year', '🧧', 'Happy Lunar New Year', 'happy', 'namaste', 'fireworks', 'festival', 'lunar new year chinese spring festival', null, { festival: 'lunar-new-year' }),
  r('daily', 'happy-halloween', '🎃', 'Happy Halloween', 'silly', 'wave', 'none', 'festival funny', 'halloween spooky', 'wave', { festival: 'halloween' }),
];

const BY_ID = new Map(AVATAR_STICKERS.map((s) => [s.id, s]));
export function avatarSticker(id: string): AvatarStickerInfo | null {
  return BY_ID.get(id) ?? null;
}
export const AVATAR_STICKER_IDS = AVATAR_STICKERS.map((s) => s.id) as [string, ...string[]];

/** Shown under Trending until a workspace has enough sends of its own. */
export const AVATAR_TRENDING_DEFAULT = [
  'lol',
  'thumbs-up',
  'thanks',
  'heart-eyes',
  'omg',
  'clapping',
  'good-morning',
  'congrats',
  'working',
  'dancing',
  'hug',
  'got-it',
] as const;

/**
 * Search by caption, keywords, emoji, category and pack names. Every word must match the
 * start of a word; captions that start with the query come first.
 */
export function searchAvatarStickers(
  query: string,
  list: readonly AvatarStickerInfo[] = AVATAR_STICKERS,
): AvatarStickerInfo[] {
  const q = query.toLowerCase().trim();
  const words = q.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!words.length) return q ? list.filter((s) => s.emoji === q) : [...list];
  const scored: [AvatarStickerInfo, number][] = [];
  for (const s of list) {
    const cat = AVATAR_REACTION_CATEGORIES.find((c) => c.id === s.category)?.name ?? '';
    const packs = s.packs
      .map((p) => AVATAR_STICKER_PACKS.find((x) => x.id === p)?.name ?? '')
      .join(' ');
    const hay = `${s.caption} ${s.keywords.join(' ')} ${cat} ${packs} ${s.id}`
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u);
    if (!words.every((w) => hay.some((h) => h.startsWith(w)))) continue;
    const cap = s.caption.toLowerCase();
    scored.push([s, cap.startsWith(q) ? 0 : cap.includes(words[0]!) ? 1 : 2]);
  }
  return scored.sort((a, b) => a[1] - b[1]).map(([s]) => s);
}

// ---------- avatar reactions on messages ----------

/**
 * A message reaction can be an emoji or an avatar reaction: `avatar:<sticker id>`. Each person's
 * own avatar performs it (drawn on their device from the people lookup), with the sticker's emoji
 * as the fallback for anyone whose avatar is hidden or who has none.
 */
export const AVATAR_REACTION_PREFIX = 'avatar:';

/** The first avatar reactions offered under a message (the full picker has the rest). */
export const AVATAR_QUICK_REACTIONS = [
  'thumbs-up',
  'heart-eyes',
  'laughing',
  'wow',
  'clapping',
  'namaste',
] as const;

export function avatarReactionKey(stickerId: string): string {
  return AVATAR_REACTION_PREFIX + stickerId;
}

/** The sticker behind an avatar reaction key, or null for an emoji or an unknown id. */
export function avatarReactionOf(key: string): AvatarStickerInfo | null {
  return key.startsWith(AVATAR_REACTION_PREFIX)
    ? avatarSticker(key.slice(AVATAR_REACTION_PREFIX.length))
    : null;
}

/** Plain text for a reaction (notifications, screen readers): "👍 Thumbs up" or the emoji. */
export function reactionLabel(key: string): string {
  const s = avatarReactionOf(key);
  return s ? `${s.emoji} ${s.caption}` : key;
}
