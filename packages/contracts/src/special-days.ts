import { MOVABLE_DATES } from './special-days-dates.js';
export { MOVABLE_DATES_LAST_YEAR } from './special-days-dates.js';

/**
 * Special days (docs/my-calendy.md): Indian and international festivals, national days, public
 * holidays and observances, worked out on the device for any year. Each day says what it is:
 * an official holiday where you live, a cultural occasion, or an international observance.
 */
export const SPECIAL_DAY_CATEGORIES = [
  {
    id: 'national',
    label: 'National days and public holidays',
    hint: 'Republic Day, Independence Day and the public holidays of your countries',
    color: '#2563EB',
  },
  {
    id: 'indian',
    label: 'Festivals of India',
    hint: 'Diwali, Holi, Eid, Raksha Bandhan, Navratri and more',
    color: '#EA580C',
  },
  {
    id: 'regional',
    label: 'Regional festivals of India',
    hint: 'Onam, Pongal, Bihu, Chhath Puja, Lohri and more',
    color: '#0D9488',
  },
  {
    id: 'world',
    label: 'Festivals around the world',
    hint: 'New Year, Christmas, Easter, Lunar New Year, Halloween',
    color: '#DB2777',
  },
  {
    id: 'observance',
    label: 'International days',
    hint: 'Women’s Day, Environment Day, Labour Day, Yoga Day',
    color: '#7C3AED',
  },
] as const;
export type SpecialDayCategory = (typeof SPECIAL_DAY_CATEGORIES)[number]['id'];
export const SPECIAL_DAY_CATEGORY_IDS = SPECIAL_DAY_CATEGORIES.map((c) => c.id) as [
  SpecialDayCategory,
  ...SpecialDayCategory[],
];

/** official: a holiday by law in your country; cultural: a festival; observance: a themed day. */
export type SpecialDayKind = 'official' | 'cultural' | 'observance';
export const SPECIAL_DAY_KIND_LABELS: Record<SpecialDayKind, string> = {
  official: 'Official holiday',
  cultural: 'Cultural occasion',
  observance: 'International observance',
};

/** Countries whose public holidays My Calendar knows. */
export const HOLIDAY_COUNTRIES = [
  { code: 'IN', name: 'India', flag: '🇮🇳' },
  { code: 'US', name: 'United States', flag: '🇺🇸' },
  { code: 'GB', name: 'United Kingdom', flag: '🇬🇧' },
  { code: 'CA', name: 'Canada', flag: '🇨🇦' },
  { code: 'AU', name: 'Australia', flag: '🇦🇺' },
  { code: 'AE', name: 'United Arab Emirates', flag: '🇦🇪' },
  { code: 'SG', name: 'Singapore', flag: '🇸🇬' },
] as const;
export type HolidayCountry = (typeof HOLIDAY_COUNTRIES)[number]['code'];
export const HOLIDAY_COUNTRY_CODES = HOLIDAY_COUNTRIES.map((c) => c.code) as [
  HolidayCountry,
  ...HolidayCountry[],
];

/** Parts of India for the regional festivals. */
export const INDIA_REGIONS = [
  { id: 'north', label: 'North India' },
  { id: 'south', label: 'South India' },
  { id: 'east', label: 'East India' },
  { id: 'west', label: 'West India' },
  { id: 'northeast', label: 'North-East India' },
] as const;
export type IndiaRegion = (typeof INDIA_REGIONS)[number]['id'];
export const INDIA_REGION_IDS = INDIA_REGIONS.map((r) => r.id) as [IndiaRegion, ...IndiaRegion[]];

type Rule =
  | { md: [month: number, day: number] }
  /** The nth weekday (0 = Sunday) of a month; n = -1 is the last one. */
  | { nth: [month: number, weekday: number, n: number] }
  /** Days from Easter Sunday. */
  | { easter: number }
  | { table: string };

export interface SpecialDayDef {
  id: string;
  name: string;
  emoji: string;
  category: SpecialDayCategory;
  kind: Exclude<SpecialDayKind, 'official'>;
  on: Rule;
  about: string;
  /** A public holiday by law in these countries. */
  official?: HolidayCountry[];
  /** Shown only to people who follow one of these countries. */
  only?: HolidayCountry[];
  /** Regional festivals: where in India. */
  regions?: IndiaRegion[];
  /** The big ones: highlighted, and reminded about by default. */
  major?: boolean;
  /** The date depends on the moon and may move by a day. */
  moon?: boolean;
  /** Matching greeting card occasion (greetings.ts). */
  greeting?: string;
}

const d = (
  id: string,
  name: string,
  emoji: string,
  category: SpecialDayCategory,
  on: Rule,
  about: string,
  extra: Partial<SpecialDayDef> = {},
): SpecialDayDef => ({
  id,
  name,
  emoji,
  category,
  kind: category === 'observance' ? 'observance' : 'cultural',
  on,
  about,
  ...extra,
});
const nat = (
  id: string,
  name: string,
  emoji: string,
  on: Rule,
  about: string,
  countries: HolidayCountry[],
  extra: Partial<SpecialDayDef> = {},
) => d(id, name, emoji, 'national', on, about, { official: countries, only: countries, ...extra });
const t = (table: string): Rule => ({ table });
const IN: HolidayCountry[] = ['IN'];

export const SPECIAL_DAYS: SpecialDayDef[] = [
  // ── National days and public holidays ──
  nat(
    'republic-day',
    'Republic Day',
    '🇮🇳',
    { md: [1, 26] },
    'India’s Constitution came into force on this day in 1950.',
    IN,
    { major: true, greeting: 'republic-day' },
  ),
  nat(
    'independence-day',
    'Independence Day',
    '🇮🇳',
    { md: [8, 15] },
    'India became independent on this day in 1947.',
    IN,
    { major: true, greeting: 'independence-day' },
  ),
  nat(
    'gandhi-jayanti',
    'Gandhi Jayanti',
    '🕊️',
    { md: [10, 2] },
    'The birthday of Mahatma Gandhi.',
    IN,
    { major: true },
  ),
  nat(
    'mlk-day',
    'Martin Luther King Jr. Day',
    '✊',
    { nth: [1, 1, 3] },
    'Honours the civil rights leader.',
    ['US'],
  ),
  nat(
    'presidents-day',
    'Presidents’ Day',
    '🎩',
    { nth: [2, 1, 3] },
    'Washington’s Birthday, a federal holiday.',
    ['US'],
  ),
  nat(
    'memorial-day',
    'Memorial Day',
    '🎖️',
    { nth: [5, 1, -1] },
    'Remembers those who died serving in the US armed forces.',
    ['US'],
  ),
  nat(
    'juneteenth',
    'Juneteenth',
    '✨',
    { md: [6, 19] },
    'Marks the end of slavery in the United States.',
    ['US'],
  ),
  nat(
    'us-independence-day',
    'Independence Day (US)',
    '🎆',
    { md: [7, 4] },
    'The Fourth of July.',
    ['US'],
    { major: true },
  ),
  nat('us-labor-day', 'Labor Day', '🛠️', { nth: [9, 1, 1] }, 'Celebrates working people.', [
    'US',
    'CA',
  ]),
  nat(
    'columbus-day',
    'Columbus Day / Indigenous Peoples’ Day',
    '🧭',
    { nth: [10, 1, 2] },
    'A US federal holiday.',
    ['US'],
  ),
  nat('veterans-day', 'Veterans Day', '🎖️', { md: [11, 11] }, 'Honours everyone who served.', [
    'US',
  ]),
  nat(
    'uk-early-may',
    'Early May bank holiday',
    '🌷',
    { nth: [5, 1, 1] },
    'A bank holiday in the United Kingdom.',
    ['GB'],
  ),
  nat(
    'uk-spring',
    'Spring bank holiday',
    '🌼',
    { nth: [5, 1, -1] },
    'A bank holiday in the United Kingdom.',
    ['GB'],
  ),
  nat(
    'uk-summer',
    'Summer bank holiday',
    '🏖️',
    { nth: [8, 1, -1] },
    'A bank holiday in England, Wales and Northern Ireland.',
    ['GB'],
  ),
  nat('canada-day', 'Canada Day', '🍁', { md: [7, 1] }, 'Canada’s national day.', ['CA'], {
    major: true,
  }),
  nat(
    'australia-day',
    'Australia Day',
    '🇦🇺',
    { md: [1, 26] },
    'Australia’s national day.',
    ['AU'],
    { major: true },
  ),
  nat(
    'anzac-day',
    'Anzac Day',
    '🌺',
    { md: [4, 25] },
    'A day of remembrance in Australia and New Zealand.',
    ['AU'],
  ),
  nat(
    'uae-national-day',
    'UAE National Day',
    '🇦🇪',
    { md: [12, 2] },
    'Eid Al Etihad, the union of the Emirates.',
    ['AE'],
    { major: true },
  ),
  nat(
    'singapore-national-day',
    'Singapore National Day',
    '🇸🇬',
    { md: [8, 9] },
    'Singapore’s independence in 1965.',
    ['SG'],
    { major: true },
  ),
  nat('boxing-day', 'Boxing Day', '🎁', { md: [12, 26] }, 'The day after Christmas.', ['GB', 'AU']),
  nat('easter-monday', 'Easter Monday', '🐣', { easter: 1 }, 'The day after Easter Sunday.', [
    'AU',
  ]),

  // ── Festivals of India ──
  d(
    'diwali',
    'Diwali',
    '🪔',
    'indian',
    t('diwali'),
    'The festival of lights: diyas, sweets and time with family.',
    { official: ['IN', 'SG'], major: true, greeting: 'diwali' },
  ),
  d(
    'dhanteras',
    'Dhanteras',
    '🪙',
    'indian',
    t('dhanteras'),
    'The first day of Diwali, for new beginnings and good fortune.',
  ),
  d(
    'govardhan-puja',
    'Govardhan Puja',
    '⛰️',
    'indian',
    t('govardhan-puja'),
    'The day after Diwali in many homes.',
  ),
  d(
    'bhai-dooj',
    'Bhai Dooj',
    '👫',
    'indian',
    t('bhai-dooj'),
    'Brothers and sisters celebrate each other.',
    { greeting: 'bhai-dooj' },
  ),
  d('holi', 'Holi', '🎨', 'indian', t('holi'), 'The festival of colours and the start of spring.', {
    official: IN,
    major: true,
    greeting: 'holi',
  }),
  d(
    'eid-ul-fitr',
    'Eid ul-Fitr',
    '🌙',
    'indian',
    t('eid-ul-fitr'),
    'The end of the holy month of Ramadan.',
    { official: ['IN', 'AE', 'SG'], major: true, moon: true, greeting: 'eid-ul-fitr' },
  ),
  d(
    'eid-al-adha',
    'Eid al-Adha',
    '🕌',
    'indian',
    t('eid-al-adha'),
    'Bakrid, the festival of sacrifice.',
    { official: ['IN', 'AE', 'SG'], major: true, moon: true, greeting: 'eid-al-adha' },
  ),
  d('muharram', 'Muharram (Ashura)', '🌙', 'indian', t('muharram'), 'A day of remembrance.', {
    official: IN,
    moon: true,
  }),
  d(
    'milad-un-nabi',
    'Milad-un-Nabi',
    '🌙',
    'indian',
    t('milad-un-nabi'),
    'The birthday of the Prophet Muhammad.',
    { official: IN, moon: true },
  ),
  d(
    'maha-shivratri',
    'Maha Shivratri',
    '🔱',
    'indian',
    t('maha-shivratri'),
    'The great night of Lord Shiva.',
    { greeting: 'maha-shivratri' },
  ),
  d('ram-navami', 'Ram Navami', '🏹', 'indian', t('ram-navami'), 'The birth of Lord Rama.', {
    official: IN,
    greeting: 'ram-navami',
  }),
  d(
    'hanuman-jayanti',
    'Hanuman Jayanti',
    '🚩',
    'indian',
    t('hanuman-jayanti'),
    'The birth of Lord Hanuman.',
  ),
  d(
    'mahavir-jayanti',
    'Mahavir Jayanti',
    '🪷',
    'indian',
    t('mahavir-jayanti'),
    'The birth of Lord Mahavira.',
    { official: IN, greeting: 'mahavir-jayanti' },
  ),
  d(
    'buddha-purnima',
    'Buddha Purnima',
    '🪷',
    'indian',
    t('buddha-purnima'),
    'The birth and enlightenment of the Buddha.',
    { official: IN, greeting: 'buddha-purnima' },
  ),
  d(
    'guru-purnima',
    'Guru Purnima',
    '📿',
    'indian',
    t('guru-purnima'),
    'A day to thank teachers and mentors.',
  ),
  d(
    'raksha-bandhan',
    'Raksha Bandhan',
    '🧵',
    'indian',
    t('raksha-bandhan'),
    'Sisters tie a rakhi and brothers promise to protect.',
    { major: true, greeting: 'raksha-bandhan' },
  ),
  d('janmashtami', 'Janmashtami', '🦚', 'indian', t('janmashtami'), 'The birth of Lord Krishna.', {
    official: IN,
    major: true,
    greeting: 'janmashtami',
  }),
  d(
    'ganesh-chaturthi',
    'Ganesh Chaturthi',
    '🐘',
    'indian',
    t('ganesh-chaturthi'),
    'Lord Ganesha is welcomed home.',
    { major: true, greeting: 'ganesh-chaturthi' },
  ),
  d(
    'navratri',
    'Navratri begins',
    '💃',
    'indian',
    t('navratri'),
    'Nine nights of worship, garba and dandiya.',
    { major: true, greeting: 'navratri' },
  ),
  d(
    'dussehra',
    'Dussehra',
    '🏹',
    'indian',
    t('dussehra'),
    'Vijayadashami, the victory of good over evil.',
    { official: IN, major: true, greeting: 'dussehra' },
  ),
  d(
    'karwa-chauth',
    'Karwa Chauth',
    '🌕',
    'indian',
    t('karwa-chauth'),
    'A fast kept for a partner’s long life.',
  ),
  d(
    'guru-nanak-jayanti',
    'Guru Nanak Jayanti',
    '🙏',
    'indian',
    t('guru-nanak-jayanti'),
    'Gurpurab, the birth of Guru Nanak Dev Ji.',
    { official: IN, greeting: 'guru-nanak-jayanti' },
  ),
  d(
    'basant-panchami',
    'Basant Panchami',
    '🌼',
    'indian',
    t('basant-panchami'),
    'Saraswati Puja and the first sign of spring.',
  ),

  // ── Regional festivals of India ──
  d(
    'lohri',
    'Lohri',
    '🔥',
    'regional',
    { md: [1, 13] },
    'Bonfires and folk songs in Punjab and the north.',
    { regions: ['north'], greeting: 'lohri' },
  ),
  d(
    'makar-sankranti',
    'Makar Sankranti',
    '🪁',
    'regional',
    t('makar-sankranti'),
    'The harvest festival, with kites and til sweets.',
    { regions: ['north', 'west', 'south', 'east'], major: true, greeting: 'makar-sankranti' },
  ),
  d('pongal', 'Pongal', '🍚', 'regional', t('makar-sankranti'), 'The Tamil harvest festival.', {
    regions: ['south'],
    greeting: 'pongal',
  }),
  d(
    'ugadi',
    'Ugadi / Gudi Padwa',
    '🥭',
    'regional',
    t('ugadi'),
    'New year in the Deccan and Maharashtra.',
    { regions: ['south', 'west'], greeting: 'ugadi-gudi-padwa' },
  ),
  d('baisakhi', 'Baisakhi', '🌾', 'regional', t('baisakhi'), 'The harvest and the Sikh new year.', {
    regions: ['north'],
    greeting: 'baisakhi',
  }),
  d('vishu', 'Vishu', '🌻', 'regional', t('vishu'), 'New year in Kerala.', { regions: ['south'] }),
  d('bihu', 'Bohag Bihu', '🥁', 'regional', t('bihu'), 'The Assamese new year.', {
    regions: ['northeast'],
  }),
  d(
    'rath-yatra',
    'Rath Yatra',
    '🛕',
    'regional',
    t('rath-yatra'),
    'The chariot festival of Puri.',
    { regions: ['east'] },
  ),
  d('onam', 'Onam', '🌸', 'regional', t('onam'), 'Kerala’s harvest festival: pookalam and sadya.', {
    regions: ['south'],
    greeting: 'onam',
  }),
  d(
    'durga-puja',
    'Durga Puja (Ashtami)',
    '🪷',
    'regional',
    t('durga-puja'),
    'The heart of the Bengali celebrations.',
    { regions: ['east', 'northeast'], greeting: 'durga-puja' },
  ),
  d(
    'chhath-puja',
    'Chhath Puja',
    '🌅',
    'regional',
    t('chhath-puja'),
    'Prayers to the setting and rising sun.',
    { regions: ['east', 'north'], greeting: 'chhath-puja' },
  ),
  d(
    'navroz',
    'Parsi New Year (Navroz)',
    '🌷',
    'regional',
    { md: [3, 21] },
    'Jamshedi Navroz, the first day of spring.',
    { regions: ['west'], greeting: 'navroz' },
  ),

  // ── Festivals around the world ──
  d('new-year', 'New Year’s Day', '🎉', 'world', { md: [1, 1] }, 'A brand new year begins.', {
    official: ['US', 'GB', 'CA', 'AU', 'AE', 'SG'],
    major: true,
    greeting: 'new-year',
  }),
  d(
    'new-years-eve',
    'New Year’s Eve',
    '🥂',
    'world',
    { md: [12, 31] },
    'The last night of the year.',
  ),
  d(
    'valentines-day',
    'Valentine’s Day',
    '❤️',
    'world',
    { md: [2, 14] },
    'A day for the people you love.',
    { major: true, greeting: 'valentines-day' },
  ),
  d(
    'lunar-new-year',
    'Lunar New Year',
    '🧧',
    'world',
    t('lunar-new-year'),
    'Spring Festival across East and South-East Asia.',
    { official: ['SG'], greeting: 'lunar-new-year' },
  ),
  d(
    'st-patricks-day',
    'St Patrick’s Day',
    '☘️',
    'world',
    { md: [3, 17] },
    'A celebration of Irish culture.',
    { greeting: 'st-patricks-day' },
  ),
  d(
    'good-friday',
    'Good Friday',
    '✝️',
    'world',
    { easter: -2 },
    'Christians remember the crucifixion of Jesus.',
    { official: ['IN', 'GB', 'CA', 'AU', 'SG'], major: true },
  ),
  d(
    'easter',
    'Easter Sunday',
    '🐣',
    'world',
    { easter: 0 },
    'Christians celebrate the resurrection of Jesus.',
    { major: true, greeting: 'easter' },
  ),
  d('mothers-day', 'Mother’s Day', '💐', 'world', { nth: [5, 0, 2] }, 'Thank you, Mum.', {
    greeting: 'mothers-day',
  }),
  d('fathers-day', 'Father’s Day', '👔', 'world', { nth: [6, 0, 3] }, 'Thank you, Dad.', {
    greeting: 'fathers-day',
  }),
  d(
    'friendship-day',
    'Friendship Day',
    '🤝',
    'world',
    { nth: [8, 0, 1] },
    'Celebrated in India on the first Sunday of August.',
    { greeting: 'friendship-day' },
  ),
  d(
    'mid-autumn',
    'Mid-Autumn Festival',
    '🥮',
    'world',
    t('mid-autumn'),
    'Mooncakes and lanterns under the full moon.',
    { greeting: 'mid-autumn' },
  ),
  d(
    'rosh-hashanah',
    'Rosh Hashanah',
    '🍎',
    'world',
    t('rosh-hashanah'),
    'The Jewish new year (first day).',
    { greeting: 'rosh-hashanah' },
  ),
  d('halloween', 'Halloween', '🎃', 'world', { md: [10, 31] }, 'Costumes, pumpkins and treats.', {
    major: true,
    greeting: 'halloween',
  }),
  d(
    'thanksgiving',
    'Thanksgiving',
    '🦃',
    'world',
    { nth: [11, 4, 4] },
    'A day of thanks in the United States.',
    { official: ['US'], greeting: 'thanksgiving' },
  ),
  d(
    'christmas-eve',
    'Christmas Eve',
    '🎄',
    'world',
    { md: [12, 24] },
    'The night before Christmas.',
  ),
  d(
    'christmas',
    'Christmas Day',
    '🎅',
    'world',
    { md: [12, 25] },
    'Christians celebrate the birth of Jesus.',
    { official: ['IN', 'US', 'GB', 'CA', 'AU', 'SG'], major: true, greeting: 'christmas' },
  ),

  // ── International days ──
  d(
    'education-day',
    'International Day of Education',
    '🎓',
    'observance',
    { md: [1, 24] },
    'A United Nations day.',
  ),
  d(
    'womens-day',
    'International Women’s Day',
    '💜',
    'observance',
    { md: [3, 8] },
    'Celebrates the achievements of women.',
    { major: true, greeting: 'womens-day' },
  ),
  d(
    'happiness-day',
    'International Day of Happiness',
    '😊',
    'observance',
    { md: [3, 20] },
    'A United Nations day.',
  ),
  d('water-day', 'World Water Day', '💧', 'observance', { md: [3, 22] }, 'A United Nations day.'),
  d(
    'health-day',
    'World Health Day',
    '🩺',
    'observance',
    { md: [4, 7] },
    'Led by the World Health Organization.',
  ),
  d(
    'earth-day',
    'Earth Day',
    '🌍',
    'observance',
    { md: [4, 22] },
    'Care for the planet we share.',
    { greeting: 'earth-day' },
  ),
  d(
    'labour-day',
    'International Labour Day',
    '👷',
    'observance',
    { md: [5, 1] },
    'May Day, for workers everywhere.',
    { official: ['SG'], major: true, greeting: 'labour-day' },
  ),
  d(
    'nurses-day',
    'International Nurses Day',
    '👩‍⚕️',
    'observance',
    { md: [5, 12] },
    'Thank a nurse today.',
    { greeting: 'nurses-day' },
  ),
  d(
    'environment-day',
    'World Environment Day',
    '🌱',
    'observance',
    { md: [6, 5] },
    'The United Nations’ day for the environment.',
    { major: true, greeting: 'environment-day' },
  ),
  d(
    'yoga-day',
    'International Yoga Day',
    '🧘',
    'observance',
    { md: [6, 21] },
    'Proposed by India, marked worldwide.',
    { greeting: 'yoga-day' },
  ),
  d(
    'doctors-day',
    'National Doctors’ Day',
    '🩺',
    'observance',
    { md: [7, 1] },
    'India thanks its doctors.',
    { only: IN, greeting: 'doctors-day' },
  ),
  d(
    'youth-day',
    'International Youth Day',
    '🌟',
    'observance',
    { md: [8, 12] },
    'A United Nations day.',
  ),
  d(
    'teachers-day',
    'Teachers’ Day',
    '📚',
    'observance',
    { md: [9, 5] },
    'India’s day for teachers, on Dr Radhakrishnan’s birthday.',
    { only: IN, greeting: 'teachers-day' },
  ),
  d(
    'peace-day',
    'International Day of Peace',
    '🕊️',
    'observance',
    { md: [9, 21] },
    'A United Nations day.',
    { greeting: 'peace-day' },
  ),
  d(
    'mental-health-day',
    'World Mental Health Day',
    '💚',
    'observance',
    { md: [10, 10] },
    'Check in with someone today.',
    { greeting: 'mental-health-day' },
  ),
  d(
    'united-nations-day',
    'United Nations Day',
    '🌐',
    'observance',
    { md: [10, 24] },
    'The UN Charter came into force in 1945.',
  ),
  d(
    'kindness-day',
    'World Kindness Day',
    '🤗',
    'observance',
    { md: [11, 13] },
    'One kind thing goes a long way.',
    { greeting: 'kindness-day' },
  ),
  d(
    'childrens-day',
    'Children’s Day',
    '🧒',
    'observance',
    { md: [11, 14] },
    'India’s day for children, on Nehru’s birthday.',
    { only: IN, greeting: 'childrens-day' },
  ),
  d(
    'mens-day',
    'International Men’s Day',
    '💙',
    'observance',
    { md: [11, 19] },
    'Men’s health and wellbeing.',
    { greeting: 'mens-day' },
  ),
  d(
    'disability-day',
    'International Day of Persons with Disabilities',
    '♿',
    'observance',
    { md: [12, 3] },
    'A United Nations day.',
  ),
  d(
    'human-rights-day',
    'Human Rights Day',
    '⚖️',
    'observance',
    { md: [12, 10] },
    'The Universal Declaration was adopted in 1948.',
  ),
];

const BY_ID = new Map(SPECIAL_DAYS.map((x) => [x.id, x]));
export const specialDayDef = (id: string) => BY_ID.get(id) ?? null;

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (y: number, m: number, day: number) => `${y}-${pad(m)}-${pad(day)}`;

/** Easter Sunday (Gregorian, anonymous algorithm). */
export function easterSunday(y: number): string {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const h =
    (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return ymd(y, Math.floor(n / 31), (n % 31) + 1);
}

/** Calendar-day arithmetic on YYYY-MM-DD (no time zones involved). */
export function addDaysYmd(date: string, days: number): string {
  const [y, m, day] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, day + days)).toISOString().slice(0, 10);
}
/** Whole days from `a` to `b` (negative when b is earlier). */
export const daysBetweenYmd = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** The dates a special day falls on in one year (usually one, sometimes two, or unknown). */
export function specialDayDates(
  def: SpecialDayDef,
  year: number,
  country?: string | null,
): string[] {
  const r = def.on;
  if ('md' in r) return [ymd(year, r.md[0], r.md[1])];
  if ('easter' in r) return [addDaysYmd(easterSunday(year), r.easter)];
  if ('nth' in r) {
    const [m, wd, n] = r.nth;
    if (n > 0) {
      const first = new Date(Date.UTC(year, m - 1, 1)).getUTCDay();
      return [ymd(year, m, 1 + ((wd - first + 7) % 7) + (n - 1) * 7)];
    }
    const last = new Date(Date.UTC(year, m, 0));
    return [ymd(year, m, last.getUTCDate() - ((last.getUTCDay() - wd + 7) % 7))];
  }
  const list = (country && MOVABLE_DATES[`${r.table}@${country}`]) || MOVABLE_DATES[r.table] || '';
  return list.split(' ').filter((x) => x.startsWith(`${year}-`));
}

export interface SpecialDayPrefs {
  categories: Partial<Record<SpecialDayCategory, boolean>>;
  countries: string[];
  /** Regions of India to show regional festivals for (empty = all). */
  regions: string[];
  /** Single days switched off. */
  hidden: string[];
}

export interface SpecialDay {
  id: string;
  date: string;
  name: string;
  emoji: string;
  category: SpecialDayCategory;
  kind: SpecialDayKind;
  color: string;
  about: string;
  major: boolean;
  moon: boolean;
  greeting: string | null;
  /** Countries you follow where it is an official holiday. */
  officialIn: string[];
}

const COLOR = Object.fromEntries(SPECIAL_DAY_CATEGORIES.map((c) => [c.id, c.color])) as Record<
  SpecialDayCategory,
  string
>;

/** Special days from `from` to `to` (YYYY-MM-DD, both included), as one person sees them. */
export function specialDaysBetween(from: string, to: string, prefs: SpecialDayPrefs): SpecialDay[] {
  const out: SpecialDay[] = [];
  const y0 = Number(from.slice(0, 4));
  const y1 = Number(to.slice(0, 4));
  for (const def of SPECIAL_DAYS) {
    if (prefs.categories[def.category] === false || prefs.hidden.includes(def.id)) continue;
    if (def.only && !def.only.some((c) => prefs.countries.includes(c))) continue;
    if (def.regions && prefs.regions.length && !def.regions.some((r) => prefs.regions.includes(r)))
      continue;
    const officialIn = (def.official ?? []).filter((c) => prefs.countries.includes(c));
    for (let y = y0; y <= y1; y++)
      for (const date of specialDayDates(def, y, prefs.countries[0]))
        if (date >= from && date <= to)
          out.push({
            id: def.id,
            date,
            name: def.name,
            emoji: def.emoji,
            category: def.category,
            kind: officialIn.length ? 'official' : def.kind,
            color: COLOR[def.category],
            about: def.about,
            major: !!def.major,
            moon: !!def.moon,
            greeting: def.greeting ?? null,
            officialIn,
          });
  }
  return out.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      Number(b.major) - Number(a.major) ||
      a.name.localeCompare(b.name),
  );
}

/** The country to start with, from a time zone. */
export function countryOfTimeZone(tz: string | null | undefined): HolidayCountry {
  const z = tz ?? '';
  if (z === 'Asia/Kolkata' || z === 'Asia/Calcutta') return 'IN';
  if (z === 'Asia/Dubai') return 'AE';
  if (z === 'Asia/Singapore') return 'SG';
  if (z === 'Europe/London') return 'GB';
  if (z.startsWith('Australia/')) return 'AU';
  if (/^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns|Regina|Montreal)$/.test(z))
    return 'CA';
  if (
    /^(US\/|America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Boise|Indiana)|Pacific\/Honolulu)/.test(
      z,
    )
  )
    return 'US';
  return 'IN';
}
