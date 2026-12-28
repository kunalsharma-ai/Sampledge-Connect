import { createHmac, randomBytes } from 'node:crypto';
import type {
  IntegrationValues,
  SocialAccountOptions,
  SocialFormat,
  SocialMetrics,
  SocialPlatformId,
} from '@sampledge/contracts';
import {
  PublishError,
  call,
  hashtagLine,
  httpError,
  multipart,
  readRange,
  readSmall,
  type FetchLike,
  type MediaHandle,
} from './http.js';

/**
 * One adapter per platform (docs/social-publishing.md → Platforms). Each speaks only the
 * platform's official API. Adapters are stateless: the service gives them the app keys (from
 * Settings → Integrations), the account's decrypted tokens and streamed media, and stores what
 * they return. Long platform-side processing (Instagram containers, TikTok, X video) returns
 * `pending` with a resume note; the queue checks again later instead of holding a worker.
 */

export interface Tokens {
  accessToken: string;
  refreshToken?: string | null;
  /** ms since epoch. */
  expiresAt?: number | null;
  /** Platform extras (page token owner, webhook URL, bot token, DID…). */
  extra?: Record<string, string>;
}

export interface ConnectedProfile {
  remoteId: string;
  kind: string;
  name: string;
  handle: string | null;
  avatarUrl: string | null;
  profileUrl: string | null;
  tokens: Tokens;
  scopes: string[];
  server?: string | null;
}

export interface AccountRef {
  remoteId: string;
  handle: string | null;
  server: string | null;
  tokens: Tokens;
}

export interface PublishContent {
  format: SocialFormat;
  /** Caption with hashtags, as the platform should show it. */
  text: string;
  caption: string;
  hashtags: string[];
  title: string;
  link: string | null;
  options: Record<string, unknown>;
  media: MediaHandle[];
  thumbnail: MediaHandle | null;
  /** Stable id for idempotency keys. */
  deliveryId: string;
}

export type PublishOutcome =
  | { state: 'published'; remoteId: string; remoteUrl: string | null }
  | { state: 'pending'; resume: Record<string, unknown>; checkAfterMs: number };

export interface AdapterEnv {
  fetch: FetchLike;
  redirectUri: string;
  /** App keys from Settings → Integrations (null for platforms without an app). */
  app: IntegrationValues | null;
}

export interface Adapter {
  authorizeUrl?(
    env: AdapterEnv,
    p: { state: string; challenge: string; server?: string | null },
  ): string;
  exchange?(
    env: AdapterEnv,
    p: { code: string; verifier: string; server?: string | null },
  ): Promise<ConnectedProfile[]>;
  refresh?(env: AdapterEnv, acc: AccountRef): Promise<Tokens>;
  revoke?(env: AdapterEnv, acc: AccountRef): Promise<void>;
  /** Accounts connected without a sign-in page. */
  connectDirect?(
    env: AdapterEnv,
    p: { secret?: string; target?: string; server?: string },
  ): Promise<ConnectedProfile[]>;
  options?(env: AdapterEnv, acc: AccountRef): Promise<SocialAccountOptions>;
  publish?(
    env: AdapterEnv,
    acc: AccountRef,
    c: PublishContent,
    resume: Record<string, unknown> | null,
  ): Promise<PublishOutcome>;
  metrics?(env: AdapterEnv, acc: AccountRef, remoteId: string): Promise<Partial<SocialMetrics>>;
  /** Followers or subscribers as the platform reports them; null when it doesn't say. */
  followers?(env: AdapterEnv, acc: AccountRef): Promise<number | null>;
  /** Settings → Integrations → Test connection. */
  testApp?(env: AdapterEnv): Promise<{ ok: boolean; message: string }>;
}

const s = (v: unknown) => (v === undefined || v === null ? '' : String(v));
const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const need = (env: AdapterEnv, platform: string) => {
  const id = s(env.app?.clientId);
  const secret = s(env.app?.clientSecret);
  if (!id || !secret)
    throw new PublishError(
      'not_configured',
      `${platform} isn’t set up yet: the app keys are missing in Settings → Integrations`,
    );
  return { id, secret };
};
const basic = (id: string, secret: string) =>
  `Basic ${Buffer.from(`${encodeURIComponent(id)}:${encodeURIComponent(secret)}`).toString('base64')}`;
const expiry = (sec: unknown) => (n(sec) ? Date.now() + Number(sec) * 1000 : null);
const isVideo = (m: MediaHandle) => m.mimeType.startsWith('video/');

/** Builds an authorize URL. */
function authUrl(base: string, params: Record<string, string | undefined>) {
  const u = new URL(base);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) u.searchParams.set(k, v);
  return u.toString();
}

/** "Test connection" for OAuth apps: checks the keys are filled in and explains the redirect. */
function oauthAppTest(platform: string) {
  return async (env: AdapterEnv) => {
    need(env, platform);
    return {
      ok: true,
      message: `Keys saved. Register this redirect URL in your ${platform} app: ${env.redirectUri}. The first connection confirms the keys with ${platform}.`,
    };
  };
}

// ─── X ──────────────────────────────────────────────────────────────────────

const X_API = 'https://api.x.com/2';
const x: Adapter = {
  authorizeUrl: (env, p) =>
    authUrl('https://x.com/i/oauth2/authorize', {
      response_type: 'code',
      client_id: need(env, 'X').id,
      redirect_uri: env.redirectUri,
      scope: 'tweet.read tweet.write users.read media.write offline.access',
      state: p.state,
      code_challenge: p.challenge,
      code_challenge_method: 'S256',
    }),
  async exchange(env, p) {
    const k = need(env, 'X');
    const t = await call<Record<string, unknown>>(env.fetch, `${X_API}/oauth2/token`, {
      platform: 'X',
      headers: { authorization: basic(k.id, k.secret) },
      form: {
        grant_type: 'authorization_code',
        code: p.code,
        redirect_uri: env.redirectUri,
        code_verifier: p.verifier,
      },
    });
    const me = await call<{ data: Record<string, string> }>(
      env.fetch,
      `${X_API}/users/me?user.fields=profile_image_url,username,name`,
      { platform: 'X', bearer: s(t.access_token) },
    );
    return [
      {
        remoteId: me.data.id!,
        kind: 'profile',
        name: me.data.name ?? me.data.username!,
        handle: `@${me.data.username}`,
        avatarUrl: me.data.profile_image_url ?? null,
        profileUrl: `https://x.com/${me.data.username}`,
        tokens: {
          accessToken: s(t.access_token),
          refreshToken: s(t.refresh_token) || null,
          expiresAt: expiry(t.expires_in),
        },
        scopes: s(t.scope).split(' ').filter(Boolean),
      },
    ];
  },
  async refresh(env, acc) {
    const k = need(env, 'X');
    const t = await call<Record<string, unknown>>(env.fetch, `${X_API}/oauth2/token`, {
      platform: 'X',
      headers: { authorization: basic(k.id, k.secret) },
      form: { grant_type: 'refresh_token', refresh_token: s(acc.tokens.refreshToken) },
    });
    return {
      accessToken: s(t.access_token),
      refreshToken: s(t.refresh_token) || acc.tokens.refreshToken,
      expiresAt: expiry(t.expires_in),
    };
  },
  async revoke(env, acc) {
    const k = need(env, 'X');
    await call(env.fetch, `${X_API}/oauth2/revoke`, {
      platform: 'X',
      headers: { authorization: basic(k.id, k.secret) },
      form: { token: acc.tokens.refreshToken ?? acc.tokens.accessToken },
    });
  },
  async publish(env, acc, c, resume) {
    const tok = acc.tokens.accessToken;
    let ids = (resume?.mediaIds as string[] | undefined) ?? null;
    if (!ids) {
      ids = [];
      for (const m of c.media) {
        const init = await call<{ data: { id: string } }>(
          env.fetch,
          `${X_API}/media/upload/initialize`,
          {
            platform: 'X',
            bearer: tok,
            json: {
              media_type: m.mimeType,
              total_bytes: m.size,
              media_category: isVideo(m)
                ? 'tweet_video'
                : m.mimeType === 'image/gif'
                  ? 'tweet_gif'
                  : 'tweet_image',
            },
          },
        );
        const id = init.data.id;
        const CHUNK = 4 * 1024 * 1024;
        for (let i = 0, off = 0; off < m.size; i++, off += CHUNK) {
          const bytes = await readRange(m, off, Math.min(m.size, off + CHUNK) - 1);
          const form = multipart([
            { name: 'segment_index', value: String(i) },
            {
              name: 'media',
              buffer: { data: bytes, fileName: 'chunk', contentType: 'application/octet-stream' },
            },
          ]);
          await call(env.fetch, `${X_API}/media/upload/${id}/append`, {
            platform: 'X',
            bearer: tok,
            headers: form.headers,
            body: form.body,
          });
        }
        await call(env.fetch, `${X_API}/media/upload/${id}/finalize`, {
          platform: 'X',
          bearer: tok,
          method: 'POST',
        });
        ids.push(id);
      }
    }
    // Videos are processed by X before they can be attached.
    for (const id of ids) {
      const st = await call<{
        data?: {
          processing_info?: {
            state?: string;
            check_after_secs?: number;
            error?: { message?: string };
          };
        };
      }>(env.fetch, `${X_API}/media/upload?command=STATUS&media_id=${id}`, {
        platform: 'X',
        bearer: tok,
      }).catch(
        () =>
          ({ data: {} }) as {
            data?: {
              processing_info?: {
                state?: string;
                check_after_secs?: number;
                error?: { message?: string };
              };
            };
          },
      );
      const info = st.data?.processing_info;
      if (info?.state === 'failed')
        throw new PublishError(
          'media_failed',
          `X couldn’t process the video: ${info.error?.message ?? 'unknown reason'}`,
        );
      if (info && info.state !== 'succeeded')
        return {
          state: 'pending',
          resume: { mediaIds: ids },
          checkAfterMs: (info.check_after_secs ?? 5) * 1000,
        };
    }
    const reply = s(c.options.replySettings);
    const r = await call<{ data: { id: string } }>(env.fetch, `${X_API}/tweets`, {
      platform: 'X',
      bearer: tok,
      json: {
        text: c.text,
        ...(ids.length ? { media: { media_ids: ids } } : {}),
        ...(reply ? { reply_settings: reply } : {}),
      },
    });
    return {
      state: 'published',
      remoteId: r.data.id,
      remoteUrl: `https://x.com/${(acc.handle ?? 'i').replace(/^@/, '')}/status/${r.data.id}`,
    };
  },
  async followers(env, acc) {
    const r = await call<{ data?: { public_metrics?: { followers_count?: number } } }>(
      env.fetch,
      `${X_API}/users/me?user.fields=public_metrics`,
      { platform: 'X', bearer: acc.tokens.accessToken },
    );
    return n(r.data?.public_metrics?.followers_count);
  },
  async metrics(env, acc, id) {
    const r = await call<{ data?: { public_metrics?: Record<string, number> } }>(
      env.fetch,
      `${X_API}/tweets/${id}?tweet.fields=public_metrics`,
      { platform: 'X', bearer: acc.tokens.accessToken },
    );
    const m = r.data?.public_metrics ?? {};
    return {
      impressions: n(m.impression_count),
      views: n(m.impression_count),
      likes: n(m.like_count),
      comments: n(m.reply_count),
      shares: (n(m.retweet_count) ?? 0) + (n(m.quote_count) ?? 0),
    };
  },
  testApp: oauthAppTest('X'),
};

// ─── LinkedIn ───────────────────────────────────────────────────────────────

const LI = 'https://api.linkedin.com/rest';
const liHeaders = (env: AdapterEnv) => ({
  'LinkedIn-Version': s(env.app?.apiVersion) || '202610',
  'X-Restli-Protocol-Version': '2.0.0',
});
const linkedin: Adapter = {
  authorizeUrl: (env, p) =>
    authUrl('https://www.linkedin.com/oauth/v2/authorization', {
      response_type: 'code',
      client_id: need(env, 'LinkedIn').id,
      redirect_uri: env.redirectUri,
      state: p.state,
      scope: [
        'openid',
        'profile',
        'w_member_social',
        ...(env.app?.companyPages ? ['w_organization_social', 'r_organization_admin'] : []),
      ].join(' '),
    }),
  async exchange(env, p) {
    const k = need(env, 'LinkedIn');
    const t = await call<Record<string, unknown>>(
      env.fetch,
      'https://www.linkedin.com/oauth/v2/accessToken',
      {
        platform: 'LinkedIn',
        form: {
          grant_type: 'authorization_code',
          code: p.code,
          redirect_uri: env.redirectUri,
          client_id: k.id,
          client_secret: k.secret,
        },
      },
    );
    const tokens: Tokens = {
      accessToken: s(t.access_token),
      refreshToken: s(t.refresh_token) || null,
      expiresAt: expiry(t.expires_in),
    };
    const scopes = s(t.scope).split(/[ ,]/).filter(Boolean);
    const me = await call<Record<string, string>>(
      env.fetch,
      'https://api.linkedin.com/v2/userinfo',
      {
        platform: 'LinkedIn',
        bearer: tokens.accessToken,
      },
    );
    const out: ConnectedProfile[] = [
      {
        remoteId: `urn:li:person:${me.sub}`,
        kind: 'profile',
        name: me.name ?? 'LinkedIn profile',
        handle: null,
        avatarUrl: me.picture ?? null,
        profileUrl: 'https://www.linkedin.com/in/me',
        tokens,
        scopes,
      },
    ];
    if (scopes.includes('w_organization_social')) {
      const acl = await call<{
        elements?: { organization?: string; organizationTarget?: string }[];
      }>(env.fetch, `${LI}/organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED`, {
        platform: 'LinkedIn',
        bearer: tokens.accessToken,
        headers: liHeaders(env),
      }).catch(() => ({ elements: [] }));
      for (const e of acl.elements ?? []) {
        const urn = e.organization ?? e.organizationTarget;
        if (!urn) continue;
        const id = urn.split(':').pop()!;
        const org = await call<{ localizedName?: string; vanityName?: string }>(
          env.fetch,
          `${LI}/organizations/${id}`,
          { platform: 'LinkedIn', bearer: tokens.accessToken, headers: liHeaders(env) },
        ).catch(() => ({}) as { localizedName?: string; vanityName?: string });
        out.push({
          remoteId: urn,
          kind: 'page',
          name: org.localizedName ?? `Company page ${id}`,
          handle: org.vanityName ?? null,
          avatarUrl: null,
          profileUrl: org.vanityName ? `https://www.linkedin.com/company/${org.vanityName}` : null,
          tokens,
          scopes,
        });
      }
    }
    return out;
  },
  async refresh(env, acc) {
    if (!acc.tokens.refreshToken)
      throw new PublishError(
        'expired',
        'The LinkedIn connection expired. Reconnect the account.',
        false,
        true,
      );
    const k = need(env, 'LinkedIn');
    const t = await call<Record<string, unknown>>(
      env.fetch,
      'https://www.linkedin.com/oauth/v2/accessToken',
      {
        platform: 'LinkedIn',
        form: {
          grant_type: 'refresh_token',
          refresh_token: acc.tokens.refreshToken,
          client_id: k.id,
          client_secret: k.secret,
        },
      },
    );
    return {
      accessToken: s(t.access_token),
      refreshToken: s(t.refresh_token) || acc.tokens.refreshToken,
      expiresAt: expiry(t.expires_in),
    };
  },
  async followers(env, acc) {
    // Only Company Pages: LinkedIn has no follower count for a person's profile.
    if (!acc.remoteId.startsWith('urn:li:organization:')) return null;
    const r = await call<{ firstDegreeSize?: number }>(
      env.fetch,
      `${LI}/networkSizes/${encodeURIComponent(acc.remoteId)}?edgeType=COMPANY_FOLLOWED_BY_MEMBER`,
      { platform: 'LinkedIn', bearer: acc.tokens.accessToken, headers: liHeaders(env) },
    );
    return n(r.firstDegreeSize);
  },
  async publish(env, acc, c) {
    const tok = acc.tokens.accessToken;
    const H = liHeaders(env);
    const owner = acc.remoteId;
    const urns: string[] = [];
    for (const m of c.media) {
      if (isVideo(m)) {
        const init = await call<{
          value: {
            video: string;
            uploadToken?: string;
            uploadInstructions: { uploadUrl: string; firstByte: number; lastByte: number }[];
          };
        }>(env.fetch, `${LI}/videos?action=initializeUpload`, {
          platform: 'LinkedIn',
          bearer: tok,
          headers: H,
          json: {
            initializeUploadRequest: {
              owner,
              fileSizeBytes: m.size,
              uploadCaptions: false,
              uploadThumbnail: false,
            },
          },
        });
        const etags: string[] = [];
        for (const part of init.value.uploadInstructions) {
          const res = await env.fetch(part.uploadUrl, {
            method: 'PUT',
            headers: { 'content-type': 'application/octet-stream' },
            body: await readRange(m, part.firstByte, part.lastByte),
          });
          if (!res.ok) throw httpError('LinkedIn', res.status, await res.text());
          etags.push(res.headers.get('etag') ?? '');
        }
        await call(env.fetch, `${LI}/videos?action=finalizeUpload`, {
          platform: 'LinkedIn',
          bearer: tok,
          headers: H,
          json: {
            finalizeUploadRequest: {
              video: init.value.video,
              uploadToken: init.value.uploadToken ?? '',
              uploadedPartIds: etags,
            },
          },
        });
        urns.push(init.value.video);
      } else {
        const init = await call<{ value: { uploadUrl: string; image: string } }>(
          env.fetch,
          `${LI}/images?action=initializeUpload`,
          {
            platform: 'LinkedIn',
            bearer: tok,
            headers: H,
            json: { initializeUploadRequest: { owner } },
          },
        );
        await call(env.fetch, init.value.uploadUrl, {
          platform: 'LinkedIn',
          method: 'PUT',
          bearer: tok,
          headers: { 'content-type': m.mimeType, 'content-length': String(m.size) },
          body: m.open(),
        });
        urns.push(init.value.image);
      }
    }
    const content =
      urns.length > 1
        ? { multiImage: { images: urns.map((id) => ({ id })) } }
        : urns.length === 1
          ? { media: { id: urns[0], ...(c.title ? { title: c.title } : {}) } }
          : c.link
            ? { article: { source: c.link, title: c.title || c.link } }
            : undefined;
    const res = await env.fetch(`${LI}/posts`, {
      method: 'POST',
      headers: { ...H, authorization: `Bearer ${tok}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        author: owner,
        commentary: c.text,
        visibility: s(c.options.visibility) || 'PUBLIC',
        distribution: {
          feedDistribution: 'MAIN_FEED',
          targetEntities: [],
          thirdPartyDistributionChannels: [],
        },
        ...(content ? { content } : {}),
        lifecycleState: 'PUBLISHED',
        isReshareDisabledByAuthor: false,
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok)
      throw httpError('LinkedIn', res.status, await res.json().catch(() => null), res.headers);
    const id = res.headers.get('x-restli-id') ?? res.headers.get('x-linkedin-id') ?? '';
    return {
      state: 'published',
      remoteId: id,
      remoteUrl: id ? `https://www.linkedin.com/feed/update/${id}` : null,
    };
  },
  testApp: oauthAppTest('LinkedIn'),
};

// ─── Meta: Facebook Pages, Instagram, Threads ──────────────────────────────

const fbVersion = (env: AdapterEnv) => s(env.app?.graphVersion) || 'v23.0';
const facebook: Adapter = {
  authorizeUrl: (env, p) =>
    authUrl(`https://www.facebook.com/${fbVersion(env)}/dialog/oauth`, {
      client_id: need(env, 'Facebook').id,
      redirect_uri: env.redirectUri,
      state: p.state,
      response_type: 'code',
      scope: 'pages_show_list,pages_read_engagement,pages_manage_posts,read_insights',
    }),
  async exchange(env, p) {
    const k = need(env, 'Facebook');
    const G = `https://graph.facebook.com/${fbVersion(env)}`;
    const short = await call<Record<string, string>>(
      env.fetch,
      `${G}/oauth/access_token?${new URLSearchParams({ client_id: k.id, client_secret: k.secret, redirect_uri: env.redirectUri, code: p.code })}`,
      { platform: 'Facebook' },
    );
    const long = await call<Record<string, string>>(
      env.fetch,
      `${G}/oauth/access_token?${new URLSearchParams({ grant_type: 'fb_exchange_token', client_id: k.id, client_secret: k.secret, fb_exchange_token: short.access_token! })}`,
      { platform: 'Facebook' },
    );
    const pages = await call<{
      data: {
        id: string;
        name: string;
        access_token: string;
        link?: string;
        picture?: { data?: { url?: string } };
        tasks?: string[];
      }[];
    }>(
      env.fetch,
      `${G}/me/accounts?fields=id,name,access_token,link,picture{url},tasks&limit=100`,
      { platform: 'Facebook', bearer: long.access_token },
    );
    if (!pages.data.length)
      throw new PublishError(
        'no_pages',
        'No Facebook Pages were shared. Facebook only lets apps post to Pages you manage, not to personal profiles.',
      );
    return pages.data.map((pg) => ({
      remoteId: pg.id,
      kind: 'page',
      name: pg.name,
      handle: null,
      avatarUrl: pg.picture?.data?.url ?? null,
      profileUrl: pg.link ?? `https://www.facebook.com/${pg.id}`,
      // Page tokens made from a long-lived user token don't expire.
      tokens: { accessToken: pg.access_token, expiresAt: null },
      scopes: ['pages_manage_posts'],
    }));
  },
  async publish(env, acc, c) {
    const G = `https://graph.facebook.com/${fbVersion(env)}`;
    const tok = acc.tokens.accessToken;
    const page = acc.remoteId;
    const video = c.media.find(isVideo);
    if (video && c.format === 'short_video') {
      const start = await call<{ video_id: string; upload_url?: string }>(
        env.fetch,
        `${G}/${page}/video_reels`,
        {
          platform: 'Facebook',
          form: { upload_phase: 'start', access_token: tok },
        },
      );
      const up = await env.fetch(
        start.upload_url ??
          `https://rupload.facebook.com/video-upload/${fbVersion(env)}/${start.video_id}`,
        {
          method: 'POST',
          headers: {
            authorization: `OAuth ${tok}`,
            offset: '0',
            file_size: String(video.size),
            'content-length': String(video.size),
          },
          body: video.open() as unknown as NonNullable<RequestInit['body']>,
          duplex: 'half',
          signal: AbortSignal.timeout(30 * 60_000),
        } as RequestInit,
      );
      if (!up.ok) throw httpError('Facebook', up.status, await up.json().catch(() => null));
      await call(env.fetch, `${G}/${page}/video_reels`, {
        platform: 'Facebook',
        form: {
          upload_phase: 'finish',
          video_id: start.video_id,
          video_state: 'PUBLISHED',
          description: c.text,
          access_token: tok,
        },
      });
      return {
        state: 'published',
        remoteId: start.video_id,
        remoteUrl: `https://www.facebook.com/reel/${start.video_id}`,
      };
    }
    if (video) {
      const form = multipart([
        { name: 'access_token', value: tok },
        { name: 'description', value: c.text },
        ...(c.title || c.options.title
          ? [{ name: 'title', value: c.title || s(c.options.title) }]
          : []),
        { name: 'source', file: { media: video } },
      ]);
      const r = await call<{ id: string }>(
        env.fetch,
        `https://graph-video.facebook.com/${fbVersion(env)}/${page}/videos`,
        {
          platform: 'Facebook',
          headers: form.headers,
          body: form.body,
          timeoutMs: 30 * 60_000,
        },
      );
      return {
        state: 'published',
        remoteId: r.id,
        remoteUrl: `https://www.facebook.com/${page}/videos/${r.id}`,
      };
    }
    const photos = c.media.filter((m) => !isVideo(m));
    if (photos.length === 1) {
      const form = multipart([
        { name: 'access_token', value: tok },
        { name: 'message', value: c.text },
        { name: 'source', file: { media: photos[0]! } },
      ]);
      const r = await call<{ id: string; post_id?: string }>(env.fetch, `${G}/${page}/photos`, {
        platform: 'Facebook',
        headers: form.headers,
        body: form.body,
      });
      const id = r.post_id ?? r.id;
      return { state: 'published', remoteId: id, remoteUrl: `https://www.facebook.com/${id}` };
    }
    const attached: { media_fbid: string }[] = [];
    for (const m of photos) {
      const form = multipart([
        { name: 'access_token', value: tok },
        { name: 'published', value: 'false' },
        { name: 'source', file: { media: m } },
      ]);
      const r = await call<{ id: string }>(env.fetch, `${G}/${page}/photos`, {
        platform: 'Facebook',
        headers: form.headers,
        body: form.body,
      });
      attached.push({ media_fbid: r.id });
    }
    const r = await call<{ id: string }>(env.fetch, `${G}/${page}/feed`, {
      platform: 'Facebook',
      json: {
        message: c.text,
        access_token: tok,
        ...(c.link && !attached.length ? { link: c.link } : {}),
        ...(attached.length ? { attached_media: attached } : {}),
      },
    });
    return { state: 'published', remoteId: r.id, remoteUrl: `https://www.facebook.com/${r.id}` };
  },
  async followers(env, acc) {
    const r = await call<{ followers_count?: number }>(
      env.fetch,
      `https://graph.facebook.com/${fbVersion(env)}/${acc.remoteId}?fields=followers_count`,
      { platform: 'Facebook', bearer: acc.tokens.accessToken },
    );
    return n(r.followers_count);
  },
  async metrics(env, acc, id) {
    const r = await call<{
      reactions?: { summary?: { total_count?: number } };
      comments?: { summary?: { total_count?: number } };
      shares?: { count?: number };
    }>(
      env.fetch,
      `https://graph.facebook.com/${fbVersion(env)}/${id}?fields=reactions.summary(true).limit(0),comments.summary(true).limit(0),shares`,
      { platform: 'Facebook', bearer: acc.tokens.accessToken },
    );
    return {
      likes: n(r.reactions?.summary?.total_count),
      comments: n(r.comments?.summary?.total_count),
      shares: n(r.shares?.count) ?? 0,
    };
  },
  testApp: oauthAppTest('Facebook'),
};

const IG = 'https://graph.instagram.com';
const igV = (env: AdapterEnv) => `${IG}/${fbVersion(env)}`;
const instagram: Adapter = {
  authorizeUrl: (env, p) =>
    authUrl('https://www.instagram.com/oauth/authorize', {
      client_id: need(env, 'Instagram').id,
      redirect_uri: env.redirectUri,
      response_type: 'code',
      state: p.state,
      scope:
        'instagram_business_basic,instagram_business_content_publish,instagram_business_manage_comments',
    }),
  async exchange(env, p) {
    const k = need(env, 'Instagram');
    const short = await call<Record<string, unknown>>(
      env.fetch,
      'https://api.instagram.com/oauth/access_token',
      {
        platform: 'Instagram',
        form: {
          client_id: k.id,
          client_secret: k.secret,
          grant_type: 'authorization_code',
          redirect_uri: env.redirectUri,
          code: p.code,
        },
      },
    );
    const long = await call<Record<string, unknown>>(
      env.fetch,
      `${IG}/access_token?${new URLSearchParams({ grant_type: 'ig_exchange_token', client_secret: k.secret, access_token: s(short.access_token) })}`,
      { platform: 'Instagram' },
    );
    const me = await call<Record<string, string>>(
      env.fetch,
      `${igV(env)}/me?fields=user_id,username,name,profile_picture_url,account_type`,
      { platform: 'Instagram', bearer: s(long.access_token) },
    );
    return [
      {
        remoteId: me.user_id ?? s(short.user_id),
        kind: (me.account_type ?? 'business').toLowerCase(),
        name: me.name || me.username!,
        handle: `@${me.username}`,
        avatarUrl: me.profile_picture_url ?? null,
        profileUrl: `https://www.instagram.com/${me.username}`,
        tokens: { accessToken: s(long.access_token), expiresAt: expiry(long.expires_in) },
        scopes: s(short.permissions).split(',').filter(Boolean),
      },
    ];
  },
  async refresh(env, acc) {
    const t = await call<Record<string, unknown>>(
      env.fetch,
      `${IG}/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(acc.tokens.accessToken)}`,
      { platform: 'Instagram' },
    );
    return { accessToken: s(t.access_token), expiresAt: expiry(t.expires_in) };
  },
  async publish(env, acc, c, resume) {
    const tok = acc.tokens.accessToken;
    const V = igV(env);
    let creation = s(resume?.creationId);
    if (!creation) {
      const item = async (m: MediaHandle, extra: Record<string, string>) => {
        const url = await m.publicUrl();
        const r = await call<{ id: string }>(env.fetch, `${V}/${acc.remoteId}/media`, {
          platform: 'Instagram',
          bearer: tok,
          form: isVideo(m) ? { video_url: url, ...extra } : { image_url: url, ...extra },
        });
        return r.id;
      };
      const m0 = c.media[0];
      if (!m0) throw new PublishError('no_media', 'Instagram posts need a photo or video');
      if (c.format === 'story') creation = await item(m0, { media_type: 'STORIES' });
      else if (c.media.length > 1) {
        const children: string[] = [];
        for (const m of c.media)
          children.push(
            await item(m, {
              is_carousel_item: 'true',
              ...(isVideo(m) ? { media_type: 'VIDEO' } : {}),
            }),
          );
        const r = await call<{ id: string }>(env.fetch, `${V}/${acc.remoteId}/media`, {
          platform: 'Instagram',
          bearer: tok,
          form: { media_type: 'CAROUSEL', children: children.join(','), caption: c.text },
        });
        creation = r.id;
      } else if (isVideo(m0))
        creation = await item(m0, {
          media_type: 'REELS',
          caption: c.text,
          share_to_feed: c.options.shareToFeed === false ? 'false' : 'true',
        });
      else creation = await item(m0, { caption: c.text });
    }
    const st = await call<{ status_code?: string; status?: string }>(
      env.fetch,
      `${V}/${creation}?fields=status_code,status`,
      {
        platform: 'Instagram',
        bearer: tok,
      },
    );
    if (st.status_code === 'ERROR' || st.status_code === 'EXPIRED')
      throw new PublishError(
        'media_failed',
        `Instagram couldn’t process the media (${st.status ?? st.status_code})`,
      );
    if (st.status_code && st.status_code !== 'FINISHED' && st.status_code !== 'PUBLISHED')
      return { state: 'pending', resume: { creationId: creation }, checkAfterMs: 15_000 };
    const pub = await call<{ id: string }>(env.fetch, `${V}/${acc.remoteId}/media_publish`, {
      platform: 'Instagram',
      bearer: tok,
      form: { creation_id: creation },
    });
    const link = await call<{ permalink?: string }>(env.fetch, `${V}/${pub.id}?fields=permalink`, {
      platform: 'Instagram',
      bearer: tok,
    }).catch(() => ({}) as { permalink?: string });
    const first = s(c.options.firstComment).trim();
    if (first)
      await call(env.fetch, `${V}/${pub.id}/comments`, {
        platform: 'Instagram',
        bearer: tok,
        form: { message: first },
      }).catch(() => null);
    return { state: 'published', remoteId: pub.id, remoteUrl: link.permalink ?? null };
  },
  async followers(env, acc) {
    const r = await call<{ followers_count?: number }>(
      env.fetch,
      `${igV(env)}/me?fields=followers_count`,
      { platform: 'Instagram', bearer: acc.tokens.accessToken },
    );
    return n(r.followers_count);
  },
  async metrics(env, acc, id) {
    const r = await call<{ like_count?: number; comments_count?: number }>(
      env.fetch,
      `${igV(env)}/${id}?fields=like_count,comments_count`,
      {
        platform: 'Instagram',
        bearer: acc.tokens.accessToken,
      },
    );
    const out: Partial<SocialMetrics> = { likes: n(r.like_count), comments: n(r.comments_count) };
    const ins = await call<{ data?: { name: string; values?: { value: number }[] }[] }>(
      env.fetch,
      `${igV(env)}/${id}/insights?metric=views,shares,saved`,
      { platform: 'Instagram', bearer: acc.tokens.accessToken },
    ).catch(() => ({ data: [] }));
    for (const d of ins.data ?? []) {
      const v = n(d.values?.[0]?.value);
      if (d.name === 'views') out.views = v;
      if (d.name === 'shares') out.shares = v;
      if (d.name === 'saved') out.saves = v;
    }
    // Asked for by itself: where Instagram has no reach for a post, the other numbers still come.
    const seen = await call<{ data?: { name: string; values?: { value: number }[] }[] }>(
      env.fetch,
      `${igV(env)}/${id}/insights?metric=reach`,
      { platform: 'Instagram', bearer: acc.tokens.accessToken },
    ).catch(() => ({ data: [] }));
    out.reach = n(seen.data?.[0]?.values?.[0]?.value);
    return out;
  },
  testApp: oauthAppTest('Instagram'),
};

const TH = 'https://graph.threads.net';
const threads: Adapter = {
  authorizeUrl: (env, p) =>
    authUrl('https://threads.net/oauth/authorize', {
      client_id: need(env, 'Threads').id,
      redirect_uri: env.redirectUri,
      response_type: 'code',
      state: p.state,
      scope: 'threads_basic,threads_content_publish,threads_manage_insights',
    }),
  async exchange(env, p) {
    const k = need(env, 'Threads');
    const short = await call<Record<string, unknown>>(env.fetch, `${TH}/oauth/access_token`, {
      platform: 'Threads',
      form: {
        client_id: k.id,
        client_secret: k.secret,
        grant_type: 'authorization_code',
        redirect_uri: env.redirectUri,
        code: p.code,
      },
    });
    const long = await call<Record<string, unknown>>(
      env.fetch,
      `${TH}/access_token?${new URLSearchParams({ grant_type: 'th_exchange_token', client_secret: k.secret, access_token: s(short.access_token) })}`,
      { platform: 'Threads' },
    );
    const me = await call<Record<string, string>>(
      env.fetch,
      `${TH}/v1.0/me?fields=id,username,name,threads_profile_picture_url`,
      {
        platform: 'Threads',
        bearer: s(long.access_token),
      },
    );
    return [
      {
        remoteId: me.id!,
        kind: 'profile',
        name: me.name || me.username!,
        handle: `@${me.username}`,
        avatarUrl: me.threads_profile_picture_url ?? null,
        profileUrl: `https://www.threads.net/@${me.username}`,
        tokens: { accessToken: s(long.access_token), expiresAt: expiry(long.expires_in) },
        scopes: ['threads_content_publish'],
      },
    ];
  },
  async refresh(env, acc) {
    const t = await call<Record<string, unknown>>(
      env.fetch,
      `${TH}/refresh_access_token?grant_type=th_refresh_token&access_token=${encodeURIComponent(acc.tokens.accessToken)}`,
      { platform: 'Threads' },
    );
    return { accessToken: s(t.access_token), expiresAt: expiry(t.expires_in) };
  },
  async publish(env, acc, c, resume) {
    const tok = acc.tokens.accessToken;
    const V = `${TH}/v1.0`;
    let creation = s(resume?.creationId);
    const reply = s(c.options.replyControl);
    if (!creation) {
      const item = async (m: MediaHandle, extra: Record<string, string>) => {
        const url = await m.publicUrl();
        return (
          await call<{ id: string }>(env.fetch, `${V}/${acc.remoteId}/threads`, {
            platform: 'Threads',
            bearer: tok,
            form: isVideo(m)
              ? { media_type: 'VIDEO', video_url: url, ...extra }
              : { media_type: 'IMAGE', image_url: url, ...extra },
          })
        ).id;
      };
      const base = { ...(reply ? { reply_control: reply } : {}) };
      if (c.media.length > 1) {
        const children: string[] = [];
        for (const m of c.media) children.push(await item(m, { is_carousel_item: 'true' }));
        creation = (
          await call<{ id: string }>(env.fetch, `${V}/${acc.remoteId}/threads`, {
            platform: 'Threads',
            bearer: tok,
            form: { media_type: 'CAROUSEL', children: children.join(','), text: c.text, ...base },
          })
        ).id;
      } else if (c.media.length === 1)
        creation = await item(c.media[0]!, { text: c.text, ...base });
      else
        creation = (
          await call<{ id: string }>(env.fetch, `${V}/${acc.remoteId}/threads`, {
            platform: 'Threads',
            bearer: tok,
            form: {
              media_type: 'TEXT',
              text: c.text,
              ...(c.link ? { link_attachment: c.link } : {}),
              ...base,
            },
          })
        ).id;
    }
    const st = await call<{ status?: string; error_message?: string }>(
      env.fetch,
      `${V}/${creation}?fields=status,error_message`,
      {
        platform: 'Threads',
        bearer: tok,
      },
    );
    if (st.status === 'ERROR' || st.status === 'EXPIRED')
      throw new PublishError(
        'media_failed',
        `Threads couldn’t process it (${st.error_message ?? st.status})`,
      );
    if (st.status && st.status !== 'FINISHED' && st.status !== 'PUBLISHED')
      return { state: 'pending', resume: { creationId: creation }, checkAfterMs: 15_000 };
    const pub = await call<{ id: string }>(env.fetch, `${V}/${acc.remoteId}/threads_publish`, {
      platform: 'Threads',
      bearer: tok,
      form: { creation_id: creation },
    });
    const link = await call<{ permalink?: string }>(env.fetch, `${V}/${pub.id}?fields=permalink`, {
      platform: 'Threads',
      bearer: tok,
    }).catch(() => ({}) as { permalink?: string });
    return { state: 'published', remoteId: pub.id, remoteUrl: link.permalink ?? null };
  },
  async followers(env, acc) {
    const r = await call<{ data?: { name: string; total_value?: { value?: number } }[] }>(
      env.fetch,
      `${TH}/v1.0/me/threads_insights?metric=followers_count`,
      { platform: 'Threads', bearer: acc.tokens.accessToken },
    );
    return n(r.data?.find((d) => d.name === 'followers_count')?.total_value?.value);
  },
  async metrics(_env, acc, id) {
    const r = await call<{ data?: { name: string; values?: { value: number }[] }[] }>(
      _env.fetch,
      `${TH}/v1.0/${id}/insights?metric=views,likes,replies,reposts,quotes`,
      { platform: 'Threads', bearer: acc.tokens.accessToken },
    );
    const v = (k: string) => n(r.data?.find((d) => d.name === k)?.values?.[0]?.value);
    return {
      views: v('views'),
      likes: v('likes'),
      comments: v('replies'),
      shares: (v('reposts') ?? 0) + (v('quotes') ?? 0),
    };
  },
  testApp: oauthAppTest('Threads'),
};

// ─── YouTube ────────────────────────────────────────────────────────────────

const google = {
  async token(env: AdapterEnv, form: Record<string, string>) {
    const k = need(env, 'YouTube');
    return call<Record<string, unknown>>(env.fetch, 'https://oauth2.googleapis.com/token', {
      platform: 'YouTube',
      form: { client_id: k.id, client_secret: k.secret, ...form },
    });
  },
};
const youtube: Adapter = {
  authorizeUrl: (env, p) =>
    authUrl('https://accounts.google.com/o/oauth2/v2/auth', {
      client_id: need(env, 'YouTube').id,
      redirect_uri: env.redirectUri,
      response_type: 'code',
      scope:
        'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly',
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
      state: p.state,
      code_challenge: p.challenge,
      code_challenge_method: 'S256',
    }),
  async exchange(env, p) {
    const t = await google.token(env, {
      grant_type: 'authorization_code',
      code: p.code,
      redirect_uri: env.redirectUri,
      code_verifier: p.verifier,
    });
    const ch = await call<{
      items?: {
        id: string;
        snippet: { title: string; customUrl?: string; thumbnails?: { default?: { url?: string } } };
      }[];
    }>(env.fetch, 'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
      platform: 'YouTube',
      bearer: s(t.access_token),
    });
    if (!ch.items?.length)
      throw new PublishError(
        'no_channel',
        'This Google account has no YouTube channel. Create one on YouTube first.',
      );
    return ch.items.map((c) => ({
      remoteId: c.id,
      kind: 'channel',
      name: c.snippet.title,
      handle: c.snippet.customUrl ?? null,
      avatarUrl: c.snippet.thumbnails?.default?.url ?? null,
      profileUrl: `https://www.youtube.com/channel/${c.id}`,
      tokens: {
        accessToken: s(t.access_token),
        refreshToken: s(t.refresh_token) || null,
        expiresAt: expiry(t.expires_in),
      },
      scopes: s(t.scope).split(' ').filter(Boolean),
    }));
  },
  async refresh(env, acc) {
    const t = await google.token(env, {
      grant_type: 'refresh_token',
      refresh_token: s(acc.tokens.refreshToken),
    });
    return {
      accessToken: s(t.access_token),
      refreshToken: acc.tokens.refreshToken,
      expiresAt: expiry(t.expires_in),
    };
  },
  async revoke(env, acc) {
    await call(
      env.fetch,
      `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(acc.tokens.refreshToken ?? acc.tokens.accessToken)}`,
      {
        platform: 'YouTube',
        method: 'POST',
      },
    );
  },
  async publish(env, acc, c) {
    const v = c.media.find(isVideo);
    if (!v) throw new PublishError('no_media', 'YouTube needs a video');
    const tags = Array.isArray(c.options.tags) ? (c.options.tags as string[]) : c.hashtags;
    const meta = {
      snippet: {
        title: (c.title || s(c.options.title) || c.caption.split('\n')[0] || 'Video').slice(0, 100),
        description: c.text,
        tags: tags.slice(0, 30),
        categoryId: '22',
      },
      status: {
        privacyStatus: s(c.options.privacy) || 'public',
        selfDeclaredMadeForKids: c.options.madeForKids === true,
      },
    };
    const init = await env.fetch(
      'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${acc.tokens.accessToken}`,
          'content-type': 'application/json; charset=UTF-8',
          'x-upload-content-length': String(v.size),
          'x-upload-content-type': v.mimeType,
        },
        body: JSON.stringify(meta),
        signal: AbortSignal.timeout(60_000),
      },
    );
    if (!init.ok)
      throw httpError('YouTube', init.status, await init.json().catch(() => null), init.headers);
    const location = init.headers.get('location');
    if (!location)
      throw new PublishError('platform_error', 'YouTube didn’t start the upload', true);
    const r = await call<{ id: string }>(env.fetch, location, {
      platform: 'YouTube',
      method: 'PUT',
      headers: { 'content-type': v.mimeType, 'content-length': String(v.size) },
      body: v.open(),
      timeoutMs: 6 * 3600_000,
    });
    if (c.thumbnail)
      await call(
        env.fetch,
        `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${r.id}`,
        {
          platform: 'YouTube',
          bearer: acc.tokens.accessToken,
          headers: {
            'content-type': c.thumbnail.mimeType,
            'content-length': String(c.thumbnail.size),
          },
          body: c.thumbnail.open(),
        },
      ).catch(() => null);
    const short = c.format === 'short_video';
    return {
      state: 'published',
      remoteId: r.id,
      remoteUrl: short
        ? `https://www.youtube.com/shorts/${r.id}`
        : `https://www.youtube.com/watch?v=${r.id}`,
    };
  },
  async followers(env, acc) {
    const r = await call<{
      items?: { statistics?: { subscriberCount?: string; hiddenSubscriberCount?: boolean } }[];
    }>(
      env.fetch,
      `https://www.googleapis.com/youtube/v3/channels?part=statistics&id=${encodeURIComponent(acc.remoteId)}`,
      { platform: 'YouTube', bearer: acc.tokens.accessToken },
    );
    const st = r.items?.[0]?.statistics;
    return st?.subscriberCount && !st.hiddenSubscriberCount ? Number(st.subscriberCount) : null;
  },
  async metrics(env, acc, id) {
    const r = await call<{ items?: { statistics?: Record<string, string> }[] }>(
      env.fetch,
      `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${id}`,
      { platform: 'YouTube', bearer: acc.tokens.accessToken },
    );
    const st = r.items?.[0]?.statistics ?? {};
    const num = (k: string) => (st[k] ? Number(st[k]) : null);
    return { views: num('viewCount'), likes: num('likeCount'), comments: num('commentCount') };
  },
  testApp: oauthAppTest('YouTube (Google Cloud)'),
};

// ─── TikTok ─────────────────────────────────────────────────────────────────

const TT = 'https://open.tiktokapis.com/v2';
const tiktokCall = async <T>(env: AdapterEnv, url: string, o: Parameters<typeof call>[2]) => {
  const r = await call<{ data?: T; error?: { code?: string; message?: string } }>(
    env.fetch,
    url,
    o,
  );
  if (r.error && r.error.code && r.error.code !== 'ok') {
    const code = r.error.code;
    const reconnect = code === 'access_token_invalid' || code === 'scope_not_authorized';
    const msg =
      code === 'unaudited_client_can_only_post_to_private_accounts'
        ? 'TikTok only lets this app post to private accounts until TikTok audits the app'
        : code === 'spam_risk_too_many_posts'
          ? 'TikTok’s daily posting limit for this account was reached'
          : `TikTok: ${r.error.message || code}`;
    throw new PublishError(code, msg, code === 'rate_limit_exceeded', reconnect);
  }
  return r.data as T;
};
const tiktok: Adapter = {
  authorizeUrl: (env, p) =>
    authUrl('https://www.tiktok.com/v2/auth/authorize/', {
      client_key: need(env, 'TikTok').id,
      scope: 'user.info.basic,video.publish,video.list',
      response_type: 'code',
      redirect_uri: env.redirectUri,
      state: p.state,
    }),
  async exchange(env, p) {
    const k = need(env, 'TikTok');
    const t = await call<Record<string, unknown>>(env.fetch, `${TT}/oauth/token/`, {
      platform: 'TikTok',
      form: {
        client_key: k.id,
        client_secret: k.secret,
        code: p.code,
        grant_type: 'authorization_code',
        redirect_uri: env.redirectUri,
      },
    });
    if (t.error)
      throw new PublishError('rejected', `TikTok: ${s(t.error_description) || s(t.error)}`);
    const u = await tiktokCall<{ user: Record<string, string> }>(
      env,
      `${TT}/user/info/?fields=open_id,avatar_url,display_name,username`,
      {
        platform: 'TikTok',
        bearer: s(t.access_token),
      },
    );
    return [
      {
        remoteId: u.user.open_id ?? s(t.open_id),
        kind: 'profile',
        name: u.user.display_name ?? 'TikTok account',
        handle: u.user.username ? `@${u.user.username}` : null,
        avatarUrl: u.user.avatar_url ?? null,
        profileUrl: u.user.username ? `https://www.tiktok.com/@${u.user.username}` : null,
        tokens: {
          accessToken: s(t.access_token),
          refreshToken: s(t.refresh_token) || null,
          expiresAt: expiry(t.expires_in),
        },
        scopes: s(t.scope).split(',').filter(Boolean),
      },
    ];
  },
  async refresh(env, acc) {
    const k = need(env, 'TikTok');
    const t = await call<Record<string, unknown>>(env.fetch, `${TT}/oauth/token/`, {
      platform: 'TikTok',
      form: {
        client_key: k.id,
        client_secret: k.secret,
        grant_type: 'refresh_token',
        refresh_token: s(acc.tokens.refreshToken),
      },
    });
    if (t.error)
      throw new PublishError(
        'expired',
        'The TikTok connection expired. Reconnect the account.',
        false,
        true,
      );
    return {
      accessToken: s(t.access_token),
      refreshToken: s(t.refresh_token) || acc.tokens.refreshToken,
      expiresAt: expiry(t.expires_in),
    };
  },
  async revoke(env, acc) {
    const k = need(env, 'TikTok');
    await call(env.fetch, `${TT}/oauth/revoke/`, {
      platform: 'TikTok',
      form: { client_key: k.id, client_secret: k.secret, token: acc.tokens.accessToken },
    });
  },
  async options(env, acc) {
    const d = await tiktokCall<Record<string, unknown>>(
      env,
      `${TT}/post/publish/creator_info/query/`,
      {
        platform: 'TikTok',
        bearer: acc.tokens.accessToken,
        json: {},
      },
    );
    const labels: Record<string, string> = {
      PUBLIC_TO_EVERYONE: 'Everyone',
      MUTUAL_FOLLOW_FRIENDS: 'Friends',
      FOLLOWER_OF_CREATOR: 'Followers',
      SELF_ONLY: 'Only me',
    };
    return {
      fields: {
        privacy: ((d.privacy_level_options as string[]) ?? []).map((v) => ({
          value: v,
          label: labels[v] ?? v,
        })),
      },
      info: {
        creatorNickname: s(d.creator_nickname),
        creatorUsername: s(d.creator_username),
        maxVideoSec: n(d.max_video_post_duration_sec),
        commentDisabled: d.comment_disabled === true,
        duetDisabled: d.duet_disabled === true,
        stitchDisabled: d.stitch_disabled === true,
      },
    };
  },
  async publish(env, acc, c, resume) {
    const tok = acc.tokens.accessToken;
    let publishId = s(resume?.publishId);
    if (!publishId) {
      const privacy = s(c.options.privacy);
      if (!privacy) throw new PublishError('missing_option', 'Choose who can view the TikTok post');
      const post_info = {
        title: c.text.slice(0, 2200),
        privacy_level: privacy,
        disable_comment: c.options.allowComments === false,
        disable_duet: c.options.allowDuet === false,
        disable_stitch: c.options.allowStitch === false,
        brand_content_toggle: c.options.brandContent === true,
        brand_organic_toggle: c.options.yourBrand === true,
      };
      const video = c.media.find(isVideo);
      if (video) {
        const MIN = 5 * 1024 * 1024;
        const CH = 10 * 1024 * 1024;
        const chunk = video.size <= MIN ? video.size : CH;
        const count = video.size <= MIN ? 1 : Math.floor(video.size / CH);
        const d = await tiktokCall<{ publish_id: string; upload_url: string }>(
          env,
          `${TT}/post/publish/video/init/`,
          {
            platform: 'TikTok',
            bearer: tok,
            json: {
              post_info,
              source_info: {
                source: 'FILE_UPLOAD',
                video_size: video.size,
                chunk_size: chunk,
                total_chunk_count: count,
              },
            },
          },
        );
        for (let i = 0; i < count; i++) {
          const start = i * chunk;
          const end = i === count - 1 ? video.size - 1 : start + chunk - 1;
          const res = await env.fetch(d.upload_url, {
            method: 'PUT',
            headers: {
              'content-type': video.mimeType,
              'content-range': `bytes ${start}-${end}/${video.size}`,
              'content-length': String(end - start + 1),
            },
            body: await readRange(video, start, end),
            signal: AbortSignal.timeout(10 * 60_000),
          });
          if (!res.ok && res.status !== 206)
            throw httpError('TikTok', res.status, await res.text());
        }
        publishId = d.publish_id;
      } else {
        const urls: string[] = [];
        for (const m of c.media) urls.push(await m.publicUrl());
        const d = await tiktokCall<{ publish_id: string }>(
          env,
          `${TT}/post/publish/content/init/`,
          {
            platform: 'TikTok',
            bearer: tok,
            json: {
              post_info: {
                ...post_info,
                title: (c.title || c.caption).slice(0, 90),
                description: c.text.slice(0, 4000),
              },
              source_info: { source: 'PULL_FROM_URL', photo_images: urls, photo_cover_index: 0 },
              post_mode: 'DIRECT_POST',
              media_type: 'PHOTO',
            },
          },
        );
        publishId = d.publish_id;
      }
    }
    const st = await tiktokCall<{
      status: string;
      fail_reason?: string;
      publicaly_available_post_id?: (string | number)[];
    }>(env, `${TT}/post/publish/status/fetch/`, {
      platform: 'TikTok',
      bearer: tok,
      json: { publish_id: publishId },
    });
    if (st.status === 'FAILED')
      throw new PublishError(
        'media_failed',
        `TikTok couldn’t publish it (${st.fail_reason ?? 'unknown reason'})`,
      );
    if (st.status !== 'PUBLISH_COMPLETE')
      return { state: 'pending', resume: { publishId }, checkAfterMs: 20_000 };
    const id = String(st.publicaly_available_post_id?.[0] ?? publishId);
    const user = (acc.handle ?? '').replace(/^@/, '');
    return {
      state: 'published',
      remoteId: id,
      remoteUrl:
        st.publicaly_available_post_id?.length && user
          ? `https://www.tiktok.com/@${user}/video/${id}`
          : null,
    };
  },
  async metrics(env, acc, id) {
    const d = await tiktokCall<{ videos?: Record<string, number>[] }>(
      env,
      `${TT}/video/query/?fields=like_count,comment_count,share_count,view_count`,
      {
        platform: 'TikTok',
        bearer: acc.tokens.accessToken,
        json: { filters: { video_ids: [id] } },
      },
    );
    const v = d.videos?.[0] ?? {};
    return {
      views: n(v.view_count),
      likes: n(v.like_count),
      comments: n(v.comment_count),
      shares: n(v.share_count),
    };
  },
  testApp: oauthAppTest('TikTok'),
};

// ─── Pinterest ──────────────────────────────────────────────────────────────

const PIN = 'https://api.pinterest.com/v5';
const pinterest: Adapter = {
  authorizeUrl: (env, p) =>
    authUrl('https://www.pinterest.com/oauth/', {
      client_id: need(env, 'Pinterest').id,
      redirect_uri: env.redirectUri,
      response_type: 'code',
      scope: 'boards:read,pins:read,pins:write,user_accounts:read',
      state: p.state,
    }),
  async exchange(env, p) {
    const k = need(env, 'Pinterest');
    const t = await call<Record<string, unknown>>(env.fetch, `${PIN}/oauth/token`, {
      platform: 'Pinterest',
      headers: { authorization: basic(k.id, k.secret) },
      form: { grant_type: 'authorization_code', code: p.code, redirect_uri: env.redirectUri },
    });
    const me = await call<Record<string, string>>(env.fetch, `${PIN}/user_account`, {
      platform: 'Pinterest',
      bearer: s(t.access_token),
    });
    return [
      {
        remoteId: me.id ?? me.username!,
        kind: me.account_type === 'BUSINESS' ? 'business' : 'profile',
        name: me.business_name || me.username!,
        handle: `@${me.username}`,
        avatarUrl: me.profile_image ?? null,
        profileUrl: `https://www.pinterest.com/${me.username}`,
        tokens: {
          accessToken: s(t.access_token),
          refreshToken: s(t.refresh_token) || null,
          expiresAt: expiry(t.expires_in),
        },
        scopes: s(t.scope).split(/[ ,]/).filter(Boolean),
      },
    ];
  },
  async refresh(env, acc) {
    const k = need(env, 'Pinterest');
    const t = await call<Record<string, unknown>>(env.fetch, `${PIN}/oauth/token`, {
      platform: 'Pinterest',
      headers: { authorization: basic(k.id, k.secret) },
      form: { grant_type: 'refresh_token', refresh_token: s(acc.tokens.refreshToken) },
    });
    return {
      accessToken: s(t.access_token),
      refreshToken: s(t.refresh_token) || acc.tokens.refreshToken,
      expiresAt: expiry(t.expires_in),
    };
  },
  async options(env, acc) {
    const r = await call<{ items?: { id: string; name: string }[] }>(
      env.fetch,
      `${PIN}/boards?page_size=100`,
      {
        platform: 'Pinterest',
        bearer: acc.tokens.accessToken,
      },
    );
    return { fields: { board: (r.items ?? []).map((b) => ({ value: b.id, label: b.name })) } };
  },
  async publish(env, acc, c, resume) {
    const tok = acc.tokens.accessToken;
    const board = s(c.options.board);
    if (!board) throw new PublishError('missing_option', 'Choose a Pinterest board');
    const common = {
      board_id: board,
      title: (c.title || s(c.options.title)).slice(0, 100) || undefined,
      description: c.text.slice(0, 500),
      link: s(c.options.link) || c.link || undefined,
    };
    const video = c.media.find(isVideo);
    let mediaId = s(resume?.mediaId);
    if (video) {
      if (!mediaId) {
        const reg = await call<{
          media_id: string;
          upload_url: string;
          upload_parameters: Record<string, string>;
        }>(env.fetch, `${PIN}/media`, {
          platform: 'Pinterest',
          bearer: tok,
          json: { media_type: 'video' },
        });
        const form = multipart([
          ...Object.entries(reg.upload_parameters).map(([name, value]) => ({ name, value })),
          { name: 'file', file: { media: video } },
        ]);
        const up = await env.fetch(reg.upload_url, {
          method: 'POST',
          headers: form.headers,
          body: form.body as unknown as NonNullable<RequestInit['body']>,
          duplex: 'half',
          signal: AbortSignal.timeout(30 * 60_000),
        } as RequestInit);
        if (!up.ok) throw httpError('Pinterest', up.status, await up.text());
        mediaId = reg.media_id;
      }
      const st = await call<{ status?: string }>(env.fetch, `${PIN}/media/${mediaId}`, {
        platform: 'Pinterest',
        bearer: tok,
      });
      if (st.status === 'failed')
        throw new PublishError('media_failed', 'Pinterest couldn’t process the video');
      if (st.status !== 'succeeded')
        return { state: 'pending', resume: { mediaId }, checkAfterMs: 15_000 };
      const pin = await call<{ id: string }>(env.fetch, `${PIN}/pins`, {
        platform: 'Pinterest',
        bearer: tok,
        json: {
          ...common,
          media_source: {
            source_type: 'video_id',
            media_id: mediaId,
            cover_image_key_frame_time: 1,
          },
        },
      });
      return {
        state: 'published',
        remoteId: pin.id,
        remoteUrl: `https://www.pinterest.com/pin/${pin.id}`,
      };
    }
    const photos = c.media;
    const src =
      photos.length > 1
        ? {
            source_type: 'multiple_image_base64',
            items: await Promise.all(
              photos.map(async (m) => ({
                content_type: m.mimeType,
                data: (await readSmall(m, 10 * 1024 * 1024)).toString('base64'),
              })),
            ),
          }
        : {
            source_type: 'image_base64',
            content_type: photos[0]!.mimeType,
            data: (await readSmall(photos[0]!, 20 * 1024 * 1024)).toString('base64'),
          };
    const pin = await call<{ id: string }>(env.fetch, `${PIN}/pins`, {
      platform: 'Pinterest',
      bearer: tok,
      json: { ...common, media_source: src },
    });
    return {
      state: 'published',
      remoteId: pin.id,
      remoteUrl: `https://www.pinterest.com/pin/${pin.id}`,
    };
  },
  async followers(env, acc) {
    const r = await call<{ follower_count?: number }>(env.fetch, `${PIN}/user_account`, {
      platform: 'Pinterest',
      bearer: acc.tokens.accessToken,
    });
    return n(r.follower_count);
  },
  async metrics(env, acc, id) {
    const end = new Date().toISOString().slice(0, 10);
    const start = new Date(Date.now() - 89 * 86400_000).toISOString().slice(0, 10);
    const r = await call<{ all?: { lifetime_metrics?: Record<string, number> } }>(
      env.fetch,
      `${PIN}/pins/${id}/analytics?start_date=${start}&end_date=${end}&metric_types=IMPRESSION,SAVE,PIN_CLICK`,
      { platform: 'Pinterest', bearer: acc.tokens.accessToken },
    );
    const m = r.all?.lifetime_metrics ?? {};
    return { impressions: n(m.IMPRESSION), views: n(m.IMPRESSION), saves: n(m.SAVE) };
  },
  testApp: oauthAppTest('Pinterest'),
};

// ─── Reddit ─────────────────────────────────────────────────────────────────

const UA = 'web:sampconnect-publishing:1.0';
const reddit: Adapter = {
  authorizeUrl: (env, p) =>
    authUrl('https://www.reddit.com/api/v1/authorize', {
      client_id: need(env, 'Reddit').id,
      response_type: 'code',
      state: p.state,
      redirect_uri: env.redirectUri,
      duration: 'permanent',
      scope: 'identity submit read',
    }),
  async exchange(env, p) {
    const k = need(env, 'Reddit');
    const t = await call<Record<string, unknown>>(
      env.fetch,
      'https://www.reddit.com/api/v1/access_token',
      {
        platform: 'Reddit',
        headers: { authorization: basic(k.id, k.secret), 'user-agent': UA },
        form: { grant_type: 'authorization_code', code: p.code, redirect_uri: env.redirectUri },
      },
    );
    const me = await call<Record<string, string>>(env.fetch, 'https://oauth.reddit.com/api/v1/me', {
      platform: 'Reddit',
      bearer: s(t.access_token),
      headers: { 'user-agent': UA },
    });
    return [
      {
        remoteId: me.id!,
        kind: 'profile',
        name: `u/${me.name}`,
        handle: `u/${me.name}`,
        avatarUrl: (me.icon_img ?? '').split('?')[0] || null,
        profileUrl: `https://www.reddit.com/user/${me.name}`,
        tokens: {
          accessToken: s(t.access_token),
          refreshToken: s(t.refresh_token) || null,
          expiresAt: expiry(t.expires_in),
        },
        scopes: s(t.scope).split(' ').filter(Boolean),
      },
    ];
  },
  async refresh(env, acc) {
    const k = need(env, 'Reddit');
    const t = await call<Record<string, unknown>>(
      env.fetch,
      'https://www.reddit.com/api/v1/access_token',
      {
        platform: 'Reddit',
        headers: { authorization: basic(k.id, k.secret), 'user-agent': UA },
        form: { grant_type: 'refresh_token', refresh_token: s(acc.tokens.refreshToken) },
      },
    );
    return {
      accessToken: s(t.access_token),
      refreshToken: acc.tokens.refreshToken,
      expiresAt: expiry(t.expires_in),
    };
  },
  async revoke(env, acc) {
    const k = need(env, 'Reddit');
    await call(env.fetch, 'https://www.reddit.com/api/v1/revoke_token', {
      platform: 'Reddit',
      headers: { authorization: basic(k.id, k.secret), 'user-agent': UA },
      form: {
        token: s(acc.tokens.refreshToken ?? acc.tokens.accessToken),
        token_type_hint: 'refresh_token',
      },
    });
  },
  async publish(env, acc, c) {
    const sr = s(c.options.subreddit)
      .replace(/^\/?r\//i, '')
      .trim();
    if (!sr) throw new PublishError('missing_option', 'Choose the Reddit community');
    const title = (c.title || s(c.options.title)).trim();
    if (!title) throw new PublishError('missing_option', 'Reddit posts need a title');
    const r = await call<{
      json?: { errors?: string[][]; data?: { url?: string; name?: string; id?: string } };
    }>(env.fetch, 'https://oauth.reddit.com/api/submit', {
      platform: 'Reddit',
      bearer: acc.tokens.accessToken,
      headers: { 'user-agent': UA },
      form: {
        api_type: 'json',
        sr,
        title: title.slice(0, 300),
        kind: c.link && c.format === 'link' ? 'link' : 'self',
        ...(c.link && c.format === 'link' ? { url: c.link } : { text: c.text }),
        nsfw: c.options.nsfw === true ? 'true' : 'false',
        resubmit: 'true',
      },
    });
    const err = r.json?.errors?.[0];
    if (err) throw new PublishError('rejected', `Reddit: ${err[1] ?? err[0]}`);
    const name = r.json?.data?.name ?? `t3_${r.json?.data?.id}`;
    return { state: 'published', remoteId: name, remoteUrl: r.json?.data?.url ?? null };
  },
  async metrics(env, acc, id) {
    const r = await call<{
      data?: { children?: { data: { score?: number; num_comments?: number } }[] };
    }>(env.fetch, `https://oauth.reddit.com/api/info?id=${id}`, {
      platform: 'Reddit',
      bearer: acc.tokens.accessToken,
      headers: { 'user-agent': UA },
    });
    const d = r.data?.children?.[0]?.data;
    return { likes: n(d?.score), comments: n(d?.num_comments) };
  },
  testApp: oauthAppTest('Reddit'),
};

// ─── Telegram ───────────────────────────────────────────────────────────────

const tgUrl = (token: string, method: string) => `https://api.telegram.org/bot${token}/${method}`;
const tgCall = async <T>(
  env: AdapterEnv,
  token: string,
  method: string,
  o: Omit<Parameters<typeof call>[2], 'platform'>,
) => {
  const r = await call<{ ok: boolean; result: T; description?: string }>(
    env.fetch,
    tgUrl(token, method),
    { platform: 'Telegram', ...o },
  ).catch((e: PublishError) => {
    if (e.code === 'unauthorized')
      throw new PublishError(
        'unauthorized',
        'Telegram refused the bot token. Paste a new token from @BotFather.',
        false,
        true,
      );
    throw e;
  });
  if (!r.ok) throw new PublishError('rejected', `Telegram: ${r.description ?? 'request refused'}`);
  return r.result;
};
const telegram: Adapter = {
  async connectDirect(env, p) {
    const token = s(p.secret).trim();
    let chat = s(p.target).trim();
    if (!/^\d+:[A-Za-z0-9_-]{30,}$/.test(token))
      throw new PublishError(
        'invalid',
        'That doesn’t look like a bot token. It looks like 123456789:AA… and comes from @BotFather.',
      );
    if (!chat) throw new PublishError('invalid', 'Enter the channel’s @name (or its numeric id).');
    if (/^https?:\/\/t\.me\//.test(chat)) chat = `@${chat.split('/').pop()}`;
    if (!chat.startsWith('@') && !/^-?\d+$/.test(chat)) chat = `@${chat}`;
    const bot = await tgCall<{ id: number; username: string }>(env, token, 'getMe', {});
    const info = await tgCall<{
      id: number;
      title?: string;
      username?: string;
      type: string;
      photo?: unknown;
    }>(env, token, 'getChat', {
      json: { chat_id: chat },
    });
    const member = await tgCall<{ status: string; can_post_messages?: boolean }>(
      env,
      token,
      'getChatMember',
      {
        json: { chat_id: info.id, user_id: bot.id },
      },
    );
    if (!['administrator', 'creator'].includes(member.status) && info.type === 'channel')
      throw new PublishError(
        'forbidden',
        `Add @${bot.username} as an admin of the channel (with “Post messages”) and try again.`,
      );
    return [
      {
        remoteId: String(info.id),
        kind: info.type,
        name: info.title ?? chat,
        handle: info.username ? `@${info.username}` : null,
        avatarUrl: null,
        profileUrl: info.username ? `https://t.me/${info.username}` : null,
        tokens: { accessToken: token, extra: { bot: bot.username } },
        scopes: ['post'],
      },
    ];
  },
  followers: (env, acc) =>
    tgCall<number>(env, acc.tokens.accessToken, 'getChatMemberCount', {
      json: { chat_id: acc.remoteId },
    }).then(n),
  async publish(env, acc, c) {
    const token = acc.tokens.accessToken;
    const chat = acc.remoteId;
    const silent = c.options.silent === true;
    const link = (id: number) =>
      acc.handle ? `https://t.me/${acc.handle.replace(/^@/, '')}/${id}` : null;
    if (!c.media.length) {
      const m = await tgCall<{ message_id: number }>(env, token, 'sendMessage', {
        json: {
          chat_id: chat,
          text: c.text,
          disable_notification: silent,
          ...(c.link ? { link_preview_options: { url: c.link } } : {}),
        },
      });
      return { state: 'published', remoteId: String(m.message_id), remoteUrl: link(m.message_id) };
    }
    if (c.media.length === 1) {
      const m0 = c.media[0]!;
      const method = isVideo(m0) ? 'sendVideo' : 'sendPhoto';
      const form = multipart([
        { name: 'chat_id', value: chat },
        { name: 'caption', value: c.text.slice(0, 1024) },
        { name: 'disable_notification', value: String(silent) },
        { name: isVideo(m0) ? 'video' : 'photo', file: { media: m0 } },
      ]);
      const m = await tgCall<{ message_id: number }>(env, token, method, {
        headers: form.headers,
        body: form.body,
        timeoutMs: 10 * 60_000,
      });
      return { state: 'published', remoteId: String(m.message_id), remoteUrl: link(m.message_id) };
    }
    const group = c.media.slice(0, 10).map((m, i) => ({
      type: isVideo(m) ? 'video' : 'photo',
      media: `attach://f${i}`,
      ...(i === 0 ? { caption: c.text.slice(0, 1024) } : {}),
    }));
    const form = multipart([
      { name: 'chat_id', value: chat },
      { name: 'disable_notification', value: String(silent) },
      { name: 'media', value: JSON.stringify(group) },
      ...c.media.slice(0, 10).map((m, i) => ({ name: `f${i}`, file: { media: m } })),
    ]);
    const msgs = await tgCall<{ message_id: number }[]>(env, token, 'sendMediaGroup', {
      headers: form.headers,
      body: form.body,
      timeoutMs: 10 * 60_000,
    });
    const first = msgs[0]!.message_id;
    return { state: 'published', remoteId: String(first), remoteUrl: link(first) };
  },
};

// ─── Discord ────────────────────────────────────────────────────────────────

const discord: Adapter = {
  authorizeUrl: (env, p) =>
    authUrl('https://discord.com/oauth2/authorize', {
      client_id: need(env, 'Discord').id,
      response_type: 'code',
      scope: 'webhook.incoming',
      state: p.state,
      redirect_uri: env.redirectUri,
    }),
  async exchange(env, p) {
    const k = need(env, 'Discord');
    const t = await call<{
      access_token: string;
      webhook?: {
        id: string;
        token: string;
        url: string;
        name?: string;
        channel_id: string;
        guild_id: string;
        avatar?: string | null;
      };
    }>(env.fetch, 'https://discord.com/api/v10/oauth2/token', {
      platform: 'Discord',
      form: {
        client_id: k.id,
        client_secret: k.secret,
        grant_type: 'authorization_code',
        code: p.code,
        redirect_uri: env.redirectUri,
      },
    });
    const w = t.webhook;
    if (!w)
      throw new PublishError(
        'rejected',
        'Discord didn’t create a webhook. Choose a server and channel when asked.',
      );
    return [
      {
        remoteId: w.id,
        kind: 'channel',
        name: w.name ? `${w.name} (#${w.channel_id.slice(-4)})` : `Channel ${w.channel_id}`,
        handle: null,
        avatarUrl: null,
        profileUrl: `https://discord.com/channels/${w.guild_id}/${w.channel_id}`,
        tokens: {
          accessToken: w.token,
          extra: { url: w.url, guild: w.guild_id, channel: w.channel_id },
        },
        scopes: ['webhook.incoming'],
      },
    ];
  },
  async revoke(env, acc) {
    const url = acc.tokens.extra?.url;
    if (url) await call(env.fetch, url, { platform: 'Discord', method: 'DELETE' });
  },
  async publish(env, acc, c) {
    const url = acc.tokens.extra?.url;
    if (!url) throw new PublishError('unauthorized', 'Reconnect this Discord channel', false, true);
    const payload = {
      content: c.text.slice(0, 2000),
      ...(s(c.options.username) ? { username: s(c.options.username) } : {}),
      allowed_mentions: { parse: [] },
      attachments: c.media.map((m, i) => ({ id: i, filename: m.fileName })),
    };
    const form = multipart([
      { name: 'payload_json', value: JSON.stringify(payload) },
      ...c.media.slice(0, 10).map((m, i) => ({ name: `files[${i}]`, file: { media: m } })),
    ]);
    const msg = await call<{ id: string; channel_id: string }>(env.fetch, `${url}?wait=true`, {
      platform: 'Discord',
      headers: form.headers,
      body: form.body,
      timeoutMs: 10 * 60_000,
    });
    return {
      state: 'published',
      remoteId: msg.id,
      remoteUrl: `https://discord.com/channels/${acc.tokens.extra?.guild}/${msg.channel_id}/${msg.id}`,
    };
  },
  testApp: oauthAppTest('Discord'),
};

// ─── Tumblr ─────────────────────────────────────────────────────────────────

const TU = 'https://api.tumblr.com/v2';
const tumblr: Adapter = {
  authorizeUrl: (env, p) =>
    authUrl('https://www.tumblr.com/oauth2/authorize', {
      client_id: need(env, 'Tumblr').id,
      response_type: 'code',
      scope: 'basic write offline_access',
      state: p.state,
      redirect_uri: env.redirectUri,
    }),
  async exchange(env, p) {
    const k = need(env, 'Tumblr');
    const t = await call<Record<string, unknown>>(env.fetch, `${TU}/oauth2/token`, {
      platform: 'Tumblr',
      form: {
        grant_type: 'authorization_code',
        code: p.code,
        client_id: k.id,
        client_secret: k.secret,
        redirect_uri: env.redirectUri,
      },
    });
    const info = await call<{
      response: {
        user: {
          blogs: {
            name: string;
            title?: string;
            url: string;
            uuid: string;
            avatar?: { url: string }[];
          }[];
        };
      };
    }>(env.fetch, `${TU}/user/info`, { platform: 'Tumblr', bearer: s(t.access_token) });
    const tokens = {
      accessToken: s(t.access_token),
      refreshToken: s(t.refresh_token) || null,
      expiresAt: expiry(t.expires_in),
    };
    return info.response.user.blogs.map((b) => ({
      remoteId: b.uuid,
      kind: 'blog',
      name: b.title || b.name,
      handle: b.name,
      avatarUrl: b.avatar?.[0]?.url ?? null,
      profileUrl: b.url,
      tokens,
      scopes: ['write'],
    }));
  },
  async refresh(env, acc) {
    const k = need(env, 'Tumblr');
    const t = await call<Record<string, unknown>>(env.fetch, `${TU}/oauth2/token`, {
      platform: 'Tumblr',
      form: {
        grant_type: 'refresh_token',
        refresh_token: s(acc.tokens.refreshToken),
        client_id: k.id,
        client_secret: k.secret,
      },
    });
    return {
      accessToken: s(t.access_token),
      refreshToken: s(t.refresh_token) || acc.tokens.refreshToken,
      expiresAt: expiry(t.expires_in),
    };
  },
  async publish(env, acc, c) {
    const blocks: Record<string, unknown>[] = [];
    const heading = c.title || s(c.options.title);
    if (heading) blocks.push({ type: 'text', subtype: 'heading1', text: heading });
    c.media.forEach((m, i) => {
      if (isVideo(m))
        blocks.push({ type: 'video', media: { type: m.mimeType, identifier: `m${i}` } });
      else
        blocks.push({
          type: 'image',
          media: [
            {
              type: m.mimeType,
              identifier: `m${i}`,
              ...(m.width ? { width: m.width, height: m.height } : {}),
            },
          ],
        });
    });
    if (c.caption) blocks.push({ type: 'text', text: c.caption });
    if (c.link) blocks.push({ type: 'link', url: c.link });
    const tags = (Array.isArray(c.options.tags) ? (c.options.tags as string[]) : c.hashtags).map(
      (t) => t.replace(/^#/, ''),
    );
    const form = multipart([
      {
        name: 'json',
        buffer: {
          data: Buffer.from(JSON.stringify({ content: blocks, tags: tags.join(',') })),
          fileName: 'post.json',
          contentType: 'application/json',
        },
      },
      ...c.media.map((m, i) => ({ name: `m${i}`, file: { media: m } })),
    ]);
    const r = await call<{ response: { id: string | number } }>(
      env.fetch,
      `${TU}/blog/${acc.remoteId}/posts`,
      {
        platform: 'Tumblr',
        bearer: acc.tokens.accessToken,
        headers: form.headers,
        body: form.body,
        timeoutMs: 10 * 60_000,
      },
    );
    const id = String(r.response.id);
    return {
      state: 'published',
      remoteId: id,
      remoteUrl: acc.handle ? `https://www.tumblr.com/${acc.handle}/${id}` : null,
    };
  },
  async metrics(env, acc, id) {
    const r = await call<{ response?: { total_notes?: number } }>(
      env.fetch,
      `${TU}/blog/${acc.remoteId}/notes?id=${id}`,
      {
        platform: 'Tumblr',
        bearer: acc.tokens.accessToken,
      },
    );
    return { likes: n(r.response?.total_notes) };
  },
  testApp: oauthAppTest('Tumblr'),
};

// ─── Twitch ─────────────────────────────────────────────────────────────────

const twitch: Adapter = {
  authorizeUrl: (env, p) =>
    authUrl('https://id.twitch.tv/oauth2/authorize', {
      client_id: need(env, 'Twitch').id,
      redirect_uri: env.redirectUri,
      response_type: 'code',
      scope: 'channel:manage:broadcast moderator:manage:announcements',
      state: p.state,
    }),
  async exchange(env, p) {
    const k = need(env, 'Twitch');
    const t = await call<Record<string, unknown>>(env.fetch, 'https://id.twitch.tv/oauth2/token', {
      platform: 'Twitch',
      form: {
        client_id: k.id,
        client_secret: k.secret,
        code: p.code,
        grant_type: 'authorization_code',
        redirect_uri: env.redirectUri,
      },
    });
    const u = await call<{ data: Record<string, string>[] }>(
      env.fetch,
      'https://api.twitch.tv/helix/users',
      {
        platform: 'Twitch',
        bearer: s(t.access_token),
        headers: { 'client-id': k.id },
      },
    );
    const me = u.data[0]!;
    return [
      {
        remoteId: me.id!,
        kind: 'channel',
        name: me.display_name ?? me.login!,
        handle: me.login ?? null,
        avatarUrl: me.profile_image_url ?? null,
        profileUrl: `https://www.twitch.tv/${me.login}`,
        tokens: {
          accessToken: s(t.access_token),
          refreshToken: s(t.refresh_token) || null,
          expiresAt: expiry(t.expires_in),
        },
        scopes: (t.scope as string[]) ?? [],
      },
    ];
  },
  async refresh(env, acc) {
    const k = need(env, 'Twitch');
    const t = await call<Record<string, unknown>>(env.fetch, 'https://id.twitch.tv/oauth2/token', {
      platform: 'Twitch',
      form: {
        client_id: k.id,
        client_secret: k.secret,
        grant_type: 'refresh_token',
        refresh_token: s(acc.tokens.refreshToken),
      },
    });
    return {
      accessToken: s(t.access_token),
      refreshToken: s(t.refresh_token) || acc.tokens.refreshToken,
      expiresAt: expiry(t.expires_in),
    };
  },
  async revoke(env, acc) {
    const k = need(env, 'Twitch');
    await call(env.fetch, 'https://id.twitch.tv/oauth2/revoke', {
      platform: 'Twitch',
      form: { client_id: k.id, token: acc.tokens.accessToken },
    });
  },
  async followers(env, acc) {
    const r = await call<{ total?: number }>(
      env.fetch,
      `https://api.twitch.tv/helix/channels/followers?broadcaster_id=${encodeURIComponent(acc.remoteId)}&first=1`,
      {
        platform: 'Twitch',
        bearer: acc.tokens.accessToken,
        headers: { 'client-id': need(env, 'Twitch').id },
      },
    );
    return n(r.total);
  },
  async publish(env, acc, c) {
    const k = need(env, 'Twitch');
    const H = { 'client-id': k.id };
    const title = (c.title || s(c.options.title)).trim();
    if (title)
      await call(env.fetch, `https://api.twitch.tv/helix/channels?broadcaster_id=${acc.remoteId}`, {
        platform: 'Twitch',
        method: 'PATCH',
        bearer: acc.tokens.accessToken,
        headers: H,
        json: { title: title.slice(0, 140) },
      });
    const msg = c.text.trim();
    if (msg)
      await call(
        env.fetch,
        `https://api.twitch.tv/helix/chat/announcements?broadcaster_id=${acc.remoteId}&moderator_id=${acc.remoteId}`,
        {
          platform: 'Twitch',
          bearer: acc.tokens.accessToken,
          headers: H,
          json: { message: msg.slice(0, 500), color: s(c.options.color) || 'primary' },
        },
      );
    return {
      state: 'published',
      remoteId: `${acc.remoteId}:${Date.now()}`,
      remoteUrl: acc.handle ? `https://www.twitch.tv/${acc.handle}` : null,
    };
  },
  testApp: oauthAppTest('Twitch'),
};

// ─── Mastodon (any server) ──────────────────────────────────────────────────

/** Normalises a server address typed by a person (mastodon.social, https://x.y/…). */
export function normalizeServer(raw: string | null | undefined, fallback?: string): string {
  let v = s(raw).trim().toLowerCase() || s(fallback);
  v = v
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/^@[^@]*@/, '');
  if (
    !/^[a-z0-9.-]+(:\d+)?$/.test(v) ||
    (!v.includes('.') && !v.startsWith('localhost') && !/^127\./.test(v))
  )
    throw new PublishError('invalid', 'Enter your server’s address, like mastodon.social');
  return v;
}
/** Tests talk to a local fake server over http. */
export const serverBase = (server: string) =>
  /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(server) ? `http://${server}` : `https://${server}`;

export const MASTODON_SCOPES = 'read:accounts read:statuses write:statuses write:media';
const mastodon: Adapter & {
  register(env: AdapterEnv, server: string): Promise<{ clientId: string; clientSecret: string }>;
} = {
  async register(env, server) {
    const r = await call<{ client_id: string; client_secret: string }>(
      env.fetch,
      `${serverBase(server)}/api/v1/apps`,
      {
        platform: 'Mastodon',
        form: {
          client_name: 'SampConnect',
          redirect_uris: env.redirectUri,
          scopes: MASTODON_SCOPES,
          website: 'https://sampconnect.com',
        },
      },
    );
    return { clientId: r.client_id, clientSecret: r.client_secret };
  },
  authorizeUrl: (env, p) =>
    authUrl(`${serverBase(s(p.server))}/oauth/authorize`, {
      client_id: s(env.app?.clientId),
      response_type: 'code',
      redirect_uri: env.redirectUri,
      scope: MASTODON_SCOPES,
      state: p.state,
      code_challenge: p.challenge,
      code_challenge_method: 'S256',
    }),
  async exchange(env, p) {
    const base = serverBase(s(p.server));
    const t = await call<Record<string, unknown>>(env.fetch, `${base}/oauth/token`, {
      platform: 'Mastodon',
      form: {
        grant_type: 'authorization_code',
        code: p.code,
        client_id: s(env.app?.clientId),
        client_secret: s(env.app?.clientSecret),
        redirect_uri: env.redirectUri,
        scope: MASTODON_SCOPES,
        code_verifier: p.verifier,
      },
    });
    const me = await call<Record<string, string>>(
      env.fetch,
      `${base}/api/v1/accounts/verify_credentials`,
      {
        platform: 'Mastodon',
        bearer: s(t.access_token),
      },
    );
    return [
      {
        remoteId: me.id!,
        kind: 'profile',
        name: me.display_name || me.username!,
        handle: `@${me.username}@${p.server}`,
        avatarUrl: me.avatar ?? null,
        profileUrl: me.url ?? null,
        tokens: {
          accessToken: s(t.access_token),
          extra: { clientId: s(env.app?.clientId), clientSecret: s(env.app?.clientSecret) },
        },
        scopes: s(t.scope).split(' ').filter(Boolean),
        server: p.server ?? null,
      },
    ];
  },
  async revoke(env, acc) {
    await call(env.fetch, `${serverBase(s(acc.server))}/oauth/revoke`, {
      platform: 'Mastodon',
      form: {
        client_id: s(acc.tokens.extra?.clientId),
        client_secret: s(acc.tokens.extra?.clientSecret),
        token: acc.tokens.accessToken,
      },
    });
  },
  async publish(env, acc, c, resume) {
    const base = serverBase(s(acc.server));
    const tok = acc.tokens.accessToken;
    const ids = (resume?.mediaIds as string[] | undefined) ?? [];
    if (!resume) {
      for (const m of c.media) {
        const form = multipart([{ name: 'file', file: { media: m } }]);
        const r = await call<{ id: string }>(env.fetch, `${base}/api/v2/media`, {
          platform: 'Mastodon',
          bearer: tok,
          headers: form.headers,
          body: form.body,
          timeoutMs: 10 * 60_000,
        });
        ids.push(r.id);
      }
    }
    for (const id of ids) {
      const st = await call<{ url: string | null }>(env.fetch, `${base}/api/v1/media/${id}`, {
        platform: 'Mastodon',
        bearer: tok,
      }).catch(() => ({ url: 'x' }));
      if (!st.url) return { state: 'pending', resume: { mediaIds: ids }, checkAfterMs: 5_000 };
    }
    const r = await call<{ id: string; url: string }>(env.fetch, `${base}/api/v1/statuses`, {
      platform: 'Mastodon',
      bearer: tok,
      headers: { 'idempotency-key': c.deliveryId },
      json: {
        status: c.text,
        media_ids: ids,
        visibility: s(c.options.visibility) || 'public',
        ...(s(c.options.spoiler) ? { spoiler_text: s(c.options.spoiler) } : {}),
      },
    });
    return { state: 'published', remoteId: r.id, remoteUrl: r.url ?? null };
  },
  async followers(env, acc) {
    const r = await call<{ followers_count?: number }>(
      env.fetch,
      `${serverBase(s(acc.server))}/api/v1/accounts/verify_credentials`,
      { platform: 'Mastodon', bearer: acc.tokens.accessToken },
    );
    return n(r.followers_count);
  },
  async metrics(env, acc, id) {
    const r = await call<Record<string, number>>(
      env.fetch,
      `${serverBase(s(acc.server))}/api/v1/statuses/${id}`,
      {
        platform: 'Mastodon',
        bearer: acc.tokens.accessToken,
      },
    );
    return {
      likes: n(r.favourites_count),
      shares: n(r.reblogs_count),
      comments: n(r.replies_count),
    };
  },
};

// ─── Bluesky ────────────────────────────────────────────────────────────────

/** Link and hashtag facets for a Bluesky post (byte offsets, as the AT Protocol wants). */
export function blueskyFacets(text: string) {
  const facets: Record<string, unknown>[] = [];
  const enc = new TextEncoder();
  const byteAt = (i: number) => enc.encode(text.slice(0, i)).length;
  for (const m of text.matchAll(/https?:\/\/[^\s)]+/g)) {
    const start = m.index!;
    facets.push({
      index: { byteStart: byteAt(start), byteEnd: byteAt(start + m[0].length) },
      features: [{ $type: 'app.bsky.richtext.facet#link', uri: m[0] }],
    });
  }
  for (const m of text.matchAll(/(^|\s)#([\p{L}\p{N}_]+)/gu)) {
    const start = m.index! + m[1]!.length;
    facets.push({
      index: { byteStart: byteAt(start), byteEnd: byteAt(start + 1 + m[2]!.length) },
      features: [{ $type: 'app.bsky.richtext.facet#tag', tag: m[2] }],
    });
  }
  return facets;
}

const bluesky: Adapter = {
  async connectDirect(env, p) {
    const server = normalizeServer(p.server, 'bsky.social');
    const handle = s(p.target).trim().replace(/^@/, '');
    const pw = s(p.secret).trim();
    if (!handle)
      throw new PublishError('invalid', 'Enter your Bluesky handle, like name.bsky.social');
    if (!/^[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/i.test(pw))
      throw new PublishError(
        'invalid',
        'Use an app password (it looks like abcd-efgh-ijkl-mnop), made in Bluesky → Settings → Privacy and security → App passwords. Never your account password.',
      );
    const r = await call<Record<string, string>>(
      env.fetch,
      `${serverBase(server)}/xrpc/com.atproto.server.createSession`,
      {
        platform: 'Bluesky',
        json: { identifier: handle, password: pw },
      },
    ).catch((e: PublishError) => {
      if (e.code === 'unauthorized')
        throw new PublishError('invalid', 'Bluesky didn’t accept that handle and app password.');
      throw e;
    });
    const prof = await call<Record<string, string>>(
      env.fetch,
      `${serverBase(server)}/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(r.did!)}`,
      {
        platform: 'Bluesky',
        bearer: r.accessJwt,
      },
    ).catch(() => ({}) as Record<string, string>);
    // The app password itself is not kept: only the session's tokens.
    return [
      {
        remoteId: r.did!,
        kind: 'profile',
        name: prof.displayName || r.handle!,
        handle: `@${r.handle}`,
        avatarUrl: prof.avatar ?? null,
        profileUrl: `https://bsky.app/profile/${r.handle}`,
        tokens: {
          accessToken: r.accessJwt!,
          refreshToken: r.refreshJwt!,
          expiresAt: Date.now() + 90 * 60_000,
        },
        scopes: ['app-password'],
        server,
      },
    ];
  },
  async refresh(env, acc) {
    const r = await call<Record<string, string>>(
      env.fetch,
      `${serverBase(s(acc.server))}/xrpc/com.atproto.server.refreshSession`,
      {
        platform: 'Bluesky',
        method: 'POST',
        bearer: s(acc.tokens.refreshToken),
      },
    );
    return {
      accessToken: r.accessJwt!,
      refreshToken: r.refreshJwt!,
      expiresAt: Date.now() + 90 * 60_000,
    };
  },
  async revoke(env, acc) {
    await call(env.fetch, `${serverBase(s(acc.server))}/xrpc/com.atproto.server.deleteSession`, {
      platform: 'Bluesky',
      method: 'POST',
      bearer: s(acc.tokens.refreshToken),
    });
  },
  async publish(env, acc, c) {
    const base = serverBase(s(acc.server));
    const tok = acc.tokens.accessToken;
    const images: Record<string, unknown>[] = [];
    for (const m of c.media.slice(0, 4)) {
      if (isVideo(m)) throw new PublishError('unsupported', 'Videos to Bluesky aren’t offered yet');
      const r = await call<{ blob: unknown }>(
        env.fetch,
        `${base}/xrpc/com.atproto.repo.uploadBlob`,
        {
          platform: 'Bluesky',
          bearer: tok,
          headers: { 'content-type': m.mimeType, 'content-length': String(m.size) },
          body: m.open(),
        },
      );
      images.push({
        image: r.blob,
        alt: '',
        ...(m.width && m.height ? { aspectRatio: { width: m.width, height: m.height } } : {}),
      });
    }
    const embed = images.length
      ? { $type: 'app.bsky.embed.images', images }
      : c.link
        ? {
            $type: 'app.bsky.embed.external',
            external: { uri: c.link, title: c.title || c.link, description: '' },
          }
        : undefined;
    const facets = blueskyFacets(c.text);
    const r = await call<{ uri: string }>(env.fetch, `${base}/xrpc/com.atproto.repo.createRecord`, {
      platform: 'Bluesky',
      bearer: tok,
      json: {
        repo: acc.remoteId,
        collection: 'app.bsky.feed.post',
        record: {
          $type: 'app.bsky.feed.post',
          text: c.text,
          createdAt: new Date().toISOString(),
          ...(facets.length ? { facets } : {}),
          ...(embed ? { embed } : {}),
        },
      },
    });
    const rkey = r.uri.split('/').pop();
    return {
      state: 'published',
      remoteId: r.uri,
      remoteUrl: `https://bsky.app/profile/${(acc.handle ?? acc.remoteId).replace(/^@/, '')}/post/${rkey}`,
    };
  },
  async followers(env, acc) {
    const r = await call<{ followersCount?: number }>(
      env.fetch,
      `${serverBase(s(acc.server))}/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(acc.remoteId)}`,
      { platform: 'Bluesky', bearer: acc.tokens.accessToken },
    );
    return n(r.followersCount);
  },
  async metrics(env, acc, id) {
    const r = await call<{ posts?: Record<string, number>[] }>(
      env.fetch,
      `${serverBase(s(acc.server))}/xrpc/app.bsky.feed.getPosts?uris=${encodeURIComponent(id)}`,
      { platform: 'Bluesky', bearer: acc.tokens.accessToken },
    );
    const p = r.posts?.[0] ?? {};
    return {
      likes: n(p.likeCount),
      comments: n(p.replyCount),
      shares: (n(p.repostCount) ?? 0) + (n(p.quoteCount) ?? 0),
    };
  },
};

// ─── Webhook ────────────────────────────────────────────────────────────────

export const webhookSignature = (secret: string, body: string) =>
  `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;

const webhook: Adapter & { allowHttp?: boolean } = {
  async connectDirect(_env, p) {
    const raw = s(p.target).trim();
    let u: URL;
    try {
      u = new URL(raw);
    } catch {
      throw new PublishError('invalid', 'Enter the full webhook address, starting with https://');
    }
    const local = /^(localhost|127\.0\.0\.1)$/.test(u.hostname);
    if (u.protocol !== 'https:' && !(local && webhook.allowHttp))
      throw new PublishError('invalid', 'The webhook address must start with https://');
    const secret = randomBytes(24).toString('base64url');
    return [
      {
        remoteId: `${u.host}${u.pathname}`.slice(0, 200),
        kind: 'webhook',
        name: u.host,
        handle: null,
        avatarUrl: null,
        profileUrl: null,
        tokens: { accessToken: secret, extra: { url: u.toString() } },
        scopes: ['post'],
      },
    ];
  },
  async publish(env, acc, c) {
    const media = [];
    for (const m of c.media)
      media.push({
        url: await m.publicUrl(),
        mimeType: m.mimeType,
        sizeBytes: m.size,
        width: m.width,
        height: m.height,
        durationMs: m.durationMs,
        fileName: m.fileName,
      });
    const body = JSON.stringify({
      event: 'social.publish',
      deliveryId: c.deliveryId,
      format: c.format,
      text: c.text,
      caption: c.caption,
      hashtags: c.hashtags,
      title: c.title,
      link: c.link,
      options: c.options,
      media,
      sentAt: new Date().toISOString(),
    });
    const r = await call<Record<string, unknown> | string>(env.fetch, s(acc.tokens.extra?.url), {
      platform: 'Your webhook',
      headers: {
        'content-type': 'application/json',
        'x-sampconnect-signature': webhookSignature(acc.tokens.accessToken, body),
        'x-sampconnect-delivery': c.deliveryId,
        'user-agent': 'SampConnect-Webhook/1.0',
      },
      body,
    });
    const o = typeof r === 'object' && r ? r : {};
    return { state: 'published', remoteId: s(o.id) || c.deliveryId, remoteUrl: s(o.url) || null };
  },
};

export const ADAPTERS: Partial<Record<SocialPlatformId, Adapter>> = {
  x,
  linkedin,
  facebook,
  instagram,
  threads,
  youtube,
  tiktok,
  pinterest,
  reddit,
  telegram,
  discord,
  tumblr,
  twitch,
  mastodon,
  bluesky,
  webhook,
};

export { mastodon as mastodonAdapter, webhook as webhookAdapter, hashtagLine };
