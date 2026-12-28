import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import {
  uuidv7,
  type Attachment,
  type AttachmentUrl,
  type Conversation,
  type Message,
  type SafetyBlockDetails,
  type SafetyCaseDetail,
  type SafetyCasePage,
  type SafetyNotice,
  type SafetyOverview,
  type Session,
  type UploadTicket,
} from '@sampledge/contracts';
import { mediaTools, run } from '../src/safety/media/tools.js';
import { fingerprint, mediaKind, printDistance, skinShare } from '../src/safety/media/read.js';
import {
  api,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Pictures, videos and documents (docs/safety.md). The "bad" word is invented. */
const FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
const tools = await mediaTools();
const font = await readFile(FONT).then(
  () => true,
  () => false,
);
const canRead = tools.languages.includes('eng') && tools.video && font;

let h: Harness;
let dir: string;
let ravi: Session;
let lena: Session;
let admin: Session;
let dm: Conversation;
type Failure = { error: { code: string; message: string; details?: SafetyBlockDetails } };
const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });

async function upload(s: Session, fileName: string, mimeType: string, bytes: Uint8Array) {
  const t = await as<UploadTicket>(s, 'POST', '/v1/uploads', {
    conversationId: dm.conversationId,
    fileName,
    mimeType,
    sizeBytes: bytes.length,
  });
  expect(t.status, JSON.stringify(t.body)).toBe(201);
  const put = await fetch(h.url + t.body.uploadUrl, {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${s.accessToken}`,
      'content-type': 'application/octet-stream',
    },
    body: Buffer.from(bytes),
  });
  expect(put.status).toBeLessThan(300);
  return as<Attachment & Failure>(s, 'POST', `/v1/uploads/${t.body.uploadId}/complete`);
}
const send = (s: Session, attachmentId: string) =>
  as<{ message: Message }>(s, 'POST', `/v1/conversations/${dm.conversationId}/messages`, {
    clientMessageId: uuidv7(),
    content: { text: '' },
    attachmentIds: [attachmentId],
  });
const link = (s: Session, id: string) =>
  as<AttachmentUrl & Failure>(s, 'GET', `/v1/attachments/${id}/url`);
const cases = async (q = 'source=held') =>
  (await as<SafetyCasePage>(admin, 'GET', `/v1/platform/safety/cases?${q}`)).body.items;
const decide = (caseId: string, action: string) =>
  as<SafetyCaseDetail>(admin, 'POST', `/v1/platform/safety/cases/${caseId}/action`, {
    action,
    note: 'Looked at it',
  });
const docx = (text: string) =>
  zipSync({
    '[Content_Types].xml': strToU8('<Types/>'),
    'word/document.xml': strToU8(`<w:document><w:p><w:t>${text}</w:t></w:p></w:document>`),
  });

/** A picture (or a film, when `out` is one) with these words on it. */
async function picture(out: string, text: string, extra: string[] = [], filter = '') {
  const words = join(dir, `${uuidv7()}.txt`);
  await writeFile(words, text);
  const file = join(dir, out);
  await run('ffmpeg', [
    '-loglevel', 'error', '-y', '-f', 'lavfi', '-i',
    `testsrc=size=900x500:rate=5:duration=${extra.length ? 12 : 1}`,
    '-vf',
    `drawbox=t=fill:color=white,drawtext=fontfile=${FONT}:textfile=${words}:fontsize=${text.length > 60 ? 26 : 60}:x=40:y=120${filter}`,
    ...(extra.length ? extra : ['-frames:v', '1']),
    file,
  ]); // prettier-ignore
  return new Uint8Array(await readFile(file));
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'sc-test-'));
  h = await startHarness();
  const acme = await registerTenant(h, 'Acme Media');
  ravi = await inviteAndLogin(h, acme.session, acme.slug, 'Ravi Kumar');
  lena = await inviteAndLogin(h, acme.session, acme.slug, 'Lena Fischer');
  dm = (
    await as<Conversation>(ravi, 'POST', '/v1/conversations', {
      kind: 'dm',
      memberIds: [lena.user.userId],
    })
  ).body;
  admin = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, admin, 'owner');
  const r = await as(admin, 'POST', '/v1/platform/safety/terms', {
    term: 'zorgblat',
    language: 'en',
    category: 'harassment',
    severity: 3,
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
}, 90_000);
afterAll(async () => {
  await h?.close();
  await rm(dir, { recursive: true, force: true });
});

describe('documents', () => {
  it('lets ordinary files through', async () => {
    const r = await upload(ravi, 'sales.csv', 'text/csv', strToU8('month,total\nMay,120\n'));
    expect(r.body).toMatchObject({ status: 'ready', screen: null });
    expect((await link(lena, r.body.attachmentId)).status).toBe(200);
  });

  it('holds a document for a person, hides it from others, and counts nothing', async () => {
    const r = await upload(ravi, 'letter.docx', 'application/octet-stream', docx('You zorgblat!'));
    expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
    expect(r.body.screen).toBe('held');
    const id = r.body.attachmentId;
    const sent = await send(ravi, id);
    expect(sent.status, JSON.stringify(sent.body)).toBeLessThan(300);
    expect((await link(lena, id)).status).toBe(403);
    expect((await link(ravi, id)).status).toBe(200);
    const me = await as<{ points: number }>(ravi, 'GET', '/v1/safety/me');
    expect(me.body.points).toBe(0);

    const [c] = await cases();
    const d = await as<SafetyCaseDetail>(admin, 'GET', `/v1/platform/safety/cases/${c!.caseId}`);
    expect(d.body.media).toMatchObject({ name: 'letter.docx', state: 'held', kept: true });
    const file = `/v1/platform/safety/cases/${c!.caseId}/file`;
    expect((await as(ravi, 'GET', file)).status).toBe(403);
    const got = await fetch(h.url + file, {
      headers: { authorization: `Bearer ${admin.accessToken}` },
    });
    expect(got.status).toBe(200);

    const seen = async (who: typeof lena) => {
      const chat = await as<Message[] | { changes: Message[] }>(
        who,
        'GET',
        `/v1/conversations/${dm.conversationId}/messages`,
      );
      return Object.values(chat.body)
        .flat()
        .flatMap((m: Message) => m?.attachments ?? [])
        .find((a) => a.attachmentId === id);
    };
    // The name of a held file can say as much as the file.
    expect(await seen(lena)).toMatchObject({ screen: 'held', fileName: 'File' });
    expect((await decide(c!.caseId, 'approve_content')).status).toBe(200);
    expect((await link(lena, id)).status).toBe(200);
    expect(await seen(lena)).toMatchObject({ screen: null, fileName: 'letter.docx' });
  });

  it('recognises a file a reviewer blocked, and counts it', async () => {
    const bytes = docx('zorgblat, second letter');
    const r = await upload(ravi, 'b.docx', 'application/octet-stream', bytes);
    const [c] = await cases();
    expect((await decide(c!.caseId, 'block_file')).status).toBe(200);
    expect((await link(ravi, r.body.attachmentId)).status).toBe(403);
    const again = await upload(ravi, 'other-name.docx', 'application/octet-stream', bytes);
    expect(again.status).toBe(422);
    expect(again.body.error.details!.safety).toMatchObject({
      surface: 'media',
      strikes: 1,
      warning: { number: 1 },
    });
  });

  it('says so when a file could not be read', async () => {
    // Not a ZIP: the way a password-protected Word file looks. Let through by default.
    const locked = strToU8('\xd0\xcf\x11\xe0 encrypted');
    const r = await upload(ravi, 'secret.docx', 'application/octet-stream', locked);
    expect(r.body.screen).toBeNull();
    const o = await as<SafetyOverview>(admin, 'GET', '/v1/platform/safety/overview');
    expect(o.body.media).toEqual(tools);
  });
});

describe.skipIf(!canRead)('pictures and videos', () => {
  it('blocks clear words on a picture and counts them', async () => {
    const png = await picture('a.png', 'you zorgblat');
    const r = await upload(lena, 'photo.png', 'image/png', png);
    expect(r.status, JSON.stringify(r.body)).toBe(422);
    expect(r.body.error.details!.safety).toMatchObject({ kind: 'strike', surface: 'media' });
    expect(r.body.error.details!.safety.caseNo).toMatch(/^SC-/);
    // The person it was meant for hears that a picture was hidden, not which one.
    await new Promise((ok) => setTimeout(ok, 400));
    const told = await as<{ items: SafetyNotice[] }>(ravi, 'GET', '/v1/safety/notices?new=1');
    expect(told.body.items).toMatchObject([
      { sender: { name: 'Lena Fischer' }, hidden: 'image', look: 'scan', group: null },
    ]);
    expect(JSON.stringify(told.body)).not.toMatch(/photo\.png|zorgblat/);
  });

  it('allows an ordinary picture', async () => {
    const png = await picture('b.png', 'Happy birthday Mia');
    const r = await upload(lena, 'card.png', 'image/png', png);
    expect(r.body, JSON.stringify(r.body)).toMatchObject({ status: 'ready', screen: null });
  });

  it('holds a screenshot of a conversation: it is often evidence', async () => {
    const png = await picture(
      'c.png',
      'Chat with Ravi on Monday morning at nine\nHe wrote to me in the team room\nyou zorgblat and never come back\nI asked him to stop and to leave me alone\nPlease look at this when you have time',
    );
    const r = await upload(lena, 'screen.png', 'image/png', png);
    expect(r.body.screen, JSON.stringify(r.body)).toBe('held');
  });

  it('reads frames late in a video', async () => {
    const mp4 = await picture(
      'd.mp4',
      'you zorgblat',
      ['-pix_fmt', 'yuv420p', '-c:v', 'libx264'],
      ":enable='gt(t,8)'",
    );
    const r = await upload(lena, 'clip.mp4', 'video/mp4', mp4);
    expect(r.status, JSON.stringify(r.body)).toBe(422);
  }, 60_000);

  it.skipIf(!tools.pdf)(
    'reads a scanned PDF',
    async () => {
      const jpg = await picture('e.jpg', 'you zorgblat');
      const head = `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 450 250]/Resources<</XObject<</I 4 0 R>>>>/Contents 5 0 R>>endobj\n4 0 obj<</Type/XObject/Subtype/Image/Width 900/Height 500/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>stream\n`;
      const draw = 'q 450 0 0 250 0 0 cm /I Do Q';
      const pdf = Buffer.concat([
        Buffer.from(head),
        Buffer.from(jpg),
        Buffer.from(
          `\nendstream endobj\n5 0 obj<</Length ${draw.length}>>stream\n${draw}\nendstream endobj\ntrailer<</Root 1 0 R>>\n%%EOF`,
        ),
      ]);
      const r = await upload(ravi, 'scan.pdf', 'application/pdf', pdf);
      expect(r.body.screen, JSON.stringify(r.body)).toBe('held');
    },
    60_000,
  );
});

describe('signals', () => {
  it('knows kinds, colours and look-alike pictures', () => {
    expect(mediaKind('a.PNG', 'image/png')).toBe('picture');
    expect(mediaKind('a.gif', 'image/gif')).toBe('video');
    expect(mediaKind('a.pdf', 'application/octet-stream')).toBe('document');
    expect(mediaKind('a.zip', 'application/zip')).toBe('other');
    expect(skinShare(Buffer.from([224, 172, 140, 20, 60, 200]))).toBe(50);
    const grey = Buffer.from(Array.from({ length: 72 }, (_, i) => (i * 97 + i * i * 13) % 251));
    const near = Buffer.from(grey);
    near[0] = 255;
    expect(printDistance(fingerprint(grey)!, fingerprint(near)!)).toBeLessThan(3);
    expect(fingerprint(Buffer.alloc(72, 9))).toBeNull();
  });
});
