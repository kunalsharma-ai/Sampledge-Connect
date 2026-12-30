import type { Migration } from './runner.js';

/**
 * News is no longer stored (docs/learning-hub.md → News → Nothing is stored): the articles, their
 * texts and pictures go, and so does what people had saved, opened, marked or listed of them. Notes,
 * lists and history of books stay. The library log of articles in the audit trail stays as it is.
 */
export const newsInMemoryMigration: Migration = {
  id: '202-news-in-memory',
  async up(db) {
    for (const name of ['learn_news', 'learn_news_texts', 'learn_pictures', 'learn_news_mine'])
      await db.dropCollection(name).catch((e: { code?: number }) => {
        if (e.code !== 26) throw e; // it was never there
      });
    await db.collection('learn_notes').deleteMany({ kind: 'news' });
    await db
      .collection('learn_lists')
      .updateMany({ 'items.kind': 'news' }, { $pull: { items: { kind: 'news' } } } as never);
    const settings = db.collection<{ _id: string }>('learn_settings');
    await settings.updateOne(
      { _id: 'news' },
      { $unset: { 'policy.everyHours': '', 'policy.keepDays': '', lastRunAt: '' } },
    );
    await settings.updateOne({ _id: 'knowledge' }, { $pull: { 'policy.rows': { id: 'trending' } } } as never); // prettier-ignore
    await settings.updateOne(
      { _id: 'knowledge', 'policy.banners.to': 'article' },
      { $set: { 'policy.banners.$[b].to': 'news', 'policy.banners.$[b].target': '' } },
      { arrayFilters: [{ 'b.to': 'article' }] },
    );
  },
};
