import { msg } from '@sampledge/i18n';
import type { ScreenKey } from './screens';

/**
 * The words and screens of the pages about one part of SampConnect. Every sentence here is
 * something a person can do today (docs/public-site.md → Rules); say "in beta" where the app does.
 * The opening scene of each page is in openings.tsx, its colours in app/site.css.
 */
export interface SitePage {
  slug: string;
  /** In menus, in the film between pages and as "up next". */
  name: string;
  /** One line under the name in the menu. */
  line: string;
  /** For search engines and shared links: under 60 and 160 characters. */
  seo: { title: string; description: string };
  h1: string;
  lead: string;
  /** The story next to the phone: one screen for each step. */
  storyTitle: string;
  story: readonly { title: string; body: string; screen: ScreenKey }[];
  moreTitle: string;
  more: readonly { title: string; body: string }[];
  next: string;
}

export const FEATURE_PAGES: readonly SitePage[] = [
  {
    slug: 'communication',
    name: msg('Communication'),
    line: msg('Chat, voice and video'),
    seo: {
      title: msg('Chat, voice and video calling app'),
      description: msg(
        'Private chats, groups, voice notes and HD voice and video calls in one communication platform. Messages wait on your device when the network drops.',
      ),
    },
    h1: msg('Every way to say it'),
    lead: msg(
      'A quick message, a voice note, a call with everyone’s face on screen. SampConnect keeps them in one conversation, so you never ask “where did we talk about that?”',
    ),
    storyTitle: msg('One conversation, from first word to last wave'),
    story: [
      {
        title: msg('Start with a message'),
        body: msg(
          'Write, react, reply in a thread, send files or a poll. Ticks tell you honestly whether it was sent, delivered or read.',
        ),
        screen: 'chat',
      },
      {
        title: msg('Turn it into a call'),
        body: msg(
          'One press and the whole group is in. Share your screen, raise a hand, take notes together, or join as your own 3D avatar.',
        ),
        screen: 'call',
      },
      {
        title: msg('Find it again'),
        body: msg(
          'People, groups and channels share one inbox, newest first. Search finds the message, the file or the person.',
        ),
        screen: 'messages',
      },
      {
        title: msg('Keep the small talk going'),
        body: msg(
          'Ideas to break the ice, greeting cards, stickers and a game to play right there in the chat.',
        ),
        screen: 'group',
      },
    ],
    moreTitle: msg('The details that matter'),
    more: [
      {
        title: msg('Works through bad network'),
        body: msg('Messages are kept on your device first and go out in order when you are back.'),
      },
      {
        title: msg('Your own look'),
        body: msg('Themes for every chat, for all chats or just one, on every device.'),
      },
      {
        title: msg('Noise cancelling'),
        body: msg('Calls clean up the sound around you on your own device.'),
      },
      {
        title: msg('Send later'),
        body: msg('Write now and choose when it arrives.'),
      },
      {
        title: msg('Messages that disappear'),
        body: msg('View once, or gone after the time you set.'),
      },
      {
        title: msg('Translate a message'),
        body: msg(
          'Read it in your language, with the original kept beside it, where it is set up.',
        ),
      },
    ],
    next: 'networking',
  },
  {
    slug: 'networking',
    name: msg('Social networking'),
    line: msg('People, posts and stories'),
    seo: {
      title: msg('Professional and social networking app'),
      description: msg(
        'Find people by name, skill, company or city. Connect, follow, and share posts, stories and articles on a networking platform where you choose who sees what.',
      ),
    },
    h1: msg('The right person is closer than you think'),
    lead: msg(
      'Look someone up by name, skill, company or city. Say hello, follow what they share, and let a first message grow into something more.',
    ),
    storyTitle: msg('From stranger to someone you call'),
    story: [
      {
        title: msg('Meet someone new'),
        body: msg(
          'Network shows people one at a time, as people and not as rows in a list. Search and filters are there when you know who you want.',
        ),
        screen: 'people',
      },
      {
        title: msg('See what they care about'),
        body: msg(
          'Posts, photos, reels, polls and articles from people you follow, in an order you can change.',
        ),
        screen: 'feed',
      },
      {
        title: msg('Be yourself, your way'),
        body: msg(
          'Make a 3D avatar with your face shape, hair and clothes, or use a photo. Your profile can show a work side and a social side.',
        ),
        screen: 'avatar',
      },
      {
        title: msg('Start talking'),
        body: msg('A connection is a chat away. No second app, no exchange of numbers needed.'),
        screen: 'chess-invite',
      },
    ],
    moreTitle: msg('You stay in charge'),
    more: [
      {
        title: msg('Privacy, field by field'),
        body: msg('Choose who sees your photo, birthday, phone number or last seen.'),
      },
      {
        title: msg('A private account'),
        body: msg('People ask before they can follow you.'),
      },
      {
        title: msg('Stories for some, not all'),
        body: msg('Share with everyone, your connections, or a small circle.'),
      },
      {
        title: msg('Block and report'),
        body: msg('On every profile. A blocked person can’t message, call or see you.'),
      },
      {
        title: msg('A card to scan'),
        body: msg('Show your QR code and people open your public card in a second.'),
      },
      {
        title: msg('Work stays at work'),
        body: msg('Nothing from your company’s workspace appears on your network profile.'),
      },
    ],
    next: 'communities',
  },
  {
    slug: 'communities',
    name: msg('Communities'),
    line: msg('Groups around one interest'),
    seo: {
      title: msg('Online community platform for shared interests'),
      description: msg(
        'Join public communities or start your own. Announcements, topic groups, members and clear rules, on an online community platform with chat and calls built in.',
      ),
    },
    h1: msg('Find your kind of people'),
    lead: msg(
      'Runners before breakfast, chess after work, one book a month. A community brings people together around the thing they love, wherever they live or work.',
    ),
    storyTitle: msg('A place, not just a group chat'),
    story: [
      {
        title: msg('Look around'),
        body: msg(
          'Search the public communities, read what each one is for and join with one press.',
        ),
        screen: 'communities',
      },
      {
        title: msg('Talk in small rooms'),
        body: msg(
          'Announcements stay readable because talk has its own groups. Open one for every topic your people care about.',
        ),
        screen: 'group',
      },
      {
        title: msg('Share what you made'),
        body: msg('Photos, polls, events and posts bring quiet members in.'),
        screen: 'feed',
      },
      {
        title: msg('Play together'),
        body: msg('Challenge the whole group and see who leads the board this week.'),
        screen: 'games-today',
      },
    ],
    moreTitle: msg('Good company needs good rules'),
    more: [
      {
        title: msg('Public or private'),
        body: msg('Open to everyone, or people ask first. You decide.'),
      },
      {
        title: msg('Rules on the door'),
        body: msg('Write them once and every new member reads them.'),
      },
      {
        title: msg('Helpers'),
        body: msg('Give people you trust a role, so you are not alone with the work.'),
      },
      {
        title: msg('A page to share'),
        body: msg('Every public community has its own address to send to friends.'),
      },
      {
        title: msg('Checked for safety'),
        body: msg('Written posts and messages pass our own safety rules before others see them.'),
      },
      {
        title: msg('For companies too'),
        body: msg('Community Hub gives a workspace its own channels, feed and announcements.'),
      },
    ],
    next: 'gaming',
  },
  {
    slug: 'gaming',
    name: msg('Gaming and rewards'),
    line: msg('Play alone or together'),
    seo: {
      title: msg('Online gaming community with free games'),
      description: msg(
        'Chess in 3D, racing, puzzles, trivia and brain games. Play alone, against the computer or with friends, and climb the boards of an online gaming community.',
      ),
    },
    h1: msg('Five minutes. One more round.'),
    lead: msg(
      'Races, board games, puzzles and brain training, made for SampConnect and ready in your browser or on your phone. Nothing to buy to win.',
    ),
    storyTitle: msg('Pick a game, pick a friend'),
    story: [
      {
        title: msg('Your player card'),
        body: msg(
          'Rank, wins and streaks in one place. Your progress follows you to every device.',
        ),
        screen: 'games',
      },
      {
        title: msg('Play against the computer'),
        body: msg(
          'From Beginner to very hard, you choose the level. Chess comes on a 3D board you can turn.',
        ),
        screen: 'chess',
      },
      {
        title: msg('Race for it'),
        body: msg('City Circuit, Neon Rush and more run in 3D without installing anything.'),
        screen: 'race',
      },
      {
        title: msg('Train your brain'),
        body: msg(
          'Brain Arena has memory, logic, maths, typing and geography, with a daily practice and battles.',
        ),
        screen: 'brain',
      },
    ],
    moreTitle: msg('Fair fun'),
    more: [
      {
        title: msg('Invite from any chat'),
        body: msg('The game opens for both of you, and the result stays in the conversation.'),
      },
      {
        title: msg('Talk while you play'),
        body: msg('Every room has its own chat and quick reactions.'),
      },
      {
        title: msg('Daily challenges'),
        body: msg('The same for everyone, new every day.'),
      },
      {
        title: msg('Tournaments'),
        body: msg('A weekly cup, cups and a season to play for.'),
      },
      {
        title: msg('Streaks with friends'),
        body: msg('A small flame that grows when you keep coming back.'),
      },
      {
        title: msg('SampCoins have no cash value'),
        body: msg(
          'They are for fun and rewards in the app. You can’t buy them, and you can’t cash them out.',
        ),
      },
    ],
    next: 'digital-notebook',
  },
  {
    slug: 'digital-notebook',
    name: msg('Digital notebook'),
    line: msg('Notes, pages and lists'),
    seo: {
      title: msg('Digital notebook app for notes and lists'),
      description: msg(
        'A digital notebook with sections, pages, checklists, voice notes and templates. Private until you share it, saved as you type, on your computer and phone.',
      ),
    },
    h1: msg('A page for every thought'),
    lead: msg(
      'Notebooks with coloured covers, sections and pages. Write the plan, tick the list, highlight the good line, and find all of it next year.',
    ),
    storyTitle: msg('From scribble to shared plan'),
    story: [
      {
        title: msg('Write like on paper'),
        body: msg('Headings, checklists, tables, pictures and highlights. It saves as you type.'),
        screen: 'note',
      },
      {
        title: msg('Give it a home'),
        body: msg(
          'Put pages in sections and sections in notebooks. Drag them when your mind changes.',
        ),
        screen: 'notebooks',
      },
      {
        title: msg('Keep what you read'),
        body: msg('Lines you mark in a book come to My Notes, with the page they came from.'),
        screen: 'mynotes',
      },
      {
        title: msg('Turn notes into days'),
        body: msg(
          'My Journey keeps your habits, goals and journal beside your notes, just for you.',
        ),
        screen: 'journey',
      },
    ],
    moreTitle: msg('Made to be trusted'),
    more: [
      {
        title: msg('Private until you share'),
        body: msg('A note belongs to you. An admin can set rules, but can’t open it.'),
      },
      {
        title: msg('Speak a note'),
        body: msg('Say it, and the words are written down for you to check.'),
      },
      {
        title: msg('Templates'),
        body: msg('Meetings, plans, trackers and more, so the page is never empty.'),
      },
      {
        title: msg('Earlier versions'),
        body: msg('Go back to how a page looked before.'),
      },
      {
        title: msg('Write together'),
        body: msg('Share a page or a notebook and work on it at the same time.'),
      },
      {
        title: msg('Take it with you'),
        body: msg('Download as PDF, Word, HTML, Markdown or plain text.'),
      },
    ],
    next: 'e-books',
  },
  {
    slug: 'e-books',
    name: msg('E-books and articles'),
    line: msg('A free library'),
    seo: {
      title: msg('Free e-books and articles to read online'),
      description: msg(
        'Read free e-books in many languages, mark lines, take notes and follow daily news from open sources. An e-book and learning platform inside SampConnect.',
      ),
    },
    h1: msg('The library is open all night'),
    lead: msg(
      'Classics, epics, comics and learning books, free to read. Some open right here with highlights and notes, others on the site of the library that keeps them.',
    ),
    storyTitle: msg('Choose a cover and start'),
    story: [
      {
        title: msg('Walk along the shelves'),
        body: msg('By language, subject, age or the mood you are in.'),
        screen: 'bookshelf',
      },
      {
        title: msg('See what you are in for'),
        body: msg('Chapters, language and how long it takes, before you turn the first page.'),
        screen: 'book',
      },
      {
        title: msg('Read in peace'),
        body: msg(
          'Choose the letters, the size and the paper. Your place is kept, on every device.',
        ),
        screen: 'reader',
      },
      {
        title: msg('Keep the good lines'),
        body: msg('Mark them in colour, add a thought, and find them in My Notes.'),
        screen: 'mynotes',
      },
    ],
    moreTitle: msg('More to read'),
    more: [
      {
        title: msg('Daily News'),
        body: msg(
          'Headlines from free, open sources. The source and the date stand with every story.',
        ),
      },
      {
        title: msg('Your own topics'),
        body: msg('Pick languages, countries and subjects, and the page follows you.'),
      },
      {
        title: msg('Articles by people'),
        body: msg('Members write articles too. Follow an author and theirs come to your feed.'),
      },
      {
        title: msg('My Reading'),
        body: msg('Saved stories, started books and finished ones in one place.'),
      },
      {
        title: msg('Books in your language'),
        body: msg('Hindi, English, French, Spanish and many more.'),
      },
      {
        title: msg('Honest about rights'),
        body: msg('Every book shows where it comes from and under which licence it is free.'),
      },
    ],
    next: 'learning',
  },
  {
    slug: 'learning',
    name: msg('Learning Hub'),
    line: msg('The world, space and languages'),
    seo: {
      title: msg('Learning hub: world, space and languages'),
      description: msg(
        'Turn a 3D globe, fly through the solar system, explore 18 subjects with quizzes and learn a language. A knowledge sharing platform for curious people.',
      ),
    },
    h1: msg('Curious? Start anywhere.'),
    lead: msg(
      'Turn the Earth and open any country. Fly to Saturn. Learn to say hello in a new language. Ten minutes here beat an hour of scrolling.',
    ),
    storyTitle: msg('Where do you want to go today?'),
    story: [
      {
        title: msg('Around the world'),
        body: msg(
          'Every country has its page: cities, food, clocks, history and sights, each with a source.',
        ),
        screen: 'globe',
      },
      {
        title: msg('Out into space'),
        body: msg('See where the planets are today and travel between them at your own speed.'),
        screen: 'solar',
      },
      {
        title: msg('One fact at a time'),
        body: msg('Cards you turn over, from money to music. The source is on the back.'),
        screen: 'facts',
      },
      {
        title: msg('Into a new language'),
        body: msg(
          'Listen, read, build sentences and speak. French, Hindi, English and Spanish are open in beta.',
        ),
        screen: 'courses',
      },
    ],
    moreTitle: msg('Learning that stays'),
    more: [
      {
        title: msg('18 subjects'),
        body: msg('Science, history, oceans, money, the mind and more, in short steps.'),
      },
      {
        title: msg('Quizzes'),
        body: msg('Daily, weekly or by subject, marked fairly on the server.'),
      },
      {
        title: msg('A certificate'),
        body: msg('Finish a subject’s journey and get one with your name.'),
      },
      {
        title: msg('The same for everyone'),
        body: msg('Every country has the same map and the same depth, wherever you live.'),
      },
      {
        title: msg('Nothing made up'),
        body: msg('When we don’t have a checked answer, the page says so.'),
      },
      {
        title: msg('Just for you'),
        body: msg('What you learn and how you score is private.'),
      },
    ],
    next: 'work',
  },
  {
    slug: 'avatar-studio',
    name: msg('3D Avatar Studio'),
    line: msg('You, in any look you like'),
    seo: {
      title: msg('3D Avatar Studio: make your own avatar'),
      description: msg(
        'Make a realistic 3D avatar with your own face, hair and clothes, from a sari to a cape. Let it dance, use it as your photo or wear it in calls.',
      ),
    },
    h1: msg('Today, be anyone'),
    lead: msg(
      'Start with a person and change everything: the face, the hair, a sari, a suit, a pair of wings. Then let yourself dance.',
    ),
    storyTitle: msg('From hello to hero in five minutes'),
    story: [
      {
        title: msg('Pick where to start'),
        body: msg('Somebody close to you, or a character with fire, wings or a sword.'),
        screen: 'avatar-people',
      },
      {
        title: msg('Get the face right'),
        body: msg(
          'Skin, eyes, 28 hairstyles and 10 beards. Turn the head and come closer while you choose.',
        ),
        screen: 'avatar-hair',
      },
      {
        title: msg('Dress for the occasion'),
        body: msg('165 pieces of clothing, shoes and accessories in every colour.'),
        screen: 'avatar-studio',
      },
      {
        title: msg('Choose your stage'),
        body: msg('22 places, from a quiet beach to a wall of lamps, and 29 poses to fill them.'),
        screen: 'avatar-scene',
      },
    ],
    moreTitle: msg('And then, take it with you'),
    more: [
      {
        title: msg('In your calls'),
        body: msg('Camera off? Your 3D self takes your seat.'),
      },
      {
        title: msg('In your chats'),
        body: msg('Greetings and stickers with your own face and your own words.'),
      },
      {
        title: msg('As your photo'),
        body: msg('One press, and it is your profile picture.'),
      },
      {
        title: msg('Saved looks'),
        body: msg('Keep up to 20 looks and go back to an older one whenever you like.'),
      },
      {
        title: msg('Photo and film'),
        body: msg('Take a picture on the stage, or a clip of five seconds.'),
      },
      {
        title: msg('You decide who sees it'),
        body: msg('Everyone, your connections, or nobody yet.'),
      },
    ],
    next: 'jobs',
  },
  {
    slug: 'jobs',
    name: msg('Jobs'),
    line: msg('Find work, or find people'),
    seo: {
      title: msg('Find a job or hire, without a CV upload'),
      description: msg(
        'Search jobs by skill, company and city, see pay and place, and apply inside SampConnect without uploading a CV. Hiring? Post a job in seven short steps.',
      ),
    },
    h1: msg('Your next job knows where to find you'),
    lead: msg(
      'Look for work with the pay and the place in plain sight, apply in a few steps, and talk to the person who hires. No CV to upload.',
    ),
    storyTitle: msg('From looking to talking'),
    story: [
      {
        title: msg('Look around'),
        body: msg('Search by job, skill, company or city, and take filters away one by one.'),
        screen: 'jobs',
      },
      {
        title: msg('See what fits'),
        body: msg('“For you” tells you why a job is there, such as a skill you both named.'),
        screen: 'job-list',
      },
      {
        title: msg('Read it once, know it all'),
        body: msg('Pay when it is told, place, skills and the last day to apply, all at the top.'),
        screen: 'job-open',
      },
      {
        title: msg('Or sit on the other side'),
        body: msg(
          'Post a job in seven short steps. Read the applications, take notes and invite people to an interview.',
        ),
        screen: 'job-hire',
      },
    ],
    moreTitle: msg('Fair for both sides'),
    more: [
      {
        title: msg('Nothing to upload'),
        body: msg('You answer a few questions instead of sending a CV file around.'),
      },
      {
        title: msg('You know where you stand'),
        body: msg('“Viewed” appears only when your application was really opened.'),
      },
      {
        title: msg('Nobody may ask for money'),
        body: msg('Questions about fees, bank details or identity papers are refused.'),
      },
      {
        title: msg('No filter for gender or age'),
        body: msg('People are found by what they can do.'),
      },
      {
        title: msg('Change your mind'),
        body: msg('Take an application back, and what you wrote is deleted.'),
      },
      {
        title: msg('Your eyes only'),
        body: msg('An application is seen by you and by the person who posted the job.'),
      },
    ],
    next: 'broadcasting',
  },
  {
    slug: 'broadcasting',
    name: msg('Business broadcasting'),
    line: msg('One message, every customer'),
    seo: {
      title: msg('Business broadcasts people agreed to'),
      description: msg(
        'Send one message to every customer who said yes: on SampConnect, and by email, SMS or WhatsApp through your own accounts. See who read, clicked and answered.',
      ),
    },
    h1: msg('Say it once. Reach everyone who said yes.'),
    lead: msg(
      'A new collection, a changed opening time, an invitation. Write it once, choose who should hear it, and watch the answers arrive.',
    ),
    storyTitle: msg('From a thought to a full inbox'),
    story: [
      {
        title: msg('Choose who should hear it'),
        body: msg(
          'Lists you keep, or groups that fill themselves by tag, city or stage. You see how many people a message reaches, and why the others are left out.',
        ),
        screen: 'broadcast-people',
      },
      {
        title: msg('Write it, or start from a template'),
        body: msg(
          'Put in the first name, add buttons to answer with, and send a test to your own team before anyone else sees it.',
        ),
        screen: 'broadcast-text',
      },
      {
        title: msg('Send now, or at the right hour'),
        body: msg(
          'Pick a time, even in each customer’s own time zone, or let it repeat. A manager can approve it first.',
        ),
        screen: 'broadcasts',
      },
      {
        title: msg('Watch what comes back'),
        body: msg(
          'Sent, read, clicked and answered, while it happens. Whoever writes back is waiting in your Business Inbox.',
        ),
        screen: 'broadcast-result',
      },
    ],
    moreTitle: msg('Welcome messages, not noise'),
    more: [
      {
        title: msg('Only with a yes'),
        body: msg(
          'Offers go to people who agreed to them. It is checked again right before every message.',
        ),
      },
      {
        title: msg('One press to stop'),
        body: msg('Every customer can leave at any time, and stays out until they return.'),
      },
      {
        title: msg('Never too often'),
        body: msg('You set how many messages one person may get in a week.'),
      },
      {
        title: msg('Your own accounts'),
        body: msg(
          'Email, SMS and WhatsApp go out through services you connect once. SampConnect needs nothing extra.',
        ),
      },
      {
        title: msg('A friendly reminder'),
        body: msg('Up to three, only to people who have not answered yet.'),
      },
      {
        title: msg('In calm portions'),
        body: msg('Send to a hundred people, wait a little, then go on by itself.'),
      },
    ],
    next: 'automation',
  },
  {
    slug: 'automation',
    name: msg('Campaigns and automation'),
    line: msg('Plan it once, let it run'),
    seo: {
      title: msg('Campaigns and marketing automation'),
      description: msg(
        'Plan campaigns on one calendar and let workflows follow up: welcome new customers, wait, ask, remind and tell your team. Built from blocks, tested before it starts.',
      ),
    },
    h1: msg('Customers hear from you, even on your day off'),
    lead: msg(
      'A new customer gets a welcome. Someone who clicked gets an answer. And you see on one calendar what is on and what it brought.',
    ),
    storyTitle: msg('Plan, build, let go'),
    story: [
      {
        title: msg('Give it a name and a goal'),
        body: msg(
          'A festival sale, a launch, an event. A campaign holds its messages, links and workflows together and counts towards one goal.',
        ),
        screen: 'campaigns',
      },
      {
        title: msg('See the whole month'),
        body: msg(
          'Every campaign has its colour on the calendar, so two big offers never land on the same day by accident.',
        ),
        screen: 'campaign-calendar',
      },
      {
        title: msg('Build the next steps from blocks'),
        body: msg(
          'When this happens, send that, wait two days, then ask: did they answer? Yes goes one way, no goes the other.',
        ),
        screen: 'automation-flow',
      },
      {
        title: msg('Know what it brought'),
        body: msg(
          'Messages read, links opened, QR codes scanned, customers won. Put campaigns side by side and keep what worked.',
        ),
        screen: 'reports',
      },
    ],
    moreTitle: msg('Small things that save a day'),
    more: [
      {
        title: msg('Ready-made workflows'),
        body: msg('Six to start from, such as a welcome for new customers. Change any word.'),
      },
      {
        title: msg('Try it on one person'),
        body: msg('A test shows every step before a real customer is in it.'),
      },
      {
        title: msg('Many ways to begin'),
        body: msg(
          'A new contact, a tag, an order, a birthday, a click, or a customer who went quiet.',
        ),
      },
      {
        title: msg('Your team is part of it'),
        body: msg('A step can give a colleague a task, or tell them it is their turn.'),
      },
      {
        title: msg('Links and QR codes'),
        body: msg('Make them for a poster or a post, and count every visit and scan.'),
      },
      {
        title: msg('Back to an older version'),
        body: msg('Each change is kept. If the new one is worse, bring back the old one.'),
      },
    ],
    next: 'work',
  },
];

export const featurePage = (slug: string) => FEATURE_PAGES.find((p) => p.slug === slug);

/** The pages of the three worlds (world-page.tsx), first in the menu. */
export const WORLD_PAGES = [
  {
    slug: 'work',
    name: msg('Work'),
    line: msg('Chat, calls, projects, decisions'),
    seo: {
      title: msg('Work: team chat, calls and projects'),
      description: msg(
        'Team chat, video calls, calendar, projects, tasks, approvals, notes and analytics in one app. See the real screens and everything your team can do.',
      ),
    },
    h1: msg('Work that talks to itself'),
    lead: msg(
      'The chat knows the project, the project knows the task, and the task knows who said yes. Your team finally sits in one room.',
    ),
    next: 'connect',
  },
  {
    slug: 'connect',
    name: msg('Connect'),
    line: msg('Friends, games, jobs, learning'),
    seo: {
      title: msg('Connect: friends, games, jobs and more'),
      description: msg(
        'Meet people, join communities, play games, build a 3D avatar, find a job, read and learn. See everything the social side of SampConnect has for you.',
      ),
    },
    h1: msg('Life is better with company'),
    lead: msg(
      'Old friends, new faces, a game at midnight, a job you did not expect. This is the side of SampConnect that belongs to you.',
    ),
    next: 'business',
  },
  {
    slug: 'business',
    name: msg('Business'),
    line: msg('Broadcasts, automation, shop'),
    seo: {
      title: msg('Business: broadcasts, automation, CRM'),
      description: msg(
        'Broadcasts, campaigns, automation, chatbot, CRM, shop, orders, bookings, loyalty and tickets: run the whole conversation with your customers in one app.',
      ),
    },
    h1: msg('Every customer, one conversation'),
    lead: msg(
      'Invite them with a broadcast, answer them in one inbox, sell to them in your own shop and give them a reason to come back.',
    ),
    next: 'broadcasting',
  },
] as const;

/** The pages that are not about one part of the app, in the order of the menu. */
export const MAIN_PAGES = [
  {
    slug: 'discover',
    name: msg('Discover SampConnect'),
    line: msg('The whole app in one reel'),
    seo: {
      title: msg('Discover the all-in-one social app'),
      description: msg(
        'Walk through the real screens of SampConnect: chat, calls, people, games, notes, books and learning, together in one social networking app.',
      ),
    },
  },
  {
    slug: 'features',
    name: msg('All features'),
    line: msg('Everything, on one page'),
    seo: {
      title: msg('Features for chat, calls, work and play'),
      description: msg(
        'Search every SampConnect feature and read what it does and how to start: messages, calls, meetings, tasks, notes, communities, games and learning.',
      ),
    },
  },
  {
    slug: 'about',
    name: msg('About SampConnect'),
    line: msg('What it is and who makes it'),
    seo: {
      title: msg('About the app and the people behind it'),
      description: msg(
        'SampConnect by Sampledge brings work, friends and business together in one app. Read what we believe in, how we build it and who it is for.',
      ),
    },
  },
  {
    slug: 'why-sampconnect',
    name: msg('Why SampConnect'),
    line: msg('What is different here'),
    seo: {
      title: msg('Why one app instead of many'),
      description: msg(
        'One account, one inbox and one place for chat, calls, people, notes, games and learning. See what changes when your apps work together.',
      ),
    },
  },
  {
    slug: 'ecosystem',
    name: msg('Our ecosystem'),
    line: msg('The products around it'),
    seo: {
      title: msg('The digital ecosystem around SampConnect'),
      description: msg(
        'SampForce, SampTrek, SampBidx, SampCrew, SampCode, Turn2Opinion and more: the products that belong together with SampConnect, and what each one is for.',
      ),
    },
  },
] as const;

/** Help, in the order of the menu. */
export const HELP_PAGES = [
  {
    slug: 'help',
    name: msg('Help Centre'),
    line: msg('Find an answer by topic'),
    seo: {
      title: msg('Help Centre: guides and support'),
      description: msg(
        'Help with your account, signing in, messages, calls, notes and privacy on SampConnect. Search the guides, read step by step answers or ask our team.',
      ),
    },
  },
  {
    slug: 'faqs',
    name: msg('FAQs'),
    line: msg('Short questions, short answers'),
    seo: {
      title: msg('Frequently asked questions'),
      description: msg(
        'Short answers to common questions about SampConnect: accounts, passwords, messages, calls, privacy, communities, notes and workspaces for companies.',
      ),
    },
  },
  {
    slug: 'contact',
    name: msg('Contact us'),
    line: msg('Write to our team'),
    seo: {
      title: msg('Contact us and get support'),
      description: msg(
        'Ask the SampConnect team a question, report a problem or get help with your account and sign-in. Chat with a person or send a request.',
      ),
    },
  },
  {
    slug: 'safety',
    name: msg('Security and privacy'),
    line: msg('What protects you, and the rules'),
    seo: {
      title: msg('Security, privacy and community rules'),
      description: msg(
        'How SampConnect protects people: privacy choices, blocking and reporting, two-step sign-in, community rules, safety checks and what we don’t promise.',
      ),
    },
  },
] as const;

export const ALL_PAGES = [...WORLD_PAGES, ...MAIN_PAGES, ...FEATURE_PAGES, ...HELP_PAGES];
