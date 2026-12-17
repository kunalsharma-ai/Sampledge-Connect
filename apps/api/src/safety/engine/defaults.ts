import { SafetySettingsSchema, type SafetySettings } from '@sampledge/contracts';

/** Words that aim a message at someone ("you idiot"), in the languages the engine covers. */
export const SECOND_PERSON = [
  // English
  'you', 'u', 'ur', 'youre', 'your', 'yours', 'yourself', 'ya', 'yo',
  // Hindi / Hinglish / Urdu
  'tu', 'tum', 'tujhe', 'tujh', 'tera', 'teri', 'tere', 'tumhara', 'tumhari', 'tumhe', 'tumko', 'aap', 'apka', 'aapka', 'tuje', 'tereko',
  'तू', 'तुम', 'तुझे', 'तेरा', 'तेरी', 'तेरे', 'तुम्हारा', 'तुम्हारी', 'तुम्हें', 'आप', 'आपका',
  'تو', 'تم', 'تمہارا', 'تمہیں', 'آپ', 'تجھے', 'تیرا', 'تیری',
  // Arabic
  'انت', 'أنت', 'انتي', 'أنتِ', 'انتم', 'يا', 'لك', 'عليك',
  // French, Spanish, Portuguese, Italian, German, Dutch
  'toi', 'te', 'ton', 'ta', 'tes', 'vous', 'tú', 'tu', 'ti', 'usted', 'você', 'voce', 'vc', 'teu', 'tua', 'du', 'dich', 'dir', 'dein', 'deine', 'jij', 'je', 'jou', 'jouw',
  // Russian, Ukrainian, Polish, Turkish
  'ты', 'тебя', 'тебе', 'твой', 'твоя', 'вы', 'ти', 'тебе', 'ty', 'ciebie', 'cię', 'sen', 'seni', 'sana', 'senin',
  // Indonesian, Malay, Vietnamese, Filipino
  'kamu', 'kau', 'lu', 'lo', 'loe', 'elu', 'engkau', 'awak', 'mày', 'mi', 'ikaw', 'ka', 'mo',
  // Bengali, Punjabi, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam
  'তুই', 'তুমি', 'তোর', 'তোকে', 'tui', 'tor', 'toke', 'ਤੂੰ', 'ਤੈਨੂੰ', 'ਤੇਰਾ', 'tenu', 'tainu', 'நீ', 'உன்', 'உன்னை', 'nee', 'un', 'unnai',
  'నువ్వు', 'నీ', 'నిన్ను', 'nuvvu', 'ninnu', 'तुला', 'तुझा', 'तुझी', 'tula', 'tuza', 'તું', 'તને', 'તારો', 'tane', 'taro', 'ನೀನು', 'ನಿನ್ನ', 'neenu', 'ninna', 'നീ', 'നിന്റെ',
  // Chinese, Japanese, Korean (matched as words where spaced)
  '你', '妳', '您', 'お前', 'おまえ', 'てめえ', 'あんた', '너', '니', '당신',
];

/**
 * Context cues. A context-sensitive word next to one of these is not punished: news,
 * medical, education/history/research, reporting or quoting abuse, asking for help, or
 * condemning it. Critical (child safety) content is still sent for review.
 */
export const DEFAULT_CUES: SafetySettings['context']['cues'] = {
  news: [
    'news', 'reported', 'reports say', 'according to', 'police said', 'police say', 'officials said', 'breaking', 'headline', 'article', 'journalist', 'press release', 'court', 'verdict', 'convicted', 'arrested', 'charged with', 'sentenced', 'investigation',
    'khabar', 'samachar', 'खबर', 'समाचार', 'पुलिस ने', 'रिपोर्ट', 'अदालत', 'गिरफ्तार',
    'actualités', 'selon', 'noticias', 'según', 'notícias', 'segundo', 'notizie', 'secondo', 'nachrichten', 'laut', 'новости', 'по данным', '新闻', '据报道', 'ニュース', '報道', '뉴스', 'haber', 'berita', 'tin tức', 'nieuws', 'أخبار', 'خبر', 'وفقا', 'خبریں', 'সংবাদ', 'ਖ਼ਬਰ', 'செய்தி', 'వార్త', 'बातमी', 'સમાચાર',
  ],
  medical: [
    'doctor', 'patient', 'diagnosis', 'diagnosed', 'symptom', 'symptoms', 'treatment', 'clinic', 'hospital', 'medical', 'medicine', 'anatomy', 'gynecologist', 'urologist', 'cancer', 'tumor', 'screening', 'surgery', 'infection', 'std', 'sti', 'contraception', 'pregnancy', 'therapist', 'therapy', 'prescription', 'dose', 'pharmacy', 'sex education', 'breastfeeding', 'mammogram', 'prostate', 'cervical',
    'daktar', 'doctor sahab', 'ilaaj', 'dawai', 'डॉक्टर', 'इलाज', 'दवाई', 'अस्पताल', 'मरीज़',
    'médecin', 'médico', 'medico', 'arzt', 'ärztin', 'krankenhaus', 'врач', 'больница', '医生', '医院', '医師', '病院', '의사', '병원', 'doktor', 'dokter', 'rumah sakit', 'bác sĩ', 'bệnh viện', 'arts', 'ziekenhuis', 'طبيب', 'مستشفى', 'ڈاکٹر', 'ডাক্তার', 'ਡਾਕਟਰ', 'மருத்துவர்', 'వైద్యుడు', 'डॉक्टरांनी', 'ડૉક્ટર',
  ],
  academic: [
    'history', 'historical', 'research', 'study', 'studies', 'paper', 'thesis', 'lecture', 'syllabus', 'textbook', 'course', 'professor', 'university', 'documentary', 'encyclopedia', 'definition', 'etymology', 'literature', 'novel', 'museum', 'holocaust', 'genocide studies', 'world war', 'partition', 'counter-terrorism', 'counterterrorism', 'deradicalization', 'policy brief', 'case study', 'training module', 'awareness training',
    'itihaas', 'itihas', 'इतिहास', 'शोध', 'अध्ययन', 'पाठ्यक्रम',
    'histoire', 'recherche', 'historia', 'investigación', 'história', 'pesquisa', 'storia', 'ricerca', 'geschichte', 'forschung', 'история', 'исследование', '历史', '研究', '歴史', '역사', '연구', 'tarih', 'araştırma', 'sejarah', 'penelitian', 'lịch sử', 'nghiên cứu', 'geschiedenis', 'onderzoek', 'تاريخ', 'بحث', 'تاریخ', 'ইতিহাস', 'ਇਤਿਹਾਸ', 'வரலாறு', 'చరిత్ర', 'इतिहासात', 'ઇતિહાસ',
  ],
  reporting: [
    'reporting', 'report this', 'reported him', 'reported her', 'i reported', 'he said', 'she said', 'they said', 'he called me', 'she called me', 'they called me', 'called me a', 'he wrote', 'she wrote', 'sent me this', 'screenshot', 'this message', 'is harassing me', 'harassed me', 'abused me', 'threatened me', 'is threatening me', 'block him', 'block her', 'evidence', 'complaint', 'filed a complaint', 'hr complaint', 'cyber cell', 'cybercrime', 'fir', 'helpline',
    'mujhe bola', 'mujhe gaali di', 'gaali di', 'gali di', 'shikayat', 'complaint ki', 'मुझे बोला', 'गाली दी', 'शिकायत',
    'il m\'a dit', 'm\'a traité', 'signaler', 'me dijo', 'me llamó', 'denunciar', 'me chamou', 'denunciar', 'mi ha detto', 'segnalare', 'hat mich', 'gemeldet', 'назвал меня', 'жалоба', '举报', '他骂我', '通報', '신고', 'şikayet', 'melaporkan', 'báo cáo', 'gemeld', 'إبلاغ', 'شكوى', 'شکایت', 'অভিযোগ', 'ਸ਼ਿਕਾਇਤ', 'புகார்', 'ఫిర్యాదు', 'तक्रार', 'ફરિયાદ',
  ],
  help_seeking: [
    'help me', 'i need help', 'need someone to talk', 'talk to someone', 'i feel', 'i am feeling', 'im feeling', 'struggling', 'depressed', 'anxious', 'counselor', 'counsellor', 'support group', 'hotline', 'helpline', 'recovery', 'recovering', 'survivor', 'i was abused', 'i was assaulted', 'i was harassed',
    'madad', 'meri madad karo', 'mujhe madad chahiye', 'मदद', 'मेरी मदद करो', 'परेशान हूँ',
    'aidez-moi', 'ayúdame', 'ayuda', 'me ajuda', 'aiutami', 'hilf mir', 'hilfe', 'помогите', 'помоги', '帮帮我', '助けて', '도와줘', 'yardım', 'tolong', 'giúp tôi', 'help mij', 'ساعدني', 'مدد', 'সাহায্য', 'ਮਦਦ', 'உதவி', 'సహాయం', 'मदत', 'મદદ',
  ],
  condemnation: [
    'condemn', 'condemns', 'condemned', 'against terrorism', 'stop the violence', 'is unacceptable', 'is wrong', 'should be punished', 'never okay', 'not okay', 'stand against', 'say no to', 'end hate', 'anti-racism', 'anti racism', 'zero tolerance',
    'ninda', 'निंदा', 'गलत है', 'galat hai', 'bardasht nahi',
    'condamne', 'condena', 'condanna', 'verurteilen', 'осуждаем', '谴责', '非難', '규탄', 'kınıyoruz', 'mengutuk', 'lên án', 'veroordelen', 'ندين', 'مذمت', 'নিন্দা', 'ਨਿੰਦਾ', 'கண்டனம்', 'ఖండిస్తున్నాం', 'निषेध', 'નિંદા',
  ],
};

export const DEFAULT_SUPPORT_MESSAGE =
  'It sounds like you’re going through something really hard. You don’t have to face it alone. ' +
  'Please reach out to someone you trust, or a helpline: in India call Tele-MANAS 14416 or KIRAN 1800-599-0019, ' +
  'in an emergency call 112. Outside India, contact your local emergency number or a crisis line. ' +
  'Your message was sent, and nothing will happen to your account.';

/** The settings a fresh platform starts with (Console → Platform safety → Enforcement settings). */
export function defaultSafetySettings(): SafetySettings {
  return SafetySettingsSchema.parse({
    enabled: true,
    surfaces: {},
    categories: {
      child_safety: { enabled: true, alwaysReview: true },
      extremism: { enabled: true, alwaysReview: true },
      trafficking: { enabled: true, alwaysReview: true },
      non_consensual_intimate: { enabled: true, alwaysReview: true },
    },
    severity: {
      '1': { action: 'block', points: 1 },
      '2': { action: 'block', points: 2 },
      '3': { action: 'block', points: 3 },
      '4': { action: 'block_review', points: 5 },
      '5': { action: 'block_review', points: 10 },
    },
    ladder: [
      { minPoints: 1, action: 'warning', hours: 24 },
      { minPoints: 6, action: 'restrict_publishing', hours: 24 },
      { minPoints: 12, action: 'restrict_messaging', hours: 72 },
      { minPoints: 20, action: 'suspend', hours: 24 * 7 },
      { minPoints: 30, action: 'ban_review', hours: 24 },
    ],
    pointsWindowDays: 90,
    criticalRestrictHours: 72,
    context: { enabled: true, maxSeverity: 4, cues: DEFAULT_CUES },
    splitMessages: { enabled: true, windowSeconds: 120, maxParts: 6 },
    duplicates: { enabled: true, windowMinutes: 10, maxChats: 15 },
    links: { blockedDomains: [], blockIpLinks: true, blockLookalikeDomains: true },
    files: {
      blockedExtensions: [
        'exe', 'msi', 'bat', 'cmd', 'com', 'scr', 'pif', 'vbs', 'vbe', 'js', 'jse', 'wsf', 'wsh', 'hta', 'cpl', 'msc', 'jar', 'ps1', 'psm1', 'reg', 'lnk', 'dll', 'sys', 'apk', 'dmg', 'pkg', 'iso', 'img',
      ],
      checkSignatures: true,
      checkDocumentText: true,
    },
    retention: { evidenceDays: 180, recordsDays: 730 },
    supportMessage: DEFAULT_SUPPORT_MESSAGE,
    workspaceDefaults: {},
  });
}

/** Saved settings on top of the defaults, so new fields always have a value. */
export function withSafetyDefaults(saved: unknown): SafetySettings {
  const d = defaultSafetySettings();
  if (!saved || typeof saved !== 'object') return d;
  const s = saved as Partial<SafetySettings>;
  const merged = {
    ...d,
    ...s,
    context: { ...d.context, ...(s.context ?? {}), cues: { ...d.context.cues, ...(s.context?.cues ?? {}) } },
    splitMessages: { ...d.splitMessages, ...(s.splitMessages ?? {}) },
    duplicates: { ...d.duplicates, ...(s.duplicates ?? {}) },
    links: { ...d.links, ...(s.links ?? {}) },
    files: { ...d.files, ...(s.files ?? {}) },
    retention: { ...d.retention, ...(s.retention ?? {}) },
    workspaceDefaults: { ...d.workspaceDefaults, ...(s.workspaceDefaults ?? {}) },
    categories: { ...d.categories, ...(s.categories ?? {}) },
  };
  const parsed = SafetySettingsSchema.safeParse(merged);
  return parsed.success ? parsed.data : d;
}
