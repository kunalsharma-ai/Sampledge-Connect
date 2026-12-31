/**
 * Feature help: the short guides behind the gold "i" next to each feature, on web and mobile.
 *
 * One source for both apps, so a person reads the same explanation wherever they are. Each guide
 * answers four questions in plain words: what it is, why it helps, where to find it, and how to
 * use it. Keep entries short (a guide is read in a popover or a bottom sheet) and honest: only
 * describe what is built. Admin-only features say so, so members are not told about controls they
 * cannot see.
 */

export const FEATURE_HELP_CATEGORIES = [
  'basics',
  'messaging',
  'meetings',
  'work',
  'clients',
  'discover',
  'network',
  'personal',
  'admin',
] as const;
export type FeatureHelpCategory = (typeof FEATURE_HELP_CATEGORIES)[number];

export const FEATURE_HELP_CATEGORY_LABELS: Record<FeatureHelpCategory, string> = {
  basics: 'Getting around',
  messaging: 'Messaging',
  meetings: 'Calls and meetings',
  work: 'Work and projects',
  clients: 'Clients',
  discover: 'Find and understand',
  network: 'SampConnect Network',
  personal: 'Make it yours',
  admin: 'For admins',
};

/** Who can use a feature. Guides for admins are still readable by everyone, but say so. */
export type FeatureHelpAudience = 'everyone' | 'admins' | 'platform';

export interface FeatureHelpEntry {
  id: string;
  title: string;
  category: FeatureHelpCategory;
  audience: FeatureHelpAudience;
  /** One line, shown under the title and in the guide list. */
  summary: string;
  /** What it is. */
  what: string;
  /** Why it helps. */
  why: string;
  /** Where to find it, on each app. */
  where: { web: string; mobile: string };
  /** How to use it: two to five short steps. */
  how: string[];
  /** Optional extra hints. */
  tips?: string[];
  /** Other guides worth reading next (ids). */
  related?: string[];
}

export const FEATURE_HELP = [
  // ── Getting around ────────────────────────────────────────────────────────────────────────
  {
    id: 'home',
    title: 'Home',
    category: 'basics',
    audience: 'everyone',
    summary: 'Your day at a glance: what needs you, what is next, and what changed.',
    what: 'A personal start page that gathers unread conversations, mentions, your next meetings, tasks that are due and approvals waiting on you.',
    why: 'You can see what matters in seconds without opening every conversation, so nothing important slips past.',
    where: { web: 'Home, at the top of the left navigation.', mobile: 'The Home tab.' },
    how: [
      'Open Home when you start your day.',
      'Tap any card to jump straight to that conversation, meeting or task.',
      'Use the quick actions to start a conversation, schedule a meeting or add a task.',
    ],
    related: ['notifications', 'tasks', 'meetings'],
  },
  {
    id: 'notifications',
    title: 'Alert',
    category: 'basics',
    audience: 'everyone',
    summary: 'Every notification in one place: mentions, missed calls, meetings, tasks and more.',
    what: 'A feed of everything that was addressed to you: mentions, thread replies, missed calls, reactions, meetings, groups you were added to, tasks and approvals.',
    why: 'You never have to hunt for the message that needed you. Reading one here marks it read on all your devices.',
    where: { web: 'The bell at the top, then See all.', mobile: 'The Alert tab.' },
    how: [
      'Open Alert to see new items by day. Similar ones fold into one row.',
      'Tap an item to open the exact message.',
      'Filter by Unread, Read or Archived, or pick a topic such as Missed calls.',
      'Mark one unread to come back to it, or archive it to keep it out of the way.',
      'Use Mark all read once you have caught up.',
    ],
    tips: [
      'Read notifications are removed after 90 days. Unread and archived ones stay.',
      'Choose how loudly each conversation notifies you from its menu: all, mentions only or muted.',
    ],
    related: ['quiet-hours', 'home'],
  },
  {
    id: 'sync',
    title: 'Offline and sync',
    category: 'basics',
    audience: 'everyone',
    summary: 'Keep working without a connection. Everything catches up on its own.',
    what: 'Every action you take is saved on your device first and sent as soon as you are online, then kept in step on all your devices.',
    why: 'A weak connection never loses a message or a change, and what you do on your phone shows up on your laptop straight away.',
    where: {
      web: 'The connection dot at the top of a conversation opens the Sync Center.',
      mobile: 'The banner at the top of the screen, and More > Offline & storage.',
    },
    how: [
      'Keep working as normal when you go offline. Items show as queued.',
      'When the connection returns, queued items send in order by themselves.',
      'Open the Sync Center to see what is waiting or retry anything that failed.',
    ],
    related: ['messages'],
  },

  // ── Messaging ─────────────────────────────────────────────────────────────────────────────
  {
    id: 'messages',
    title: 'Messages',
    category: 'messaging',
    audience: 'everyone',
    summary: 'Direct messages and group chats with your colleagues.',
    what: 'One-to-one and group conversations with rich text, files, voice notes, reactions, replies, read receipts and typing indicators.',
    why: 'Quick conversations stay in one secure place your organization controls, instead of scattered across personal apps.',
    where: { web: 'Messages in the left navigation.', mobile: 'The Messages tab.' },
    how: [
      'Start a new conversation with the pencil or New button and pick people.',
      'Type in the box at the bottom and press Enter (or the send button).',
      'Hover or long-press a message to react, reply in a thread, forward, pin, save, edit or delete it.',
    ],
    tips: [
      'Type @ to mention someone so they are notified.',
      'You can edit or delete your own messages after sending. Everyone sees the update.',
    ],
    related: ['threads', 'files', 'forwarding', 'scheduled-messages', 'editing'],
  },
  {
    id: 'channels',
    title: 'Community Hub',
    category: 'messaging',
    audience: 'everyone',
    summary: 'Your company’s own community: channels with a page, a feed and a chat.',
    what: 'Every channel has a page with a cover, posts, members and followers, and its chat. The Home Feed brings together posts from the channels you follow: updates, questions, polls, thank-yous, events and announcements, with photos, videos and files. Announcements can ask people to confirm that they read them, and any post can go out later by itself. The company page shows where to follow the company, and people who may publish for it post to its social media accounts from here. Campaigns collect posts and ideas around one goal, the leaderboard thanks people who take part, and each channel has a library for files, links and recordings worth keeping.',
    why: 'Discussions are organized by subject, new joiners can read the history, and everyone sees the same decisions.',
    where: {
      web: 'Community Hub in the left navigation.',
      mobile: 'Connect > Community Hub.',
    },
    how: [
      'Open Discover to find channels, then follow or join them. Follow chooses which posts you hear about.',
      'Write a post on the Home Feed or in a channel. Use @ to name someone and # for a topic, or choose the clock to schedule it.',
      'Create a channel in short steps: its kind, details, look, rules and people.',
      'Open Announcements for official news and confirm the ones that ask for it, Events & Activities to answer or create an event, and Campaigns to share ideas and vote.',
      'Search finds posts, people, files and events in every channel you can open. If you run a channel, Moderation and Channel analytics are in the same menu.',
    ],
    related: ['messages', 'threads', 'polls'],
  },
  {
    id: 'threads',
    title: 'Threads, pins and saved',
    category: 'messaging',
    audience: 'everyone',
    summary:
      'Reply to one message without crowding the conversation, and keep the important ones handy.',
    what: 'Threads hold replies to a single message. Pins keep key messages at the top of a conversation for everyone. Saved keeps a private list just for you.',
    why: 'Busy channels stay readable, important decisions are easy to find again, and you can come back to things later.',
    where: {
      web: 'Message menu > Reply in thread, Pin or Save. Your saved list is under Saved in the navigation.',
      mobile: 'Long-press a message. Saved is under More > Saved.',
    },
    how: [
      'Choose Reply in thread on a message to open its thread.',
      'Pin a message so it shows in the conversation’s pinned list.',
      'Save a message to read it later from Saved.',
    ],
    related: ['messages'],
  },
  {
    id: 'files',
    title: 'Vault',
    category: 'messaging',
    audience: 'everyone',
    summary: 'Your documents, and every file you sent or received, in one safe place.',
    what: 'Your own document store. Upload important files, sort them into folders, and find every file from your chats here by itself, with who sent it, when and where.',
    why: 'You can find that contract from last month without scrolling through chats, and keep a backup of everything.',
    where: { web: 'Vault in the Work menu.', mobile: 'Work > Vault.' },
    how: [
      'Drop files onto Vault, or choose Upload, to keep them here.',
      'Make folders and move files into them. Files from chats stay in their chat; only your filing changes.',
      'Search by name, or filter by type, sender, date and tag. Star the files you use most.',
      'Open Storage to see what uses your space, and download a backup of everything as a ZIP.',
      'Deleted files wait in Trash until you empty it. Nothing is ever removed because storage is full.',
    ],
    related: ['search', 'messages'],
  },
  {
    id: 'forwarding',
    title: 'Forwarding',
    category: 'messaging',
    audience: 'everyone',
    summary: 'Send a message on to another person or channel.',
    what: 'Copies a message, with its attachments, into another conversation and notes where it came from.',
    why: 'Share information with the right people without retyping it or taking screenshots.',
    where: { web: 'Message menu > Forward.', mobile: 'Long-press a message > Forward.' },
    how: [
      'Open the message menu and choose Forward.',
      'Pick one or more conversations and add a note if you like.',
      'Send. The forwarded message shows who originally wrote it.',
    ],
    related: ['messages'],
  },
  {
    id: 'scheduled-messages',
    title: 'Scheduled messages',
    category: 'messaging',
    audience: 'everyone',
    summary: 'Write now, send later at the right time.',
    what: 'Pick a date and time and the server sends your message then, even if your device is off.',
    why: 'Respect colleagues’ hours in other time zones and send reminders exactly when they are needed.',
    where: {
      web: 'The clock button next to Send in the message box.',
      mobile: 'Long-press the send button. Manage them under More > Scheduled messages.',
    },
    how: [
      'Write your message as usual (text only for now).',
      'Choose Schedule send and pick a date and time. This needs a connection.',
      'Edit, send now or cancel it from the scheduled list until it goes out.',
    ],
    related: ['messages', 'working-hours'],
  },
  {
    id: 'polls',
    title: 'Polls',
    category: 'messaging',
    audience: 'everyone',
    summary: 'Ask a quick question and see the answers live.',
    what: 'A message with options people vote on, with live results, optional anonymous voting and a closing time.',
    why: 'Reach a decision in minutes instead of a long back-and-forth.',
    where: {
      web: 'The plus menu in the message box > Poll.',
      mobile: 'The plus button in the message box > Poll.',
    },
    how: [
      'Choose Poll and write your question.',
      'Add the options, and choose whether people can pick more than one.',
      'Post it. Results update for everyone as votes come in.',
    ],
    related: ['channels'],
  },
  {
    id: 'editing',
    title: 'Editing and edit history',
    category: 'messaging',
    audience: 'everyone',
    summary: 'Fix a message, poll, task or request after sending, and see what it said before.',
    what: 'Edit your own messages (or add a caption to a file), polls before the first vote, tasks, approval requests before anyone decides, projects, channel names and descriptions, and status updates. Every message edit keeps the earlier text.',
    why: 'Mistakes get fixed in place instead of with a follow-up message, and nobody loses track of what was said, because earlier versions stay readable.',
    where: {
      web: 'Hover a message and choose the pencil. Select (edited) on a message to see earlier versions. Tasks, approvals, projects and channel details have an Edit button.',
      mobile:
        'Long-press a message and choose Edit or Edit history. Tasks, approvals and channel info have Edit at the top.',
    },
    how: [
      'Open the item and choose Edit.',
      'Change the text and save. Everyone sees the update live, even if you were offline when you saved.',
      'To see what a message said before, select (edited) next to it.',
    ],
    tips: [
      'Your organization can turn editing off, set a time limit, or limit edit history to moderators and admins.',
      'Polls can only be edited until someone votes, and approval requests until someone decides.',
    ],
    related: ['messages', 'polls', 'tasks', 'admin'],
  },
  {
    id: 'greeting-cards',
    title: 'Greeting cards',
    category: 'messaging',
    audience: 'everyone',
    summary: 'Send a beautiful card for a festival or special moment.',
    what: 'Ready-made cards for 106 occasions, from Diwali, Holi, Eid and Onam to Lunar New Year, Hanukkah, Halloween, the seasons, birthdays, promotions and thanking clients, in nine styles. Many open like an envelope or a gift box, with 3D cakes, fireworks and music. You can also design your own.',
    why: 'Show people you care in a few seconds, with words that feel personal and a card that looks lovely on every device.',
    where: {
      web: 'The plus button in the message box > Greeting card.',
      mobile: 'The plus button in the message box > Greeting card.',
    },
    how: [
      'Pick an occasion. Coming up shows the festivals of this month and next, or search by name.',
      'Pick a design, then write who it is for, the headline and the message. Choose how it opens and its music.',
      'Create a card starts from an empty page: drag text, photos, emoji and 3D objects into place. HTML studio takes your own HTML page, or lets you change a ready one.',
      'Send it, or press More ways to send to many people at once, by email, as a link, or as a picture, GIF or video, now or later.',
      'My templates keeps your saved cards, drafts, sent cards and shared links on all your devices.',
    ],
    tips: [
      'Press the star on a card, or press and hold it on the phone, to add it to your favourites.',
      'Add your organization puts its logo and name at the foot of a card, if your admin allows it.',
      'Open a card in a chat to use it yourself or send it to others.',
      'Cards you send in a chat work offline too and go when you reconnect.',
      'Admins can turn greeting cards off, hide categories or choose who may use the logo in Administration > Greeting cards.',
    ],
    related: ['creative-studio', 'polls', 'messages'],
  },
  {
    id: 'creative-studio',
    title: 'Creative Studio',
    category: 'messaging',
    audience: 'everyone',
    summary:
      'Every emoji in the world, 3D and animated ones, and moving stickers you can make yourself.',
    what: 'All the emoji there are, with every skin tone, in 19 categories. Most also come as a 3D picture, and hundreds really move. Send one or put up to 12 together with your own words.',
    why: 'Say it with more feeling than a plain emoji.',
    where: {
      web: 'The smiley button in the message box > 3D and animated.',
      mobile: 'The plus button in the message box > Creative Studio.',
    },
    how: [
      'Pick a tab: Emojis, 3D emojis or Animated.',
      'Choose a category or search, for example laughing, chai or Diwali.',
      'Plain emoji go into your message. 3D and animated ones collect at the bottom: add words and a movement, then send.',
      'Open Stickers and tap one to send it. Make a sticker starts from your photo or a 3D emoji.',
      'Right-click an emoji, or press and hold it, for skin tones, favourites and your own collections.',
    ],
    tips: [
      'Your favourites, collections, own stickers and skin tone follow you to every device.',
      'Tap a 3D or animated emoji in a chat for a surprise.',
      'If you turned movement down in Appearance, animated emoji show as still 3D pictures.',
    ],
    related: ['greeting-cards', 'messages'],
  },
  {
    id: 'celebrations',
    title: 'Birthdays and achievements',
    category: 'personal',
    audience: 'everyone',
    summary: 'Celebrate birthdays together and show off what you have achieved.',
    what: 'On your connections’ birthdays you get a reminder with ways to celebrate: a quick wish, a personalised card from the greeting studio, a special celebration, a video message or a reminder for later. On your own birthday your Home turns into a celebration for the day, with a wishes wall and a counter. Achievements collects what you add (promotions, certificates, awards) and badges you earn.',
    why: 'Make people feel seen on the days that matter, and keep a timeline of the things you are proud of.',
    where: {
      web: 'Celebrations in the menu; the birthday page opens from the notification or a profile.',
      mobile: 'More > Celebrations; the birthday page opens from the notification or a profile.',
    },
    how: [
      'Add your birthday in your profile. Profile privacy decides who sees it, and the year stays hidden unless you show it.',
      'When someone has a birthday, open the notification and pick how to celebrate.',
      'In the greeting studio choose a design, colours, stickers and an animation, then send it to their wall or share it on WhatsApp, SMS or email.',
      'Under Achievements, add your own and choose who sees each one.',
    ],
    tips: [
      'Celebrations > Settings: turn reminders off, choose who can see and post on your wall, or pick your birthday theme.',
      'Admins set reminder times, themes, card templates, categories and badges in Administration > Celebrations.',
    ],
    related: ['greeting-cards', 'notifications'],
  },
  {
    id: 'chat-themes',
    title: 'Chat themes',
    category: 'personal',
    audience: 'everyone',
    summary: 'Change how your conversations look, for all chats or just one, on every device.',
    what: 'Over a hundred looks (gradients, nature, minimal, art, emoji, premium and solid colours), your own colours, gradients, emoji patterns and pictures, and your own bubble colours.',
    why: 'Make long reading easier on your eyes, tell chats apart at a glance, or simply make the app feel like yours. Only you see your themes.',
    where: {
      web: 'Settings > Appearance & Personalisation > Chat themes, or the paint brush in a conversation.',
      mobile: 'More > Chat themes, or a conversation > Details > My chat theme.',
    },
    how: [
      'Choose All chats or one chat under Apply to.',
      'Tap a theme, or make your own, and check the live preview.',
      'Apply. Star the ones you like to find them under Favourites.',
    ],
    tips: [
      'A theme for one chat wins over your all-chats theme.',
      'Your organization may set a default or limit the choices.',
    ],
    related: ['chat-background', 'appearance'],
  },
  {
    id: 'chat-background',
    title: 'Chat background picture',
    category: 'personal',
    audience: 'everyone',
    summary: 'Use your own photo behind your conversations.',
    what: 'Pick a picture, crop it and adjust blur, brightness and a dark or light wash so messages stay easy to read.',
    why: 'A personal touch without affecting what anyone else sees.',
    where: {
      web: 'Settings > Appearance & Personalisation > Import picture.',
      mobile: 'More > Chat themes > Picture.',
    },
    how: [
      'Choose a photo from your device.',
      'Crop, zoom and soften it.',
      'Apply. It is saved to your account and shows on all your devices.',
    ],
    related: ['chat-themes'],
  },

  // ── Calls and meetings ────────────────────────────────────────────────────────────────────
  {
    id: 'calls',
    title: 'Voice and video calls',
    category: 'meetings',
    audience: 'everyone',
    summary: 'Call anyone, or a whole channel, with one click.',
    what: 'Secure audio and video calls hosted on your organization’s own call server, with screen sharing, chat, reactions and raised hands.',
    why: 'Move from typing to talking instantly, without another app or outside service.',
    where: {
      web: 'The phone and camera buttons at the top of any conversation.',
      mobile: 'The phone and camera buttons at the top of a conversation.',
    },
    how: [
      'Open a conversation and press the call or video button.',
      'Use the bar at the bottom to mute, turn your camera on or off, share your screen or open chat.',
      'Press the red button to leave.',
    ],
    tips: [
      'Calls continue if you switch to another device: join again and you pick up where you were.',
    ],
    related: ['call-background', 'meetings', 'recordings'],
  },
  {
    id: 'call-background',
    title: 'Call backgrounds and appearance',
    category: 'meetings',
    audience: 'everyone',
    summary: 'Blur your room, use a photo, and look your best on camera.',
    what: 'Background blur, professional photo backgrounds, your own picture, and touch-ups such as lighting and soft focus.',
    why: 'Join calls from anywhere and keep the focus on you, not your surroundings.',
    where: {
      web: 'Before or during a call: Settings (gear) > Background or Appearance.',
      mobile: 'More > Call background, or the effects button during a call.',
    },
    how: [
      'Open Call background and preview your camera.',
      'Pick blur, a photo or upload your own.',
      'Adjust appearance if you like. Your choice is used for every call.',
    ],
    related: ['calls'],
  },
  {
    id: 'meetings',
    title: 'Meetings',
    category: 'meetings',
    audience: 'everyone',
    summary: 'Schedule calls, invite anyone, and keep everything in one place.',
    what: 'Scheduled meetings with agendas, repeats, reminders, RSVPs and invitations for people outside your organization.',
    why: 'Everyone knows when to meet and what it is about, and the meeting chat, recording and minutes stay together.',
    where: { web: 'Meetings in the left navigation.', mobile: 'More > Meetings.' },
    how: [
      'Select New meeting, add a title, time and people.',
      'Add guests by email if they are outside your organization. They get a join link.',
      'Join from the meeting card when it starts. You get a reminder beforehand.',
    ],
    tips: ['Set a repeat for weekly stand-ups so you only create it once.'],
    related: ['booking-pages', 'minutes', 'recordings', 'working-hours'],
  },
  {
    id: 'booking-pages',
    title: 'Booking pages',
    category: 'meetings',
    audience: 'everyone',
    summary: 'Let others book time with you from a link.',
    what: 'A public page that shows your free slots, based on your working hours and calendar, so people can pick a time themselves.',
    why: 'No more back-and-forth emails to find a time that works.',
    where: {
      web: 'Meetings > Booking pages.',
      mobile: 'More > Meetings > Booking pages.',
    },
    how: [
      'Create a booking page, give it a name and meeting length.',
      'Choose which days and times are bookable.',
      'Share the link. Bookings appear in your Meetings with a join link.',
    ],
    related: ['meetings', 'working-hours'],
  },
  {
    id: 'recordings',
    title: 'Recordings',
    category: 'meetings',
    audience: 'everyone',
    summary: 'Replay calls and meetings whenever you need.',
    what: 'Recorded calls with playback, transcripts and download. Owners can delete them, and admins can set automatic clean-up.',
    why: 'People who missed the meeting can catch up, and nothing said is lost.',
    where: { web: 'Recordings in the left navigation.', mobile: 'More > Recordings.' },
    how: [
      'Start recording from the call controls. Everyone sees that the call is recorded.',
      'After the call, open Recordings to play, download or share it.',
      'Delete recordings you no longer need.',
    ],
    related: ['minutes', 'calls'],
  },
  {
    id: 'call-history',
    title: 'Calls (call history)',
    category: 'meetings',
    audience: 'everyone',
    summary: 'Every voice and video call you made, got or missed, with one-tap call back.',
    what: 'A call log of every SampConnect voice and video call you were part of: incoming, outgoing, missed and declined, one-to-one and group, with time, length, who was in it and any recording.',
    why: 'You can see at a glance who tried to reach you and call them straight back, like the call log on your phone. Missed calls show as a red badge until you look.',
    where: { web: 'Calls in the left navigation.', mobile: 'The Calls tab.' },
    how: [
      'Open Calls to see your calls, newest first. Missed calls are in red.',
      'Use All, Missed, Incoming, Outgoing, Video or Voice to filter the list.',
      'Select the phone or camera button on a call to call back the same person or group.',
      'Open a call to see who joined, how long it lasted and its recording, or remove it from your log.',
    ],
    related: ['calls', 'recordings'],
  },
  {
    id: 'team-status',
    title: 'Team status',
    category: 'basics',
    audience: 'everyone',
    summary: 'See who is available, busy, in a call, away or offline, and message them in one tap.',
    what: 'One screen with everyone you work with: all members of your organization in a work account, your connections in your personal account. Live counts, coloured presence like Teams, last seen like WhatsApp, and Message and Call buttons on every card.',
    why: 'You know straight away who you can reach right now, and you get an "online now" pop-up when a colleague or friend comes online.',
    where: {
      web: 'Team status in the Work menu, after Contacts.',
      mobile: 'Work > Me > Team status, or the Team status shortcut on Messages.',
    },
    how: [
      'Open Team status to see everyone, most reachable first.',
      'Tap a count or a filter chip (Available, In a call, Busy, Away, Offline, Signed in today, Favourites) to narrow the list.',
      'Star people to make them favourites. Choose "Favourites only" in Settings > Notifications > Online now alerts to hear only about them.',
      'People who hide their presence or last seen from you show as Hidden. Blocked people never appear.',
    ],
    related: ['call-history', 'calls'],
  },
  {
    id: 'minutes',
    title: 'Minutes of meetings',
    category: 'meetings',
    audience: 'everyone',
    summary: 'Clear notes, decisions and actions after every meeting.',
    what: 'Minutes drafted from the call transcript, with decisions and action items you can review, edit and share.',
    why: 'Everyone leaves with the same record and knows who does what next.',
    where: {
      web: 'Open an ended meeting or recording > Minutes.',
      mobile: 'More > Meetings > Minutes of meetings.',
    },
    how: [
      'Open the minutes for an ended call.',
      'Review and edit the summary, decisions and action items.',
      'Share them to the conversation, or turn actions into tasks.',
    ],
    related: ['recordings', 'tasks', 'ai'],
  },

  // ── Work and projects ─────────────────────────────────────────────────────────────────────
  {
    id: 'tasks',
    title: 'Tasks & Approvals',
    category: 'work',
    audience: 'everyone',
    summary: 'Turn conversations into work with owners and due dates.',
    what: 'Tasks you can assign, date and tick off, and approval requests that someone accepts or declines with a comment.',
    why: 'Requests made in chat do not get forgotten, and approvals leave a clear record.',
    where: {
      web: 'Tasks & Approvals in the left navigation.',
      mobile: 'More > Tasks & Approvals.',
    },
    how: [
      'Select New task, or turn any message into a task from its menu.',
      'Pick an owner and due date. They are notified.',
      'For sign-offs, choose Request approval and pick who decides.',
    ],
    related: ['projects', 'home'],
  },
  {
    id: 'journey',
    title: 'My Journey',
    category: 'personal',
    audience: 'everyone',
    summary: 'Your habits, goals, journal and growth in one private place.',
    what: 'Track habits in eight ways, set goals with milestones and action plans, plan your day, focus with a timer, write a journal and watch your progress grow, from a garden to a yearly report.',
    why: 'Small steps add up when you can see them. Everything is private until you share one thing yourself.',
    where: {
      web: 'My Journey in the Connect menu.',
      mobile: 'More > My Journey.',
    },
    how: [
      'Open My Habits and select New habit, or start from an idea.',
      'Tap a habit when it is done. Numbers, minutes and checklists fill up as you go.',
      'Open Goal Studio to set a goal, add milestones and link habits to it.',
      'Open Streak Center to plan rest days or cover a missed day with a protection credit.',
      'Open Settings in My Journey for colours, categories, reminders and what the overview shows.',
    ],
    tips: [
      'Admins and SampConnect cannot see your habits, goals or journal.',
      'Missed days never take anything away from your garden. It waits for you.',
      'Rest days you plan never count against you.',
    ],
    related: ['my-calendy', 'home'],
  },
  {
    id: 'my-calendy',
    title: 'My Calendar',
    category: 'personal',
    audience: 'everyone',
    summary: 'Your own calendar, events shared with everyone, and a world clock.',
    what: 'Your private events and reminders next to events published to everyone, your organization, your team or chosen people. With eight views, festivals and holidays, a live clock and the time in other cities.',
    why: 'Birthdays, appointments and special days stay in one place and remind you on every device, even when the app is closed.',
    where: {
      web: 'My Calendar in the Connect menu.',
      mobile: 'More > My Calendar.',
    },
    how: [
      'Select New event, or select a day or time in the calendar.',
      'Pick a type, colour, place or link, how often it repeats and when to remind you.',
      'Select Publish to share an event, and choose who sees it.',
      'Open What’s Happening Worldwide? to find events and holidays by country, answer and follow organizers.',
      'Open Settings in My Calendar to choose countries, festivals and special day reminders.',
    ],
    tips: [
      'Your own events are private to you and the people you invite. Admins cannot open them.',
      'Drag an entry to another day or time to move it. On the phone, hold it first.',
      'Every special day says if it is an official holiday, a cultural occasion or an international observance.',
    ],
    related: ['celebrations', 'meetings'],
  },
  {
    id: 'knowledge',
    title: 'Knowledge Hub',
    category: 'work',
    audience: 'everyone',
    summary: 'Your private notebooks, notes and pages in one place.',
    what: 'Digital notebooks with sections, pages and subpages, plus quick notes, written in a full editor with tables, pictures, attachments and version history.',
    why: 'Ideas, meeting points and reference material stay organised and easy to find, and they save themselves on every device.',
    where: {
      web: 'Knowledge Hub in the Work menu.',
      mobile: 'More > Knowledge Hub.',
    },
    how: [
      'Select New note for a quick note, or Digital notebook to start a notebook.',
      'Select Voice note, choose your language and speak: your words become a note you check and save.',
      'Add sections and pages, and drag pages to reorder or move them.',
      'Type away: changes save automatically. Ctrl+S keeps a version you can go back to.',
      'Pin or favourite what you use most so it shows on the overview.',
    ],
    tips: [
      'Everything is private to you. Admins cannot open your notes.',
      'Deleted items wait in Recently deleted, so you can restore them.',
    ],
    related: ['tasks', 'files'],
  },
  {
    id: 'projects',
    title: 'Projects',
    category: 'work',
    audience: 'everyone',
    summary: 'Group the people, conversations and tasks of one piece of work.',
    what: 'A shared space per project with its members, linked conversations, tasks, files and progress.',
    why: 'Everyone on a project sees the same status and finds what they need in one place.',
    where: {
      web: 'Projects in the left navigation.',
      mobile: 'Connect → Plan and get done → Projects.',
    },
    how: [
      'Create a project and add members.',
      'Link the conversations and tasks that belong to it.',
      'Check the project page to see progress and what is overdue.',
    ],
    related: ['tasks', 'channels'],
  },
  {
    id: 'sampledge-modules',
    title: 'Sampledge modules',
    category: 'work',
    audience: 'everyone',
    summary: 'Work on Sampledge studies and records right inside the chat.',
    what: 'Cards from connected Sampledge modules that show live records in conversations and let you act on them.',
    why: 'Discuss a study or job and update it without switching apps.',
    where: {
      web: 'Shared cards in conversations, and the module panel beside a conversation.',
      mobile: 'Shared cards in conversations.',
    },
    how: [
      'Share a record from a connected module into a conversation.',
      'Open the card to see its latest details.',
      'Use the card’s actions to update it. Everyone sees the change.',
    ],
    related: ['integrations'],
  },

  // ── Clients ───────────────────────────────────────────────────────────────────────────────
  {
    id: 'client-inbox',
    title: 'Client Inbox',
    category: 'clients',
    audience: 'everyone',
    summary: 'Every client conversation, from every channel, in one shared inbox.',
    what: 'One inbox for client messages from email, WhatsApp, web chat and more, with assignment, notes, templates and response targets.',
    why: 'Clients get fast, consistent answers, and no message falls between team members.',
    where: { web: 'Client Inbox in the left navigation.', mobile: 'The Inbox tab.' },
    how: [
      'Open the inbox and pick a conversation.',
      'Assign it to yourself or a teammate, and reply from the box at the bottom.',
      'Add internal notes your client cannot see, then mark it resolved.',
    ],
    tips: ['Use saved templates for answers you send often.'],
    related: ['inbox-dashboard', 'inbox-channels'],
  },
  {
    id: 'inbox-dashboard',
    title: 'Supervisor dashboard',
    category: 'clients',
    audience: 'admins',
    summary: 'See workload and response times across the team.',
    what: 'Live counts of open, waiting and overdue client conversations, by person and team, against your service levels.',
    why: 'Spot overloaded people and late replies early, and balance the work.',
    where: { web: 'Client Inbox > Dashboard.', mobile: 'Inbox > Dashboard.' },
    how: [
      'Open the dashboard to see the current queue.',
      'Select a person or team to see their conversations.',
      'Reassign conversations to even out the load.',
    ],
    related: ['client-inbox'],
  },
  {
    id: 'inbox-channels',
    title: 'Client messaging channels',
    category: 'clients',
    audience: 'admins',
    summary: 'Connect email, WhatsApp, web chat and other channels to the inbox.',
    what: 'The places clients can reach you. Messages from each connected channel arrive in the Client Inbox.',
    why: 'Clients use the channel they prefer, and your team answers from one place.',
    where: { web: 'Client Inbox > Channels.', mobile: 'Inbox > Channels.' },
    how: [
      'Select Add channel and choose the type.',
      'Enter the connection details and test the connection.',
      'Choose which team receives its messages.',
    ],
    related: ['client-inbox', 'integrations'],
  },

  // ── Find and understand ───────────────────────────────────────────────────────────────────
  {
    id: 'search',
    title: 'Find',
    category: 'discover',
    audience: 'everyone',
    summary: 'Find any message, file, person, note, task, meeting or event.',
    what: 'One search across everything you can see, with filters for person, conversation, date and file type.',
    why: 'Find the answer in seconds instead of asking again.',
    where: {
      web: 'The search button at the top, then Search everything, or press Ctrl+Shift+F (Cmd+Shift+F on Mac). Ctrl+K opens the command palette.',
      mobile: 'The search button at the top of Home or Messages.',
    },
    how: [
      'Type what you remember, a word, a name or a file name.',
      'Pick a suggestion, or narrow it down with the filters.',
      'Select a result to jump straight to it.',
    ],
    related: ['files', 'ai'],
  },
  {
    id: 'ai',
    title: 'AI Assistant',
    category: 'discover',
    audience: 'everyone',
    summary: 'Ask questions about your work and get catch-up summaries.',
    what: 'A private assistant that answers from the conversations and files you can access, summarizes what you missed and drafts replies.',
    why: 'Catch up on a busy channel in seconds and get help writing, without your data leaving your organization’s control.',
    where: {
      web: 'AI Assistant in the navigation, and Catch me up at the top of a conversation.',
      mobile: 'More > AI Assistant.',
    },
    how: [
      'Ask a question in plain words, such as “What was decided about the Q4 tracker?”.',
      'Open a busy conversation and choose Catch me up for a summary.',
      'Use a suggested reply, then edit it before sending.',
    ],
    tips: ['The assistant only sees what you are allowed to see.'],
    related: ['search', 'minutes'],
  },
  {
    id: 'analytics',
    title: 'Work Analytics',
    category: 'discover',
    audience: 'everyone',
    summary: 'See how work is going: messages, calls, meetings, files, tasks and approvals.',
    what: 'The Work side’s own section. Every figure with its change and its history, tasks finished on time, approvals, the busiest conversations and hours, for you or the whole organization.',
    why: 'Understand workload and plan better, for example by choosing the best time for announcements.',
    where: {
      web: 'Work > Work Analytics in the left navigation.',
      mobile: 'Me > Work > Work Analytics.',
    },
    how: [
      'Open Work Analytics and choose 7, 30 or 90 days.',
      'Switch between Organization and Just me (owners and admins).',
      'Select a card to see that figure day by day.',
    ],
    related: ['insights', 'inbox-dashboard'],
  },

  // ── SampConnect Network ───────────────────────────────────────────────────────────────────
  {
    id: 'network',
    title: 'SampConnect Network',
    category: 'network',
    audience: 'everyone',
    summary: 'Connect with people in any organization.',
    what: 'A separate space, linked to your work account, for connections, messages, statuses and communities across organizations.',
    why: 'Keep in touch with clients, partners and peers outside your company while work chat stays private to your organization.',
    where: {
      web: 'The space switcher at the top of the navigation > SampConnect Network.',
      mobile: 'More > SampConnect Network.',
    },
    how: [
      'Switch to SampConnect Network the first time to set up your network profile.',
      'Find people by their Connect ID or name and send a connection request.',
      'Switch back to Work at any time. Nothing from work is shared.',
    ],
    related: ['network-people', 'communities', 'status-updates'],
  },
  {
    id: 'insights',
    title: 'Analytics & Insights',
    category: 'network',
    audience: 'everyone',
    summary: 'See how your posts, followers, stories, streaks and goals are going, in one place.',
    what: 'Your personal and social dashboard: overview, smart insights, posts, audience, content, engagement, stories, networking, personal messages, calls, groups, streaks, rewards, goals and reports. Work is counted apart, in Work Analytics. Every figure has its change, its history and how it is counted.',
    why: 'Understand what works and where your time goes, without needing other apps. Every number comes from real activity in SampConnect, and no message is read to make one.',
    where: {
      web: 'Connect > Insights in the left navigation.',
      mobile: 'Me > Connect > Insights.',
    },
    how: [
      'Pick a section, then a period such as 30 days, or your own range.',
      'Read the banner for what stands out, then “What changed” for every figure next to the period before.',
      'Select any figure to see its chart, its best day and how it is counted.',
      'Open Goals to set a target. Your real activity moves it forward.',
      'Open Reports to choose what goes in, then download PDF, Excel or CSV, or save the setup.',
    ],
    tips: [
      'Visitors, viewers and callers are never named, and small groups of people are not shown.',
      'Group admins can open a report about their own group from the Groups section.',
    ],
    related: ['analytics', 'network', 'status-updates', 'network-people'],
  },
  {
    id: 'network-people',
    title: 'People and connections',
    category: 'network',
    audience: 'everyone',
    summary: 'Find people, connect, follow and invite.',
    what: 'Search by Connect ID or name, send and accept connection requests, follow people, and invite those not yet on SampConnect.',
    why: 'Build your professional network and message people only once they have agreed to connect.',
    where: { web: 'People in the Network navigation.', mobile: 'The People tab in Network.' },
    how: [
      'Search for a person and select Connect.',
      'Accept or decline requests under Requests.',
      'Invite someone by email if they are not on SampConnect yet.',
    ],
    tips: ['You can block or report anyone from their profile.'],
    related: ['network', 'communities'],
  },
  {
    id: 'benefits',
    title: 'Rewards & Benefits',
    category: 'network',
    audience: 'everyone',
    summary: 'Use the SampCoins you earned for vouchers, offers, scratch cards and spins.',
    what: 'Your SampCoins wallet, the rewards you can take with your SampCoins, offers of partners, and My Rewards with everything you took.',
    why: 'SampCoins from games, streaks and Brain Arena get a use.',
    where: {
      web: 'Rewards & Benefits in the navigation.',
      mobile: 'Rewards & Benefits in the menu.',
    },
    how: [
      'Look at your wallet on top: it says how many SampCoins you can use and where they came from.',
      'Select a reward, read what it is and confirm. The SampCoins are taken only when you confirm.',
      'Open My Rewards for the code, how to use it and until when.',
    ],
    tips: [
      'If a reward can’t be delivered, your SampCoins come back by themselves.',
      'SampCoins have no cash value and can’t be sent to somebody else.',
      'Before you spin or scratch, “Chances” shows how likely each result is.',
    ],
    related: ['network', 'profile'],
  },
  {
    id: 'live-now',
    title: 'LIVE NOW',
    category: 'network',
    audience: 'everyone',
    summary: 'Who is online in SampConnect at this moment.',
    what: 'Everybody who has SampConnect open right now and lets it be seen: your connections and people you don’t know yet, with the exact number of them. Under Recently active you find who left within the last half hour.',
    why: 'You see at once who can answer now, and you meet people while they are here.',
    where: { web: 'LIVE NOW in the navigation.', mobile: 'On the web for now.' },
    how: [
      'Choose All online, Available, Connections, New people or Recently active, or search by name.',
      'Press Message to write to a connection. Press Connect for anybody else; you can write to each other after they accept.',
      'Press Who sees me here to choose who finds you, or to stay off the list.',
    ],
    tips: [
      'Nobody gets a notification when you come online.',
      'Choose Appear offline to leave the list at once.',
    ],
    related: ['network-people', 'presence'],
  },
  {
    id: 'community-posts',
    title: 'Community Posts',
    category: 'network',
    audience: 'everyone',
    summary: 'News, videos and reels from our team, sorted by community.',
    what: 'Posts from us for consumers, professionals, caregivers, patients and more. You read all of them, react, comment, save, pin and share them with your connections.',
    why: 'Hear about launches and news first, in one place.',
    where: {
      web: 'Community Posts in the navigation.',
      mobile: 'On the web for now. News about posts shows in Activity.',
    },
    how: [
      'Select a community at the top, or stay on All.',
      'React with one tap, or open the comments and write.',
      'Select Follow to hear about new posts of a community.',
    ],
    tips: [
      'Which communities you follow is seen by nobody but you.',
      'Pin up to five posts to the top of your own list.',
    ],
    related: ['network-people', 'jobs'],
  },
  {
    id: 'jobs',
    title: 'Jobs',
    category: 'network',
    audience: 'everyone',
    summary: 'Find a job and apply, or post one and hire.',
    what: 'Two sides for the same account. Find a job: search, filters, saved jobs and your applications. I am hiring: your jobs, a form in seven steps and the people who applied.',
    why: 'Find work, or people for your work, without leaving SampConnect.',
    where: {
      web: 'Jobs in the navigation.',
      mobile: 'On the web for now. News about jobs shows in Activity.',
    },
    how: [
      'Select Find a job, open one and select Apply now. You answer questions; nobody needs or can add a CV.',
      'Follow each step under My applications.',
      'To find somebody, select I am hiring, then Post a job.',
    ],
    tips: [
      'What you write is seen only by the person who posted that job.',
      'A phone number or e-mail address in a comment can be read by everybody who sees the job.',
    ],
    related: ['network-people'],
  },
  {
    id: 'communities',
    title: 'Communities',
    category: 'network',
    audience: 'everyone',
    summary: 'Groups around a shared interest, open to any organization.',
    what: 'Spaces with posts, replies and member groups, which you can join, follow or create yourself.',
    why: 'Share knowledge with peers across the industry and keep the discussion in one place.',
    where: {
      web: 'Communities in the Network navigation.',
      mobile: 'More > Communities in Network.',
    },
    how: [
      'Browse communities and select Join.',
      'Post an update or reply to others.',
      'Create your own community and invite members.',
    ],
    related: ['network', 'status-updates'],
  },
  {
    id: 'status-updates',
    title: 'Status updates',
    category: 'network',
    audience: 'everyone',
    summary: 'Share a short update your connections can see and reply to.',
    what: 'Text, photo or video updates that your connections see for 24 hours, with replies that arrive as private messages.',
    why: 'Stay visible and share news without starting a conversation with everyone.',
    where: {
      web: 'Network Home > Status.',
      mobile: 'Network Home > Post a status, or More > Post a status.',
    },
    how: [
      'Select New status and write or add a photo.',
      'Choose who can see it.',
      'Open a status from the row at the top to view it or reply.',
    ],
    related: ['network', 'presence'],
  },

  // ── Make it yours ─────────────────────────────────────────────────────────────────────────
  {
    id: 'profile',
    title: 'Profile and photo',
    category: 'personal',
    audience: 'everyone',
    summary: 'Your name, photo, title and contact details.',
    what: 'How colleagues see you: photo, display name, job title, department, phone and a short bio.',
    why: 'People recognize you instantly and know how to reach you.',
    where: {
      web: 'Settings > your profile card at the top.',
      mobile: 'More > your name at the top, or More > Profile and photo.',
    },
    how: [
      'Open your profile and select Edit.',
      'Change your photo, name or details.',
      'Save. The change shows everywhere straight away.',
    ],
    related: ['presence'],
  },
  {
    id: 'presence',
    title: 'Presence, last seen and status',
    category: 'personal',
    audience: 'everyone',
    summary: 'See who is available right now, and choose what others see about you.',
    what: 'A small badge on every photo: green Available, red Busy, dark red Do not disturb, amber Away, orange Be right back, grey Offline. It changes by itself from your real SampConnect use on all your devices, shows Busy during calls, and shows "Last seen" when someone is offline. You can also set a status with an emoji, Do not disturb hours, and who sees your badge, last seen and activity.',
    why: 'You know at a glance whether to message, call or wait, without guessing, and you stay in control of your privacy.',
    where: {
      web: 'Click your photo in the navigation rail; Settings > Privacy & presence.',
      mobile: 'More > Status and presence.',
    },
    how: [
      'Leave it on automatic: Available while you use SampConnect, Away after a few idle minutes, Offline when every device is closed.',
      'Or pick Available, Busy, Do not disturb, Be right back, Appear away or Appear offline, for a set time or until you reset it.',
      'Choose who can see your online status, last seen and activity: everyone, your connections, your contacts or nobody.',
      'Set Do not disturb hours to pause notifications on a schedule.',
    ],
    related: ['working-hours', 'notifications'],
  },
  {
    id: 'quiet-hours',
    title: 'Notification settings',
    category: 'personal',
    audience: 'everyone',
    summary: 'Choose what notifies you, and how.',
    what: 'Settings for push, sound, email and per-conversation levels (all messages, mentions only or muted).',
    why: 'Get alerted for what matters and silence the rest.',
    where: {
      web: 'Settings > Notifications, and each conversation’s menu.',
      mobile: 'More > Notifications.',
    },
    how: [
      'Open Notifications and choose your defaults.',
      'For one conversation, open its menu and choose a notify level.',
      'Allow notifications on this device when asked.',
    ],
    related: ['notifications', 'presence'],
  },
  {
    id: 'working-hours',
    title: 'Working hours',
    category: 'personal',
    audience: 'everyone',
    summary: 'The hours you are usually available.',
    what: 'Your weekly working pattern and time zone, shown to colleagues and used by booking pages.',
    why: 'People see when you are likely to answer, and nobody books you outside your hours.',
    where: {
      web: 'Settings > Status and privacy > Working hours, or Calendar > Availability.',
      mobile: 'Settings > Working hours.',
    },
    how: [
      'Turn each day on or off and set its start and end times.',
      'Pick your time zone from the list. Search by city or country on the phone.',
      'Save. Booking pages and your profile use it straight away.',
    ],
    related: ['booking-pages', 'presence'],
  },
  {
    id: 'appearance',
    title: 'Appearance & Personalisation',
    category: 'personal',
    audience: 'everyone',
    summary: 'Choose the app look, light, dark or automatic, and your app icon.',
    what: 'Trinity Theme Studio (a look of its own for the menu, your lists and the open page), a theme gallery, 22 colour schemes, your own colours, light/dark by the clock, text size, density, bubble style, corners, motion, and SampConnect icon variations.',
    why: 'Work comfortably in any light and make the app yours, on every device.',
    where: {
      web: 'Settings > Appearance & Personalisation.',
      mobile: 'More > Appearance & Personalisation.',
    },
    how: [
      'Open Appearance & Personalisation.',
      'Preview a theme from the gallery, then apply it.',
      'For a look per panel, open Themes & combinations (Trinity Theme Studio on the phone), pick or design one, choose where to use it, then Apply theme.',
      'Adjust text size, bubbles and motion. Everything applies at once.',
    ],
    tips: [
      'Save a combination to find it again in My Themes on all your devices.',
      'On iPhone and Android, App icon changes the home-screen icon. In a browser only the tab icon can change.',
    ],
    related: ['chat-themes'],
  },
  {
    id: 'learning-hub',
    title: 'Discovery Hub',
    category: 'discover',
    audience: 'everyone',
    summary:
      'Facts, things to try, short readings and quizzes in 18 subjects, with a 3D globe and the solar system.',
    what: 'Eighteen subjects, from science and history to money and the mind. Each has facts with their sources, an illustration you can move, two short readings, an infographic, word cards and a quiz. Next to them: World Explorer, a full-screen globe you can turn, zoom and click, Solar Explorer, the planets and stars in 3D, a page for every country, region and city, a library of heritage, food, culture, history, people, nature, inventions, science and space, and learning journeys, challenges, badges and certificates.',
    why: 'Learn something true in two minutes, or explore any place in the world, without leaving SampConnect. Every country has the same kind of page, wherever you live.',
    where: {
      web: 'Connect > My Library > Discovery Hub in the left navigation.',
      mobile: 'Connect → Learn and play → Discovery Hub.',
    },
    how: [
      'Read the Fact of the day at the top, or press Today’s quick session for facts, something to try and a few questions.',
      'Pick one of the 18 subjects. Its six steps are a journey, and finishing it gives you a certificate.',
      'Take the daily or the weekly challenge, or a quiz in one subject. My progress shows your results, badges and saved things.',
      'Turn the globe and press a country or one of its regions to see its capital, people, currency and languages.',
      'Search for a subject, a fact, a country or a city, or ask a question such as “Capital of Japan”.',
    ],
    tips: [
      'Switch between satellite, political, physical and terrain maps with the layers button.',
      'What you save, open and answer is private. You can switch the history off in My progress.',
      'The Knowledge leaderboard is off until you choose to be on it. It shows your name, photo and points, nothing else.',
      'Facts come with their source and year. When we have no source, the page says “Information not yet available”.',
    ],
    related: ['knowledge-hub', 'search'],
  },
  {
    id: 'knowledge-hub',
    title: 'Knowledge Hub',
    category: 'discover',
    audience: 'everyone',
    summary:
      'Daily news in your language and thousands of free e-books, with highlights and notes.',
    what: 'A news magazine that is new every day and a library of free books. Many articles and the classics open right here; the others link to their own page. While you read you can mark words in five colours, write notes, keep bookmarks and make your own reading lists. My Notes brings everything you kept from all books together.',
    why: 'Stay informed and read a good book without leaving SampConnect, and go on where you stopped on any device.',
    where: {
      web: 'Connect > My Library > Knowledge Hub in the left navigation.',
      mobile: 'Connect → Learn and play → Knowledge Hub.',
    },
    how: [
      'Open Daily News and press a story. Its source and date always stand with it.',
      'Press Personalise to choose languages, categories, countries and topics of your own.',
      'Open E-Books, pick a cover and press Read now.',
      'Mark words with the mouse or your finger, then pick a colour or write a note.',
      'Open My Reading to find your saved articles, books, highlights, notes and history again.',
    ],
    tips: [
      'Highlights, notes and history are private. Nobody else can see them, administrators included.',
      'Letters, line spacing, margins and colours can be changed in the reader, and stay as you set them.',
      'Languages are suggested from your country. What you choose yourself always wins.',
    ],
    related: ['learning-hub', 'my-notes'],
  },
  {
    id: 'my-notes',
    title: 'My Notes',
    category: 'discover',
    audience: 'everyone',
    summary:
      'Your own notes, and every note, highlight and bookmark from all your books, in one place.',
    what: 'A wall of cards with what you kept while you read: notes, highlights in five colours and bookmarks, from every book. Search all of them, or look by book, colour or kind, and sort notes into collections. Each day it shows you a line you marked earlier.',
    why: 'A good line is easy to lose in a long book. Here you find it again, and one press opens the book on that very page.',
    where: {
      web: 'Connect > My Library > My Notes in the left navigation.',
      mobile: 'Connect → Learn and play → My Notes.',
    },
    how: [
      'In a book, choose words and pick a colour, write in the notepad, or press the bookmark.',
      'Press New note to write anything, with or without a book. It saves by itself.',
      'Open My Notes. Press a cover to see one book only, or search all your notes.',
      'Press a card to open the book at that place.',
    ],
    tips: ['Only you can see My Notes. Nobody else can, administrators included.'],
    related: ['knowledge-hub'],
  },
  {
    id: 'language-universe',
    title: 'Language Universe',
    category: 'discover',
    audience: 'everyone',
    summary: 'Learn a language step by step: listen, read, build sentences, write and speak.',
    what: 'Courses with short lessons. Each lesson brings a few words and sentences, one grammar point, listening, reading, writing and a small test. Words you met come back on cards before you forget them.',
    why: 'Ten minutes a day are enough to greet, order and find your way in another language.',
    where: {
      web: 'Connect > My Library > Language Universe in the left navigation.',
      mobile: 'Connect → Learn and play → Language Universe.',
    },
    how: [
      'Open Explore, choose the language you speak and the one you want to learn.',
      'Press Start and follow the steps. The next lesson opens when one is finished.',
      'Open Practice for listening, cards, conversations and the Translation Lab.',
      'Open My Words to find every word you met or saved.',
    ],
    tips: [
      'Beside every voice it says whether a person, a computer or your own device speaks.',
      'Your progress is private. Nobody else can see it, administrators included.',
      'A language without lessons yet can be asked for. Votes decide what is prepared next.',
    ],
    related: ['learning-hub', 'knowledge-hub'],
  },
  {
    id: 'vibelive',
    title: 'Vibe Live',
    category: 'basics',
    audience: 'everyone',
    summary: 'Go live from your phone or computer, and watch people you follow.',
    what: 'Live video with guests on screen, comments, questions, polls and battles, plus planned broadcasts, community rooms and replays. It is on the Connect side.',
    why: 'Talk to everyone at once: a town hall, a lesson, a demo or just a chat.',
    where: {
      web: 'Connect > Vibe Live in the left navigation.',
      mobile: 'Connect → Share and watch → Vibe Live, or Create (+) > Go live.',
    },
    how: [
      'When somebody goes live you get a card with Join live. Choose who you hear about under Alerts, or with the bell of one person.',
      'If a broadcast is for other people, press Ask to watch. The host decides.',
      'To go live yourself, open Go Live, give it a title, choose who can watch, check your camera and press Go live now.',
      'Bring viewers on screen, share your screen, answer questions or start a poll or a battle. Mute, pause or remove somebody at any time.',
      'Press End to finish. You get the real numbers and can share your achievement as a picture.',
    ],
    tips: [
      'Only the audience you choose can open the broadcast, even with the link. Switch off “Ask to watch” if others should not see its title.',
      'If your connection drops, viewers wait for a short while and you can carry on.',
      'On a weak connection, open Picture and data and choose Data saver or Sound only.',
      'Without a connection you can still plan, register and write in rooms; it is sent when you are back.',
      'A recording needs the yes of every guest, and only you see it until you share it.',
    ],
    related: ['your-voice'],
  },
  {
    id: 'your-voice',
    title: 'Your Voice',
    category: 'basics',
    audience: 'everyone',
    summary: 'Send feedback, ask a question, report a problem or share an idea, and follow it.',
    what: 'One place for everything you want to tell us or your workspace’s admins. Every submission gets a reference, a status and its own conversation.',
    why: 'Nothing gets lost, and you always see what happened with it.',
    where: {
      web: 'Your Voice in the left navigation, or the feedback button at the top of any screen.',
      mobile: 'Me > Your Voice, or the feedback button at the top of the screen.',
    },
    how: [
      'Choose what it is: feedback, a question, an idea, a problem or a thank you.',
      'Write a title and a few words. Files, screenshots and the rest are optional.',
      'Send it. You get a reference and hear from us in the bell.',
      'Open My Voice to read answers, reply, add files or rate how it went.',
    ],
    tips: [
      'IdeaSphere shows ideas people chose to share. Your support shows what matters, but it doesn’t guarantee that an idea is built.',
      'Submissions are private. A public copy needs your permission and the team’s check.',
    ],
    related: ['search', 'devices'],
  },
  {
    id: 'devices',
    title: 'Devices',
    category: 'personal',
    audience: 'everyone',
    summary: 'See where you are signed in, and sign out remotely.',
    what: 'A list of your signed-in browsers and phones with their last activity.',
    why: 'If a phone is lost or you used a shared computer, you can sign it out from anywhere.',
    where: {
      web: 'Administration > Devices (admins), or sign out from Settings.',
      mobile: 'More > Devices.',
    },
    how: [
      'Open Devices.',
      'Check the list for anything you do not recognize.',
      'Select Sign out on that device.',
    ],
    related: ['sync'],
  },

  // ── For admins ────────────────────────────────────────────────────────────────────────────
  {
    id: 'admin',
    title: 'Administration',
    category: 'admin',
    audience: 'admins',
    summary: 'Manage members, roles, devices and organization rules.',
    what: 'The control center for your organization: members and roles, invitations, devices, call settings, network rules and the audit log.',
    why: 'Keep the workspace secure and organized, and see who changed what.',
    where: { web: 'Administration in the left navigation.', mobile: 'More > Administration.' },
    how: [
      'Open Members to invite people, change roles or deactivate accounts.',
      'Use the other tabs for devices, message editing rules, calls and network rules.',
      'Check the audit log to review important changes.',
    ],
    related: ['integrations', 'branding', 'billing'],
  },
  {
    id: 'integrations',
    title: 'Integrations',
    category: 'admin',
    audience: 'admins',
    summary: 'Connect email, storage, AI, push and other services.',
    what: 'Settings for outside services, stored encrypted in the database, each with a connection test.',
    why: 'Turn on features such as email invites, file storage and push without touching servers.',
    where: { web: 'Integrations in the left navigation.', mobile: 'More > Integrations.' },
    how: [
      'Pick a service and enter its details.',
      'Select Test connection to check it works.',
      'Save and switch it on.',
    ],
    tips: ['Secrets are never shown again after saving. Enter a new value to replace one.'],
    related: ['admin', 'inbox-channels'],
  },
  {
    id: 'branding',
    title: 'Branding',
    category: 'admin',
    audience: 'admins',
    summary: 'Your organization’s name, logo and colors across the app.',
    what: 'White-label settings: name, logo, brand colors, sign-in page text and support contact.',
    why: 'The app looks and feels like your company for every member and guest.',
    where: { web: 'Branding in the left navigation.', mobile: 'More > Administration > Branding.' },
    how: [
      'Upload your logo and set your name.',
      'Pick your brand colors and check the preview.',
      'Save. Everyone sees it on their next screen.',
    ],
    related: ['admin'],
  },
  {
    id: 'billing',
    title: 'Billing',
    category: 'admin',
    audience: 'admins',
    summary: 'Your plan, seats and invoices.',
    what: 'Your current plan, seat use, payment method and invoice history.',
    why: 'Know what you pay for and change plans when your team grows.',
    where: {
      web: 'Billing in the left navigation.',
      mobile: 'Not on the phone app yet. Use the web app.',
    },
    how: [
      'Open Billing to see your plan and seats.',
      'Choose Change plan to upgrade or downgrade.',
      'Download invoices from the history.',
    ],
    related: ['admin'],
  },
  {
    id: 'platform',
    title: 'Console Admin area',
    category: 'admin',
    audience: 'platform',
    summary: 'Run the whole platform: every organization, plan and Console Admin.',
    what: 'Platform-wide controls for organizations, plans, suspensions, Console Admins and their permissions, with a full audit trail.',
    why: 'Operate SampConnect for all customers from one secure place.',
    where: { web: 'Its own sign-in at /console.', mobile: 'More > Console Admin.' },
    how: [
      'Open Organizations to view, suspend or change an organization’s plan.',
      'Manage Console Admins and what each may do under Permissions.',
      'Review activity and the audit log.',
      'See uptime, response times, errors and use per day under System management.',
    ],
    related: ['admin'],
  },
] as const satisfies readonly FeatureHelpEntry[];

export type FeatureHelpId = (typeof FEATURE_HELP)[number]['id'];

const BY_ID = new Map<string, FeatureHelpEntry>(FEATURE_HELP.map((e) => [e.id, e]));

/** The guide for a feature, or undefined for an unknown id. */
export function featureHelp(id: string): FeatureHelpEntry | undefined {
  return BY_ID.get(id);
}

export const FEATURE_HELP_AUDIENCE_LABELS: Record<FeatureHelpAudience, string | null> = {
  everyone: null,
  admins: 'For owners and admins',
  platform: 'For Console Admins',
};

/** Case-insensitive search across titles, summaries and body text, best matches first. */
export function searchFeatureHelp(query: string): FeatureHelpEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...FEATURE_HELP];
  const terms = q.split(/\s+/);
  const scored: { e: FeatureHelpEntry; score: number }[] = [];
  for (const e of FEATURE_HELP as readonly FeatureHelpEntry[]) {
    const title = e.title.toLowerCase();
    const body = [e.summary, e.what, e.why, ...e.how, ...(e.tips ?? [])].join(' ').toLowerCase();
    let score = 0;
    for (const t of terms) {
      if (title.includes(t)) score += 3;
      else if (body.includes(t)) score += 1;
      else {
        score = 0;
        break;
      }
    }
    if (score > 0) scored.push({ e, score });
  }
  return scored.sort((a, b) => b.score - a.score).map((s) => s.e);
}
