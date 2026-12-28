import { z } from 'zod';
import { creativeLibrary } from './creative-library.js';

/**
 * Greeting cards: ready-made cards for festivals and occasions that people send in any chat.
 *
 * A greeting is an ordinary text message: `content.text` is the message (so search,
 * notifications, forwarding, editing and older apps all keep working) and
 * `metadata.greeting` says how to draw it (occasion, style, headline, who it is for).
 * Sending goes through the normal outbox, so it works offline and syncs like any message.
 * The artwork is original SVG drawn by `greetingCardLook()` in @sampledge/design-tokens.
 */

export const GREETING_CATEGORIES = [
  { id: 'india', name: 'Festivals of India' },
  { id: 'world', name: 'Festivals around the world' },
  { id: 'days', name: 'Special days' },
  { id: 'life', name: 'Life moments' },
  { id: 'work', name: 'At work' },
  { id: 'care', name: 'Care and support' },
  { id: 'seasons', name: 'Seasons' },
] as const;
export type GreetingCategory = (typeof GREETING_CATEGORIES)[number]['id'];
const CATEGORY_IDS = GREETING_CATEGORIES.map((c) => c.id) as [
  GreetingCategory,
  ...GreetingCategory[],
];
export const GreetingCategorySchema = z.enum(CATEGORY_IDS);

export const GREETING_TONES = [
  { id: 'warm', name: 'Warm' },
  { id: 'formal', name: 'For colleagues and clients' },
  { id: 'playful', name: 'Playful' },
  { id: 'poetic', name: 'Poetic' },
] as const;
export type GreetingTone = (typeof GREETING_TONES)[number]['id'];

export const GREETING_STYLES = [
  { id: 'radiant', name: 'Radiant', description: 'Rich colour and a soft glow' },
  { id: 'elegant', name: 'Elegant', description: 'Ivory paper with a gold frame' },
  { id: 'festive', name: 'Festive', description: 'Bright patterns and confetti' },
  { id: 'minimal', name: 'Minimal', description: 'Calm, clean and simple' },
  { id: 'midnight', name: 'Midnight', description: 'Deep night sky with gold light' },
] as const;
export type GreetingStyleId = (typeof GREETING_STYLES)[number]['id'];
const STYLE_IDS = GREETING_STYLES.map((s) => s.id) as [GreetingStyleId, ...GreetingStyleId[]];
export const GreetingStyleIdSchema = z.enum(STYLE_IDS);

export interface GreetingMessage {
  tone: GreetingTone;
  text: string;
}

export interface GreetingOccasion {
  id: string;
  name: string;
  category: GreetingCategory;
  emoji: string;
  /** Months (1–12) it usually falls in, for "Coming up". Empty = any time. */
  months: readonly number[];
  /** Headline options; the first is the default. */
  titles: readonly string[];
  /** Message options in several tones. */
  messages: readonly GreetingMessage[];
  /** Extra words people may search for. */
  keywords?: readonly string[];
  /** Muted, respectful artwork and no confetti (condolences). */
  quiet?: boolean;
}

const o = (x: GreetingOccasion) => x;

export const GREETING_OCCASIONS = [
  // ---------------- Festivals of India ----------------
  o({
    id: 'diwali',
    name: 'Diwali',
    category: 'india',
    emoji: '🪔',
    months: [10, 11],
    keywords: ['deepavali', 'festival of lights', 'lakshmi puja'],
    titles: ['Happy Diwali', 'Shubh Deepavali', 'Wishing you a bright Diwali'],
    messages: [
      {
        tone: 'warm',
        text: 'May every diya you light tonight bring a little more warmth into your home, and may the year ahead be full of laughter, good health and the people you love most. Happy Diwali to you and your family!',
      },
      {
        tone: 'formal',
        text: 'Wishing you and your loved ones a joyful and prosperous Diwali. Thank you for everything we have built together this year. May the festival of lights bring you success, peace and many reasons to celebrate.',
      },
      {
        tone: 'playful',
        text: 'Sweets: unlimited. Diets: on pause. Lights: on. Wishing you the sparkliest, tastiest, happiest Diwali yet. Save me a kaju katli!',
      },
      {
        tone: 'poetic',
        text: 'One small flame can chase away a whole night. This Diwali, may your heart find its light, your home its glow, and your dreams the courage to shine. Shubh Deepavali.',
      },
    ],
  }),
  o({
    id: 'holi',
    name: 'Holi',
    category: 'india',
    emoji: '🎨',
    months: [3],
    keywords: ['festival of colours', 'rang'],
    titles: ['Happy Holi', 'Rang Barse!', 'A colourful Holi to you'],
    messages: [
      {
        tone: 'warm',
        text: 'May your life be as bright as the colours in the air today, and as sweet as the gujiyas on the plate. Wishing you a Holi full of love, laughter and friends who never let you stay clean!',
      },
      {
        tone: 'formal',
        text: 'Warm wishes to you and your family on Holi. May this festival of colours bring fresh energy, new beginnings and great happiness to you and everyone around you.',
      },
      {
        tone: 'playful',
        text: 'Consider this your official warning: I am coming with gulaal. Happy Holi! Wear white at your own risk.',
      },
      {
        tone: 'poetic',
        text: 'Pink for joy, yellow for hope, green for new beginnings, blue for calm. May every colour of Holi find its way into your days. Bura na mano, Holi hai!',
      },
    ],
  }),
  o({
    id: 'raksha-bandhan',
    name: 'Raksha Bandhan',
    category: 'india',
    emoji: '🧵',
    months: [8],
    keywords: ['rakhi', 'brother', 'sister', 'sibling'],
    titles: ['Happy Raksha Bandhan', 'Happy Rakhi', 'To my favourite sibling'],
    messages: [
      {
        tone: 'warm',
        text: 'A thread so thin, and yet it holds a lifetime of fights, secrets, laughter and love. Thank you for always being in my corner. Happy Raksha Bandhan!',
      },
      {
        tone: 'formal',
        text: 'Wishing you and your family a happy Raksha Bandhan. May the bond of love and care between brothers and sisters keep growing stronger every year.',
      },
      {
        tone: 'playful',
        text: 'You still owe me for every time I didn’t tell Mom. The rakhi is a reminder. The gift is the payment. Happy Rakhi!',
      },
      {
        tone: 'poetic',
        text: 'We grew up side by side, and somewhere along the way you became my safest place. This thread is my promise: wherever life takes us, I am with you.',
      },
    ],
  }),
  o({
    id: 'janmashtami',
    name: 'Janmashtami',
    category: 'india',
    emoji: '🪈',
    months: [8, 9],
    keywords: ['krishna', 'gokulashtami', 'dahi handi'],
    titles: ['Happy Janmashtami', 'Jai Shri Krishna', 'Joyful Janmashtami'],
    messages: [
      {
        tone: 'warm',
        text: 'May the sweet melody of Krishna’s flute fill your home with joy, and may his blessings bring love, wisdom and mischief-filled happiness to your family. Happy Janmashtami!',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on the auspicious occasion of Janmashtami. May this festival bring peace, prosperity and happiness to you and your loved ones.',
      },
      {
        tone: 'playful',
        text: 'Hide the makhan, lock the matki, Kanha is on his way! Wishing you a fun-filled Janmashtami.',
      },
      {
        tone: 'poetic',
        text: 'At midnight a little light was born, and the world has been singing ever since. May that music find you today and stay with you always.',
      },
    ],
  }),
  o({
    id: 'ganesh-chaturthi',
    name: 'Ganesh Chaturthi',
    category: 'india',
    emoji: '🌼',
    months: [8, 9],
    keywords: ['ganpati', 'vinayaka', 'bappa'],
    titles: ['Happy Ganesh Chaturthi', 'Ganpati Bappa Morya!', 'Blessings this Ganesh Chaturthi'],
    messages: [
      {
        tone: 'warm',
        text: 'May Bappa remove every obstacle from your path, fill your home with modaks and laughter, and bless you with wisdom and good fortune. Ganpati Bappa Morya!',
      },
      {
        tone: 'formal',
        text: 'Wishing you and your family a blessed Ganesh Chaturthi. May this auspicious festival bring new beginnings, success and lasting happiness.',
      },
      {
        tone: 'playful',
        text: 'Bappa is home, the modaks are ready and the dhol is loud. Wishing you ten days of joy (and at least ten modaks a day)!',
      },
      {
        tone: 'poetic',
        text: 'With folded hands and an open heart, I wish you a path made clear, a mind made calm, and a home that is never short of sweetness.',
      },
    ],
  }),
  o({
    id: 'navratri',
    name: 'Navratri',
    category: 'india',
    emoji: '🥢',
    months: [9, 10],
    keywords: ['garba', 'dandiya', 'durga', 'nine nights'],
    titles: ['Happy Navratri', 'Shubh Navratri', 'Nine nights of joy'],
    messages: [
      {
        tone: 'warm',
        text: 'May the nine nights of Navratri bring you nine reasons to smile every day: strength, peace, health, love, courage, wisdom, success, joy and family. Shubh Navratri!',
      },
      {
        tone: 'formal',
        text: 'Warm wishes for a blessed Navratri. May the Goddess grant you and your family strength, prosperity and happiness in the year ahead.',
      },
      {
        tone: 'playful',
        text: 'Chaniya choli ready, dandiya sticks polished, sleep schedule cancelled. See you on the garba floor! Happy Navratri!',
      },
      {
        tone: 'poetic',
        text: 'Nine nights, a thousand lamps, and the steady rhythm of feet that dance as one. May this season fill you with light and leave you a little braver.',
      },
    ],
  }),
  o({
    id: 'durga-puja',
    name: 'Durga Puja',
    category: 'india',
    emoji: '🪷',
    months: [9, 10],
    keywords: ['pujo', 'bijoya', 'shubho', 'maa durga'],
    titles: ['Shubho Durga Puja', 'Happy Durga Puja', 'Shubho Bijoya'],
    messages: [
      {
        tone: 'warm',
        text: 'Wishing you pandal-hopping with your favourite people, endless bhog and adda, and Maa’s blessings for the whole year. Shubho Durga Puja!',
      },
      {
        tone: 'formal',
        text: 'Heartfelt wishes on Durga Puja. May Maa Durga bless you and your family with strength, wisdom and prosperity.',
      },
      {
        tone: 'playful',
        text: 'Five days, a hundred pandals, zero calories counted. Shubho Pujo! Let’s eat like there is no Dashami.',
      },
      {
        tone: 'poetic',
        text: 'The dhak is calling, the air smells of shiuli, and Maa has come home. May she leave you with courage enough for every season ahead.',
      },
    ],
  }),
  o({
    id: 'dussehra',
    name: 'Dussehra',
    category: 'india',
    emoji: '🏹',
    months: [10],
    keywords: ['vijayadashami', 'dasara', 'ravan'],
    titles: ['Happy Dussehra', 'Happy Vijayadashami', 'May goodness always win'],
    messages: [
      {
        tone: 'warm',
        text: 'May this Dussehra burn away every worry and leave room only for happiness, courage and new hope. Wishing you and your family a joyous Vijayadashami!',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on Dussehra. May the victory of good over evil inspire success and prosperity in all your endeavours.',
      },
      {
        tone: 'playful',
        text: 'Ravan had ten heads and still couldn’t win. You have one, and it’s brilliant. Happy Dussehra!',
      },
      {
        tone: 'poetic',
        text: 'Every year the effigy falls and the sky lights up, reminding us that the dark never wins for long. May your light always find its way.',
      },
    ],
  }),
  o({
    id: 'bhai-dooj',
    name: 'Bhai Dooj',
    category: 'india',
    emoji: '🍬',
    months: [10, 11],
    keywords: ['bhau beej', 'bhai phonta', 'sibling'],
    titles: ['Happy Bhai Dooj', 'For my sibling, with love'],
    messages: [
      {
        tone: 'warm',
        text: 'Thank you for being my protector, my partner in crime and my forever friend. Wishing you a long, happy and healthy life. Happy Bhai Dooj!',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on Bhai Dooj to you and your family. May the love between siblings bring joy to your home today and always.',
      },
      {
        tone: 'playful',
        text: 'Tilak: done. Sweets: done. Gift: pending. Happy Bhai Dooj! (I’m keeping track.)',
      },
      {
        tone: 'poetic',
        text: 'A tilak on the forehead, a prayer in the heart, and a bond that time only makes deeper. May every road you take lead you safely home.',
      },
    ],
  }),
  o({
    id: 'chhath-puja',
    name: 'Chhath Puja',
    category: 'india',
    emoji: '🌅',
    months: [10, 11],
    keywords: ['chhath', 'surya', 'chhathi maiya'],
    titles: ['Happy Chhath Puja', 'Blessings this Chhath'],
    messages: [
      {
        tone: 'warm',
        text: 'May Chhathi Maiya and the rising sun bless your family with good health, happiness and prosperity. Happy Chhath Puja!',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on the sacred occasion of Chhath Puja. May the Sun God bless you with energy, health and success.',
      },
      {
        tone: 'playful',
        text: 'Thekua for me, blessings for you, and early mornings for everyone. Happy Chhath Puja!',
      },
      {
        tone: 'poetic',
        text: 'Standing in the water as the sky turns gold, a whole family prays as one. May that light rise for you every morning.',
      },
    ],
  }),
  o({
    id: 'makar-sankranti',
    name: 'Makar Sankranti',
    category: 'india',
    emoji: '🪁',
    months: [1],
    keywords: ['sankranti', 'uttarayan', 'kite', 'til gul'],
    titles: ['Happy Makar Sankranti', 'Happy Uttarayan', 'Til gul ghya, god god bola'],
    messages: [
      {
        tone: 'warm',
        text: 'May your kite fly high, your days grow brighter and your life be as sweet as til and gud. Happy Makar Sankranti!',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on Makar Sankranti. As the sun begins its northward journey, may it bring warmth, growth and success to you and your family.',
      },
      {
        tone: 'playful',
        text: 'Wishing you a sky full of kites and a manja that never gets cut. Kai po che! Happy Sankranti!',
      },
      {
        tone: 'poetic',
        text: 'The days grow longer, the sky fills with colour, and a new season of harvest begins. May all you have sown come back to you in abundance.',
      },
    ],
  }),
  o({
    id: 'pongal',
    name: 'Pongal',
    category: 'india',
    emoji: '🍚',
    months: [1],
    keywords: ['thai pongal', 'harvest', 'tamil'],
    titles: ['Happy Pongal', 'Iniya Pongal Nalvazhthukkal'],
    messages: [
      {
        tone: 'warm',
        text: 'May your home overflow with joy just like the sweet pongal in the pot, and may this harvest bring you health, love and plenty. Happy Pongal!',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on Pongal. May this harvest festival bring prosperity, happiness and success to you and your family.',
      },
      {
        tone: 'playful',
        text: 'Pongalo pongal! May the pot boil over, the sugarcane be sweet and the holidays be long.',
      },
      {
        tone: 'poetic',
        text: 'Kolam at the door, sugarcane by the wall, and the first rice of the season rising in the pot. May gratitude fill your home the way it fills this day.',
      },
    ],
  }),
  o({
    id: 'lohri',
    name: 'Lohri',
    category: 'india',
    emoji: '🔥',
    months: [1],
    keywords: ['bonfire', 'punjab', 'harvest'],
    titles: ['Happy Lohri', 'Lohri di lakh lakh vadhaiyan'],
    messages: [
      {
        tone: 'warm',
        text: 'May the warmth of the Lohri fire keep your heart cosy all year, and may your home be full of happiness, rewari and gajak. Happy Lohri!',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on Lohri. May this harvest festival bring you and your family prosperity, health and happiness.',
      },
      {
        tone: 'playful',
        text: 'Popcorn in the fire, peanuts in the pocket, bhangra in the feet. Happy Lohri! Balle balle!',
      },
      {
        tone: 'poetic',
        text: 'Gather close, the night is cold and the fire is bright. May this flame burn away the old and light the way for everything new.',
      },
    ],
  }),
  o({
    id: 'baisakhi',
    name: 'Baisakhi',
    category: 'india',
    emoji: '🌾',
    months: [4],
    keywords: ['vaisakhi', 'harvest', 'punjab', 'khalsa'],
    titles: ['Happy Baisakhi', 'Happy Vaisakhi'],
    messages: [
      {
        tone: 'warm',
        text: 'May the golden fields of Baisakhi bring a rich harvest of happiness, success and good health into your life. Happy Vaisakhi to you and your family!',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on Baisakhi. May this new season bring prosperity and fresh opportunities to you and your loved ones.',
      },
      {
        tone: 'playful',
        text: 'Dhol on, bhangra mode activated. Wishing you a Baisakhi as energetic as a wedding sangeet!',
      },
      {
        tone: 'poetic',
        text: 'Wheat bowing gold in the sun, drums calling across the fields. May your hard work always come home to you as a harvest.',
      },
    ],
  }),
  o({
    id: 'onam',
    name: 'Onam',
    category: 'india',
    emoji: '🌸',
    months: [8, 9],
    keywords: ['kerala', 'pookalam', 'sadya', 'thiruvonam'],
    titles: ['Happy Onam', 'Onashamsakal'],
    messages: [
      {
        tone: 'warm',
        text: 'May your pookalam be bright, your sadya be generous and your home be full of people you love. Happy Onam!',
      },
      {
        tone: 'formal',
        text: 'Warm Onam wishes to you and your family. May this festival bring prosperity, harmony and happiness to your home.',
      },
      {
        tone: 'playful',
        text: 'Twenty-six dishes, one banana leaf, zero regrets. Happy Onam! Save some payasam for me.',
      },
      {
        tone: 'poetic',
        text: 'Petal by petal, the pookalam grows, the way good days do, one small joy at a time. May Mahabali find your home overflowing.',
      },
    ],
  }),
  o({
    id: 'ugadi-gudi-padwa',
    name: 'Ugadi and Gudi Padwa',
    category: 'india',
    emoji: '🌿',
    months: [3, 4],
    keywords: ['ugadi', 'gudi padwa', 'new year', 'cheti chand', 'navreh'],
    titles: ['Happy Ugadi', 'Happy Gudi Padwa', 'A happy new year to you'],
    messages: [
      {
        tone: 'warm',
        text: 'May this new year bring you a little of every flavour: sweetness, spice and plenty of joy, just like the Ugadi pachadi. Wishing you a wonderful year ahead!',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on Ugadi and Gudi Padwa. May the new year bring you good health, new opportunities and lasting success.',
      },
      {
        tone: 'playful',
        text: 'New year, new mango leaves, same wonderful you. Happy Ugadi and Gudi Padwa!',
      },
      {
        tone: 'poetic',
        text: 'A gudi raised high, fresh leaves at the door, and a new year waiting like an open page. May you write something beautiful on it.',
      },
    ],
  }),
  o({
    id: 'maha-shivratri',
    name: 'Maha Shivratri',
    category: 'india',
    emoji: '🌙',
    months: [2, 3],
    keywords: ['shiva', 'shivratri', 'mahadev'],
    titles: ['Happy Maha Shivratri', 'Har Har Mahadev'],
    messages: [
      {
        tone: 'warm',
        text: 'May Mahadev bless you with strength, calm and courage, and may this sacred night bring peace to your heart and home. Happy Maha Shivratri!',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on Maha Shivratri. May this auspicious night bring you and your family peace, health and prosperity.',
      },
      {
        tone: 'playful',
        text: 'Staying up all night, but for a good reason this time. Wishing you a blessed Maha Shivratri!',
      },
      {
        tone: 'poetic',
        text: 'On the darkest night the mind grows still and the heart listens. May you find in that stillness everything you were looking for.',
      },
    ],
  }),
  o({
    id: 'ram-navami',
    name: 'Ram Navami',
    category: 'india',
    emoji: '🏹',
    months: [3, 4],
    keywords: ['rama', 'navami'],
    titles: ['Happy Ram Navami', 'Jai Shri Ram'],
    messages: [
      {
        tone: 'warm',
        text: 'May Lord Rama bless you with courage, kindness and the strength to always do what is right. Happy Ram Navami to you and your family!',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on Ram Navami. May this auspicious day bring peace, prosperity and happiness to you and your loved ones.',
      },
      {
        tone: 'playful',
        text: 'Panakam in hand, blessings on the way. Happy Ram Navami!',
      },
      {
        tone: 'poetic',
        text: 'Truth, patience and love, the oldest stories keep returning to them. May they walk beside you all your days.',
      },
    ],
  }),
  o({
    id: 'guru-nanak-jayanti',
    name: 'Guru Nanak Jayanti',
    category: 'india',
    emoji: '🕯️',
    months: [11],
    keywords: ['gurpurab', 'guru purab', 'sikh', 'prakash parv'],
    titles: ['Happy Gurpurab', 'Happy Guru Nanak Jayanti'],
    messages: [
      {
        tone: 'warm',
        text: 'May the teachings of Guru Nanak Dev Ji fill your life with kindness, humility and light. Wishing you and your family a blessed Gurpurab.',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on Guru Nanak Jayanti. May this Prakash Parv bring peace, harmony and happiness to you and your loved ones.',
      },
      {
        tone: 'playful',
        text: 'Langar, lights and a whole lot of love. Wishing you a joyful Gurpurab!',
      },
      {
        tone: 'poetic',
        text: 'Ik Onkar: one light in every heart. May you see it in others, and may they always see it in you.',
      },
    ],
  }),
  o({
    id: 'eid-ul-fitr',
    name: 'Eid ul-Fitr',
    category: 'india',
    emoji: '🌙',
    months: [3, 4],
    keywords: ['eid', 'eid mubarak', 'ramzan', 'ramadan', 'hari raya', 'bayram'],
    titles: ['Eid Mubarak', 'Wishing you a blessed Eid'],
    messages: [
      {
        tone: 'warm',
        text: 'Eid Mubarak! May Allah accept your prayers and fasts, and may your home be filled with joy, sheer khurma and the warmth of family today and always.',
      },
      {
        tone: 'formal',
        text: 'Warm Eid ul-Fitr greetings to you and your family. May this blessed day bring peace, happiness and prosperity.',
      },
      {
        tone: 'playful',
        text: 'Eid Mubarak! Officially accepting Eidi in cash, biryani or sevaiyan. Have the most delicious day!',
      },
      {
        tone: 'poetic',
        text: 'A thin new moon, a month of patience, and a morning that tastes of sweetness. May your heart be as full as your table today.',
      },
    ],
  }),
  o({
    id: 'eid-al-adha',
    name: 'Eid al-Adha (Bakrid)',
    category: 'india',
    emoji: '🕌',
    months: [5, 6],
    keywords: ['bakrid', 'bakra eid', 'eid mubarak', 'qurbani'],
    titles: ['Eid al-Adha Mubarak', 'Eid Mubarak'],
    messages: [
      {
        tone: 'warm',
        text: 'Eid al-Adha Mubarak! May this blessed day remind us of faith, generosity and gratitude, and may your home be full of peace and togetherness.',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on Eid al-Adha to you and your family. May this occasion bring you happiness, peace and prosperity.',
      },
      {
        tone: 'playful',
        text: 'Eid Mubarak! Wishing you full plates, fuller hearts and an afternoon nap you truly deserve.',
      },
      {
        tone: 'poetic',
        text: 'To give, and to give thanks: may this Eid fill your hands with blessings and your heart with the quiet joy of sharing.',
      },
    ],
  }),
  o({
    id: 'buddha-purnima',
    name: 'Buddha Purnima',
    category: 'india',
    emoji: '🪷',
    months: [4, 5],
    keywords: ['vesak', 'buddha jayanti'],
    titles: ['Happy Buddha Purnima', 'Peace on Buddha Purnima'],
    messages: [
      {
        tone: 'warm',
        text: 'May the light of the Buddha’s teachings bring calm to your mind, kindness to your heart and peace to your home. Happy Buddha Purnima!',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on Buddha Purnima. May this day bring you and your family peace, wisdom and happiness.',
      },
      {
        tone: 'playful',
        text: 'Today’s plan: breathe in, breathe out, be kind, repeat. Happy Buddha Purnima!',
      },
      {
        tone: 'poetic',
        text: 'Under a full moon, a lotus opens in still water. May you find that same stillness, and may it bloom into peace.',
      },
    ],
  }),
  o({
    id: 'mahavir-jayanti',
    name: 'Mahavir Jayanti',
    category: 'india',
    emoji: '🙏',
    months: [3, 4],
    keywords: ['mahavir', 'jain'],
    titles: ['Happy Mahavir Jayanti', 'Peace and blessings'],
    messages: [
      {
        tone: 'warm',
        text: 'May Lord Mahavir’s message of non-violence, truth and compassion guide you, and may your life be filled with peace. Happy Mahavir Jayanti!',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on Mahavir Jayanti. May this day bring peace, harmony and happiness to you and your family.',
      },
      {
        tone: 'playful',
        text: 'Be gentle, be kind, and maybe forgive the person who took the last biscuit. Happy Mahavir Jayanti!',
      },
      {
        tone: 'poetic',
        text: 'Live and let live. Three small words, a whole way of being. May they bring you calm all year.',
      },
    ],
  }),
  o({
    id: 'navroz',
    name: 'Navroz',
    category: 'india',
    emoji: '🌷',
    months: [3, 8],
    keywords: ['nowruz', 'parsi new year', 'jamshedi navroz'],
    titles: ['Navroz Mubarak', 'Happy Parsi New Year'],
    messages: [
      {
        tone: 'warm',
        text: 'Navroz Mubarak! May the new year bring fresh beginnings, good health and a table that is always full of family and laughter.',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on Navroz. May the new year bring prosperity, happiness and success to you and your family.',
      },
      {
        tone: 'playful',
        text: 'New year, same sali boti cravings. Navroz Mubarak!',
      },
      {
        tone: 'poetic',
        text: 'Good thoughts, good words, good deeds. May the new year carry all three to your door.',
      },
    ],
  }),
  o({
    id: 'independence-day',
    name: 'Independence Day (India)',
    category: 'india',
    emoji: '🇮🇳',
    months: [8],
    keywords: ['15 august', 'swatantrata diwas', 'tiranga', 'freedom'],
    titles: ['Happy Independence Day', 'Jai Hind'],
    messages: [
      {
        tone: 'warm',
        text: 'Here’s to the freedom we are lucky to have and to everyone who made it possible. Happy Independence Day! Jai Hind!',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on Independence Day. May we keep building a nation we are proud of, together.',
      },
      {
        tone: 'playful',
        text: 'Tiranga up, kites up, spirits up! Happy Independence Day!',
      },
      {
        tone: 'poetic',
        text: 'Saffron for courage, white for truth, green for hope. May all three fly high in our hearts today and every day.',
      },
    ],
  }),
  o({
    id: 'republic-day',
    name: 'Republic Day (India)',
    category: 'india',
    emoji: '🇮🇳',
    months: [1],
    keywords: ['26 january', 'gantantra diwas', 'constitution'],
    titles: ['Happy Republic Day', 'Proud to be Indian'],
    messages: [
      {
        tone: 'warm',
        text: 'Happy Republic Day! Let’s celebrate the freedom, the voice and the values our Constitution gives every one of us.',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on Republic Day. May the spirit of unity, justice and equality continue to guide us all.',
      },
      {
        tone: 'playful',
        text: 'Parade on TV, jalebi in hand, flag on the balcony. Happy Republic Day!',
      },
      {
        tone: 'poetic',
        text: 'Many languages, one song. Many people, one promise. Happy Republic Day.',
      },
    ],
  }),

  // ---------------- Festivals around the world ----------------
  o({
    id: 'new-year',
    name: 'New Year',
    category: 'world',
    emoji: '🎆',
    months: [12, 1],
    keywords: ['new year’s eve', 'nye', 'happy new year'],
    titles: ['Happy New Year', 'Cheers to a wonderful year', 'Here’s to new beginnings'],
    messages: [
      {
        tone: 'warm',
        text: 'Thank you for being part of my year. Wishing you twelve months of good health, small joys, big wins and people who make you feel at home. Happy New Year!',
      },
      {
        tone: 'formal',
        text: 'Wishing you a happy and successful New Year. Thank you for your trust and partnership. We look forward to achieving great things together in the year ahead.',
      },
      {
        tone: 'playful',
        text: 'New year, same me, but with better playlists and slightly more water. Happy New Year! Let’s make it a great one.',
      },
      {
        tone: 'poetic',
        text: 'A clean page, a quiet morning and three hundred and sixty-five chances to begin again. May this year be kind to you, and may you be kind to yourself.',
      },
    ],
  }),
  o({
    id: 'christmas',
    name: 'Christmas',
    category: 'world',
    emoji: '🎄',
    months: [12],
    keywords: ['xmas', 'merry christmas', 'holidays', 'season’s greetings'],
    titles: ['Merry Christmas', 'Season’s Greetings', 'Warm wishes this Christmas'],
    messages: [
      {
        tone: 'warm',
        text: 'Wishing you a Christmas full of warm lights, good food and the people who make your heart feel full. Merry Christmas to you and your family!',
      },
      {
        tone: 'formal',
        text: 'Season’s greetings and best wishes for a peaceful holiday season. Thank you for a wonderful year of working together.',
      },
      {
        tone: 'playful',
        text: 'I asked Santa for a great colleague. Turns out he delivered early. Merry Christmas! Don’t eat all the cookies.',
      },
      {
        tone: 'poetic',
        text: 'Snow on the window, a candle in the dark, a song that everyone somehow knows. May the quiet magic of this season find you.',
      },
    ],
  }),
  o({
    id: 'lunar-new-year',
    name: 'Lunar New Year',
    category: 'world',
    emoji: '🏮',
    months: [1, 2],
    keywords: ['chinese new year', 'spring festival', 'tet', 'seollal'],
    titles: ['Happy Lunar New Year', 'Wishing you luck and joy'],
    messages: [
      {
        tone: 'warm',
        text: 'Wishing you a Lunar New Year full of good luck, good health and good company. May every door you open lead somewhere wonderful.',
      },
      {
        tone: 'formal',
        text: 'Warm wishes for a prosperous Lunar New Year. May the year ahead bring you health, happiness and success.',
      },
      {
        tone: 'playful',
        text: 'Red envelopes welcome, dumplings mandatory. Happy Lunar New Year!',
      },
      {
        tone: 'poetic',
        text: 'Red lanterns swaying, a new moon rising, and a whole year ready to bloom. May fortune follow you like the spring.',
      },
    ],
  }),
  o({
    id: 'ramadan',
    name: 'Ramadan',
    category: 'world',
    emoji: '🏮',
    months: [2, 3],
    keywords: ['ramzan', 'ramadan kareem', 'ramadan mubarak'],
    titles: ['Ramadan Mubarak', 'Ramadan Kareem'],
    messages: [
      {
        tone: 'warm',
        text: 'Ramadan Mubarak! May this holy month bring you peace, patience and many blessed iftars with the people you love.',
      },
      {
        tone: 'formal',
        text: 'Warm wishes to you and your family for a blessed Ramadan. May this month bring peace, reflection and happiness.',
      },
      {
        tone: 'playful',
        text: 'Wishing you a peaceful Ramadan and the strength to wait for iftar without staring at the clock (too much).',
      },
      {
        tone: 'poetic',
        text: 'Lanterns glowing, a crescent in the sky, and hearts turned gently inward. May this month fill you with light.',
      },
    ],
  }),
  o({
    id: 'easter',
    name: 'Easter',
    category: 'world',
    emoji: '🥚',
    months: [3, 4],
    keywords: ['happy easter', 'spring'],
    titles: ['Happy Easter', 'Easter blessings'],
    messages: [
      {
        tone: 'warm',
        text: 'Wishing you a joyful Easter full of hope, spring sunshine and time with the people you love.',
      },
      {
        tone: 'formal',
        text: 'Warm Easter wishes to you and your family. May this season bring renewal, peace and happiness.',
      },
      {
        tone: 'playful',
        text: 'May your basket be full and your chocolate supply never run out. Happy Easter!',
      },
      {
        tone: 'poetic',
        text: 'Flowers open, mornings brighten, and the world remembers how to begin again. A blessed Easter to you.',
      },
    ],
  }),
  o({
    id: 'hanukkah',
    name: 'Hanukkah',
    category: 'world',
    emoji: '🕎',
    months: [11, 12],
    keywords: ['chanukah', 'festival of lights'],
    titles: ['Happy Hanukkah', 'Chag Sameach'],
    messages: [
      {
        tone: 'warm',
        text: 'Wishing you eight bright nights of warmth, light and togetherness. Happy Hanukkah to you and your family!',
      },
      {
        tone: 'formal',
        text: 'Warm wishes for a joyful Hanukkah. May the festival of lights bring peace and happiness to your home.',
      },
      {
        tone: 'playful',
        text: 'Eight nights, endless latkes, and a dreidel that always lands on gimel. Happy Hanukkah!',
      },
      {
        tone: 'poetic',
        text: 'One candle more each night, until the window is full of light. May your hope grow the same way.',
      },
    ],
  }),
  o({
    id: 'thanksgiving',
    name: 'Thanksgiving',
    category: 'world',
    emoji: '🍂',
    months: [10, 11],
    keywords: ['grateful', 'gratitude', 'harvest'],
    titles: ['Happy Thanksgiving', 'Grateful for you'],
    messages: [
      {
        tone: 'warm',
        text: 'This Thanksgiving I’m counting my blessings, and you are one of them. Wishing you a warm table and a full heart.',
      },
      {
        tone: 'formal',
        text: 'Happy Thanksgiving. We are grateful for your partnership and wish you a restful holiday with your loved ones.',
      },
      {
        tone: 'playful',
        text: 'Thankful for you, and for elastic waistbands. Happy Thanksgiving!',
      },
      {
        tone: 'poetic',
        text: 'Golden leaves, a long table, and the simple joy of saying thank you. May gratitude follow you all year.',
      },
    ],
  }),
  o({
    id: 'valentines-day',
    name: 'Valentine’s Day',
    category: 'world',
    emoji: '💝',
    months: [2],
    keywords: ['valentine', 'love', 'romance'],
    titles: ['Happy Valentine’s Day', 'With love', 'You make my heart smile'],
    messages: [
      {
        tone: 'warm',
        text: 'Every day with you feels a little brighter. Thank you for your love, your patience and your laugh. Happy Valentine’s Day!',
      },
      {
        tone: 'formal',
        text: 'Wishing you a lovely Valentine’s Day filled with warmth, kindness and the company of those you hold dear.',
      },
      {
        tone: 'playful',
        text: 'You’re the cheese to my pizza and the charger to my phone. Happy Valentine’s Day!',
      },
      {
        tone: 'poetic',
        text: 'If I had a flower for every time you crossed my mind, I could walk through my garden forever.',
      },
    ],
  }),
  o({
    id: 'womens-day',
    name: 'International Women’s Day',
    category: 'world',
    emoji: '💐',
    months: [3],
    keywords: ['womens day', 'iwd', '8 march'],
    titles: ['Happy Women’s Day', 'Celebrating you'],
    messages: [
      {
        tone: 'warm',
        text: 'Happy Women’s Day! Thank you for your strength, your kindness and the way you lift everyone around you. The world is better with you in it.',
      },
      {
        tone: 'formal',
        text: 'On International Women’s Day we celebrate your achievements and your leadership. Thank you for everything you bring to our team.',
      },
      {
        tone: 'playful',
        text: 'Multitasker, problem solver, queen of the group chat. Happy Women’s Day!',
      },
      {
        tone: 'poetic',
        text: 'Quietly brave, endlessly kind, and stronger than you know. Today the world celebrates you, and so do I.',
      },
    ],
  }),
  o({
    id: 'mothers-day',
    name: 'Mother’s Day',
    category: 'world',
    emoji: '🌷',
    months: [5],
    keywords: ['mom', 'mum', 'maa', 'mother'],
    titles: ['Happy Mother’s Day', 'For the best mom'],
    messages: [
      {
        tone: 'warm',
        text: 'Thank you for every packed lunch, every late-night talk and every time you believed in me before I did. Happy Mother’s Day!',
      },
      {
        tone: 'formal',
        text: 'Wishing you a very happy Mother’s Day. May your day be filled with love and appreciation.',
      },
      {
        tone: 'playful',
        text: 'Happy Mother’s Day to the person who still knows where everything is. Thank you for everything (including finding my keys).',
      },
      {
        tone: 'poetic',
        text: 'You were my first home. Wherever I go, I carry you with me.',
      },
    ],
  }),
  o({
    id: 'fathers-day',
    name: 'Father’s Day',
    category: 'world',
    emoji: '👔',
    months: [6],
    keywords: ['dad', 'papa', 'father'],
    titles: ['Happy Father’s Day', 'For the best dad'],
    messages: [
      {
        tone: 'warm',
        text: 'Thank you for your quiet strength, your terrible jokes and the way you always showed up. Happy Father’s Day!',
      },
      {
        tone: 'formal',
        text: 'Wishing you a very happy Father’s Day. May your day be as wonderful as the care you give your family.',
      },
      {
        tone: 'playful',
        text: 'Happy Father’s Day! Today you get full control of the TV remote and the thermostat.',
      },
      {
        tone: 'poetic',
        text: 'You held my hand until I could walk, then let go so I could run. Thank you for both.',
      },
    ],
  }),
  o({
    id: 'friendship-day',
    name: 'Friendship Day',
    category: 'world',
    emoji: '🤝',
    months: [8],
    keywords: ['friend', 'bff', 'dosti'],
    titles: ['Happy Friendship Day', 'Thank you for being my friend'],
    messages: [
      {
        tone: 'warm',
        text: 'Some people make life easier just by being in it. You’re one of them. Happy Friendship Day!',
      },
      {
        tone: 'formal',
        text: 'Happy Friendship Day. It is a privilege to work alongside someone so kind and dependable.',
      },
      {
        tone: 'playful',
        text: 'You know too much about me, so we have to stay friends forever. Happy Friendship Day!',
      },
      {
        tone: 'poetic',
        text: 'A friend is someone who knows the song in your heart and sings it back when you forget the words.',
      },
    ],
  }),
  o({
    id: 'teachers-day',
    name: 'Teachers’ Day',
    category: 'world',
    emoji: '📚',
    months: [9, 10],
    keywords: ['teacher', 'guru', 'mentor', 'guru purnima'],
    titles: ['Happy Teachers’ Day', 'Thank you, guru'],
    messages: [
      {
        tone: 'warm',
        text: 'Thank you for your patience, your encouragement and for seeing what I could become. Happy Teachers’ Day!',
      },
      {
        tone: 'formal',
        text: 'Happy Teachers’ Day. Thank you for your guidance and mentorship. Your support has made a real difference.',
      },
      {
        tone: 'playful',
        text: 'Thank you for teaching me so much, and for pretending not to notice when I hadn’t done the reading. Happy Teachers’ Day!',
      },
      {
        tone: 'poetic',
        text: 'A good teacher lights a lamp and walks on. The light stays. Thank you for mine.',
      },
    ],
  }),

  o({
    id: 'mid-autumn',
    name: 'Mid-Autumn Festival',
    category: 'world',
    emoji: '🥮',
    months: [9, 10],
    keywords: ['mooncake', 'moon festival', 'zhongqiu', 'trung thu'],
    titles: ['Happy Mid-Autumn Festival', 'Under the same moon'],
    messages: [
      {
        tone: 'warm',
        text: 'Wishing you a full moon, a full table and a home full of the people you love. Happy Mid-Autumn Festival!',
      },
      {
        tone: 'formal',
        text: 'Warm wishes for the Mid-Autumn Festival. May the full moon bring you and your family harmony, good health and success.',
      },
      {
        tone: 'playful',
        text: 'May your mooncakes have double yolks and your lanterns never tip over. Happy Mid-Autumn Festival!',
      },
      {
        tone: 'poetic',
        text: 'However far apart we are tonight, we are looking at the same bright moon. Sending you its light, and mine.',
      },
    ],
  }),
  o({
    id: 'chuseok',
    name: 'Chuseok',
    category: 'world',
    emoji: '🌕',
    months: [9, 10],
    keywords: ['korean thanksgiving', 'hangawi', 'harvest moon'],
    titles: ['Happy Chuseok', 'A bountiful Chuseok to you'],
    messages: [
      {
        tone: 'warm',
        text: 'Wishing you a Chuseok as full and bright as the harvest moon, with plenty of songpyeon and time with family. Happy Chuseok!',
      },
      {
        tone: 'formal',
        text: 'Warm Chuseok greetings to you and your family. May this harvest season bring abundance, health and happiness.',
      },
      {
        tone: 'playful',
        text: 'May your songpyeon be perfectly shaped and your travel home traffic-free. Happy Chuseok!',
      },
      {
        tone: 'poetic',
        text: 'Not more, not less, may every day be like Hangawi: full of gratitude, family and a moon that lights the way home.',
      },
    ],
  }),
  o({
    id: 'rosh-hashanah',
    name: 'Rosh Hashanah',
    category: 'world',
    emoji: '🍎',
    months: [9, 10],
    keywords: ['jewish new year', 'shana tova'],
    titles: ['Shana Tova', 'A sweet new year'],
    messages: [
      {
        tone: 'warm',
        text: 'Shana Tova! Wishing you and your family a sweet, healthy and happy new year, as sweet as apples dipped in honey.',
      },
      {
        tone: 'formal',
        text: 'Warm wishes for Rosh Hashanah. May the new year bring you peace, good health and success.',
      },
      {
        tone: 'playful',
        text: 'Here’s to a new year with more honey than vinegar. Shana Tova!',
      },
      {
        tone: 'poetic',
        text: 'The shofar sounds, the year turns, and every heart gets a fresh beginning. May yours be written in sweetness.',
      },
    ],
  }),
  o({
    id: 'passover',
    name: 'Passover',
    category: 'world',
    emoji: '🍷',
    months: [3, 4],
    keywords: ['pesach', 'seder', 'chag sameach'],
    titles: ['Chag Pesach Sameach', 'Happy Passover'],
    messages: [
      {
        tone: 'warm',
        text: 'Wishing you a joyful Passover, a warm seder table and the company of everyone you love. Chag Pesach Sameach!',
      },
      {
        tone: 'formal',
        text: 'Warm wishes to you and your family for a meaningful and happy Passover.',
      },
      {
        tone: 'playful',
        text: 'May you find the afikoman first and never run out of matzah ball soup. Happy Passover!',
      },
      {
        tone: 'poetic',
        text: 'A story of freedom, told again around the table. May its hope and courage stay with you all year.',
      },
    ],
  }),
  o({
    id: 'kwanzaa',
    name: 'Kwanzaa',
    category: 'world',
    emoji: '🕯️',
    months: [12],
    keywords: ['kinara', 'habari gani'],
    titles: ['Happy Kwanzaa', 'Joyous Kwanzaa'],
    messages: [
      {
        tone: 'warm',
        text: 'Wishing you a joyous Kwanzaa full of family, community and seven days of light and celebration.',
      },
      {
        tone: 'formal',
        text: 'Warm Kwanzaa wishes to you and your loved ones. May the principles of unity and purpose guide the year ahead.',
      },
      {
        tone: 'playful',
        text: 'Seven candles, seven days, and at least seven reasons to celebrate. Happy Kwanzaa!',
      },
      {
        tone: 'poetic',
        text: 'Unity, purpose, creativity, faith: one candle at a time, the light grows. May it shine on you all year.',
      },
    ],
  }),
  o({
    id: 'st-patricks-day',
    name: 'St Patrick’s Day',
    category: 'world',
    emoji: '☘️',
    months: [3],
    keywords: ['paddy', 'irish', 'shamrock'],
    titles: ['Happy St Patrick’s Day', 'Lá Fhéile Pádraig sona duit'],
    messages: [
      {
        tone: 'warm',
        text: 'Wishing you good friends, good music and good luck today and every day. Happy St Patrick’s Day!',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on St Patrick’s Day. May the luck of the Irish be with you in everything you do.',
      },
      {
        tone: 'playful',
        text: 'Wear green or get pinched. Those are the rules. Happy St Patrick’s Day!',
      },
      {
        tone: 'poetic',
        text: 'May the road rise to meet you and the wind be always at your back. Happy St Patrick’s Day.',
      },
    ],
  }),
  o({
    id: 'carnival',
    name: 'Carnival',
    category: 'world',
    emoji: '🎭',
    months: [2, 3],
    keywords: ['carnaval', 'mardi gras', 'rio'],
    titles: ['Happy Carnival', 'Let the party begin!'],
    messages: [
      {
        tone: 'warm',
        text: 'Wishing you music, colour, dancing and endless joy. Have the most wonderful Carnival!',
      },
      {
        tone: 'formal',
        text: 'Warm wishes for a joyful Carnival season to you and your family.',
      },
      {
        tone: 'playful',
        text: 'Feathers on, glitter everywhere, sleep optional. Happy Carnival!',
      },
      {
        tone: 'poetic',
        text: 'For a few bright days the whole city dances as one. May that rhythm stay in your step all year.',
      },
    ],
  }),
  o({
    id: 'halloween',
    name: 'Halloween',
    category: 'world',
    emoji: '🎃',
    months: [10],
    keywords: ['trick or treat', 'spooky'],
    titles: ['Happy Halloween', 'Have a spooktacular day'],
    messages: [
      {
        tone: 'warm',
        text: 'Wishing you a Halloween full of fun, laughter and just the right amount of spooky. Happy Halloween!',
      },
      {
        tone: 'formal',
        text: 'Wishing you and your family a happy and safe Halloween.',
      },
      {
        tone: 'playful',
        text: 'I’m not saying the chocolate is the only reason I like Halloween. But it is a big reason. Have a spooktacular day!',
      },
      {
        tone: 'poetic',
        text: 'Lanterns grinning in the dark, leaves whispering underfoot. May the only fright tonight be a happy one.',
      },
    ],
  }),
  o({
    id: 'day-of-the-dead',
    name: 'Day of the Dead',
    category: 'world',
    emoji: '🌼',
    months: [10, 11],
    keywords: ['dia de los muertos', 'día de muertos', 'ofrenda'],
    titles: ['Feliz Día de Muertos', 'Remembering with love'],
    messages: [
      {
        tone: 'warm',
        text: 'Wishing you a beautiful Día de Muertos, full of warm memories of the people you love and the joy they brought.',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on Día de Muertos to you and your family, as you honour and celebrate your loved ones.',
      },
      {
        tone: 'playful',
        text: 'Marigolds, pan de muerto and stories that make everyone laugh. Feliz Día de Muertos!',
      },
      {
        tone: 'poetic',
        text: 'A path of marigolds, a candle in the window, and love that remembers the way home. They are never truly gone.',
      },
    ],
  }),
  o({
    id: 'songkran',
    name: 'Songkran',
    category: 'world',
    emoji: '💦',
    months: [4],
    keywords: ['thai new year', 'water festival'],
    titles: ['Happy Songkran', 'Sawasdee Pee Mai'],
    messages: [
      {
        tone: 'warm',
        text: 'Wishing you a fresh start, cool water and a happy new year full of blessings. Happy Songkran!',
      },
      {
        tone: 'formal',
        text: 'Warm wishes for Songkran and the Thai New Year. May the year ahead bring you good fortune and happiness.',
      },
      {
        tone: 'playful',
        text: 'Fair warning: I have a water gun and excellent aim. Happy Songkran!',
      },
      {
        tone: 'poetic',
        text: 'Water to wash away the old year, and blessings poured gently for the new. May yours be clear and bright.',
      },
    ],
  }),
  o({
    id: 'loy-krathong',
    name: 'Loy Krathong',
    category: 'world',
    emoji: '🪷',
    months: [11],
    keywords: ['yi peng', 'lantern festival', 'thailand'],
    titles: ['Happy Loy Krathong', 'Let your wishes float'],
    messages: [
      {
        tone: 'warm',
        text: 'May your krathong carry away every worry and bring back luck, love and light. Happy Loy Krathong!',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on Loy Krathong. May the year ahead bring you peace and good fortune.',
      },
      {
        tone: 'playful',
        text: 'Wishing you a krathong that floats straight and a wish that comes true. Happy Loy Krathong!',
      },
      {
        tone: 'poetic',
        text: 'A small lotus of light on dark water, carrying a wish downstream. May every wish you make tonight find its way.',
      },
    ],
  }),

  // ---------------- Special days ----------------
  o({
    id: 'earth-day',
    name: 'Earth Day',
    category: 'days',
    emoji: '🌍',
    months: [4],
    keywords: ['planet', 'climate', '22 april'],
    titles: ['Happy Earth Day', 'For our only home'],
    messages: [
      {
        tone: 'warm',
        text: 'Happy Earth Day! Here’s to the small things we do every day to look after the only home we all share.',
      },
      {
        tone: 'formal',
        text: 'On Earth Day, we reaffirm our commitment to a sustainable future. Thank you for every effort you make for the planet.',
      },
      {
        tone: 'playful',
        text: 'Reminder from the planet: please water the plants, switch off the lights and hug a tree (optional). Happy Earth Day!',
      },
      {
        tone: 'poetic',
        text: 'Blue oceans, green forests, one small round home spinning through the dark. Let’s keep it beautiful.',
      },
    ],
  }),
  o({
    id: 'environment-day',
    name: 'World Environment Day',
    category: 'days',
    emoji: '🌱',
    months: [6],
    keywords: ['5 june', 'green', 'sustainability', 'paryavaran'],
    titles: ['Happy World Environment Day', 'Plant a little hope'],
    messages: [
      {
        tone: 'warm',
        text: 'Happy World Environment Day! Every tree planted and every bottle saved is a gift to the people who come after us.',
      },
      {
        tone: 'formal',
        text: 'On World Environment Day, let us keep working together for cleaner air, water and a greener tomorrow.',
      },
      {
        tone: 'playful',
        text: 'Today’s challenge: one plant, zero plastic bottles, and a smug feeling all day. Happy World Environment Day!',
      },
      {
        tone: 'poetic',
        text: 'Plant a seed today and someone you’ll never meet will sit in its shade. That is the quietest kind of love.',
      },
    ],
  }),
  o({
    id: 'yoga-day',
    name: 'International Yoga Day',
    category: 'days',
    emoji: '🧘',
    months: [6],
    keywords: ['21 june', 'yoga', 'wellness', 'meditation'],
    titles: ['Happy International Yoga Day', 'Breathe, stretch, smile'],
    messages: [
      {
        tone: 'warm',
        text: 'Happy International Yoga Day! Wishing you a calm mind, a strong body and a few quiet minutes just for yourself.',
      },
      {
        tone: 'formal',
        text: 'On International Yoga Day, we wish you good health, balance and peace of mind.',
      },
      {
        tone: 'playful',
        text: 'If downward dog is too much, lying down on the mat still counts. Happy Yoga Day!',
      },
      {
        tone: 'poetic',
        text: 'Breathe in calm, breathe out the noise. May you find your balance on the mat and off it.',
      },
    ],
  }),
  o({
    id: 'labour-day',
    name: 'Labour Day',
    category: 'days',
    emoji: '🛠️',
    months: [5, 9],
    keywords: ['may day', 'workers day', 'labor day', '1 may'],
    titles: ['Happy Labour Day', 'Thank you for all you do'],
    messages: [
      {
        tone: 'warm',
        text: 'Happy Labour Day! Thank you for the hard work, care and energy you bring every single day. Enjoy a well-earned rest.',
      },
      {
        tone: 'formal',
        text: 'On Labour Day we honour the dedication of everyone whose work keeps our world moving. Thank you.',
      },
      {
        tone: 'playful',
        text: 'Today’s only task: absolutely nothing. You’ve earned it. Happy Labour Day!',
      },
      {
        tone: 'poetic',
        text: 'Every road, every building, every finished project began with someone’s hands. Today, we thank them all.',
      },
    ],
  }),
  o({
    id: 'childrens-day',
    name: 'Children’s Day',
    category: 'days',
    emoji: '🪁',
    months: [6, 11],
    keywords: ['bal diwas', 'kids', '14 november'],
    titles: ['Happy Children’s Day', 'Stay young at heart'],
    messages: [
      {
        tone: 'warm',
        text: 'Happy Children’s Day! May every child grow up safe, loved and free to dream big, and may we all keep a little of that wonder.',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on Children’s Day. Here’s to a brighter, kinder future for every child.',
      },
      {
        tone: 'playful',
        text: 'Happy Children’s Day to the kid in you who still wants dessert first. Go on, have it.',
      },
      {
        tone: 'poetic',
        text: 'Small hands, big questions, and laughter that fills a room. Every child is a promise the world makes to itself.',
      },
    ],
  }),
  o({
    id: 'nurses-day',
    name: 'International Nurses Day',
    category: 'days',
    emoji: '🩺',
    months: [5],
    keywords: ['nurse', '12 may', 'healthcare'],
    titles: ['Happy Nurses Day', 'Thank you for caring'],
    messages: [
      {
        tone: 'warm',
        text: 'Happy Nurses Day! Thank you for your kindness, your patience and the comfort you give people on their hardest days.',
      },
      {
        tone: 'formal',
        text: 'On International Nurses Day we thank you for your dedication and compassion. Your care makes all the difference.',
      },
      {
        tone: 'playful',
        text: 'Superheroes wear scrubs. Happy Nurses Day! Please take a break, eat something and sit down for once.',
      },
      {
        tone: 'poetic',
        text: 'A steady hand, a gentle word, a night watch nobody sees. Thank you for all the care that goes unseen.',
      },
    ],
  }),
  o({
    id: 'doctors-day',
    name: 'Doctors’ Day',
    category: 'days',
    emoji: '⚕️',
    months: [3, 7],
    keywords: ['doctor', '1 july', 'healthcare'],
    titles: ['Happy Doctors’ Day', 'Thank you, doctor'],
    messages: [
      {
        tone: 'warm',
        text: 'Happy Doctors’ Day! Thank you for the long hours, the care and the hope you give to so many people.',
      },
      {
        tone: 'formal',
        text: 'On Doctors’ Day we express our sincere gratitude for your dedication to the health and wellbeing of others.',
      },
      {
        tone: 'playful',
        text: 'Happy Doctors’ Day! Your prescription: one day of rest, taken with plenty of cake.',
      },
      {
        tone: 'poetic',
        text: 'Behind every recovery is someone who stayed a little longer and cared a little more. Thank you.',
      },
    ],
  }),
  o({
    id: 'mental-health-day',
    name: 'World Mental Health Day',
    category: 'days',
    emoji: '💚',
    months: [10],
    keywords: ['wellbeing', 'self care', '10 october'],
    titles: ['Take care of you', 'It’s okay to not be okay'],
    messages: [
      {
        tone: 'warm',
        text: 'On World Mental Health Day, a gentle reminder: you matter, your feelings matter, and it’s always okay to ask for help. I’m here.',
      },
      {
        tone: 'formal',
        text: 'On World Mental Health Day, please remember to take care of yourself. Your wellbeing comes first.',
      },
      {
        tone: 'playful',
        text: 'Official permission to log off on time, drink water and take that walk. Doctor’s orders (well, mine).',
      },
      {
        tone: 'poetic',
        text: 'Even the strongest trees bend in the wind. Rest is not weakness. Be as kind to yourself as you are to others.',
      },
    ],
  }),
  o({
    id: 'peace-day',
    name: 'International Day of Peace',
    category: 'days',
    emoji: '🕊️',
    months: [9],
    keywords: ['peace', '21 september', 'harmony'],
    titles: ['Peace be with you', 'International Day of Peace'],
    messages: [
      {
        tone: 'warm',
        text: 'Wishing you peace in your heart, in your home and in the world around you. Happy International Day of Peace.',
      },
      {
        tone: 'formal',
        text: 'On the International Day of Peace, we renew our commitment to understanding, respect and cooperation.',
      },
      {
        tone: 'playful',
        text: 'Peace starts small: today, let someone else have the last slice. Happy Peace Day!',
      },
      {
        tone: 'poetic',
        text: 'Peace is not only the absence of noise. It is a hand held out, a door left open, a heart that listens.',
      },
    ],
  }),
  o({
    id: 'kindness-day',
    name: 'World Kindness Day',
    category: 'days',
    emoji: '💛',
    months: [11],
    keywords: ['kindness', '13 november', 'be kind'],
    titles: ['Happy World Kindness Day', 'Thank you for being kind'],
    messages: [
      {
        tone: 'warm',
        text: 'Happy World Kindness Day! Thank you for all the small kind things you do that make such a big difference.',
      },
      {
        tone: 'formal',
        text: 'On World Kindness Day, thank you for the respect and generosity you bring to everyone around you.',
      },
      {
        tone: 'playful',
        text: 'Today’s kindness quota: one compliment, one coffee, one hold-the-door. You’re already ahead.',
      },
      {
        tone: 'poetic',
        text: 'Kindness costs nothing and travels further than we ever see. Yours has reached more people than you know.',
      },
    ],
  }),
  o({
    id: 'mens-day',
    name: 'International Men’s Day',
    category: 'days',
    emoji: '💙',
    months: [11],
    keywords: ['men', '19 november'],
    titles: ['Happy International Men’s Day', 'Celebrating you'],
    messages: [
      {
        tone: 'warm',
        text: 'Happy International Men’s Day! Thank you for your support, your kindness and the strength you share with everyone around you.',
      },
      {
        tone: 'formal',
        text: 'On International Men’s Day we celebrate your contributions and wish you good health and happiness.',
      },
      {
        tone: 'playful',
        text: 'Happy Men’s Day! Today you’re officially allowed to win the argument about the thermostat.',
      },
      {
        tone: 'poetic',
        text: 'Strength that listens, courage that cares. Today we celebrate the good men who quietly make the world better.',
      },
    ],
  }),
  o({
    id: 'grandparents-day',
    name: 'Grandparents’ Day',
    category: 'days',
    emoji: '👵',
    months: [9],
    keywords: ['grandma', 'grandpa', 'dadi', 'nani', 'dada', 'nana'],
    titles: ['Happy Grandparents’ Day', 'With all my love'],
    messages: [
      {
        tone: 'warm',
        text: 'Happy Grandparents’ Day! Thank you for the stories, the spoiling, the wisdom and all the love you give so freely.',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on Grandparents’ Day. May you be surrounded by the love of your family today and always.',
      },
      {
        tone: 'playful',
        text: 'Happy Grandparents’ Day to the only people who think I’m perfect and too thin. Love you!',
      },
      {
        tone: 'poetic',
        text: 'Roots that hold the whole tree steady. Everything good in our family grew from you.',
      },
    ],
  }),
  o({
    id: 'pride',
    name: 'Pride',
    category: 'days',
    emoji: '🌈',
    months: [6],
    keywords: ['pride month', 'lgbtq', 'love is love'],
    titles: ['Happy Pride', 'Love is love'],
    messages: [
      {
        tone: 'warm',
        text: 'Happy Pride! Celebrating you exactly as you are, today and every day.',
      },
      {
        tone: 'formal',
        text: 'This Pride, we celebrate equality, inclusion and the freedom for everyone to be themselves.',
      },
      {
        tone: 'playful',
        text: 'More colour, more glitter, more love. Happy Pride!',
      },
      {
        tone: 'poetic',
        text: 'Every colour of the rainbow belongs in the sky. Every one of us belongs in the world. Happy Pride.',
      },
    ],
  }),
  o({
    id: 'national-day',
    name: 'National Day',
    category: 'days',
    emoji: '🎆',
    months: [],
    keywords: ['independence day', 'national holiday', 'country', 'flag'],
    titles: ['Happy National Day', 'Happy Independence Day'],
    messages: [
      {
        tone: 'warm',
        text: 'Happy National Day! Wishing you and your family a proud and joyful celebration of the place you call home.',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on your National Day. May your country continue to grow in peace and prosperity.',
      },
      {
        tone: 'playful',
        text: 'Flags out, fireworks ready, holiday mode on. Happy National Day!',
      },
      {
        tone: 'poetic',
        text: 'One flag, many stories, a shared home. May today fill your heart with pride and gratitude.',
      },
    ],
  }),

  // ---------------- Life moments ----------------
  o({
    id: 'birthday',
    name: 'Birthday',
    category: 'life',
    emoji: '🎂',
    months: [],
    keywords: ['bday', 'happy birthday', 'janamdin'],
    titles: ['Happy Birthday', 'Have a wonderful birthday', 'Another year of you'],
    messages: [
      {
        tone: 'warm',
        text: 'Happy birthday! I hope today is full of the people and things you love most, and that this year brings you every bit of the happiness you bring to others.',
      },
      {
        tone: 'formal',
        text: 'Wishing you a very happy birthday and a year ahead full of good health, success and happiness.',
      },
      {
        tone: 'playful',
        text: 'Happy birthday! You’re not getting older, you’re just leveling up. Enjoy the cake. All of it.',
      },
      {
        tone: 'poetic',
        text: 'Another trip around the sun, and the world is still brighter for having you in it. May this year be your most beautiful chapter yet.',
      },
    ],
  }),
  o({
    id: 'wedding',
    name: 'Wedding',
    category: 'life',
    emoji: '💍',
    months: [],
    keywords: ['marriage', 'shaadi', 'married', 'newlyweds'],
    titles: ['Congratulations on your wedding', 'Happily ever after', 'To the happy couple'],
    messages: [
      {
        tone: 'warm',
        text: 'Congratulations to you both! May your life together be full of laughter, patience, adventure and a love that grows deeper every year.',
      },
      {
        tone: 'formal',
        text: 'Heartiest congratulations on your wedding. Wishing you both a lifetime of happiness, understanding and togetherness.',
      },
      {
        tone: 'playful',
        text: 'Congratulations! Officially a team now: one of you finds the remote, the other hides the snacks. Wishing you a lifetime of happiness!',
      },
      {
        tone: 'poetic',
        text: 'Two paths have become one road. May it be long, may it be gentle, and may you always walk it hand in hand.',
      },
    ],
  }),
  o({
    id: 'engagement',
    name: 'Engagement',
    category: 'life',
    emoji: '💞',
    months: [],
    keywords: ['engaged', 'roka', 'sagai'],
    titles: ['Congratulations on your engagement', 'She said yes!', 'He said yes!'],
    messages: [
      {
        tone: 'warm',
        text: 'Congratulations on your engagement! I’m so happy for you both. Here’s to love, laughter and all the planning ahead.',
      },
      {
        tone: 'formal',
        text: 'Warmest congratulations on your engagement. Wishing you both great joy as you begin this new chapter together.',
      },
      {
        tone: 'playful',
        text: 'Congratulations! Let the wedding group chat chaos begin. So happy for you two!',
      },
      {
        tone: 'poetic',
        text: 'A promise made, a ring that holds it, and a future waiting to be written together. Congratulations.',
      },
    ],
  }),
  o({
    id: 'anniversary',
    name: 'Anniversary',
    category: 'life',
    emoji: '❤️',
    months: [],
    keywords: ['wedding anniversary', 'years together'],
    titles: ['Happy Anniversary', 'Cheers to many more years'],
    messages: [
      {
        tone: 'warm',
        text: 'Happy anniversary! Watching your love grow is a reminder of what really matters. Wishing you many more years of happiness together.',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on your anniversary. May the years ahead bring you both continued love and happiness.',
      },
      {
        tone: 'playful',
        text: 'Happy anniversary! Still putting up with each other, and still adorable. Here’s to many more!',
      },
      {
        tone: 'poetic',
        text: 'Love isn’t one big moment, it’s a thousand small ones, chosen again and again. Happy anniversary to you both.',
      },
    ],
  }),
  o({
    id: 'new-baby',
    name: 'New baby',
    category: 'life',
    emoji: '👶',
    months: [],
    keywords: ['baby', 'newborn', 'parents', 'birth'],
    titles: ['Welcome, little one', 'Congratulations on your baby'],
    messages: [
      {
        tone: 'warm',
        text: 'Congratulations on your beautiful new baby! Wishing your growing family health, happiness and lots of sleep (eventually).',
      },
      {
        tone: 'formal',
        text: 'Warmest congratulations on the arrival of your little one. Wishing your family great joy and good health.',
      },
      {
        tone: 'playful',
        text: 'Welcome to the world of tiny socks and big love! Congratulations, and good luck with the night shifts.',
      },
      {
        tone: 'poetic',
        text: 'Ten tiny fingers, ten tiny toes, and a love bigger than anything you have known. Welcome to the world, little one.',
      },
    ],
  }),
  o({
    id: 'graduation',
    name: 'Graduation',
    category: 'life',
    emoji: '🎓',
    months: [],
    keywords: ['degree', 'convocation', 'exam results', 'passed'],
    titles: ['Congratulations, graduate!', 'You did it!'],
    messages: [
      {
        tone: 'warm',
        text: 'Congratulations! All those late nights and hard work paid off. I’m so proud of you and excited for everything that comes next.',
      },
      {
        tone: 'formal',
        text: 'Heartiest congratulations on your graduation. Wishing you every success in the next chapter of your journey.',
      },
      {
        tone: 'playful',
        text: 'You did it! Time to throw that cap and finally sleep for a week. Congratulations!',
      },
      {
        tone: 'poetic',
        text: 'One door closes behind you and a hundred open ahead. Walk through the ones that make your heart beat faster.',
      },
    ],
  }),
  o({
    id: 'housewarming',
    name: 'New home',
    category: 'life',
    emoji: '🏡',
    months: [],
    keywords: ['housewarming', 'griha pravesh', 'new house', 'moving'],
    titles: ['Congratulations on your new home', 'Happy housewarming'],
    messages: [
      {
        tone: 'warm',
        text: 'Congratulations on your new home! May it be filled with laughter, good food and friends who come by often.',
      },
      {
        tone: 'formal',
        text: 'Warm wishes on your new home. May it bring you comfort, happiness and many wonderful memories.',
      },
      {
        tone: 'playful',
        text: 'New home, new Wi-Fi password. Congratulations! When is the party?',
      },
      {
        tone: 'poetic',
        text: 'Four walls become a home the day love moves in. May yours always be warm.',
      },
    ],
  }),
  o({
    id: 'good-luck',
    name: 'Good luck',
    category: 'life',
    emoji: '🍀',
    months: [],
    keywords: ['all the best', 'exam', 'interview', 'best wishes'],
    titles: ['Good luck!', 'All the best', 'You’ve got this'],
    messages: [
      {
        tone: 'warm',
        text: 'Wishing you all the luck in the world. You’ve prepared for this, and I believe in you completely. Go show them what you can do!',
      },
      {
        tone: 'formal',
        text: 'Best wishes for the day ahead. I have every confidence that you will do brilliantly.',
      },
      {
        tone: 'playful',
        text: 'Sending you a four-leaf clover, a lucky charm and a very loud cheer. You’ve got this!',
      },
      {
        tone: 'poetic',
        text: 'Take a deep breath. Everything you need, you already carry with you.',
      },
    ],
  }),

  // ---------------- At work ----------------
  o({
    id: 'work-anniversary',
    name: 'Work anniversary',
    category: 'work',
    emoji: '🏅',
    months: [],
    keywords: ['years at work', 'milestone', 'service'],
    titles: ['Happy work anniversary', 'Cheers to your milestone'],
    messages: [
      {
        tone: 'warm',
        text: 'Happy work anniversary! Thank you for all the energy, ideas and kindness you bring every single day. We’re lucky to have you.',
      },
      {
        tone: 'formal',
        text: 'Congratulations on your work anniversary. Your dedication and contributions are truly valued. Here’s to many more successful years together.',
      },
      {
        tone: 'playful',
        text: 'Another year of meetings that could have been emails, and you still make them fun. Happy work anniversary!',
      },
      {
        tone: 'poetic',
        text: 'Year by year, the work grows and so do we. Thank you for being part of the story.',
      },
    ],
  }),
  o({
    id: 'promotion',
    name: 'Promotion',
    category: 'work',
    emoji: '🚀',
    months: [],
    keywords: ['new role', 'promoted', 'career'],
    titles: ['Congratulations on your promotion', 'Well deserved!'],
    messages: [
      {
        tone: 'warm',
        text: 'Congratulations on your promotion! Nobody deserves it more. Your hard work and heart show in everything you do.',
      },
      {
        tone: 'formal',
        text: 'Heartiest congratulations on your well-deserved promotion. Wishing you great success in your new role.',
      },
      {
        tone: 'playful',
        text: 'Congratulations, boss! Does this mean you’re buying the samosas now?',
      },
      {
        tone: 'poetic',
        text: 'The climb was yours, every step of it. Enjoy the view, and keep going.',
      },
    ],
  }),
  o({
    id: 'welcome',
    name: 'Welcome aboard',
    category: 'work',
    emoji: '👋',
    months: [],
    keywords: ['new joiner', 'onboarding', 'new colleague', 'new job'],
    titles: ['Welcome aboard!', 'Welcome to the team'],
    messages: [
      {
        tone: 'warm',
        text: 'Welcome to the team! We’re so happy you’re here. Ask anything, anytime, and we’ll help you feel at home.',
      },
      {
        tone: 'formal',
        text: 'A warm welcome to the team. We look forward to working with you and wish you every success in your new role.',
      },
      {
        tone: 'playful',
        text: 'Welcome aboard! The coffee is strong, the team is great and the Wi-Fi password is on the fridge.',
      },
      {
        tone: 'poetic',
        text: 'Every team is a story, and today a new chapter begins. We’re glad it has you in it.',
      },
    ],
  }),
  o({
    id: 'farewell',
    name: 'Farewell',
    category: 'work',
    emoji: '✈️',
    months: [],
    keywords: ['goodbye', 'last day', 'leaving', 'moving on'],
    titles: ['We’ll miss you', 'Farewell and good luck'],
    messages: [
      {
        tone: 'warm',
        text: 'It won’t be the same without you. Thank you for the laughs, the help and the friendship. Wherever you go next, they’re lucky to have you.',
      },
      {
        tone: 'formal',
        text: 'Thank you for your contributions and dedication. We wish you every success in your next chapter. Please stay in touch.',
      },
      {
        tone: 'playful',
        text: 'Who’s going to fix the printer now? We’ll miss you! Good luck, and don’t be a stranger.',
      },
      {
        tone: 'poetic',
        text: 'Some people leave a desk empty and a team a little fuller for having known them. Go well, and know you always have a place here.',
      },
    ],
  }),
  o({
    id: 'congratulations',
    name: 'Congratulations',
    category: 'work',
    emoji: '🎉',
    months: [],
    keywords: ['congrats', 'achievement', 'badhai', 'mubarak'],
    titles: ['Congratulations!', 'Bravo!', 'So proud of you'],
    messages: [
      {
        tone: 'warm',
        text: 'Congratulations! This is such wonderful news, and you deserve every bit of it. I’m so happy for you.',
      },
      {
        tone: 'formal',
        text: 'Heartiest congratulations on this achievement. Your hard work and commitment have truly paid off.',
      },
      {
        tone: 'playful',
        text: 'Cue the confetti! Congratulations, superstar. Celebration snacks are on you.',
      },
      {
        tone: 'poetic',
        text: 'Every quiet effort, every early morning, every doubt you pushed past, it all led here. Congratulations.',
      },
    ],
  }),
  o({
    id: 'thank-you',
    name: 'Thank you',
    category: 'work',
    emoji: '🙏',
    months: [],
    keywords: ['thanks', 'grateful', 'appreciation', 'dhanyavaad', 'shukriya'],
    titles: ['Thank you', 'With gratitude', 'You’re the best'],
    messages: [
      {
        tone: 'warm',
        text: 'Thank you so much. Your help meant more than you know, and it made a real difference. I’m grateful to have you around.',
      },
      {
        tone: 'formal',
        text: 'Thank you for your support and effort. It is truly appreciated and made a real difference to the outcome.',
      },
      {
        tone: 'playful',
        text: 'Thank you! You saved the day, and possibly my sanity. I owe you a coffee (or three).',
      },
      {
        tone: 'poetic',
        text: 'Some kindness is loud, some is quiet. Yours was the kind that stays. Thank you.',
      },
    ],
  }),
  o({
    id: 'great-work',
    name: 'Great work',
    category: 'work',
    emoji: '🌟',
    months: [],
    keywords: ['kudos', 'well done', 'shout out', 'appreciation'],
    titles: ['Great work!', 'Kudos to you', 'You nailed it'],
    messages: [
      {
        tone: 'warm',
        text: 'Amazing job! The care and effort you put in really showed. Thank you for going the extra mile.',
      },
      {
        tone: 'formal',
        text: 'Excellent work. Your attention to detail and commitment to quality are an example for the whole team.',
      },
      {
        tone: 'playful',
        text: 'Absolute legend. That was chef’s-kiss level work. Take a bow!',
      },
      {
        tone: 'poetic',
        text: 'Good work speaks quietly but carries far. Yours did. Thank you.',
      },
    ],
  }),
  o({
    id: 'retirement',
    name: 'Retirement',
    category: 'work',
    emoji: '🌅',
    months: [],
    keywords: ['retired', 'farewell', 'new chapter'],
    titles: ['Happy retirement', 'Enjoy the next chapter'],
    messages: [
      {
        tone: 'warm',
        text: 'Happy retirement! Thank you for everything you taught us. Now it’s time for slow mornings, long walks and everything you’ve been putting off.',
      },
      {
        tone: 'formal',
        text: 'Congratulations on your retirement. Thank you for your years of dedication and leadership. Wishing you health and happiness ahead.',
      },
      {
        tone: 'playful',
        text: 'No more alarms, no more meetings, no more “quick calls”. Happy retirement! We’re officially jealous.',
      },
      {
        tone: 'poetic',
        text: 'A long and wonderful working life comes to rest, and a new season begins. May it be the sweetest one yet.',
      },
    ],
  }),
  o({
    id: 'launch',
    name: 'Project launch',
    category: 'work',
    emoji: '🚀',
    months: [],
    keywords: ['go live', 'release', 'launch', 'milestone', 'project'],
    titles: ['Congratulations on the launch!', 'We’re live!'],
    messages: [
      {
        tone: 'warm',
        text: 'We did it! Thank you to everyone who poured their time and heart into this launch. Proud to be on this team.',
      },
      {
        tone: 'formal',
        text: 'Congratulations on a successful launch. This is a great milestone, made possible by excellent teamwork and dedication.',
      },
      {
        tone: 'playful',
        text: 'Houston, we have a launch! Congratulations, team. Pizza is on its way.',
      },
      {
        tone: 'poetic',
        text: 'Months of ideas, drafts and late nights, and now it flies. Congratulations on bringing it to life.',
      },
    ],
  }),

  // ---------------- Care and support ----------------
  o({
    id: 'get-well',
    name: 'Get well soon',
    category: 'care',
    emoji: '💐',
    months: [],
    keywords: ['recovery', 'feel better', 'sick', 'health'],
    titles: ['Get well soon', 'Thinking of you', 'Feel better soon'],
    messages: [
      {
        tone: 'warm',
        text: 'Sending you lots of love and healing thoughts. Rest well, take it slow, and don’t worry about anything here. We’ve got it covered.',
      },
      {
        tone: 'formal',
        text: 'Wishing you a speedy and complete recovery. Please take all the time you need, and know that we are thinking of you.',
      },
      {
        tone: 'playful',
        text: 'Get well soon! The team is a lot less fun without you, and nobody else laughs at my jokes.',
      },
      {
        tone: 'poetic',
        text: 'Every day a little stronger, every morning a little brighter. Healing wishes are coming your way.',
      },
    ],
  }),
  o({
    id: 'condolence',
    name: 'Condolences',
    category: 'care',
    emoji: '🕊️',
    months: [],
    quiet: true,
    keywords: ['sympathy', 'loss', 'grief', 'shraddhanjali', 'rip'],
    titles: ['With deepest sympathy', 'Thinking of you', 'In loving memory'],
    messages: [
      {
        tone: 'warm',
        text: 'I’m so sorry for your loss. There are no words that make this easier, but please know I’m thinking of you and I’m here for anything you need.',
      },
      {
        tone: 'formal',
        text: 'Please accept our heartfelt condolences. Our thoughts are with you and your family during this difficult time. Take all the time you need.',
      },
      {
        tone: 'poetic',
        text: 'Those we love never truly leave us. They live on in every memory, every lesson and every kindness they gave. Holding you close in my thoughts.',
      },
    ],
  }),
  o({
    id: 'thinking-of-you',
    name: 'Thinking of you',
    category: 'care',
    emoji: '🤗',
    months: [],
    keywords: ['support', 'hug', 'care', 'miss you', 'here for you'],
    titles: ['Thinking of you', 'Sending you a hug', 'I’m here for you'],
    messages: [
      {
        tone: 'warm',
        text: 'Just wanted you to know I’m thinking of you. Whatever you’re going through, you don’t have to go through it alone.',
      },
      {
        tone: 'formal',
        text: 'Thinking of you and sending my best wishes. Please don’t hesitate to reach out if there is anything I can do.',
      },
      {
        tone: 'playful',
        text: 'This is a hug in message form. Please accept delivery. Thinking of you!',
      },
      {
        tone: 'poetic',
        text: 'Even on the cloudiest days the sun is still there, waiting. So am I.',
      },
    ],
  }),
  // ---------------- More for people, work and the seasons ----------------
  o({
    id: 'friendship',
    name: 'Friendship',
    category: 'life',
    emoji: '👯',
    months: [],
    keywords: ['best friend', 'bff', 'dosti', 'yaar'],
    titles: ['To my favourite person', 'Friends like you are rare', 'Dosti forever'],
    messages: [
      {
        tone: 'warm',
        text: 'Thank you for the late-night calls, the terrible jokes and for always showing up. My life is better because you’re in it.',
      },
      {
        tone: 'playful',
        text: 'You know far too much about me, so I’m afraid we have to stay friends forever. Those are the rules.',
      },
      {
        tone: 'poetic',
        text: 'Some people arrive and quietly make the whole world feel like home. You are that person for me.',
      },
    ],
  }),
  o({
    id: 'best-wishes',
    name: 'Best wishes',
    category: 'life',
    emoji: '🌟',
    months: [],
    keywords: ['all the best', 'shubhkamnayein', 'good wishes'],
    titles: ['Best wishes', 'All the best', 'Shubhkamnayein'],
    messages: [
      {
        tone: 'warm',
        text: 'Wishing you happiness in everything you do and people around you who make every day a little brighter.',
      },
      {
        tone: 'formal',
        text: 'Please accept my best wishes for the days ahead. May everything you have worked for turn out well.',
      },
      {
        tone: 'poetic',
        text: 'May the road be kind, the company good and the view worth every step.',
      },
    ],
  }),
  o({
    id: 'good-morning',
    name: 'Good morning',
    category: 'life',
    emoji: '☀️',
    months: [],
    keywords: ['suprabhat', 'morning', 'shubh prabhat'],
    titles: ['Good morning', 'Suprabhat', 'Rise and shine'],
    messages: [
      {
        tone: 'warm',
        text: 'Good morning! I hope today brings you good news, good chai and at least one reason to laugh out loud.',
      },
      { tone: 'formal', text: 'Good morning. Wishing you a calm and productive day ahead.' },
      {
        tone: 'playful',
        text: 'Good morning! The bed misses you already, but the day has better plans for you.',
      },
      { tone: 'poetic', text: 'A new morning is a clean page. Write something kind on it.' },
    ],
  }),
  o({
    id: 'good-night',
    name: 'Good night',
    category: 'life',
    emoji: '🌙',
    months: [],
    keywords: ['shubh ratri', 'sweet dreams', 'night'],
    titles: ['Good night', 'Shubh Ratri', 'Sweet dreams'],
    messages: [
      {
        tone: 'warm',
        text: 'Good night! Put the day down gently, you did enough. Sleep well and wake up smiling.',
      },
      { tone: 'playful', text: 'Phone down, blanket up, dreams on. Good night!' },
      { tone: 'poetic', text: 'The moon is keeping watch tonight, so you can rest. Sweet dreams.' },
    ],
  }),
  o({
    id: 'appreciation',
    name: 'Appreciation',
    category: 'life',
    emoji: '💛',
    months: [],
    keywords: ['appreciate', 'grateful', 'you are amazing'],
    titles: ['I appreciate you', 'You make a difference', 'Grateful for you'],
    messages: [
      {
        tone: 'warm',
        text: 'I don’t say it often enough: I notice everything you do, and I’m grateful for all of it.',
      },
      {
        tone: 'formal',
        text: 'I would like to express my sincere appreciation for your time, effort and care. It has made a real difference.',
      },
      { tone: 'poetic', text: 'Quiet kindness leaves the loudest echo. Thank you for yours.' },
    ],
  }),
  o({
    id: 'business-congratulations',
    name: 'Business congratulations',
    category: 'work',
    emoji: '🏆',
    months: [],
    keywords: ['award', 'success', 'win', 'achievement'],
    titles: [
      'Congratulations on your success',
      'A well-deserved win',
      'Here’s to your achievement',
    ],
    messages: [
      {
        tone: 'warm',
        text: 'Congratulations to you and your whole team! It is wonderful to see your hard work recognised.',
      },
      {
        tone: 'formal',
        text: 'Heartiest congratulations on this achievement. It reflects your vision and the dedication of your team. We wish you continued success.',
      },
      {
        tone: 'poetic',
        text: 'Success looks sudden only to those who never saw the work. Congratulations on every step that led here.',
      },
    ],
  }),
  o({
    id: 'client-appreciation',
    name: 'Client appreciation',
    category: 'work',
    emoji: '🤝',
    months: [],
    keywords: ['customer', 'thank you client', 'loyalty'],
    titles: ['Thank you for your trust', 'We value your partnership', 'Grateful to work with you'],
    messages: [
      {
        tone: 'warm',
        text: 'Thank you for choosing to work with us. Your trust means a great deal to everyone on our team.',
      },
      {
        tone: 'formal',
        text: 'We sincerely appreciate your business and the confidence you place in us. We look forward to serving you for many years to come.',
      },
      {
        tone: 'poetic',
        text: 'Good business is built on trust, and you have given us yours. Thank you.',
      },
    ],
  }),
  o({
    id: 'business-anniversary',
    name: 'Business anniversary',
    category: 'work',
    emoji: '🏢',
    months: [],
    keywords: ['years in business', 'company anniversary'],
    titles: [
      'Happy business anniversary',
      'Celebrating your milestone',
      'Another year of excellence',
    ],
    messages: [
      {
        tone: 'warm',
        text: 'Happy anniversary to your business! It has been a joy to watch it grow, and we can’t wait to see what comes next.',
      },
      {
        tone: 'formal',
        text: 'Congratulations on this important milestone. We wish your organisation continued growth and success in the years ahead.',
      },
      {
        tone: 'poetic',
        text: 'Every great company began as one brave idea. Here’s to yours, and to all the years ahead.',
      },
    ],
  }),
  o({
    id: 'foundation-day',
    name: 'Company foundation day',
    category: 'work',
    emoji: '🏛️',
    months: [],
    keywords: ['founders day', 'sthapna diwas', 'raising day'],
    titles: ['Happy Foundation Day', 'Celebrating where we began', 'Proud of our journey'],
    messages: [
      {
        tone: 'warm',
        text: 'Today we celebrate the day it all began, and every person who has helped us get here. Happy Foundation Day!',
      },
      {
        tone: 'formal',
        text: 'On our Foundation Day, we thank our employees, clients and partners for their trust and commitment. We look ahead with confidence.',
      },
      {
        tone: 'poetic',
        text: 'From one small beginning to all of this. The story is ours, and the best chapters are still being written.',
      },
    ],
  }),
  o({
    id: 'employee-appreciation',
    name: 'Employee appreciation',
    category: 'work',
    emoji: '🌟',
    months: [3],
    keywords: ['staff', 'team', 'recognition', 'employee of the month'],
    titles: ['You make us better', 'Thank you for all you do', 'Star of the team'],
    messages: [
      {
        tone: 'warm',
        text: 'Your effort, your ideas and your kindness make this a better place to work. Thank you for everything you do.',
      },
      {
        tone: 'formal',
        text: 'We would like to recognise your outstanding contribution. Your commitment sets an example for all of us.',
      },
      {
        tone: 'playful',
        text: 'Official notice: you have been found guilty of being excellent at your job. The sentence is applause.',
      },
    ],
  }),
  o({
    id: 'employee-birthday',
    name: 'Employee birthday',
    category: 'work',
    emoji: '🎂',
    months: [],
    keywords: ['colleague birthday', 'office birthday', 'team birthday'],
    titles: ['Happy birthday from all of us', 'Wishing you a wonderful birthday', 'It’s your day'],
    messages: [
      {
        tone: 'warm',
        text: 'Happy birthday from the whole team! We are lucky to have you with us. Enjoy your day.',
      },
      {
        tone: 'formal',
        text: 'On behalf of the entire organisation, we wish you a very happy birthday and a year full of health and success.',
      },
      {
        tone: 'playful',
        text: 'Happy birthday! Today your only deliverable is eating cake. No extensions will be granted.',
      },
    ],
  }),
  o({
    id: 'project-completion',
    name: 'Project completion',
    category: 'work',
    emoji: '✅',
    months: [],
    keywords: ['project done', 'delivered', 'go live', 'milestone'],
    titles: ['We did it', 'Project complete', 'Delivered, together'],
    messages: [
      {
        tone: 'warm',
        text: 'We made it! Thank you for the long days, the clever fixes and the good humour. This one belongs to all of us.',
      },
      {
        tone: 'formal',
        text: 'We are pleased to mark the successful completion of the project. Thank you for your professionalism and dedication throughout.',
      },
      { tone: 'playful', text: 'The project is done! Please close all 47 tabs and breathe.' },
    ],
  }),
  o({
    id: 'partnership',
    name: 'New partnership',
    category: 'work',
    emoji: '🤝',
    months: [],
    keywords: ['collaboration', 'joint venture', 'alliance', 'agreement'],
    titles: ['Here’s to our partnership', 'Stronger together', 'Welcome, partner'],
    messages: [
      {
        tone: 'warm',
        text: 'We are so happy to be working together. Here’s to shared ideas, honest conversations and great results.',
      },
      {
        tone: 'formal',
        text: 'We are delighted to begin this partnership and look forward to a long and mutually rewarding association.',
      },
      {
        tone: 'poetic',
        text: 'Two paths meet, and the road becomes wider. Here’s to everything we will build together.',
      },
    ],
  }),
  o({
    id: 'corporate-festive',
    name: 'Festive wishes from the company',
    category: 'work',
    emoji: '🎊',
    months: [10, 11, 12],
    keywords: ['season greetings', 'corporate festival', 'holiday greetings'],
    titles: ['Season’s greetings', 'Warm festive wishes', 'Happy holidays'],
    messages: [
      {
        tone: 'warm',
        text: 'As the celebrations begin, our whole team wishes you and your family joy, rest and time with the people you love.',
      },
      {
        tone: 'formal',
        text: 'We extend our warmest festive greetings to you and your organisation. Thank you for your continued association with us.',
      },
      {
        tone: 'poetic',
        text: 'May the lights of this season stay with you long after the celebrations end.',
      },
    ],
  }),
  o({
    id: 'professional-thanks',
    name: 'Professional thank-you',
    category: 'work',
    emoji: '💼',
    months: [],
    keywords: ['thanks for your time', 'meeting', 'interview', 'support'],
    titles: ['Thank you', 'With sincere thanks', 'Much appreciated'],
    messages: [
      {
        tone: 'warm',
        text: 'Thank you for your time and your help. It made a real difference, and I’m grateful.',
      },
      {
        tone: 'formal',
        text: 'Thank you for your valuable time and support. I sincerely appreciate it and look forward to our continued association.',
      },
      { tone: 'poetic', text: 'A little help at the right time is never little. Thank you.' },
    ],
  }),
  o({
    id: 'spring',
    name: 'Spring',
    category: 'seasons',
    emoji: '🌷',
    months: [2, 3, 4],
    keywords: ['vasant', 'basant', 'blossom'],
    titles: ['Hello, spring', 'Happy Basant', 'Time to bloom'],
    messages: [
      {
        tone: 'warm',
        text: 'New leaves, longer days and flowers in unexpected places. I hope this spring brings you something new to love.',
      },
      { tone: 'formal', text: 'Wishing you a fresh and rewarding spring season.' },
      {
        tone: 'poetic',
        text: 'Nothing blooms all year, and everything blooms in its own time. Happy spring.',
      },
    ],
  }),
  o({
    id: 'summer',
    name: 'Summer',
    category: 'seasons',
    emoji: '🌞',
    months: [4, 5, 6],
    keywords: ['garmi', 'holidays', 'mango', 'vacation'],
    titles: ['Hello, sunshine', 'Happy summer', 'Mango season is here'],
    messages: [
      {
        tone: 'warm',
        text: 'Wishing you slow afternoons, cold drinks and all the mangoes you can eat. Have a beautiful summer!',
      },
      { tone: 'formal', text: 'Wishing you and your family a pleasant and restful summer.' },
      { tone: 'playful', text: 'Forecast: 100% chance of ice cream. Happy summer!' },
    ],
  }),
  o({
    id: 'monsoon',
    name: 'Monsoon',
    category: 'seasons',
    emoji: '🌧️',
    months: [6, 7, 8, 9],
    keywords: ['rain', 'baarish', 'sawan', 'pakora'],
    titles: ['Happy monsoon', 'Baarish aur chai', 'Let it rain'],
    messages: [
      {
        tone: 'warm',
        text: 'The first rain, the smell of wet earth and something hot to eat. I hope this monsoon washes every worry away.',
      },
      { tone: 'playful', text: 'Weather update: heavy rain, heavier pakoras. Come over!' },
      {
        tone: 'poetic',
        text: 'Let the rain write its songs on your window, and take the day a little slower.',
      },
    ],
  }),
  o({
    id: 'autumn',
    name: 'Autumn',
    category: 'seasons',
    emoji: '🍁',
    months: [9, 10, 11],
    keywords: ['fall', 'sharad', 'harvest'],
    titles: ['Hello, autumn', 'Golden days', 'Happy autumn'],
    messages: [
      {
        tone: 'warm',
        text: 'Golden light, cool evenings and warm cups. I hope autumn is gentle with you.',
      },
      { tone: 'formal', text: 'Wishing you a pleasant and prosperous autumn season.' },
      {
        tone: 'poetic',
        text: 'The trees are about to show us how lovely it can be to let things go.',
      },
    ],
  }),
  o({
    id: 'winter',
    name: 'Winter',
    category: 'seasons',
    emoji: '❄️',
    months: [12, 1, 2],
    keywords: ['sardi', 'snow', 'cosy'],
    titles: ['Warm winter wishes', 'Stay cosy', 'Hello, winter'],
    messages: [
      {
        tone: 'warm',
        text: 'Sending you warmth for the cold days: soft blankets, hot chai and good company.',
      },
      { tone: 'formal', text: 'Wishing you good health and warmth this winter season.' },
      {
        tone: 'playful',
        text: 'Winter rule: whoever leaves the blanket makes the chai. Stay cosy!',
      },
    ],
  }),
  o({
    id: 'christmas-season',
    name: 'Christmas season',
    category: 'seasons',
    emoji: '🎅',
    months: [12],
    keywords: ['santa', 'festive season', 'advent'],
    titles: ['’Tis the season', 'Merry and bright', 'Season of joy'],
    messages: [
      {
        tone: 'warm',
        text: 'Wishing you twinkling lights, full plates and people you love all through the Christmas season.',
      },
      { tone: 'formal', text: 'Warm wishes to you and your family this Christmas season.' },
      {
        tone: 'playful',
        text: 'Santa checked the list twice. You’re on the good one. Just barely.',
      },
    ],
  }),
  o({
    id: 'new-year-season',
    name: 'New Year season',
    category: 'seasons',
    emoji: '🥂',
    months: [12, 1],
    keywords: ['year end', 'naya saal', 'new beginnings'],
    titles: ['Cheers to what’s next', 'A fresh start', 'Here’s to the year ahead'],
    messages: [
      {
        tone: 'warm',
        text: 'Thank you for being part of my year. I hope the next one is kinder, brighter and full of good surprises.',
      },
      {
        tone: 'formal',
        text: 'As the year draws to a close, we thank you for your association and wish you success in the year ahead.',
      },
      {
        tone: 'poetic',
        text: 'Leave the heavy things in the old year. Carry only what makes you light.',
      },
    ],
  }),
] as const satisfies readonly GreetingOccasion[];

export type GreetingOccasionId = (typeof GREETING_OCCASIONS)[number]['id'];
const OCCASION_IDS = GREETING_OCCASIONS.map((x) => x.id) as [
  GreetingOccasionId,
  ...GreetingOccasionId[],
];
export const GreetingOccasionIdSchema = z.enum(OCCASION_IDS);

export const MAX_GREETING_TITLE = 80;
export const MAX_GREETING_TO = 60;

/** `metadata.greeting` on a greeting card message, and `greeting` on a send request. */
export const GreetingCardSchema = z.object({
  occasionId: GreetingOccasionIdSchema,
  styleId: GreetingStyleIdSchema,
  /** The headline on the card, e.g. "Happy Diwali". Editable before sending. */
  title: z.string().trim().min(1).max(MAX_GREETING_TITLE),
  /** Who it is for, shown as "Dear …". */
  to: z.string().trim().max(MAX_GREETING_TO).nullable().default(null),
});
export type GreetingCard = z.infer<typeof GreetingCardSchema>;

/** The greeting card a message carries, or null. */
export function greetingOf(m: { metadata?: Record<string, unknown> }): GreetingCard | null {
  const r = GreetingCardSchema.safeParse(m.metadata?.greeting);
  return r.success ? r.data : null;
}

/** The built-in occasions and those added in the Console. */
export const allOccasions = (): readonly GreetingOccasion[] => [
  ...GREETING_OCCASIONS,
  ...creativeLibrary().occasions,
];
export function greetingOccasion(id: string): GreetingOccasion | null {
  return allOccasions().find((x) => x.id === id) ?? null;
}

/** Organization rules: Administration → Greeting cards. Missing means on, everything offered. */
export const GREETING_BRANDING = ['everyone', 'admins', 'off'] as const;
export const GreetingPolicySchema = z.object({
  enabled: z.boolean().default(true),
  /** Categories hidden from the picker (for example, to keep festivals out of a client space). */
  hiddenCategories: z.array(GreetingCategorySchema).max(GREETING_CATEGORIES.length).default([]),
  /** Who may put the organization's name, logo and colour on cards. */
  branding: z.enum(GREETING_BRANDING).default('admins'),
});
export type GreetingPolicy = z.infer<typeof GreetingPolicySchema>;
export const DEFAULT_GREETING_POLICY: GreetingPolicy = {
  enabled: true,
  hiddenCategories: [],
  branding: 'admins',
};

type Offered = Pick<GreetingPolicy, 'enabled' | 'hiddenCategories'>;
export function greetingAllowed(policy: Offered, occasionId: string): boolean {
  if (!policy.enabled) return false;
  const occ = greetingOccasion(occasionId);
  return !!occ && !policy.hiddenCategories.includes(occ.category);
}

/** The occasions on offer under a policy, in catalogue order. */
export function offeredOccasions(policy: Offered): GreetingOccasion[] {
  if (!policy.enabled) return [];
  return (GREETING_OCCASIONS as readonly GreetingOccasion[]).filter(
    (x) => !policy.hiddenCategories.includes(x.category),
  );
}

/**
 * Festivals that usually fall this month or next, soonest first, for "Coming up".
 * Lunar festivals move each year, so this is a hint, not a calendar.
 */
export function upcomingOccasions(
  occasions: readonly GreetingOccasion[],
  now: Date = new Date(),
): GreetingOccasion[] {
  const m = now.getMonth() + 1;
  const next = (m % 12) + 1;
  const rank = (x: GreetingOccasion) =>
    x.months.includes(m) ? 0 : x.months.includes(next) ? 1 : 2;
  return occasions.filter((x) => x.months.length && rank(x) < 2).sort((a, b) => rank(a) - rank(b));
}

/** Case- and accent-insensitive search over names and keywords. */
export function searchOccasions(
  occasions: readonly GreetingOccasion[],
  query: string,
): GreetingOccasion[] {
  const fold = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const q = fold(query.trim());
  if (!q) return [...occasions];
  return occasions.filter((x) =>
    [x.name, ...(x.keywords ?? []), ...x.titles].some((s) => fold(s).includes(q)),
  );
}

/** Text for previews and notifications: "🪔 Happy Diwali: <message>". */
export function greetingPreview(card: GreetingCard, text: string): string {
  const occ = greetingOccasion(card.occasionId);
  return `${occ?.emoji ?? '🎉'} ${card.title}${text ? `: ${text}` : ''}`;
}

export const GreetingPolicyStateSchema = z.object({ policy: GreetingPolicySchema });
export type GreetingPolicyState = z.infer<typeof GreetingPolicyStateSchema>;
