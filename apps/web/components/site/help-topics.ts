import {
  FEATURE_HELP,
  HELP_FAQS,
  type FeatureHelpCategory,
  type FeatureHelpEntry,
  type HelpFaq,
} from '@sampledge/contracts';
import { msg } from '@sampledge/i18n';

/**
 * The topics of the Help Centre and the support panel. Their answers are the ones of the app's own
 * Help (docs/help-center.md): written once, the same everywhere.
 */
export const ACCOUNT_FAQS = [
  'sign-up',
  'cannot-sign-in',
  'forgot-password',
  'password',
  'lost-phone',
  'photo',
  'delete-account',
];
export const SAFETY_FAQS = ['block', 'end-to-end', 'call-private', 'ai-private', 'idea-public'];

export interface HelpTopic {
  id: string;
  title: string;
  line: string;
  categories: readonly FeatureHelpCategory[];
  only?: readonly string[];
}
export const HELP_TOPICS: readonly HelpTopic[] = [
  {
    id: 'account',
    title: msg('Account and sign-in'),
    line: msg('Create an account, get back in, change your password'),
    categories: [],
    only: ACCOUNT_FAQS,
  },
  {
    id: 'start',
    title: msg('First steps'),
    line: msg('Find your way around and stay in step on every device'),
    categories: ['basics'],
  },
  {
    id: 'messages',
    title: msg('Messages'),
    line: msg('Chats, groups, files, polls and reminders'),
    categories: ['messaging'],
  },
  {
    id: 'calls',
    title: msg('Calls and meetings'),
    line: msg('Start a call, invite people, record and take notes'),
    categories: ['meetings'],
  },
  {
    id: 'people',
    title: msg('People and communities'),
    line: msg('Be found, connect, follow and stay private'),
    categories: ['network', 'discover'],
  },
  {
    id: 'safety',
    title: msg('Privacy and safety'),
    line: msg('Block, report and know who can see what'),
    categories: [],
    only: SAFETY_FAQS,
  },
  {
    id: 'look',
    title: msg('Make it yours'),
    line: msg('Photo, themes, notifications and quiet hours'),
    categories: ['personal'],
  },
  {
    id: 'work',
    title: msg('For companies'),
    line: msg('Tasks, members, roles, your brand and your customers'),
    categories: ['work', 'clients', 'admin'],
  },
];

export const topicFaqs = (t: HelpTopic): HelpFaq[] =>
  t.only
    ? t.only.flatMap((id) => HELP_FAQS.find((f) => f.id === id) ?? [])
    : HELP_FAQS.filter(
        (f) => t.categories.includes(f.category) && !ACCOUNT_FAQS.slice(0, 3).includes(f.id),
      ).sort((a, b) => Number(b.id === 'what-is') - Number(a.id === 'what-is'));
export const topicGuides = (t: HelpTopic): FeatureHelpEntry[] =>
  FEATURE_HELP.filter((f) => t.categories.includes(f.category) && f.audience !== 'platform');
