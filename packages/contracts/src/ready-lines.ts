import { z } from 'zod';

/**
 * Ready-made messages (docs/ready-messages.md): the one library behind the greeting on a
 * connection request, "Break the ice" in a new chat, the suggestions in every other chat and the
 * quick lines in games. MADP adds, changes and switches lines off; nothing here is ever sent
 * without somebody pressing send.
 */

/** Where people write. A new chat passes its place and gets the lines that fit. */
export const READY_PLACES = ['request', 'chat', 'group', 'game', 'support'] as const;
export type ReadyPlace = (typeof READY_PLACES)[number];

export const READY_LANGS = ['en', 'hi'] as const;
export type ReadyLang = (typeof READY_LANGS)[number];

export interface ReadyGroup {
  id: string;
  /** Said to one person, on a request, in a group, in a game, or to the support team. */
  places: readonly ReadyPlace[];
  emoji: string;
  en: string;
  hi: string;
  /** Work talk: not offered to members of a panel, who have a personal account only. */
  work?: true;
}

export const READY_GROUPS = [
  { id: 'req-professional', places: ['request'], emoji: '💼', en: 'Professional', hi: 'प्रोफ़ेशनल', work: true }, // prettier-ignore
  { id: 'req-friendly', places: ['request'], emoji: '😊', en: 'Friendly', hi: 'दोस्ताना' },
  { id: 'req-business', places: ['request'], emoji: '🤝', en: 'Business', hi: 'बिज़नेस', work: true },
  { id: 'req-learning', places: ['request'], emoji: '📚', en: 'Learning', hi: 'सीखना' },
  { id: 'group', places: ['group'], emoji: '👥', en: 'For everyone', hi: 'सबके लिए' },
  { id: 'general', places: ['chat'], emoji: '👋', en: 'General', hi: 'सामान्य' },
  { id: 'friendly', places: ['chat'], emoji: '😊', en: 'Friendly', hi: 'दोस्ताना' },
  { id: 'professional', places: ['chat', 'group'], emoji: '💼', en: 'Professional', hi: 'प्रोफ़ेशनल', work: true }, // prettier-ignore
  { id: 'networking', places: ['chat'], emoji: '🤝', en: 'Networking', hi: 'नेटवर्किंग', work: true },
  { id: 'interests', places: ['chat', 'group'], emoji: '🌍', en: 'Interests', hi: 'रुचियाँ' },
  { id: 'gaming', places: ['chat', 'group'], emoji: '🎮', en: 'Gaming', hi: 'गेमिंग' },
  { id: 'ideas', places: ['chat', 'group'], emoji: '💡', en: 'Ideas', hi: 'आइडिया' },
  { id: 'growth', places: ['chat'], emoji: '🚀', en: 'Growth', hi: 'तरक्की' },
  { id: 'play', places: ['game'], emoji: '🎮', en: 'In a game', hi: 'गेम में' },
  { id: 'help', places: ['support'], emoji: '🛟', en: 'Help', hi: 'मदद' },
] as const satisfies readonly ReadyGroup[];
export type ReadyGroupId = (typeof READY_GROUPS)[number]['id'];
export const READY_GROUP_IDS = READY_GROUPS.map((g) => g.id) as [ReadyGroupId, ...ReadyGroupId[]];
const GROUP = new Map<string, ReadyGroup>(READY_GROUPS.map((g) => [g.id, g]));
export const readyGroup = (id: string): ReadyGroup | undefined => GROUP.get(id);

export interface ReadyLine {
  id: string;
  group: ReadyGroupId;
  en: string;
  hi: string;
}

/** A line fits a match chat, the shortest box there is (MATCH_CHAT_MAX). */
export const READY_LINE_MAX = 160;

type Pair = readonly [en: string, hi: string];
const LINES: Record<ReadyGroupId, readonly Pair[]> = {
  'req-professional': [
    [
      "Hi! I'd love to connect with you and expand our professional network.",
      'नमस्ते! आपसे जुड़कर अपना प्रोफ़ेशनल नेटवर्क बढ़ाना अच्छा लगेगा।',
    ],
    [
      'Hello! I came across your profile and would be happy to connect.',
      'हैलो! आपकी प्रोफ़ाइल देखी, आपसे जुड़कर खुशी होगी।',
    ],
    [
      "Great to come across your profile. Let's connect and share ideas.",
      'आपकी प्रोफ़ाइल अच्छी लगी। चलिए जुड़ें और विचार साझा करें।',
    ],
    [
      "I'd be glad to connect and explore potential professional opportunities.",
      'आपसे जुड़कर नए प्रोफ़ेशनल अवसर देखना अच्छा लगेगा।',
    ],
    [
      'Your experience stands out. It would be great to be connected.',
      'आपका अनुभव ख़ास है। आपसे जुड़ना अच्छा रहेगा।',
    ],
    ["We work in similar fields. Let's connect!", 'हम मिलते-जुलते क्षेत्र में काम करते हैं। चलिए जुड़ें!'],
    [
      "Hello! I'd like to follow your work more closely. Shall we connect?",
      'हैलो! आपके काम को और क़रीब से जानना अच्छा लगेगा। क्या हम जुड़ें?',
    ],
    [
      'Hi! I am growing my circle of good professionals and thought of you.',
      'नमस्ते! अच्छे प्रोफ़ेशनल लोगों से जुड़ते हुए आपका ध्यान आया।',
    ],
    [
      'It is always good to know people who care about their work. Shall we connect?',
      'अपने काम से लगाव रखने वालों को जानना अच्छा लगता है। क्या हम जुड़ें?',
    ],
    [
      'Hello! I hope we can support each other professionally.',
      'हैलो! उम्मीद है हम काम में एक-दूसरे का साथ दे सकेंगे।',
    ],
  ],
  'req-friendly': [
    ["Hey! Hope you're doing great. Let's connect!", 'नमस्ते! उम्मीद है आप बढ़िया हैं। चलिए जुड़ते हैं!'],
    [
      'Hi there! It would be lovely to have you in my network.',
      'नमस्ते! आपको अपने नेटवर्क में पाकर अच्छा लगेगा।',
    ],
    ['Hello! Looking forward to getting to know you.', 'हैलो! आपको जानने का इंतज़ार रहेगा।'],
    ["Hey! Let's connect and stay in touch.", 'चलिए जुड़ें और संपर्क में रहें।'],
    ["We seem to like the same things. Let's connect!", 'लगता है हमारी पसंद मिलती है। चलिए जुड़ें!'],
    ["Your profile made me smile. Let's connect!", 'आपकी प्रोफ़ाइल देखकर अच्छा लगा। चलिए जुड़ें!'],
    [
      'Hi! Always happy to meet friendly people here.',
      'नमस्ते! यहाँ अच्छे लोगों से मिलकर हमेशा खुशी होती है।',
    ],
    ['Hello! A new connection makes the day better.', 'हैलो! एक नया साथी दिन अच्छा बना देता है।'],
    [
      "Hi! I'm exploring SampConnect and would like to connect.",
      'नमस्ते! SampConnect पर नए लोगों से मिलना हो रहा है। चलिए जुड़ें!',
    ],
    ['Wishing you a lovely day. Shall we connect?', 'आपका दिन शुभ हो। क्या हम जुड़ें?'],
  ],
  'req-business': [
    [
      "Hi! I'd love to connect and explore possible collaboration opportunities.",
      'नमस्ते! जुड़कर साथ काम करने के मौके देखना अच्छा लगेगा।',
    ],
    [
      'Hello! I believe we might have some common professional interests.',
      'हैलो! लगता है काम में हमारी रुचियाँ मिलती हैं।',
    ],
    [
      "Let's connect and explore how we can create something valuable together.",
      'चलिए जुड़ें और देखें कि साथ मिलकर क्या अच्छा बना सकते हैं।',
    ],
    ["I'd be interested in learning more about your work.", 'आपके काम के बारे में और जानना अच्छा लगेगा।'],
    [
      'Hi! Your business caught my attention. Let’s connect.',
      'नमस्ते! आपके बिज़नेस ने ध्यान खींचा। चलिए जुड़ें।',
    ],
    [
      'I think our work could fit well together. Shall we connect?',
      'लगता है हमारा काम एक-दूसरे से मेल खा सकता है। क्या हम जुड़ें?',
    ],
    [
      'Hello! Always glad to meet people who build things.',
      'हैलो! कुछ नया बनाने वालों से मिलकर खुशी होती है।',
    ],
    [
      'Hi! I would like to hear how you started your business.',
      'नमस्ते! आपने अपना बिज़नेस कैसे शुरू किया, यह जानना अच्छा लगेगा।',
    ],
    [
      'Let’s connect. A short chat could be useful for both of us.',
      'चलिए जुड़ें। एक छोटी बातचीत हम दोनों के काम आ सकती है।',
    ],
    [
      'Hello! I am open to partnerships and would be glad to connect.',
      'हैलो! साझेदारी के लिए रास्ते खुले हैं, आपसे जुड़कर खुशी होगी।',
    ],
  ],
  'req-learning': [
    [
      "Hi! I'd love to connect and exchange knowledge and ideas.",
      'नमस्ते! जुड़कर ज्ञान और विचार साझा करना अच्छा लगेगा।',
    ],
    [
      'Hello! Looking forward to learning from your experiences.',
      'हैलो! आपके अनुभव से सीखना अच्छा लगेगा।',
    ],
    ["Let's connect and grow together by sharing insights.", 'चलिए जुड़ें और सीख साझा करके साथ आगे बढ़ें।'],
    ['I enjoy learning new things. Shall we connect?', 'नई बातें सीखना पसंद है। क्या हम जुड़ें?'],
    ["We're curious about the same topics. Let's connect!", 'हमें एक जैसे विषय पसंद हैं। चलिए जुड़ें!'],
    [
      'Hi! I would like to share learning tips with you.',
      'नमस्ते! आपके साथ सीखने के टिप्स साझा करना अच्छा लगेगा।',
    ],
    [
      'Hello! People who read and learn are my favourite people.',
      'हैलो! पढ़ने और सीखने वाले लोग बहुत अच्छे लगते हैं।',
    ],
    [
      'Let’s connect and learn one new thing from each other.',
      'चलिए जुड़ें और एक-दूसरे से एक नई बात सीखें।',
    ],
    [
      'Your interests look inspiring. I would be glad to connect.',
      'आपकी रुचियाँ प्रेरणा देती हैं। जुड़कर खुशी होगी।',
    ],
    [
      'Hi! Good conversations teach the most. Shall we connect?',
      'नमस्ते! अच्छी बातचीत सबसे ज़्यादा सिखाती है। क्या हम जुड़ें?',
    ],
  ],
  group: [
    ['Hello everyone! 👋', 'सभी को नमस्ते! 👋'],
    ['Happy to be here with you all.', 'आप सबके साथ यहाँ होकर खुशी हुई।'],
    ['Good morning, everyone!', 'सभी को सुप्रभात!'],
    ['How is everyone doing today?', 'आज सब कैसे हैं?'],
    ['Looking forward to talking with you all.', 'आप सबसे बातचीत का इंतज़ार रहेगा।'],
    ["What's new with everyone?", 'सबका क्या नया चल रहा है?'],
    ['What would you all like to talk about?', 'आप सब किस बारे में बात करना चाहेंगे?'],
    ['Welcome to the new members!', 'नए सदस्यों का स्वागत है!'],
    ['Thank you all for the warm welcome.', 'इतने अच्छे स्वागत के लिए सबका धन्यवाद।'],
    ['Does anyone have a tip to share today?', 'क्या आज किसी के पास कोई टिप है?'],
    ['Great work, everyone! 👏', 'सबने बहुत अच्छा काम किया! 👏'],
    ['Have a lovely day, everyone!', 'आप सबका दिन शुभ हो!'],
  ],
  general: [
    ["Hey! How's your day going?", 'नमस्ते! आपका दिन कैसा जा रहा है?'],
    ['Great to connect with you!', 'आपसे जुड़कर अच्छा लगा!'],
    ['What brings you to SampConnect?', 'SampConnect पर आपका आना कैसे हुआ?'],
    ['Have you explored all the features here?', 'क्या आपने यहाँ के सारे फ़ीचर देखे?'],
    ['How has your week been?', 'आपका हफ़्ता कैसा रहा?'],
    ['Hello! Nice to meet you here.', 'हैलो! आपसे यहाँ मिलकर अच्छा लगा।'],
    ['Which section here do you like the most?', 'यहाँ का कौन सा सेक्शन सबसे अच्छा लगता है?'],
    ['Good morning! ☀️', 'सुप्रभात! ☀️'],
    ['Good evening! How was your day?', 'शुभ संध्या! दिन कैसा रहा?'],
    ['How is the weather where you are?', 'आपके यहाँ मौसम कैसा है?'],
    ['Any plans for today?', 'आज का क्या प्लान है?'],
    ['Hi! Is this a good time to chat?', 'नमस्ते! क्या अभी बात करना ठीक रहेगा?'],
  ],
  friendly: [
    ['Thanks for connecting! Happy to know you.', 'जुड़ने के लिए धन्यवाद! आपको जानकर खुशी हुई।'],
    ['Looking forward to staying connected.', 'आपसे जुड़े रहने का इंतज़ार रहेगा।'],
    ['What made you smile today?', 'आज किस बात पर मुस्कुराए?'],
    ['Hope you have a lovely day!', 'आपका दिन शुभ हो!'],
    ['Tell me one fun thing about you.', 'अपने बारे में एक मज़ेदार बात बताइए।'],
    ['What is your favourite way to relax?', 'आराम करने का आपका पसंदीदा तरीका क्या है?'],
    ['Tea or coffee? ☕', 'चाय या कॉफ़ी? ☕'],
    ['Are you a morning person or a night person?', 'आपको सुबह ज़्यादा पसंद है या रात?'],
    ['What is the best thing that happened this week?', 'इस हफ़्ते की सबसे अच्छी बात क्या रही?'],
    ['It is nice to have you here. 😊', 'आपका यहाँ होना अच्छा लगता है। 😊'],
    ['Which festival do you enjoy the most?', 'आपको कौन सा त्योहार सबसे ज़्यादा पसंद है?'],
    ['Say hello whenever you like!', 'जब मन करे, हैलो कहिए!'],
  ],
  professional: [
    ['What are you currently working on?', 'आजकल आप किस पर काम कर रहे हैं?'],
    ['What do you enjoy most about your work?', 'अपने काम में सबसे अच्छा क्या लगता है?'],
    ['How did you start in your field?', 'अपने क्षेत्र में आपकी शुरुआत कैसे हुई?'],
    ['What does a typical day at work look like?', 'आपका काम का एक आम दिन कैसा होता है?'],
    ['Which tools help you most at work?', 'काम में कौन से टूल सबसे ज़्यादा मदद करते हैं?'],
    ['What change do you see coming in your industry?', 'आपकी इंडस्ट्री में क्या बदलाव आता दिख रहा है?'],
    ['What is the best career advice you have received?', 'करियर की सबसे अच्छी सलाह कौन सी मिली?'],
    ['Which project are you proud of?', 'आपको अपने किस प्रोजेक्ट पर गर्व है?'],
    ['How do you plan a busy week?', 'व्यस्त हफ़्ते की योजना कैसे बनाते हैं?'],
    ['What are you hoping to achieve this year?', 'इस साल क्या हासिल करना चाहते हैं?'],
    ['Thank you for sharing your experience.', 'अपना अनुभव साझा करने के लिए धन्यवाद।'],
    ['Which skill matters most in your role?', 'आपकी भूमिका में कौन सी स्किल सबसे ज़रूरी है?'],
  ],
  networking: [
    ['Would you like to collaborate on something?', 'क्या हम साथ में कुछ काम करें?'],
    ['How could we help each other?', 'हम एक-दूसरे की मदद कैसे कर सकते हैं?'],
    ['I think our work fits well together.', 'लगता है हमारा काम एक-दूसरे से मेल खाता है।'],
    ['What kind of partners are you looking for?', 'आप किस तरह के साथी ढूँढ रहे हैं?'],
    ['I would like to hear more about your business.', 'आपके बिज़नेस के बारे में और जानना अच्छा लगेगा।'],
    ['Shall we share ideas about a project?', 'क्या हम किसी प्रोजेक्ट पर विचार साझा करें?'],
    ['What are you building at the moment?', 'आजकल आप क्या नया बना रहे हैं?'],
    ['Is there somebody here you think I should meet?', 'यहाँ किससे मिलना अच्छा रहेगा, कोई सुझाव?'],
    ['What makes a good partnership for you?', 'आपके लिए अच्छी साझेदारी क्या होती है?'],
    ['I would be glad to support your work.', 'आपके काम में साथ देकर खुशी होगी।'],
    ['What is your next big step?', 'आपका अगला बड़ा क़दम क्या है?'],
    ['Good to have you in my network!', 'आपका मेरे नेटवर्क में होना अच्छा लगा!'],
  ],
  interests: [
    ["What's your biggest interest?", 'आपकी सबसे बड़ी रुचि क्या है?'],
    ['Seen a good film lately? 🎬', 'हाल में कोई अच्छी फ़िल्म देखी? 🎬'],
    ['What do you do on weekends?', 'वीकेंड पर क्या करते हैं?'],
    ['What music do you listen to? 🎵', 'आप कैसा संगीत सुनते हैं? 🎵'],
    ['Which place would you love to visit? ✈️', 'कौन सी जगह घूमने का मन है? ✈️'],
    ['What is your favourite food? 🍽️', 'आपका पसंदीदा खाना क्या है? 🍽️'],
    ['Do you follow any sport?', 'क्या आप कोई खेल देखते हैं?'],
    ['Which book did you enjoy the most? 📖', 'कौन सी किताब सबसे अच्छी लगी? 📖'],
    ['Mountains or the sea?', 'पहाड़ या समंदर?'],
    ['Do you like cooking?', 'क्या आपको खाना बनाना पसंद है?'],
    ['What hobby would you like to start?', 'कौन सा नया शौक़ शुरू करना चाहेंगे?'],
    ['Do you enjoy photography? 📷', 'क्या आपको फ़ोटोग्राफ़ी पसंद है? 📷'],
  ],
  gaming: [
    ['Which games do you enjoy playing?', 'आपको कौन से गेम पसंद हैं?'],
    ['Up for a quick game? 🎮', 'एक छोटा गेम हो जाए? 🎮'],
    ['Chess or carrom?', 'शतरंज या कैरम?'],
    ['What is your best score so far?', 'अब तक का आपका बेस्ट स्कोर क्या है?'],
    ['Have you tried Brain Arena yet? 🧠', 'क्या आपने Brain Arena खेला है? 🧠'],
    ['Shall we play against each other?', 'क्या हम आपस में मुक़ाबला करें?'],
    ['Which game should I try first?', 'पहले कौन सा गेम खेलना चाहिए?'],
    ['Do you like puzzles or action games?', 'आपको पहेलियाँ पसंद हैं या एक्शन गेम?'],
    ['Let’s see who wins today! 🏆', 'देखते हैं आज कौन जीतता है! 🏆'],
    ['How long is your streak? 🔥', 'आपकी स्ट्रीक कितनी लंबी है? 🔥'],
    ['Any tips for a beginner?', 'शुरुआत करने वाले के लिए कोई टिप?'],
    ['Good game last time. Shall we play again?', 'पिछला गेम अच्छा था। फिर खेलें?'],
  ],
  ideas: [
    ["Let's exchange some ideas!", 'चलिए कुछ विचार साझा करें!'],
    ['Read anything interesting lately?', 'हाल में कुछ दिलचस्प पढ़ा?'],
    ['What is one thing you learned this week?', 'इस हफ़्ते क्या नया सीखा?'],
    ['Which topic could you talk about for hours?', 'किस विषय पर आप घंटों बात कर सकते हैं?'],
    ['What idea are you excited about? 💡', 'आजकल कौन सा आइडिया अच्छा लग रहा है? 💡'],
    ['What do you think about the latest news?', 'ताज़ा ख़बरों पर आपका क्या विचार है?'],
    ['Which invention changed your life the most?', 'किस आविष्कार ने आपकी ज़िंदगी सबसे ज़्यादा बदली?'],
    ['What question makes you think?', 'कौन सा सवाल आपको सोचने पर मजबूर करता है?'],
    ['Do you know a good podcast or channel?', 'कोई अच्छा पॉडकास्ट या चैनल बताइए?'],
    ['What would you like to improve in your city?', 'अपने शहर में क्या बेहतर करना चाहेंगे?'],
    ['Tell me a fact that surprised you.', 'कोई ऐसी बात बताइए जिसने आपको चौंका दिया।'],
    ['I would like to know your view on something.', 'एक बात पर आपकी राय जानना अच्छा लगेगा।'],
  ],
  growth: [
    ['What goal are you working towards? 🚀', 'आप किस लक्ष्य की ओर बढ़ रहे हैं? 🚀'],
    ['Which skill would you like to learn next?', 'अगली कौन सी स्किल सीखना चाहेंगे?'],
    ['Shall we share learning tips?', 'क्या हम सीखने के टिप्स साझा करें?'],
    ['What keeps you motivated?', 'आपको किस बात से प्रेरणा मिलती है?'],
    ['Which habit has helped you the most?', 'किस आदत से सबसे ज़्यादा फ़ायदा हुआ?'],
    ['Who inspires you?', 'आपको कौन प्रेरित करता है?'],
    ['What are you proud of this month?', 'इस महीने किस बात पर गर्व है?'],
    ['How do you learn best?', 'आप सबसे अच्छा कैसे सीखते हैं?'],
    ['What would you try if you could not fail?', 'अगर हारने का डर न हो तो क्या करेंगे?'],
    ['Small steps count. What is yours today?', 'छोटे क़दम भी मायने रखते हैं। आज आपका कौन सा है?'],
    ['Can you suggest a good course?', 'कोई अच्छा कोर्स बताइए?'],
    ['Let’s cheer each other on!', 'चलिए एक-दूसरे का हौसला बढ़ाएँ!'],
  ],
  play: [
    ['Hi! 👋', 'नमस्ते! 👋'],
    ['Good luck! 🍀', 'शुभकामनाएँ! 🍀'],
    ['Nice move! 👏', 'बढ़िया चाल! 👏'],
    ['Your turn 😄', 'आपकी बारी 😄'],
    ['That was close! 😮', 'बाल-बाल बचे! 😮'],
    ['Well played! 🎉', 'बहुत अच्छा खेला! 🎉'],
    ['Good game! 🤝', 'अच्छा गेम था! 🤝'],
    ['Rematch? 🔁', 'एक बार और? 🔁'],
    ['Thanks for the game!', 'गेम के लिए धन्यवाद!'],
    ['Oops 😅', 'अरे! 😅'],
    ['Wow! 🔥', 'वाह! 🔥'],
    ['Ready when you are.', 'जब आप तैयार हों, शुरू करें।'],
    ['Have fun! 🎮', 'मज़े कीजिए! 🎮'],
    ['I did not see that coming!', 'यह तो सोचा ही नहीं था!'],
    ['Give me a moment ⏳', 'एक पल दीजिए ⏳'],
    ['You play really well.', 'आपका खेल बहुत अच्छा है।'],
    ['May the best player win! 🏆', 'जो बेहतर खेले वही जीते! 🏆'],
  ],
  help: [
    ['I need help with my points.', 'पॉइंट्स के बारे में मदद चाहिए।'],
    ['A section does not open for me.', 'एक सेक्शन नहीं खुल रहा है।'],
    ['How do I change my profile?', 'प्रोफ़ाइल कैसे बदलें?'],
    ['I want to report a problem.', 'एक समस्या बतानी है।'],
    ['My reward has not arrived yet.', 'रिवॉर्ड अभी तक नहीं मिला है।'],
    ['How do I earn more points?', 'ज़्यादा पॉइंट्स कैसे कमाएँ?'],
    ['How do I change what others can see about me?', 'दूसरे लोग क्या देख सकते हैं, यह कैसे बदलें?'],
    ['A game stopped in the middle.', 'एक गेम बीच में रुक गया।'],
    ['I have an idea for SampConnect.', 'SampConnect के लिए एक सुझाव है।'],
    ['Thank you for your help! 🙏', 'आपकी मदद के लिए धन्यवाद! 🙏'],
  ],
};

/** What comes with SampConnect. An id never changes: MADP's changes are kept under it. */
export const READY_LINES: readonly ReadyLine[] = READY_GROUPS.flatMap(({ id: group }) =>
  LINES[group].map(([en, hi], i) => ({ id: `${group}-${i + 1}`, group, en, hi })),
);

/** The language somebody reads, as far as the library has it. */
export const readyLang = (language: string | null | undefined): ReadyLang =>
  language?.toLowerCase().split('-')[0] === 'hi' ? 'hi' : 'en';

/** The groups of a place, without the empty ones. `personal`: a member of a panel, no work talk. */
export function readyGroupsFor(
  place: ReadyPlace,
  lines: readonly ReadyLine[],
  personal: boolean,
): ReadyGroup[] {
  const filled = new Set<string>(lines.map((l) => l.group));
  return (READY_GROUPS as readonly ReadyGroup[]).filter(
    (g) => g.places.includes(place) && !(personal && g.work) && filled.has(g.id),
  );
}

/** `size` lines of a group; every `turn` shows the next ones, all of them before any comes twice. */
export function readyPage<T>(lines: readonly T[], turn: number, size: number): T[] {
  const n = Math.min(size, lines.length);
  return Array.from({ length: n }, (_, i) => lines[(turn * size + i) % lines.length]!);
}

/** The line whose words these are, whatever language and spacing: it was not edited. */
export function readyLineOf(lines: readonly ReadyLine[], text: string): ReadyLine | undefined {
  const t = text.trim();
  return t ? lines.find((l) => l.en === t || l.hi === t) : undefined;
}

/** A line into the box: it takes the place of another ready line, never of somebody's own words. */
export function withReadyLine(now: string, line: string, lines: readonly ReadyLine[]): string {
  const own = now.trim();
  return !own || readyLineOf(lines, own) ? line : `${now.trimEnd()} ${line}`;
}

export interface ReadyLibrary {
  lines: ReadyLine[];
}

// ─── MADP ───────────────────────────────────────────────────────────────────

const Words = z.string().trim().min(2).max(READY_LINE_MAX);
export const ReadyLineSaveSchema = z.object({
  group: z.enum(READY_GROUP_IDS),
  en: Words,
  hi: Words,
});
export const ReadyLineSwitchSchema = z.object({ on: z.boolean() });
export const READY_LINES_MOST = 1000;

export interface ReadyLineAdmin extends ReadyLine {
  on: boolean;
  /** Came with SampConnect: can be changed back, not deleted. */
  builtIn: boolean;
  changed: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
}
export interface ReadyLinesAdmin {
  groups: ReadyGroup[];
  lines: ReadyLineAdmin[];
  max: number;
}
