import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  STUDIO_TEMPLATES,
  StudioDesignSchema,
  uuidv7,
  type NetworkStatus,
  type SavedStudioDesign,
  type Session,
  type StudioPrefs,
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

/** Text & Status Studio: drafts, templates, prefs, designed statuses and plan rules (docs/text-studio.md). */
let h: Harness;
let owner: Session;
let ravi: Session;
let raviNet: Session;
let superAdmin: Session;

const design = StudioDesignSchema.parse(STUDIO_TEMPLATES.find((t) => t.id === 'neon-open')!.design);
const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T & { error?: { code: string; details?: { reason?: string } } }>(h, method as never, path, {
    token: s.accessToken,
    body,
  });

beforeAll(async () => {
  h = await startHarness();
  const hq = await registerTenant(h, 'SampConnect HQ');
  superAdmin = hq.session;
  await grantPlatformRole(h, superAdmin, 'owner');
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  const r = await as<Session>(ravi, 'POST', '/v1/network/link', { device: device() });
  if (r.status !== 200) throw new Error(`link ${r.status}`);
  raviNet = r.body;
});
afterAll(() => h.close());

describe('studio drafts and templates', () => {
  it('saves, lists, updates, duplicates and deletes, live on other devices', async () => {
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'studio:changed', () => true);
    const made = await as<SavedStudioDesign>(ravi, 'POST', '/v1/studio/designs', {
      kind: 'draft',
      name: 'Opening',
      design,
    });
    expect(made.status).toBe(201);
    expect(await live).toEqual({ scope: 'designs' });
    expect(made.body.design.layers.length).toBe(design.layers.length);

    const tpl = await as<SavedStudioDesign>(
      ravi,
      'POST',
      `/v1/studio/designs/${made.body.designId}/duplicate`,
    );
    expect(tpl.status).toBe(201);
    const up = await as<SavedStudioDesign>(ravi, 'PUT', `/v1/studio/designs/${tpl.body.designId}`, {
      kind: 'template',
      name: 'My neon',
      design,
    });
    expect(up.status).toBe(200);
    expect(up.body.kind).toBe('template');

    const templates = await as<SavedStudioDesign[]>(
      ravi,
      'GET',
      '/v1/studio/designs?kind=template',
    );
    expect(templates.body.map((d) => d.name)).toEqual(['My neon']);
    // Nobody else sees them.
    expect((await as<SavedStudioDesign[]>(owner, 'GET', '/v1/studio/designs')).body).toEqual([]);
    expect((await as(owner, 'DELETE', `/v1/studio/designs/${made.body.designId}`)).status).toBe(
      404,
    );

    expect((await as(ravi, 'DELETE', `/v1/studio/designs/${made.body.designId}`)).status).toBe(204);
    expect((await as<SavedStudioDesign[]>(ravi, 'GET', '/v1/studio/designs')).body.length).toBe(1);
    sock.close();
  });

  it('refuses broken designs', async () => {
    const bad = { ...design, layers: [] };
    expect(
      (await as(ravi, 'POST', '/v1/studio/designs', { kind: 'draft', name: 'x', design: bad }))
        .status,
    ).toBe(400);
  });

  it('keeps favourite fonts and saved colours per person', async () => {
    const put = await as<StudioPrefs>(ravi, 'PUT', '/v1/studio/prefs', {
      favouriteFonts: ['pacifico'],
      recentColors: ['#FF00E6'],
      savedFills: [
        {
          name: 'Mine',
          fill: { k: 'grad', stops: ['#000000', '#FFFFFF'], angle: 90, radial: false },
        },
      ],
    });
    expect(put.status).toBe(200);
    const got = await as<StudioPrefs>(ravi, 'GET', '/v1/studio/prefs');
    expect(got.body.favouriteFonts).toEqual(['pacifico']);
    expect(got.body.savedFills[0]!.name).toBe('Mine');
  });

  it('works from the personal account too', async () => {
    const r = await as<SavedStudioDesign>(raviNet, 'POST', '/v1/studio/designs', {
      kind: 'draft',
      name: 'Weekend',
      design,
    });
    expect(r.status).toBe(201);
  });
});

describe('designed statuses', () => {
  const post = (body: Record<string, unknown>) =>
    as<NetworkStatus>(raviNet, 'POST', '/v1/network/statuses', {
      clientStatusId: uuidv7(),
      audience: 'connections',
      ...body,
    });

  it('posts a text status with a design and fills the text from it', async () => {
    const r = await post({ kind: 'text', text: '', design });
    expect(r.status).toBe(201);
    expect(r.body.design?.layers.length).toBe(design.layers.length);
    expect(r.body.text.length).toBeGreaterThan(0);
    const mine = await as<{ mine: NetworkStatus[] }>(raviNet, 'GET', '/v1/network/statuses');
    expect(mine.body.mine.some((s) => s.statusId === r.body.statusId && s.design)).toBe(true);
  });

  it('refuses fonts and animations the plan leaves out', async () => {
    const font = design.layers.find((l) => l.kind === 'text')!.style.font;
    const set = await as(
      superAdmin,
      'PUT',
      `/v1/platform/people/${raviNet.tenant.tenantId}/${raviNet.user.userId}/entitlements`,
      {
        rules: { 'creative.fonts': { allow: ['inter'] } },
      },
    );
    expect(set.status).toBe(200);
    expect(font).not.toBe('inter');
    const r = await post({ kind: 'text', text: '', design });
    expect(r.status).toBe(403);
    expect(r.body.error?.details?.reason).toBe('plan');

    await as(
      superAdmin,
      'PUT',
      `/v1/platform/people/${raviNet.tenant.tenantId}/${raviNet.user.userId}/entitlements`,
      {
        rules: { 'creative.studio': { access: 'off' } },
      },
    );
    expect((await post({ kind: 'text', text: '', design })).status).toBe(403);
    // A plain text status still works.
    expect((await post({ kind: 'text', text: 'Hello', design: null })).status).toBe(201);
  });
});
