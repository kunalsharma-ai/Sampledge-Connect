import { z } from 'zod';
import { GRIEVANCE_OFFICER } from './sam-terms.js';

/**
 * What people agree to when they make a SampConnect account of their own or a workspace: the terms,
 * Network offers, the privacy policy, and the short words beside the boxes (docs/legal-texts.md).
 * The text here is the first version. MADP → SampConnect → Terms and privacy publishes newer ones,
 * which are kept in the database. Members of the survey panels have terms of their own
 * (sam-terms.ts) and get no business messages.
 *
 * The words say what the software does. When a feature changes that, change the words too.
 */
export const LEGAL_LANGS = ['en', 'hinglish'] as const;
export type LegalLang = (typeof LEGAL_LANGS)[number];
export const LEGAL_LANG_LABELS: Record<LegalLang, string> = {
  en: 'English',
  hinglish: 'Hinglish',
};

export const LEGAL_DOCS = ['terms', 'offers', 'privacy'] as const;
export type LegalDocId = (typeof LEGAL_DOCS)[number];

const line = (max: number) => z.string().trim().min(1).max(max);
/** Each placeholder must stand there once, else a link would silently go missing. */
const withPlaces = (max: number, places: string[]) =>
  line(max).refine((s) => places.every((p) => s.split(p).length === 2), {
    message: `Keep ${places.join(', ')} in the text, each once`,
  });
const LINKS = ['{terms}', '{offers}', '{privacy}'];

export const LegalDocSchema = z.object({
  title: line(80),
  intro: line(600),
  sections: z
    .array(z.object({ title: line(120), points: z.array(line(1200)).min(1).max(20) }))
    .min(1)
    .max(25),
});
export type LegalDoc = z.infer<typeof LegalDocSchema>;

export const LegalConsentSchema = z.object({
  /** Beside the box at sign-up. The box is never ticked for the person. */
  signup: withPlaces(300, LINKS),
  /** Under the box. */
  note: line(400),
  /** Under the sign-in form. */
  login: line(300),
  /** The same for an app that has SampConnect inside, such as SampTrek. {app} is its name. */
  appSignup: withPlaces(300, LINKS),
  appNote: withPlaces(400, ['{app}']),
  appLogin: withPlaces(300, ['{app}']),
});
export type LegalConsent = z.infer<typeof LegalConsentSchema>;

export const LegalTextSchema = z.object({
  terms: LegalDocSchema,
  offers: LegalDocSchema,
  privacy: LegalDocSchema,
  consent: LegalConsentSchema,
});
export type LegalText = z.infer<typeof LegalTextSchema>;
export const LegalTextsSchema = z.object({ en: LegalTextSchema, hinglish: LegalTextSchema });
export type LegalTexts = z.infer<typeof LegalTextsSchema>;

const MAIL = GRIEVANCE_OFFICER.email;
const OFFICER = `${GRIEVANCE_OFFICER.name}, ${MAIL}`;

export const DEFAULT_LEGAL_TEXTS: LegalTexts = {
  en: {
    terms: {
      title: 'Terms of Service',
      intro:
        'These are the rules for using SampConnect, in plain words. By making an account you agree to them.',
      sections: [
        {
          title: 'What SampConnect is',
          points: [
            'SampConnect is an app for chat, calls, meetings, files and a network of people. You can use it with a personal account or with a work account of your company.',
            'Some features need a paid plan. You see the price before you pay.',
          ],
        },
        {
          title: 'Your account',
          points: [
            'Personal accounts are for people aged 18 or over.',
            'Give your real name and an email address and phone number that are yours. One person, one account.',
            'Keep your password and one-time codes to yourself. Tell us if somebody else gets into your account.',
          ],
        },
        {
          title: 'If your company gave you the account',
          points: [
            'Your company runs its workspace. Its admins decide who is a member and what each person may use, and they can suspend or close a work account.',
            'Your company can keep an archive of workspace messages and can hand out records for a legal reason. That needs a recorded request and the approval of two people.',
          ],
        },
        {
          title: 'How we treat each other',
          points: [
            'Be honest and respectful. No harassment, hate, threats, sexual content, scams or spam.',
            'Share only what you have the right to share, and keep other people’s private details private.',
            'You can block or report a person at any time.',
          ],
        },
        {
          title: 'What you write and share',
          points: [
            'What you write and upload stays yours. You let us store it and show it to the people you chose, because the app cannot work without that.',
            'Automatic checks look for dangerous files, dangerous links and harmful content. They can make mistakes.',
          ],
        },
        {
          title: 'If somebody breaks the rules',
          points: [
            'We can remove content, and limit, suspend or close an account. If you think we were wrong, you can appeal.',
          ],
        },
        {
          title: 'Messages from businesses',
          points: [
            'Businesses on SampConnect can write to you only within the rules of Network offers. Making an account is not a yes to offers.',
          ],
        },
        {
          title: 'Leaving, and changes to these terms',
          points: [
            `You can stop using SampConnect whenever you like. To have a personal account deleted, write to ${MAIL} from the email address of the account. For a work account, ask your company’s admin.`,
            'This page always shows the terms that apply now, with their version and date.',
          ],
        },
        {
          title: 'Questions and complaints',
          points: [`Write to our Grievance Officer: ${OFFICER}.`],
        },
      ],
    },
    offers: {
      title: 'Network offers and business messages',
      intro:
        'Businesses can write to people on SampConnect. You decide which ones may send you offers, and you can stop them at any time.',
      sections: [
        {
          title: 'Offers come only after your yes',
          points: [
            'An offer is advertising: a discount, a promotion, something to buy. A business may send you offers only after you said yes to that business.',
            'Your yes counts for that one business only. Making an account, following somebody or staying silent is not a yes.',
            'A business may ask you whether you want its offers. If you don’t answer, it may ask again after 90 days at the earliest. If you say no, it may not ask again.',
          ],
        },
        {
          title: 'Updates are something else',
          points: [
            'An update is news, a survey, an event or a reminder. It may come from a business you have something to do with: you are connected, you follow it, you are in its community, you work there, or you wrote to it.',
            'In a few cases SampConnect allows a business to send an update to everybody. That never includes offers, and you can stop it in the same way.',
          ],
        },
        {
          title: 'How to say no or stop',
          points: [
            'Write STOP in the chat, or open the menu of the chat and choose Stop messages. That business can then no longer send you anything, until you allow it again.',
            'To stop only the offers, switch off Offers in the same menu.',
            'To stop every business at once, open Settings, then My Safety & Privacy, then Business messages, and switch off “Businesses may write to me first”.',
            'Saying no costs you nothing. Chat, calls and your network work as before.',
          ],
        },
        {
          title: 'What a business sees about you',
          points: [
            'When a business chooses who gets a message, it sees numbers, not names. It can narrow them down by country, city and interests, but only from what your profile shows to everyone.',
            'It sees your name once you write or answer. It does not get your phone number or email address from us. It has them only if you give them, for example in a form, an order or a booking.',
            'It does not get to see who else is in your groups.',
          ],
        },
        {
          title: 'WhatsApp, email and SMS',
          points: [
            'A business may also use SampConnect to write on WhatsApp, by email or by SMS. It may do so only to people who agreed to that channel, and it must be able to say how they agreed.',
            'Emails and SMS carry a link to unsubscribe. On WhatsApp, answer STOP. That ends the channel you used; the others need their own no.',
          ],
        },
        {
          title: 'What we don’t promise',
          points: [
            'The offer comes from the business, not from us. We don’t check every offer, so look at it carefully before you pay or share anything.',
            'We show a message as delivered or read only when that was confirmed.',
          ],
        },
      ],
    },
    privacy: {
      title: 'Privacy Policy',
      intro: 'What we know about you, why, who sees it, and what you can do about it.',
      sections: [
        {
          title: 'What we collect',
          points: [
            'What you give us at sign-up: name, email address, phone number and country. Your password is kept only in a scrambled form that we cannot read back.',
            'What you add: your profile, photo, posts, messages, files and calendar entries, and recordings of calls when somebody records one.',
            'What comes from using the app: your device, your internet address, when you signed in, and what was used and when.',
          ],
        },
        {
          title: 'What we use it for',
          points: [
            'To run the app: sign you in, deliver messages and calls, and let the people you allow find you.',
            'To keep it safe: find misuse, dangerous links and harmful files.',
            'To suggest people, from what profiles show, and to send you the notifications you switched on.',
          ],
        },
        {
          title: 'Who sees it',
          points: [
            'The people you write to see your messages. Your privacy settings decide who sees each part of your profile.',
            'In a work account, your company’s admins see your account details and manage the workspace. One company’s workspace is kept apart from every other company’s.',
            'Businesses see only what is written under Network offers.',
            'Some services help us carry messages out, for example the notification services of Google, Apple and your browser, and the email, SMS, WhatsApp, calling, storage or payment service that is set up. They get what is needed for that job.',
            'We hand over data to an authority only when the law requires it.',
          ],
        },
        {
          title: 'How it is protected',
          points: [
            'Workspaces are kept apart, and archives and backups are encrypted.',
            'Messages are not end-to-end encrypted. Our servers can process them, which search, safety checks and using several devices need. Please don’t send passwords or one-time codes in a chat.',
          ],
        },
        {
          title: 'How long we keep it',
          points: [
            'As long as you have your account. When an account is deleted for good, the personal details go. Messages you already sent stay with the people who got them, shown as from a deleted user.',
            'We keep some records longer where the law asks for it, for example complaints.',
          ],
        },
        {
          title: 'Your choices',
          points: [
            'In the app you can see and change your profile, choose who sees what, choose your notifications, and take back a yes to offers.',
            `You can ask us for a copy of your data, to correct it or to delete it. Write to ${MAIL}. For a work account we may have to send you to your company.`,
            'We use cookies and the storage of your browser to keep you signed in and to remember your settings.',
          ],
        },
        {
          title: 'Questions and complaints',
          points: [`Write to our Grievance Officer: ${OFFICER}.`],
        },
      ],
    },
    consent: {
      signup: 'I have read and agree to the {terms}, including {offers}, and the {privacy}.',
      note: 'This is not a yes to offers. A business can send you offers only after you say yes to it, and you can stop at any time.',
      login: 'No offers without your yes, and you can stop them at any time.',
      appSignup:
        'I have read and agree to the SampConnect {terms}, including {offers}, and the {privacy}.',
      appNote:
        'Chat and calls in {app} run on SampConnect. This is not a yes to offers: a business can send you offers only after you say yes to it, and you can stop at any time.',
      appLogin:
        'Chat and calls in {app} run on SampConnect. No offers without your yes, and you can stop them at any time.',
    },
  },
  hinglish: {
    terms: {
      title: 'Terms of Service (niyam)',
      intro:
        'Yeh SampConnect use karne ke niyam hain, seedhi bhasha mein. Account banane ka matlab hai ki aap inse sehmat hain.',
      sections: [
        {
          title: 'SampConnect kya hai',
          points: [
            'SampConnect chat, calls, meetings, files aur logon ke network ka app hai. Aap ise personal account se ya apni company ke work account se use kar sakte hain.',
            'Kuch features ke liye paid plan chahiye. Price aapko payment se pehle dikhta hai.',
          ],
        },
        {
          title: 'Aapka account',
          points: [
            'Personal account 18 saal ya usse zyada umar ke logon ke liye hai.',
            'Apna asli naam dein, aur wahi email aur phone number jo aapka apna ho. Ek vyakti, ek account.',
            'Password aur OTP kisi ko na batayein. Koi aur aapke account mein aa jaye to humein batayein.',
          ],
        },
        {
          title: 'Agar account company ne diya hai',
          points: [
            'Workspace aapki company chalati hai. Uske admin tay karte hain ki kaun member hai aur kaun kya use kar sakta hai. Woh work account rok ya band bhi kar sakte hain.',
            'Company workspace ke messages ka archive rakh sakti hai aur kanooni wajah se records de sakti hai. Iske liye likhit request aur do logon ki manzoori zaroori hai.',
          ],
        },
        {
          title: 'Ek doosre ke saath vyavhaar',
          points: [
            'Imaandaar aur izzat se rahein. Pareshan karna, nafrat, dhamki, ashleel content, thagi aur spam mana hai.',
            'Wahi share karein jise share karne ka aapko haq hai. Doosron ki private jaankari private rakhein.',
            'Aap kabhi bhi kisi ko block ya report kar sakte hain.',
          ],
        },
        {
          title: 'Aap jo likhte aur share karte hain',
          points: [
            'Aapka likha aur upload kiya hua aapka hi rehta hai. Aap humein use save karne aur aapke chune hue logon ko dikhane dete hain, kyunki iske bina app chal nahi sakta.',
            'Automatic checks khatarnak files, khatarnak links aur nuksan pahunchane wala content dhoondhte hain. Unse galti ho sakti hai.',
          ],
        },
        {
          title: 'Agar koi niyam tode',
          points: [
            'Hum content hata sakte hain, aur account ko seemit, suspend ya band kar sakte hain. Aapko lage ki hum galat hain, to aap appeal kar sakte hain.',
          ],
        },
        {
          title: 'Businesses ke messages',
          points: [
            'SampConnect par businesses aapko sirf Network offers ke niyam ke andar likh sakte hain. Account banana offers ke liye haan nahi hai.',
          ],
        },
        {
          title: 'Chhodna, aur niyam badalna',
          points: [
            `Aap jab chahein SampConnect use karna band kar sakte hain. Personal account delete karwane ke liye account wale email se ${MAIL} par likhein. Work account ke liye apni company ke admin se kahein.`,
            'Is page par hamesha wahi niyam dikhte hain jo abhi laagu hain, version aur date ke saath.',
          ],
        },
        {
          title: 'Sawal aur shikayat',
          points: [`Hamare Grievance Officer ko likhein: ${OFFICER}.`],
        },
      ],
    },
    offers: {
      title: 'Network offers aur business messages',
      intro:
        'SampConnect par businesses logon ko likh sakte hain. Kaun aapko offers bheje, yeh aap tay karte hain, aur aap kabhi bhi rok sakte hain.',
      sections: [
        {
          title: 'Offers sirf aapki haan ke baad',
          points: [
            'Offer matlab advertising: discount, promotion, kuch kharidne ki baat. Koi business aapko offers tabhi bhej sakta hai jab aapne us business ko haan kaha ho.',
            'Aapki haan sirf usi ek business ke liye hai. Account banana, kisi ko follow karna ya chup rehna haan nahi hai.',
            'Business aapse pooch sakta hai ki aapko uske offers chahiye ya nahi. Aap jawab na dein, to woh kam se kam 90 din baad hi dobara pooch sakta hai. Aap na kahein, to woh dobara nahi pooch sakta.',
          ],
        },
        {
          title: 'Updates alag cheez hain',
          points: [
            'Update matlab khabar, survey, event ya reminder. Yeh us business se aa sakta hai jisse aapka koi rishta hai: aap connected hain, use follow karte hain, uski community mein hain, wahan kaam karte hain, ya aapne use likha tha.',
            'Kuch hi mamlon mein SampConnect kisi business ko sabko update bhejne deta hai. Usmein offers kabhi nahi hote, aur aap use bhi isi tarah rok sakte hain.',
          ],
        },
        {
          title: 'Na kaise kahein ya kaise rokein',
          points: [
            'Chat mein STOP likhein, ya chat ka menu khol kar Stop messages chunein. Phir woh business aapko kuch nahi bhej sakta, jab tak aap dobara allow na karein.',
            'Sirf offers rokne ke liye usi menu mein Offers band karein.',
            'Sabhi businesses ko ek saath rokne ke liye Settings, phir My Safety & Privacy, phir Business messages kholein aur “Businesses may write to me first” band karein.',
            'Na kehne se aapka koi nuksan nahi. Chat, calls aur network pehle jaise chalte hain.',
          ],
        },
        {
          title: 'Business ko aapke baare mein kya dikhta hai',
          points: [
            'Business jab chunta hai ki message kise jaye, to use sirf ginti dikhti hai, naam nahi. Woh country, city aur interests se chun sakta hai, lekin sirf usse jo aapki profile sabko dikhati hai.',
            'Aapka naam use tab dikhta hai jab aap use likhein ya jawab dein. Aapka phone number ya email use hamse nahi milta. Woh uske paas tabhi hota hai jab aap khud dein, jaise kisi form, order ya booking mein.',
            'Aapke groups mein aur kaun hai, yeh use nahi dikhta.',
          ],
        },
        {
          title: 'WhatsApp, email aur SMS',
          points: [
            'Business SampConnect se WhatsApp, email ya SMS par bhi likh sakta hai. Lekin sirf unhe jinhone us channel ke liye haan kaha ho, aur use batana hoga ki haan kaise mili.',
            'Email aur SMS mein unsubscribe ka link hota hai. WhatsApp par STOP likhein. Isse wahi channel band hota hai; baaki ke liye alag se na kahein.',
          ],
        },
        {
          title: 'Hum kya vaada nahi karte',
          points: [
            'Offer business ka hota hai, hamara nahi. Hum har offer check nahi karte, isliye paisa dene ya kuch share karne se pehle dhyan se dekhein.',
            'Hum message ko delivered ya read tabhi dikhate hain jab uski pushti ho chuki ho.',
          ],
        },
      ],
    },
    privacy: {
      title: 'Privacy Policy (aapki jaankari)',
      intro:
        'Hum aapke baare mein kya jaante hain, kyun, kaun dekhta hai, aur aap kya kar sakte hain.',
      sections: [
        {
          title: 'Hum kya lete hain',
          points: [
            'Jo aap sign-up par dete hain: naam, email, phone number aur country. Password sirf aise roop mein rakha jata hai jise hum wapas padh nahi sakte.',
            'Jo aap jodte hain: profile, photo, posts, messages, files aur calendar, aur call ki recording jab koi record kare.',
            'Jo app chalane se aata hai: aapka device, internet address, aapne kab sign in kiya, aur kya kab use hua.',
          ],
        },
        {
          title: 'Kis kaam ke liye',
          points: [
            'App chalane ke liye: sign in, messages aur calls pahunchana, aur jinhe aap allow karein unhe aapko dhoondhne dena.',
            'Suraksha ke liye: galat istemal, khatarnak links aur nuksan pahunchane wali files pakadna.',
            'Profiles mein jo dikhta hai usse log suggest karne ke liye, aur aapki chuni hui notifications bhejne ke liye.',
          ],
        },
        {
          title: 'Kaun dekhta hai',
          points: [
            'Jinhe aap likhte hain, woh aapke messages dekhte hain. Profile ka kaunsa hissa kaun dekhe, yeh aapki privacy settings tay karti hain.',
            'Work account mein company ke admin aapke account ki details dekhte hain aur workspace chalate hain. Har company ka workspace doosri companies se alag rakha jata hai.',
            'Businesses ko sirf wahi dikhta hai jo Network offers mein likha hai.',
            'Kuch services message pahunchane mein madad karti hain, jaise Google, Apple aur browser ki notification service, aur jo email, SMS, WhatsApp, calling, storage ya payment service lagayi gayi ho. Unhe utna hi milta hai jitna us kaam ke liye chahiye.',
            'Kisi sarkari authority ko data hum tabhi dete hain jab kanoon maange.',
          ],
        },
        {
          title: 'Kaise surakshit hai',
          points: [
            'Workspaces alag rakhe jate hain, aur archive aur backup encrypted hote hain.',
            'Messages end-to-end encrypted nahi hain. Hamare servers unhe process kar sakte hain, jo search, safety checks aur kai devices ke liye zaroori hai. Chat mein password ya OTP na bhejein.',
          ],
        },
        {
          title: 'Kab tak rakhte hain',
          points: [
            'Jab tak aapka account hai. Account hamesha ke liye delete hone par personal details hat jati hain. Jo messages aap bhej chuke hain, woh paane walon ke paas rehte hain, “deleted user” ke naam se.',
            'Kuch records hum zyada der rakhte hain jahan kanoon maange, jaise shikayatein.',
          ],
        },
        {
          title: 'Aapke haath mein kya hai',
          points: [
            'App mein aap apni profile dekh aur badal sakte hain, kaun kya dekhe yeh chun sakte hain, notifications chun sakte hain, aur offers ki haan wapas le sakte hain.',
            `Aap hamse apne data ki copy maang sakte hain, use theek ya delete karwa sakte hain. ${MAIL} par likhein. Work account ke liye shayad aapko company ke paas bhejna pade.`,
            'Hum cookies aur browser ki storage use karte hain taaki aap signed in rahein aur aapki settings yaad rahein.',
          ],
        },
        {
          title: 'Sawal aur shikayat',
          points: [`Hamare Grievance Officer ko likhein: ${OFFICER}.`],
        },
      ],
    },
    consent: {
      signup: 'Maine {terms} ({offers} ke saath) aur {privacy} padh li hai aur main sehmat hoon.',
      note: 'Yeh offers ke liye haan nahi hai. Koi business aapko offers tabhi bhej sakta hai jab aap use haan kahein, aur aap kabhi bhi rok sakte hain.',
      login: 'Aapki haan ke bina koi offer nahi, aur aap kabhi bhi rok sakte hain.',
      appSignup:
        'Maine SampConnect ki {terms} ({offers} ke saath) aur {privacy} padh li hai aur main sehmat hoon.',
      appNote:
        '{app} mein chat aur calls SampConnect se chalte hain. Yeh offers ke liye haan nahi hai: koi business aapko offers tabhi bhej sakta hai jab aap use haan kahein, aur aap kabhi bhi rok sakte hain.',
      appLogin:
        '{app} mein chat aur calls SampConnect se chalte hain. Aapki haan ke bina koi offer nahi, aur aap kabhi bhi rok sakte hain.',
    },
  },
};

/** The text above is version 1. Published ones are kept in the database and start at 2. */
export const LEGAL_BUILT_IN_VERSION = 1;

/** GET /v1/legal. Public. */
export interface LegalLive {
  version: number;
  /** null: the text that came with SampConnect. */
  publishedAt: string | null;
  texts: LegalTexts;
}

// ─── For MADP (v1/panel-network/admin/legal) ─────────────────────────────────

export const SaveLegalDraftSchema = z.object({
  texts: LegalTextsSchema,
  /** The draft this one was made from (0: none), so two admins don’t overwrite each other. */
  rev: z.number().int().min(0),
});
export const PublishLegalSchema = z.object({
  rev: z.number().int().min(1),
  /** What changed, for the list of versions. */
  note: z.string().trim().min(5, 'Say what changed').max(500),
});

export interface LegalVersionInfo {
  version: number;
  publishedAt: string | null;
  by: string | null;
  note: string;
}
export interface LegalAdmin {
  live: LegalLive;
  draft: { rev: number; texts: LegalTexts; savedAt: string; savedBy: string } | null;
  /** Newest first. The one that came with SampConnect is the last. */
  versions: LegalVersionInfo[];
}
