import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient } from 'mongodb';
import {
  newKhId,
  type KhFile,
  type KhItem,
  type KhItemSummary,
  type KhOverview,
  type KhPolicy,
  type KhSearchHit,
  type KhTree,
  type KhVersion,
  type KhVersionSummary,
  type SaveKhItemResult,
  type Session,
  type UploadTicket,
} from '@sampledge/contracts';
import {
  api,
  connect,
  device,
  grantPlatformRole,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';
import { KnowledgeService } from '../src/knowledge/knowledge.service.js';

/** Knowledge Hub stage 1 (docs/knowledge-hub.md): notebooks, notes, versions, trash, privacy, rules. */
let h: Harness;
let owner: Session;
let ravi: Session;
let meera: Session;
let raviNet: Session;
let raviLaptop: Session;
let superAdmin: Session;

type Err = { error?: { code: string; message: string; details?: { reason?: string } } };
const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T & Err>(h, method as never, path, { token: s.accessToken, body });
const save = (s: Session, id: string, body: Record<string, unknown>) =>
  as<SaveKhItemResult>(s, 'PUT', `/v1/knowledge/items/${id}`, body);
const para = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const doc = (...texts: string[]) => ({ type: 'doc', content: texts.map(para) });

beforeAll(async () => {
  h = await startHarness();
  const hq = await registerTenant(h, 'SampConnect HQ');
  superAdmin = hq.session;
  await grantPlatformRole(h, superAdmin, 'owner');
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  meera = await inviteAndLogin(h, owner, t.slug, 'Meera Shah', 'admin');
  // Ravi's second device.
  const login = await api<Session>(h, 'POST', '/v1/auth/login', {
    body: {
      tenantSlug: t.slug,
      email: `ravi.kumar@${t.slug}.test`,
      password: 'temporary password 123',
      device: device(),
    },
  });
  if (login.status !== 200) throw new Error(`second device ${login.status}`);
  raviLaptop = login.body;
  const r = await as<Session>(ravi, 'POST', '/v1/network/link', { device: device() });
  if (r.status !== 200) throw new Error(`link ${r.status}`);
  raviNet = r.body;
});
afterAll(() => h.close());

describe('notebooks, sections, pages and notes', () => {
  const nb = newKhId();
  const sec = newKhId();
  const sec2 = newKhId();
  const page = newKhId();
  const sub = newKhId();
  const subsub = newKhId();
  const note = newKhId();

  it('builds Notebook → Section → Page → Subpages and lists them in the tree', async () => {
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'knowledge:changed', (e) => !!e.itemIds?.includes(nb));
    const made = await save(ravi, nb, {
      kind: 'notebook',
      title: 'Office Notebook',
      icon: '💼',
      color: '#6366f1',
    });
    expect(made.status).toBe(200);
    expect(made.body.item.title).toBe('Office Notebook');
    await live;
    sock.close();
    expect(
      (await save(ravi, sec, { kind: 'section', notebookId: nb, title: 'Clients' })).status,
    ).toBe(200);
    expect(
      (await save(ravi, sec2, { kind: 'section', notebookId: nb, title: 'Internal' })).status,
    ).toBe(200);
    const p = await save(ravi, page, {
      kind: 'page',
      sectionId: sec,
      title: 'Northwind',
      content: doc('Main contact is Ana.'),
    });
    expect(p.status).toBe(200);
    expect(p.body.item.notebookId).toBe(nb);
    expect(p.body.item.words).toBe(4);
    expect((await save(ravi, sub, { kind: 'page', sectionId: sec, parentId: page })).status).toBe(
      200,
    );
    expect(
      (await save(ravi, subsub, { kind: 'page', sectionId: sec, parentId: sub, title: 'Deep' }))
        .status,
    ).toBe(200);
    // A fourth level is refused.
    const tooDeep = await save(ravi, newKhId(), { kind: 'page', sectionId: sec, parentId: subsub });
    expect(tooDeep.status).toBe(400);
    // A subpage must be in its page's section.
    expect(
      (await save(ravi, newKhId(), { kind: 'page', sectionId: sec2, parentId: page })).status,
    ).toBe(400);

    const tree = (await as<KhTree>(ravi, 'GET', '/v1/knowledge/tree')).body;
    expect(tree.notebooks.map((n) => n.itemId)).toEqual([nb]);
    expect(tree.sections.map((s) => s.title).sort()).toEqual(['Clients', 'Internal']);
    expect(tree.pages).toHaveLength(3);
    // The tree has no content.
    expect((tree.pages[0] as unknown as KhItem).content).toBeUndefined();
  });

  it('creating twice with the same id (a retried queue entry) does not duplicate', async () => {
    const r1 = await save(ravi, note, { kind: 'note', title: 'Ideas', templateId: 'ideas' });
    const r2 = await save(ravi, note, { kind: 'note', title: 'Ideas', templateId: 'ideas' });
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    const list = await as<KhItemSummary[]>(ravi, 'GET', '/v1/knowledge/items?view=all&kind=note');
    expect(list.body.filter((n) => n.itemId === note)).toHaveLength(1);
    const full = await as<KhItem>(ravi, 'GET', `/v1/knowledge/items/${note}`);
    expect(JSON.stringify(full.body.content)).toContain('Why it matters');
  });

  it('keeps every item private: colleagues, admins and the owner get nothing', async () => {
    for (const s of [meera, owner]) {
      expect((await as(s, 'GET', `/v1/knowledge/items/${page}`)).status).toBe(404);
      expect((await save(s, page, { kind: 'page', title: 'Mine now' })).status).toBe(404);
      expect((await as(s, 'DELETE', `/v1/knowledge/items/${page}`)).status).toBe(404);
      const hits = await as<KhSearchHit[]>(s, 'GET', '/v1/knowledge/search?q=Northwind');
      expect(hits.body).toEqual([]);
      const tree = await as<KhTree>(s, 'GET', '/v1/knowledge/tree');
      expect(tree.body.pages).toEqual([]);
      // They can't hang a section on someone else's notebook either.
      expect((await save(s, newKhId(), { kind: 'section', notebookId: nb })).status).toBe(404);
    }
  });

  it('cleans content: unsafe links, unknown nodes and bad styles are dropped', async () => {
    const r = await save(ravi, note, {
      kind: 'note',
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'click',
                marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }],
              },
              {
                type: 'text',
                text: ' safe',
                marks: [
                  { type: 'link', attrs: { href: 'https://example.com' } },
                  {
                    type: 'textStyle',
                    attrs: { color: 'red;background:url(x)', fontSize: '18px' },
                  },
                ],
              },
            ],
          },
          { type: 'script', content: [{ type: 'text', text: 'x' }] },
          { type: 'image', attrs: { src: 'javascript:1' } },
        ],
      },
    });
    expect(r.status).toBe(200);
    const json = JSON.stringify(r.body.item.content);
    expect(json).not.toContain('javascript');
    expect(json).not.toContain('script');
    expect(json).not.toContain('url(x)');
    expect(json).toContain('https://example.com');
    expect(json).toContain('18px');
  });

  it('autosaves, keeps versions, keeps both copies on a conflict and restores a version', async () => {
    const first = await as<KhItem>(ravi, 'GET', `/v1/knowledge/items/${page}`);
    const base = first.body.rev;
    // Device A autosaves (first change since creation keeps a version).
    const a = await save(ravi, page, { kind: 'page', content: doc('Version A'), baseRev: base });
    expect(a.body.conflict).toBe(false);
    // The same device saving again on its own copy is not a conflict.
    const a2 = await save(ravi, page, { kind: 'page', content: doc('Version A2'), baseRev: base });
    expect(a2.body.conflict).toBe(false);
    // The laptop was still on the old revision.
    const b = await save(raviLaptop, page, {
      kind: 'page',
      content: doc('Version B'),
      baseRev: base,
    });
    expect(b.status).toBe(200);
    expect(b.body.conflict).toBe(true);
    // Manual save always keeps a version.
    await save(ravi, page, { kind: 'page', content: doc('Version C'), manual: true });
    const versions = (
      await as<KhVersionSummary[]>(ravi, 'GET', `/v1/knowledge/items/${page}/versions`)
    ).body;
    expect(versions.map((v) => v.reason)).toEqual(
      expect.arrayContaining(['autosave', 'conflict', 'manual']),
    );
    const conflictCopy = versions.find((v) => v.reason === 'conflict')!;
    const full = await as<KhVersion>(
      ravi,
      'GET',
      `/v1/knowledge/items/${page}/versions/${conflictCopy.versionId}`,
    );
    expect(JSON.stringify(full.body.content)).toContain('Version A2');
    const restored = await as<KhItem>(
      ravi,
      'POST',
      `/v1/knowledge/items/${page}/versions/${conflictCopy.versionId}/restore`,
    );
    expect(restored.status).toBe(201);
    expect(JSON.stringify(restored.body.content)).toContain('Version A');
    const after = (
      await as<KhVersionSummary[]>(ravi, 'GET', `/v1/knowledge/items/${page}/versions`)
    ).body;
    expect(after[0]!.reason).toBe('restore');
    expect(after[1]!.reason).toBe('before_restore');
    // Others can't read the history.
    expect((await as(meera, 'GET', `/v1/knowledge/items/${page}/versions`)).status).toBe(404);
  });

  it('a locked page refuses edits until unlocked', async () => {
    await save(ravi, page, { kind: 'page', locked: true });
    const r = await save(ravi, page, { kind: 'page', content: doc('Changed') });
    expect(r.status).toBe(403);
    expect(r.body.error?.details?.reason).toBe('locked');
    const u = await save(ravi, page, {
      kind: 'page',
      locked: false,
      content: doc('Unlocked edit'),
    });
    expect(u.status).toBe(200);
    expect(u.body.item.locked).toBe(false);
  });

  it('pins, favourites, recent views and the overview', async () => {
    await as(ravi, 'PUT', `/v1/knowledge/items/${note}/mark`, { pinned: true });
    await as(ravi, 'PUT', `/v1/knowledge/items/${page}/mark`, { favorite: true });
    await as(ravi, 'GET', `/v1/knowledge/items/${page}`);
    const o = (await as<KhOverview>(ravi, 'GET', '/v1/knowledge/overview')).body;
    expect(o.counts).toMatchObject({
      notebooks: 1,
      sections: 2,
      pages: 3,
      notes: 1,
      pinned: 1,
      favorites: 1,
    });
    expect(o.pinned.map((x) => x.itemId)).toEqual([note]);
    expect(o.favorites.map((x) => x.itemId)).toEqual([page]);
    expect(o.recentlyViewed[0]!.itemId).toBe(page);
    expect(o.notebooks[0]!.icon).toBe('💼');
    // Another person's overview is empty.
    const m = (await as<KhOverview>(meera, 'GET', '/v1/knowledge/overview')).body;
    expect(m.counts.pages).toBe(0);
  });

  it('searches titles, text and tags with a snippet and path', async () => {
    await save(ravi, sub, {
      kind: 'page',
      content: doc('Quarterly budget is 12 lakh'),
      tags: ['finance'],
    });
    const hits = (await as<KhSearchHit[]>(ravi, 'GET', '/v1/knowledge/search?q=budget')).body;
    expect(hits.map((x) => x.itemId)).toEqual([sub]);
    expect(hits[0]!.snippet).toContain('budget');
    expect(hits[0]!.path).toBe('Office Notebook › Clients');
    expect(
      (await as<KhSearchHit[]>(ravi, 'GET', '/v1/knowledge/search?q=finance')).body,
    ).toHaveLength(1);
    // Regex characters are literal.
    expect((await as<KhSearchHit[]>(ravi, 'GET', '/v1/knowledge/search?q=.*')).body).toEqual([]);
  });

  it('moves a page with its subpages to another section and duplicates it', async () => {
    const r = await as<KhItemSummary>(ravi, 'POST', `/v1/knowledge/items/${page}/move`, {
      sectionId: sec2,
      parentId: null,
      order: 1,
    });
    expect(r.status).toBe(201);
    const tree = (await as<KhTree>(ravi, 'GET', '/v1/knowledge/tree')).body;
    expect(
      tree.pages
        .filter((x) => x.sectionId === sec2)
        .map((x) => x.itemId)
        .sort(),
    ).toEqual([page, sub, subsub].sort());
    // A page can't go under its own subpage, and three levels plus two more is too deep.
    const loop = await as(ravi, 'POST', `/v1/knowledge/items/${page}/move`, {
      sectionId: sec2,
      parentId: subsub,
      order: 1,
    });
    expect(loop.status).toBe(400);
    const copy = newKhId();
    const d = await as<KhItem>(ravi, 'POST', `/v1/knowledge/items/${page}/duplicate`, {
      newId: copy,
    });
    expect(d.status).toBe(201);
    expect(d.body.title).toBe('Northwind (copy)');
    const t2 = (await as<KhTree>(ravi, 'GET', '/v1/knowledge/tree')).body;
    expect(t2.pages).toHaveLength(6);
    expect(t2.pages.filter((x) => x.parentId === copy)).toHaveLength(1);
    // Retrying the same duplicate answers with the same copy.
    await as(ravi, 'POST', `/v1/knowledge/items/${page}/duplicate`, { newId: copy });
    expect((await as<KhTree>(ravi, 'GET', '/v1/knowledge/tree')).body.pages).toHaveLength(6);
    await as(ravi, 'DELETE', `/v1/knowledge/items/${copy}`);
  });

  it('archives, deletes with contents, restores and erases', async () => {
    await as(ravi, 'PUT', `/v1/knowledge/items/${sec}/archive`, { archived: true });
    let tree = (await as<KhTree>(ravi, 'GET', '/v1/knowledge/tree')).body;
    expect(tree.sections.map((s) => s.itemId)).toEqual([sec2]);
    const archived = (await as<KhItemSummary[]>(ravi, 'GET', '/v1/knowledge/items?view=archived'))
      .body;
    expect(archived.map((x) => x.itemId)).toContain(sec);
    await as(ravi, 'PUT', `/v1/knowledge/items/${sec}/archive`, { archived: false });

    // Deleting the notebook takes its sections and pages with it; only the notebook is listed.
    expect((await as(ravi, 'DELETE', `/v1/knowledge/items/${nb}`)).status).toBe(204);
    tree = (await as<KhTree>(ravi, 'GET', '/v1/knowledge/tree')).body;
    expect(tree.notebooks).toEqual([]);
    expect(tree.pages).toEqual([]);
    const trash = (await as<KhItemSummary[]>(ravi, 'GET', '/v1/knowledge/items?view=trash')).body;
    expect(trash.map((x) => x.itemId)).toContain(nb);
    expect(trash.map((x) => x.itemId)).not.toContain(page);
    // Deleted items can't be edited.
    expect((await save(ravi, page, { kind: 'page', title: 'x' })).status).toBe(409);
    // Restoring a page brings back the notebook and section it lives in.
    const restored = await as<KhItemSummary>(ravi, 'POST', `/v1/knowledge/items/${nb}/restore`);
    expect(restored.body.deletedAt).toBeNull();
    tree = (await as<KhTree>(ravi, 'GET', '/v1/knowledge/tree')).body;
    expect(tree.pages.length).toBeGreaterThanOrEqual(3);

    // Erase only from Recently deleted.
    expect((await as(ravi, 'DELETE', `/v1/knowledge/items/${note}/permanent`)).status).toBe(409);
    await as(ravi, 'DELETE', `/v1/knowledge/items/${note}`);
    expect((await as(ravi, 'DELETE', `/v1/knowledge/items/${note}/permanent`)).status).toBe(204);
    expect((await as(ravi, 'GET', `/v1/knowledge/items/${note}`)).status).toBe(404);
  });
});

describe('attachments', () => {
  it('uploads a file into a note, lists it with a link, refuses types the workspace blocks', async () => {
    const id = newKhId();
    await save(ravi, id, { kind: 'note', title: 'With a file' });
    const bytes = Buffer.from('hello knowledge hub');
    const bad = await as(ravi, 'POST', `/v1/knowledge/items/${id}/files/upload`, {
      fileName: 'run.exe',
      mimeType: 'application/octet-stream',
      sizeBytes: 10,
    });
    expect(bad.status).toBe(400);
    const t = await as<UploadTicket>(ravi, 'POST', `/v1/knowledge/items/${id}/files/upload`, {
      fileName: 'notes.txt',
      mimeType: 'text/plain',
      sizeBytes: bytes.length,
    });
    expect(t.status).toBe(201);
    await fetch(h.url + t.body.uploadUrl, {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${ravi.accessToken}`,
        'content-type': 'application/octet-stream',
      },
      body: bytes,
    });
    await as(ravi, 'POST', `/v1/uploads/${t.body.uploadId}/complete`);
    // Someone else can't claim the upload.
    expect(
      (await as(meera, 'POST', `/v1/knowledge/items/${id}/files`, { fileId: t.body.uploadId }))
        .status,
    ).toBe(404);
    const f = await as<KhFile>(ravi, 'POST', `/v1/knowledge/items/${id}/files`, {
      fileId: t.body.uploadId,
    });
    expect(f.status).toBe(201);
    expect(f.body.fileName).toBe('notes.txt');
    expect(f.body.url).toBeTruthy();
    const item = (await as<KhItem>(ravi, 'GET', `/v1/knowledge/items/${id}`)).body;
    expect(item.files).toHaveLength(1);
    expect(
      (await as(ravi, 'DELETE', `/v1/knowledge/items/${id}/files/${t.body.uploadId}`)).status,
    ).toBe(204);
    expect((await as<KhItem>(ravi, 'GET', `/v1/knowledge/items/${id}`)).body.files).toHaveLength(0);
  });
});

describe('workspace rules, plans and the personal account', () => {
  it('only the owner (knowledge.manage) changes the rules; turning it off keeps notes readable', async () => {
    const mine = newKhId();
    await save(ravi, mine, { kind: 'note', title: 'Before the switch' });
    expect((await as(ravi, 'PUT', '/v1/knowledge/policy', { enabled: false })).status).toBe(403);
    expect((await as(meera, 'PUT', '/v1/knowledge/policy', { enabled: false })).status).toBe(403);
    const set = await as<KhPolicy>(owner, 'PUT', '/v1/knowledge/policy', {
      enabled: false,
      trashDays: 7,
    });
    expect(set.status).toBe(200);
    expect(set.body.fileTypes).toContain('pdf');
    const r = await save(ravi, newKhId(), { kind: 'note' });
    expect(r.status).toBe(403);
    expect(r.body.error?.details?.reason).toBe('disabled');
    expect((await as(ravi, 'GET', `/v1/knowledge/items/${mine}`)).status).toBe(200);
    expect((await as(ravi, 'DELETE', `/v1/knowledge/items/${mine}`)).status).toBe(204);
    await as(owner, 'PUT', '/v1/knowledge/policy', {
      enabled: true,
      notebooks: false,
      maxNotebooksPerPerson: 0,
    });
    expect((await save(ravi, newKhId(), { kind: 'notebook' })).status).toBe(403);
    await as(owner, 'PUT', '/v1/knowledge/policy', { maxNotebooksPerPerson: 2 });
    const n1 = await save(ravi, newKhId(), { kind: 'notebook' });
    expect(n1.status).toBe(200);
    expect((await save(ravi, newKhId(), { kind: 'notebook' })).status).toBe(400);
    await as(owner, 'PUT', '/v1/knowledge/policy', {});
  });

  it('follows the plan (knowledge.hub)', async () => {
    await as(
      superAdmin,
      'PUT',
      `/v1/platform/people/${raviNet.tenant.tenantId}/${raviNet.user.userId}/entitlements`,
      { rules: { 'knowledge.hub': { access: 'off' } } },
    );
    const r = await save(raviNet, newKhId(), { kind: 'note' });
    expect(r.status).toBe(403);
    expect(r.body.error?.details?.reason).toBe('plan');
    await as(
      superAdmin,
      'PUT',
      `/v1/platform/people/${raviNet.tenant.tenantId}/${raviNet.user.userId}/entitlements`,
      { rules: {} },
    );
  });

  it('works in the personal account, separate from the work account', async () => {
    const id = newKhId();
    expect((await save(raviNet, id, { kind: 'note', title: 'Personal idea' })).status).toBe(200);
    const work = await as<KhSearchHit[]>(ravi, 'GET', '/v1/knowledge/search?q=Personal%20idea');
    expect(work.body).toEqual([]);
    const mine = await as<KhSearchHit[]>(raviNet, 'GET', '/v1/knowledge/search?q=Personal%20idea');
    expect(mine.body.map((x) => x.itemId)).toEqual([id]);
    expect((await as(raviNet, 'PUT', '/v1/knowledge/policy', { enabled: false })).status).toBe(403);
  });

  it('erases items past Recently deleted days', async () => {
    const id = newKhId();
    await save(ravi, id, { kind: 'note', title: 'Old' });
    await as(ravi, 'DELETE', `/v1/knowledge/items/${id}`);
    const c = await MongoClient.connect(h.mongoUrl);
    await c
      .db(h.dbName)
      .collection('kh_items')
      .updateOne(
        { _id: id as never },
        { $set: { deletedAt: new Date(Date.now() - 40 * 86_400_000) } },
      );
    await c.close();
    const svc = h.app.get(KnowledgeService);
    expect(await svc.purgeExpired()).toBeGreaterThanOrEqual(1);
    expect((await as(ravi, 'GET', `/v1/knowledge/items/${id}`)).status).toBe(404);
  });
});
