import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient } from 'mongodb';
import {
  khText,
  newKhId,
  type KhComment,
  type KhDoc,
  type KhItem,
  type KhItemSummary,
  type KhMyTemplate,
  type KhOverview,
  type KhPresenceEvent,
  type KhSearchHit,
  type KhShares,
  type KhShareTarget,
  type KhTemplateLibrary,
  type KhTree,
  type KhVersionSummary,
  type Notification,
  type SaveKhItemResult,
  type Session,
} from '@sampledge/contracts';
import {
  api,
  connect,
  device,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type ClientSocket,
  type Harness,
} from './harness.js';

/** Knowledge Hub: long notes, merging, sharing and roles, comments, presence, templates, downloads. */
let h: Harness;
let owner: Session;
let ravi: Session;
let meera: Session;
let admin: Session;
let outsider: Session;
let raviNet: Session;
let meeraNet: Session;
let mongo: MongoClient;

type Err = { error?: { code: string; message: string; details?: { reason?: string } } };
const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T & Err>(h, method, `/v1/knowledge${path}`, { token: s.accessToken, body });
const save = (s: Session, id: string, body: Record<string, unknown>) =>
  as<SaveKhItemResult>(s, 'PUT', `/items/${id}`, body);
const para = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const doc = (...texts: string[]) => ({ type: 'doc', content: texts.map(para) }) as KhDoc;
const note = async (s: Session, title: string, ...texts: string[]) => {
  const id = newKhId();
  const r = await save(s, id, { kind: 'note', title, content: doc(...texts) });
  expect(r.status).toBe(200);
  return id;
};
const share = (s: Session, id: string, to: object[], more: object = {}) =>
  as<KhShares>(s, 'PUT', `/items/${id}/shares`, { set: to, ...more });
const body = async (s: Session, id: string) =>
  khText((await as<KhItem>(s, 'GET', `/items/${id}`)).body.content);
const open = (s: ClientSocket, itemId: string, editing = false) =>
  new Promise<{ ok: boolean; data?: KhPresenceEvent & { key: string } }>((r) =>
    s.emit('knowledge:open', { itemId, editing }, r as never),
  );

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  meera = await inviteAndLogin(h, owner, t.slug, 'Meera Shah');
  admin = await inviteAndLogin(h, owner, t.slug, 'Asha Admin', 'admin');
  outsider = (await registerTenant(h, 'Other Company')).session;
  const network = async (s: Session) =>
    (
      await api<Session>(h, 'POST', '/v1/network/link', {
        token: s.accessToken,
        body: { device: device() },
      })
    ).body;
  raviNet = await network(ravi);
  meeraNet = await network(meera);
  mongo = await MongoClient.connect(h.mongoUrl);
}, 120_000);
afterAll(async () => {
  await mongo?.close();
  await h?.close();
});

describe('long notes', () => {
  it('saves and reopens a note far past the old 256 KB request limit', async () => {
    const lines = Array.from({ length: 12_000 }, (_, i) => `Line ${i + 1}: ${'word '.repeat(30)}`);
    const id = await note(ravi, 'Very long', ...lines);
    const r = await as<KhItem>(ravi, 'GET', `/items/${id}`);
    expect(r.body.content?.content).toHaveLength(12_000);
    expect(r.body.words).toBe(12_000 * 32);
    lines.push('the end');
    expect((await save(ravi, id, { kind: 'note', content: doc(...lines) })).status).toBe(200);
    expect((await body(ravi, id)).endsWith('the end')).toBe(true);
  }, 60_000);

  it('keeps the small limit for everything else, and for requests without a sign-in', async () => {
    const big = { q: 'x'.repeat(400_000) };
    const other = await api(h, 'POST', '/v1/conversations', { token: ravi.accessToken, body: big });
    expect(other.status).toBe(413);
    const anon = await api(h, 'PUT', `/v1/knowledge/items/${newKhId()}`, { body: big });
    expect(anon.status).toBe(413);
  });
});

describe('saving on an older copy', () => {
  it('merges with what was saved since, instead of replacing it', async () => {
    const id = await note(ravi, 'Plan', 'First point', 'Second point');
    const base = (await as<KhItem>(ravi, 'GET', `/items/${id}`)).body;
    await save(ravi, id, {
      kind: 'note',
      content: doc('First point from the phone', 'Second point'),
    });
    const mine = { kind: 'note', content: doc('First point', 'Second point from the laptop') };
    const stale = await save(ravi, id, { ...mine, baseRev: base.rev, strict: true });
    expect(stale.status).toBe(409);
    expect(stale.body.error?.details?.reason).toBe('stale');
    const r = await save(ravi, id, {
      ...mine,
      baseRev: base.rev,
      base: base.content,
      strict: true,
    });
    expect(r.body.merged).toBe(true);
    expect(khText(r.body.item.content)).toBe(
      'First point from the phone\nSecond point from the laptop',
    );
    expect(await body(ravi, id)).toBe('First point from the phone\nSecond point from the laptop');
  });

  it('a title or colour change is not a newer text', async () => {
    const id = await note(ravi, 'T', 'text');
    await save(ravi, id, { kind: 'note', title: 'T2', color: '#ef4444' });
    const r = await save(ravi, id, {
      kind: 'note',
      content: doc('text!'),
      baseRev: 1,
      strict: true,
    });
    expect(r.status).toBe(200);
    expect(r.body.merged).toBeUndefined();
    expect(r.body.item.title).toBe('T2');
  });

  it('keeps the copy from before most of the text was removed', async () => {
    const long = 'A paragraph that matters. '.repeat(20);
    const id = await note(ravi, 'Wiped', long);
    await save(ravi, id, { kind: 'note', content: doc('x') });
    await save(ravi, id, { kind: 'note', content: doc('') });
    const v = await as<KhVersionSummary[]>(ravi, 'GET', `/items/${id}/versions`);
    const kept = v.body.find((x) => x.reason === 'before_large_delete')!;
    const back = await as<KhItem>(ravi, 'POST', `/items/${id}/versions/${kept.versionId}/restore`);
    expect(khText(back.body.content)).toBe(long.trim());
  });

  it('many people saving at once all keep their words', async () => {
    const id = await note(ravi, 'Busy', ...Array.from({ length: 8 }, (_, i) => `Line ${i}`));
    await share(ravi, id, [{ type: 'user', id: meera.user.userId, role: 'editor' }]);
    const base = (await as<KhItem>(ravi, 'GET', `/items/${id}`)).body;
    const all = await Promise.all(
      Array.from({ length: 8 }, (_, i) => {
        const lines = Array.from({ length: 8 }, (_, j) => `Line ${j}${i === j ? ' done' : ''}`);
        return save(i % 2 ? ravi : meera, id, {
          kind: 'note',
          content: doc(...lines),
          baseRev: base.rev,
          base: base.content,
          strict: true,
        });
      }),
    );
    expect(all.map((r) => r.status)).toEqual(Array(8).fill(200));
    expect(await body(ravi, id)).toBe(
      Array.from({ length: 8 }, (_, i) => `Line ${i} done`).join('\n'),
    );
  });
});

describe('sharing', () => {
  it('private until shared; each role can do what it says; taking access away works at once', async () => {
    const id = await note(ravi, 'Roadmap', 'Secret plan');
    for (const s of [meera, admin, owner, outsider])
      expect((await as(s, 'GET', `/items/${id}`)).status).toBe(404);

    const socket = await connect(h, meera.accessToken);
    const told = nextEvent(socket, 'notification:new');
    const r = await share(ravi, id, [{ type: 'user', id: meera.user.userId, role: 'viewer' }], {
      message: 'Please have a look',
    });
    expect(r.status).toBe(200);
    expect(r.body.shares).toMatchObject([{ name: 'Meera Shah', role: 'viewer', type: 'user' }]);
    const n = (await told) as unknown as Notification;
    expect(n).toMatchObject({ kind: 'knowledge_shared', knowledgeId: id });
    expect(n.preview).toContain('Please have a look');

    const seen = await as<KhItem>(meera, 'GET', `/items/${id}`);
    expect(seen.body).toMatchObject({
      role: 'viewer',
      shared: true,
      ownerName: 'Ravi Kumar',
      createdByName: 'Ravi Kumar',
    });
    const edit = { kind: 'note', content: doc('Hacked') };
    expect((await save(meera, id, edit)).status).toBe(403);
    expect((await as(meera, 'POST', `/items/${id}/comments`, { text: 'Hi' })).status).toBe(403);
    expect((await as(meera, 'GET', `/items/${id}/versions`)).status).toBe(403);
    expect((await share(meera, id, [{ type: 'everyone', role: 'viewer' }])).status).toBe(403);
    expect((await as(meera, 'DELETE', `/items/${id}`)).status).toBe(403);
    expect((await as(admin, 'GET', `/items/${id}`)).status).toBe(404);

    await share(ravi, id, [{ type: 'user', id: meera.user.userId, role: 'commenter' }]);
    expect((await as(meera, 'POST', `/items/${id}/comments`, { text: 'Hi' })).status).toBe(201);
    expect((await save(meera, id, edit)).status).toBe(403);

    await share(ravi, id, [{ type: 'user', id: meera.user.userId, role: 'editor' }]);
    expect((await save(meera, id, { kind: 'note', content: doc('Better plan') })).status).toBe(200);
    expect((await save(meera, id, { kind: 'note', locked: true })).status).toBe(403);
    expect((await as(meera, 'DELETE', `/items/${id}`)).status).toBe(403);
    const mine = await as<KhItem>(ravi, 'GET', `/items/${id}`);
    expect(mine.body.updatedByName).toBe('Meera Shah');
    expect(khText(mine.body.content)).toBe('Better plan');

    expect((await open(socket, id, true)).ok).toBe(true);
    const gone = nextEvent(socket, 'knowledge:changed');
    await as(ravi, 'PUT', `/items/${id}/shares`, {
      remove: [{ type: 'user', id: meera.user.userId }],
    });
    await gone;
    expect((await as(meera, 'GET', `/items/${id}`)).status).toBe(404);
    expect((await open(socket, id)).ok).toBe(false);
    let leaked = false;
    socket.on('knowledge:changed', () => (leaked = true));
    await save(ravi, id, { kind: 'note', content: doc('After she left') });
    await new Promise((r) => setTimeout(r, 200));
    expect(leaked).toBe(false);
    socket.close();
  });

  it('a shared notebook shares what is in it; editors’ pages belong to its owner', async () => {
    const [nb, sec, page] = [newKhId(), newKhId(), newKhId()];
    await save(ravi, nb, { kind: 'notebook', title: 'Client book' });
    await save(ravi, sec, { kind: 'section', title: 'Calls', notebookId: nb });
    await save(ravi, page, {
      kind: 'page',
      title: 'Kickoff',
      notebookId: nb,
      sectionId: sec,
      content: doc('zebra crossing'),
    });
    await share(ravi, nb, [{ type: 'user', id: meera.user.userId, role: 'editor' }]);
    const tree = await as<KhTree>(meera, 'GET', '/tree');
    expect(tree.body.notebooks.map((x) => x.title)).toContain('Client book');
    expect(tree.body.pages.find((x) => x.itemId === page)?.role).toBe('editor');
    const list = await as<KhItemSummary[]>(meera, 'GET', '/items?view=shared');
    expect(list.body.map((x) => x.itemId)).toContain(nb);
    const over = await as<KhOverview>(meera, 'GET', '/overview');
    expect(over.body.shared.map((x) => x.itemId)).toContain(nb);
    const found = await as<KhSearchHit[]>(meera, 'GET', '/search?q=zebra');
    expect(found.body.map((x) => x.itemId)).toEqual([page]);
    expect((await as<KhSearchHit[]>(admin, 'GET', '/search?q=zebra')).body).toEqual([]);

    const added = newKhId();
    const r = await save(meera, added, {
      kind: 'page',
      title: 'From Meera',
      notebookId: nb,
      sectionId: sec,
    });
    expect(r.body.item).toMatchObject({
      ownerName: 'Ravi Kumar',
      createdByName: 'You',
      role: 'editor',
    });
    expect((await as<KhItem>(ravi, 'GET', `/items/${added}`)).body.createdByName).toBe(
      'Meera Shah',
    );
    // She may take back her own page, not his.
    expect((await as(meera, 'DELETE', `/items/${page}`)).status).toBe(403);
    expect((await as(meera, 'DELETE', `/items/${added}`)).status).toBe(204);
    const inherited = await as<KhShares>(ravi, 'GET', `/items/${page}/shares`);
    expect(inherited.body.inherited).toMatchObject([{ name: 'Meera Shah', from: 'Client book' }]);
    // A copy is her own private note.
    const copy = await as<KhItem>(meera, 'POST', `/items/${page}/duplicate`, {});
    expect(copy.body).toMatchObject({ kind: 'note', role: 'owner', shared: false });
    expect((await as(ravi, 'GET', `/items/${copy.body.itemId}`)).status).toBe(404);
  });

  it('groups, chats and everyone; the strongest role counts; guests and rules', async () => {
    const id = await note(ravi, 'Handbook', 'Rules');
    const g = await api<{ groupId?: string; _id?: string }>(h, 'POST', '/v1/conversations', {
      token: ravi.accessToken,
      body: { kind: 'group', name: 'Launch team', memberIds: [meera.user.userId] },
    });
    const chatId = (g.body as { conversationId?: string }).conversationId!;
    expect(chatId).toBeTruthy();
    const targets = await as<KhShareTarget[]>(ravi, 'GET', '/share-targets?q=launch');
    expect(targets.body).toMatchObject([{ type: 'chat', id: chatId, name: 'Launch team' }]);
    expect((await as<KhShareTarget[]>(ravi, 'GET', '/share-targets')).body[0]?.type).toBe(
      'everyone',
    );
    await share(ravi, id, [
      { type: 'everyone', role: 'viewer' },
      { type: 'chat', id: chatId, role: 'editor' },
    ]);
    expect((await as<KhItem>(meera, 'GET', `/items/${id}`)).body.role).toBe('editor');
    expect((await as<KhItem>(admin, 'GET', `/items/${id}`)).body.role).toBe('viewer');
    expect((await as(outsider, 'GET', `/items/${id}`)).status).toBe(404);
    // A chat she isn't in can't be picked by someone else.
    const other = await note(admin, 'Admin note', 'x');
    expect((await share(admin, other, [{ type: 'chat', id: chatId, role: 'viewer' }])).status).toBe(
      404,
    );
    // Workspace rule: sharing off pauses every share, on brings them back.
    const policy = (await as<Record<string, unknown>>(owner, 'GET', '/policy')).body;
    await as(owner, 'PUT', '/policy', { ...policy, sharing: false });
    expect((await as(meera, 'GET', `/items/${id}`)).status).toBe(404);
    expect((await share(ravi, id, [{ type: 'everyone', role: 'viewer' }])).status).toBe(403);
    await as(owner, 'PUT', '/policy', { ...policy, sharing: true });
    expect((await as(meera, 'GET', `/items/${id}`)).status).toBe(200);
  });

  it('personal notes go to connections only', async () => {
    const id = await note(raviNet, 'Trip', 'Goa');
    const to = [{ type: 'user', id: meeraNet.user.userId, role: 'viewer' }];
    expect((await share(raviNet, id, to)).status).toBe(403);
    expect((await share(raviNet, id, [{ type: 'everyone', role: 'viewer' }])).status).toBe(403);
    const db = mongo.db(h.dbName);
    const link = (a: Session, b: Session) => ({
      _id: newKhId() as never,
      tenantId: a.tenant.tenantId,
      userId: a.user.userId,
      otherUserId: b.user.userId,
      circle: 'friends',
      connectedAt: new Date(),
    });
    await db
      .collection('network_connections')
      .insertMany([link(raviNet, meeraNet), link(meeraNet, raviNet)]);
    expect((await share(raviNet, id, to)).status).toBe(200);
    expect((await as(meeraNet, 'GET', `/items/${id}`)).status).toBe(200);
    expect((await as(meera, 'GET', `/items/${id}`)).status).toBe(404);
    await db.collection('network_blocks').insertOne({
      _id: newKhId() as never,
      tenantId: raviNet.tenant.tenantId,
      userId: meeraNet.user.userId,
      blockedUserId: raviNet.user.userId,
      createdAt: new Date(),
    });
    expect((await as(meeraNet, 'GET', `/items/${id}`)).status).toBe(404);
  });
});

describe('comments and who has it open', () => {
  it('threads, resolve, and telling the people in it', async () => {
    const id = await note(ravi, 'Draft', 'Some words');
    await share(ravi, id, [{ type: 'user', id: meera.user.userId, role: 'commenter' }]);
    const c = await as<KhComment>(meera, 'POST', `/items/${id}/comments`, {
      text: 'Is this right?',
      quote: 'words',
    });
    const r = await as<KhComment>(ravi, 'POST', `/items/${id}/comments`, {
      text: 'Yes',
      parentId: c.body.commentId,
    });
    expect(r.body.parentId).toBe(c.body.commentId);
    const inbox = await api<{ items: Notification[] }>(h, 'GET', '/v1/notifications', {
      token: meera.accessToken,
    });
    expect(
      inbox.body.items.some(
        (n) => n.kind === 'knowledge_comment' && n.knowledgeId === id && n.preview === 'Yes',
      ),
    ).toBe(true);
    expect((await as<KhItem>(ravi, 'GET', `/items/${id}`)).body.commentCount).toBe(1);
    const path = `/items/${id}/comments/${c.body.commentId}`;
    expect((await as(ravi, 'PUT', path, { text: 'changed' })).status).toBe(403);
    expect((await as<KhComment>(ravi, 'PUT', path, { resolved: true })).body.resolvedByName).toBe(
      'Ravi Kumar',
    );
    expect((await as(ravi, 'DELETE', path)).status).toBe(204);
    expect((await as<KhComment[]>(meera, 'GET', `/items/${id}/comments`)).body).toEqual([]);
  });

  it('shows who is reading and writing, passes cursors on, and says when the text changed', async () => {
    const id = await note(ravi, 'Live', 'Hello');
    await share(ravi, id, [{ type: 'user', id: meera.user.userId, role: 'viewer' }]);
    const [a, b, stranger] = await Promise.all(
      [ravi, meera, admin].map((s) => connect(h, s.accessToken)),
    );
    expect((await open(a!, id, true)).data?.people).toMatchObject([
      { name: 'Ravi Kumar', editing: true },
    ]);
    const seen = nextEvent(a!, 'knowledge:presence');
    // A viewer who says "editing" is still only reading.
    expect((await open(b!, id, true)).data?.people).toHaveLength(2);
    const people = ((await seen) as unknown as KhPresenceEvent).people;
    expect(people.map((p) => [p.name, p.editing])).toEqual([
      ['Meera Shah', false],
      ['Ravi Kumar', true],
    ]);
    expect((await open(stranger!, id)).ok).toBe(false);
    const cursor = nextEvent(b!, 'knowledge:cursor');
    stranger!.emit('knowledge:cursor', { itemId: id, anchor: 9, head: 9 });
    a!.emit('knowledge:cursor', { itemId: id, anchor: 3, head: 5 });
    expect(await cursor).toMatchObject({ name: 'Ravi Kumar', anchor: 3, head: 5 });
    const changed = nextEvent(b!, 'knowledge:changed');
    await save(ravi, id, { kind: 'note', content: doc('Hello there') });
    expect(await changed).toMatchObject({ itemIds: [id], what: 'content', by: ravi.user.userId });
    const left = nextEvent(a!, 'knowledge:presence');
    b!.close();
    expect(((await left) as unknown as KhPresenceEvent).people).toHaveLength(1);
    a!.close();
    stranger!.close();
  });
});

describe('organizing', () => {
  it('a note dropped on a notebook becomes a page, a late save still lands, and it can come back', async () => {
    const id = await note(ravi, 'Loose', 'Text');
    const nb = newKhId();
    await save(ravi, nb, { kind: 'notebook', title: 'Box' });
    const m = await as<KhItemSummary>(ravi, 'POST', `/items/${id}/move`, {
      notebookId: nb,
      order: 1,
    });
    expect(m.body).toMatchObject({ kind: 'page', notebookId: nb });
    const tree = (await as<KhTree>(ravi, 'GET', '/tree')).body;
    expect(tree.sections.filter((x) => x.notebookId === nb).map((x) => x.title)).toEqual([
      'General',
    ]);
    expect((await save(ravi, id, { kind: 'note', content: doc('Text, later') })).status).toBe(200);
    const back = await as<KhItemSummary>(ravi, 'POST', `/items/${id}/move`, {
      notebookId: null,
      sectionId: null,
      order: 1,
    });
    expect(back.body).toMatchObject({ kind: 'note', notebookId: null });
    expect(await body(ravi, id)).toBe('Text, later');
  });
});

describe('templates', () => {
  it('save, share with the workspace, favourite, use, delete', async () => {
    const id = newKhId();
    const t = await as<KhMyTemplate>(ravi, 'PUT', `/templates/${id}`, {
      name: 'Field visit',
      category: 'sales',
      content: doc('Visited:', 'Outcome:'),
    });
    expect(t.status).toBe(200);
    expect((await as<KhTemplateLibrary>(meera, 'GET', '/templates')).body.mine).toEqual([]);
    expect((await as(meera, 'POST', `/templates/${id}/use`, {})).status).toBe(404);
    await as(ravi, 'PUT', `/templates/${id}`, {
      name: 'Field visit',
      category: 'sales',
      audience: 'workspace',
    });
    const lib = await as<KhTemplateLibrary>(meera, 'GET', '/templates');
    expect(lib.body.mine).toMatchObject([{ ownerName: 'Ravi Kumar', mine: false }]);
    const used = await as<KhItem>(meera, 'POST', `/templates/${id}/use`, {});
    expect(used.body).toMatchObject({ title: 'Field visit', role: 'owner' });
    expect(khText(used.body.content)).toBe('Visited:\nOutcome:');
    const builtIn = await as<KhItem>(meera, 'POST', '/templates/checklist/use', {});
    expect(builtIn.status).toBeLessThan(300);
    expect(JSON.stringify(builtIn.body.content)).toContain('taskList');
    await as(meera, 'PUT', `/templates/${id}/favorite`, { favorite: true });
    const after = (await as<KhTemplateLibrary>(meera, 'GET', '/templates')).body;
    expect(after.favorites).toEqual([id]);
    expect(after.recent).toContain(id);
    expect((await as(meera, 'DELETE', `/templates/${id}`)).status).toBe(404);
    expect((await as(ravi, 'DELETE', `/templates/${id}`)).status).toBe(204);
  });
});

describe('downloads', () => {
  const get = async (s: Session, id: string, format: string) => {
    const r = await fetch(`${h.url}/v1/knowledge/items/${id}/export?format=${format}`, {
      headers: { authorization: `Bearer ${s.accessToken}` },
    });
    return {
      status: r.status,
      type: r.headers.get('content-type') ?? '',
      name: r.headers.get('content-disposition') ?? '',
      data: Buffer.from(await r.arrayBuffer()),
    };
  };
  it('PDF, Word, HTML, Markdown and text, for whoever may read it', async () => {
    const id = await note(ravi, 'Report “Q1” / 2027', 'Revenue is up', 'नमस्ते');
    const pdf = await get(ravi, id, 'pdf');
    expect(pdf.data.toString('latin1', 0, 5)).toBe('%PDF-');
    expect(pdf.type).toBe('application/pdf');
    expect(pdf.name).toContain('.pdf');
    expect((await get(ravi, id, 'docx')).data.toString('latin1', 0, 2)).toBe('PK');
    expect((await get(ravi, id, 'html')).data.toString()).toContain('<p>Revenue is up</p>');
    expect((await get(ravi, id, 'md')).data.toString()).toContain('Revenue is up');
    expect((await get(ravi, id, 'txt')).data.toString()).toContain('नमस्ते');
    expect((await get(ravi, id, 'exe')).status).toBe(400);
    expect((await get(meera, id, 'pdf')).status).toBe(404);
  });
});

describe('Console switches', () => {
  it('sharing, templates and downloads can be switched off; existing sharing can be taken back', async () => {
    const { TenantDb } = await import('../src/database/tenant-db.js');
    const { EntitlementsService } = await import('../src/entitlements/entitlements.service.js');
    const id = await note(ravi, 'Switch test', 'Text');
    const to = [{ type: 'user', id: meera.user.userId, role: 'viewer' }];
    expect((await share(ravi, id, to)).status).toBe(200);
    const overrides = h.app.get(TenantDb).for(ravi.tenant.tenantId).entitlement_overrides;
    const row = { subject: 'workspace', subjectId: null, by: 'platform' } as const;
    const off = { access: 'off', limits: [], allow: null };
    await overrides.updateOne(
      row,
      {
        $set: {
          rules: {
            'knowledge.sharing': off,
            'knowledge.templates': off,
            'knowledge.export': off,
          } as never,
          note: 'tests',
          updatedAt: new Date(),
          updatedBy: null,
          updatedByName: 'SampConnect',
        },
      },
      { upsert: true },
    );
    const bump = () => h.app.get(EntitlementsService).bump('override', ravi.tenant.tenantId);
    await bump();
    try {
      expect((await share(ravi, id, [{ ...to[0]!, role: 'editor' }])).status).toBe(403);
      expect((await as(ravi, 'GET', `/items/${id}/export?format=txt`)).status).toBe(403);
      expect((await as(ravi, 'POST', '/templates/checklist/use', {})).status).toBe(403);
      // Writing goes on, and access can still be taken away.
      expect((await save(ravi, newKhId(), { kind: 'note', title: 'Still works' })).status).toBe(
        200,
      );
      const gone = await share(ravi, id, [], {
        remove: [{ type: 'user', id: meera.user.userId }],
      });
      expect(gone.status).toBe(200);
      expect((await as(meera, 'GET', `/items/${id}`)).status).toBe(404);
    } finally {
      await overrides.updateOne(row, { $set: { rules: {} } });
      await bump();
    }
  });
});
