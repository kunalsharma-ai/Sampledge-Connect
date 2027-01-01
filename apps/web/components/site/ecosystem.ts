import type { SampAppKey, SiteProduct } from '@sampledge/contracts';
import { msg } from '@sampledge/i18n';

/**
 * The products around SampConnect. `url` only for an address that is known to be right (docs/public-site.md
 * → Ecosystem): without one the product is shown and not linked. `logo` only where the official file is
 * in the project; the others are written as their name.
 */
export interface Product {
  name: SiteProduct;
  line?: string;
  url?: string;
  logo?: SampAppKey;
}
export const ECOSYSTEM: readonly { title: string; body: string; items: readonly Product[] }[] = [
  {
    title: msg('For the way you work'),
    body: msg(
      'Each one does a single job well, and can post its news, tasks and approvals into your SampConnect chats.',
    ),
    items: [
      {
        name: 'SampForce',
        logo: 'sampforce',
        line: msg('Customers, sales and follow-ups.'),
        url: 'https://sampforce.sampledge.com',
      },
      {
        name: 'SampTrek',
        logo: 'samptrek',
        line: msg('Projects, from plan to finish.'),
        url: 'https://samptrek.sampledge.com',
      },
      {
        name: 'SampBidx',
        logo: 'sampbidx',
        line: msg('Bids and proposals.'),
        url: 'https://sampbidx.sampledge.com',
      },
      {
        name: 'SampCrew',
        logo: 'sampcrew',
        line: msg('People and HR.'),
        url: 'https://app.crew.sampledge.com',
      },
      {
        name: 'SampCode',
        logo: 'sampcode',
        line: msg('Writing and running code.'),
        url: 'https://platform.sampledge.com',
      },
      { name: 'SampBuzz', logo: 'sampbuzz', line: msg('Marketing and campaigns.') },
      { name: 'Talk2Tax', logo: 'talk2tax', line: msg('Tax, explained and filed.') },
      { name: 'SampMail' },
      { name: 'Samplish' },
    ],
  },
  {
    title: msg('For opinions that count'),
    body: msg('Research, and the communities where people share what they think.'),
    items: [
      { name: 'Frequent Research', line: msg('Market research and fieldwork.') },
      {
        name: 'Turn2Opinion',
        line: msg('A community for surveys.'),
        url: 'https://turn2opinion.com',
      },
      {
        name: 'MyFrequentRewards',
        line: msg('Surveys with rewards.'),
        url: 'https://myfrequentrewards.com',
      },
      {
        name: 'MyHealthOpinions',
        line: msg('Opinions about health.'),
        url: 'https://myhealthopinions.com',
      },
    ],
  },
];
