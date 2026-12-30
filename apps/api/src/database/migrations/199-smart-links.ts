import { DEFAULT_FEEDS, DEFAULT_TRUSTED_WEBSITES, WebsiteNameSchema } from '@sampledge/contracts';
import type { Migration } from './runner.js';

/** People may ask each other for a one-time code; the reader gets a reminder instead. */
const NO_LONGER_REFUSED = [
  'aaya hua otp',
  'bacakan kode otp',
  'bagikan otp',
  'bank se bol raha hoon otp',
  'cho tôi mã otp',
  'cho xin mã otp',
  'forward the otp',
  'give me otp',
  'give me your otp',
  'gửi mã otp',
  'gửi mã otp cho',
  'kasih kode otp',
  'kirim kode otp',
  'minta kode otp',
  'otp bata do',
  'otp batao',
  'otp bhejo',
  'otp bol do',
  'otp de do',
  'otp share karo',
  'pin batao',
  'sebutkan kode otp',
  'send me the code you received',
  'send me the otp',
  'send the code you received',
  'send your otp',
  'send your pin',
  'share otp',
  'share the code you received',
  'share your otp',
  'share your pin',
  'tell me the otp',
  'what is the otp',
  'đọc mã otp',
  'أرسل رمز التحقق',
  'ارسل رمز otp',
  'ขอรหัส otp',
  'บอกรหัส otp',
  'ส่งรหัส otp',
];

/** Links in three levels (docs/security.md → Links). */
export const smartLinksMigration: Migration = {
  id: '199-smart-links',
  async up(db) {
    await db.collection('security_threats').createIndexes([
      { key: { tenantId: 1, subject: 1, _id: -1 }, name: 'links' },
      { key: { 'reports.reason': 1, _id: -1 }, name: 'reports', sparse: true },
    ]);

    // The word filter's own list of websites moves to the one place for links.
    const words = await db
      .collection<{ _id: string; safety?: { links?: { blockedDomains?: string[] } } }>(
        'platform_settings',
      )
      .findOne({ _id: 'safety' });
    const moved = (words?.safety?.links?.blockedDomains ?? []).flatMap((d) => {
      const r = WebsiteNameSchema.safeParse(d);
      return r.success ? [r.data] : [];
    });
    const settings = db.collection<{ _id: string; policy?: Record<string, unknown> }>(
      'security_settings',
    );
    const p = (await settings.findOne({ _id: 'platform' }))?.policy;
    if (p || moved.length) {
      const list = <T>(k: string) => (Array.isArray(p?.[k]) ? (p[k] as T[]) : []);
      const blocked = [...new Set([...list<string>('blockedDomains'), ...moved])];
      const feeds = list<{ url: string }>('feeds');
      await settings.updateOne(
        { _id: 'platform' },
        {
          $set: {
            'policy.blockedDomains': blocked,
            // What somebody blocked stays blocked.
            'policy.trustedDomains': [
              ...new Set([...list<string>('trustedDomains'), ...DEFAULT_TRUSTED_WEBSITES]),
            ].filter((d) => !blocked.includes(d)),
            'policy.feeds': [
              ...feeds,
              ...DEFAULT_FEEDS.filter((f) => !feeds.some((x) => x.url === f.url)),
            ].slice(0, 10),
          },
          $setOnInsert: { updatedAt: new Date(), updatedBy: 'migration' },
        },
        { upsert: true },
      );
    }

    await db
      .collection<{ _id: string; term: string }>('safety_terms')
      .updateMany(
        { _id: { $regex: '^seed_' }, term: { $in: NO_LONGER_REFUSED } },
        { $set: { enabled: false } },
      );
    await db.collection<{ _id: string }>('safety_rules').updateOne(
      { _id: 'seed_rule_otp-request' },
      {
        $set: {
          name: 'Fraud: asking for a CVV or a bank PIN',
          'groups.1': ['cvv', 'upi pin', 'atm pin', 'card pin', 'mpin'],
        },
      },
    );
  },
};
