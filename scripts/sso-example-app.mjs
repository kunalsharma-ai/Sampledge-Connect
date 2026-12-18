#!/usr/bin/env node
// A tiny app that signs people in with SampConnect (docs/applications.md → For app teams).
// It shows the exact flow a Samp app (SampCrew, SampTrek, …) needs: third-party initiated
// login, authorization code + PKCE, token exchange on the server, userinfo, and logout.
// No dependencies. For production use a certified OpenID Connect library and verify the
// id_token signature against SampConnect's JWKS.
//
//   SC_ISSUER=https://connect.example.com/api/oidc SC_CLIENT_ID=sc_... SC_CLIENT_SECRET=scs_... \
//   APP_URL=http://localhost:5055 APP_NAME=SampCrew node scripts/sso-example-app.mjs
//
// In SampConnect → Settings → My Applications set:
//   Website address        APP_URL
//   Redirect address       APP_URL/auth/callback
//   Sign-in start address  APP_URL/auth/sampconnect
//   Sign-out address       APP_URL/backchannel (optional: back-channel logout)
//
// Or, with "Signed launch" (for apps that can't run OpenID Connect):
//   Launch address         APP_URL/sso/launch   (SC_CLIENT_ID = the app ID shown there)
import { createServer } from 'node:http';
import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto';

const ISSUER = process.env.SC_ISSUER ?? 'http://localhost:8080/api/oidc';
const CLIENT_ID = process.env.SC_CLIENT_ID ?? '';
const CLIENT_SECRET = process.env.SC_CLIENT_SECRET ?? '';
const APP_URL = (process.env.APP_URL ?? 'http://localhost:5055').replace(/\/+$/, '');
const APP_NAME = process.env.APP_NAME ?? 'Example app';
const PORT = Number(new URL(APP_URL).port || 5055);
const REDIRECT = `${APP_URL}/auth/callback`;

const pending = new Map(); // state -> { verifier, nonce }
const sessions = new Map(); // cookie -> { user, refresh }
const b64 = (b) => b.toString('base64url');
let discovery;
const disc = async () =>
  (discovery ??= await (await fetch(`${ISSUER}/.well-known/openid-configuration`)).json());

const readBody = (req) =>
  new Promise((ok) => {
    let b = '';
    req.on('data', (c) => (b += c));
    req.on('end', () => ok(new URLSearchParams(b)));
  });

/** Checks an ES256 token against SampConnect's published keys (no libraries needed). */
async function verifyJwt(token, typ) {
  const [h, p, sig] = token.split('.');
  const header = JSON.parse(Buffer.from(h, 'base64url'));
  const claims = JSON.parse(Buffer.from(p, 'base64url'));
  if (header.alg !== 'ES256' || header.typ !== typ) throw new Error('Wrong token type');
  const { keys } = await (await fetch((await disc()).jwks_uri)).json();
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('Unknown signing key');
  const ok = verify(
    'sha256',
    Buffer.from(`${h}.${p}`),
    { key: createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' },
    Buffer.from(sig, 'base64url'),
  );
  if (!ok || claims.iss !== ISSUER || claims.aud !== CLIENT_ID) throw new Error('Bad token');
  if (claims.exp * 1000 < Date.now()) throw new Error('Expired token');
  return claims;
}

const page = (body) =>
  `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><title>${APP_NAME}</title>
<body style="font-family:system-ui;background:#0f172a;color:#e2e8f0;display:grid;place-items:center;min-height:100vh;margin:0">
<div style="background:#1e293b;padding:32px 40px;border-radius:20px;max-width:440px;box-shadow:0 20px 50px #0008">${body}</div>`;

createServer(async (req, res) => {
  const url = new URL(req.url, APP_URL);
  const cookie = /sid=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];
  const s = cookie && sessions.get(cookie);
  try {
    if (url.pathname === '/auth/sampconnect') {
      // Third-party initiated login (SampConnect's Open button lands here).
      const d = await disc();
      const verifier = b64(randomBytes(32));
      const state = b64(randomBytes(16));
      const nonce = b64(randomBytes(16));
      pending.set(state, { verifier, nonce });
      const a = new URL(d.authorization_endpoint);
      a.search = new URLSearchParams({
        client_id: CLIENT_ID,
        redirect_uri: REDIRECT,
        response_type: 'code',
        scope: 'openid profile email offline_access',
        state,
        nonce,
        code_challenge: b64(createHash('sha256').update(verifier).digest()),
        code_challenge_method: 'S256',
      }).toString();
      res.writeHead(302, { location: a.toString() }).end();
      return;
    }
    if (url.pathname === '/auth/callback') {
      const p = pending.get(url.searchParams.get('state'));
      pending.delete(url.searchParams.get('state'));
      if (url.searchParams.get('error') || !p) {
        res.end(
          page(
            `<h2>Sign-in refused</h2><p>${url.searchParams.get('error_description') ?? 'Unknown state'}</p>`,
          ),
        );
        return;
      }
      if (url.searchParams.get('iss') !== ISSUER) throw new Error('Wrong issuer');
      const d = await disc();
      const t = await (
        await fetch(d.token_endpoint, {
          method: 'POST',
          headers: {
            'content-type': 'application/x-www-form-urlencoded',
            authorization: `Basic ${Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString('base64')}`,
          },
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            code: url.searchParams.get('code'),
            redirect_uri: REDIRECT,
            code_verifier: p.verifier,
          }),
        })
      ).json();
      if (!t.access_token) throw new Error(t.error_description ?? 'Token exchange failed');
      const user = await (
        await fetch(d.userinfo_endpoint, { headers: { authorization: `Bearer ${t.access_token}` } })
      ).json();
      const sid = b64(randomBytes(16));
      sessions.set(sid, { user, refresh: t.refresh_token, idToken: t.id_token });
      res
        .writeHead(302, {
          location: '/',
          'set-cookie': `sid=${sid}; HttpOnly; SameSite=Lax; Path=/`,
        })
        .end();
      return;
    }
    if (url.pathname === '/sso/launch' && req.method === 'POST') {
      // Signed launch: SampConnect's launch page POSTs a one-minute token. Confirm it with
      // SampConnect (it works once), then start this app's own session.
      const token = (await readBody(req)).get('sampconnect_token') ?? '';
      const d = await disc();
      const r = await fetch(d.sampconnect_launch_verify_endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token }),
      });
      const user = await r.json();
      if (!r.ok || user.aud !== CLIENT_ID) throw new Error(user.error_description ?? 'Refused');
      const sid = b64(randomBytes(16));
      sessions.set(sid, { user, via: 'signed launch' });
      res
        .writeHead(303, {
          location: '/',
          'set-cookie': `sid=${sid}; HttpOnly; SameSite=Lax; Path=/`,
        })
        .end();
      return;
    }
    if (url.pathname === '/backchannel' && req.method === 'POST') {
      // Back-channel logout: SampConnect says this person signed out (or lost access).
      const claims = await verifyJwt((await readBody(req)).get('logout_token') ?? '', 'logout+jwt');
      for (const [k, v] of sessions) if (v.user.sub === claims.sub) sessions.delete(k);
      console.log(`Signed out ${claims.sub} (back-channel logout)`);
      res.writeHead(200).end();
      return;
    }
    if (url.pathname === '/logout' && s) {
      if (!s.idToken) {
        sessions.delete(cookie);
        res.writeHead(302, { location: '/', 'set-cookie': 'sid=; Max-Age=0; Path=/' }).end();
        return;
      }
      sessions.delete(cookie);
      const d = await disc();
      const l = new URL(d.end_session_endpoint);
      l.search = new URLSearchParams({ id_token_hint: s.idToken, client_id: CLIENT_ID }).toString();
      res.writeHead(302, { location: l.toString(), 'set-cookie': 'sid=; Max-Age=0; Path=/' }).end();
      return;
    }
    res.end(
      s
        ? page(
            `<p style="color:#4ade80;font-weight:600;margin:0">✓ Signed in with SampConnect</p>
<h1 style="margin:8px 0 4px">${APP_NAME}</h1>
<p style="margin:0 0 16px;color:#94a3b8">Welcome, <b style="color:#fff">${s.user.name}</b><br>${s.user.email}<br>${s.user.org_name} · ${s.user.role}</p>
<p style="color:#94a3b8;font-size:13px">No second password: this session came from SampConnect ${s.via === 'signed launch' ? 'signed launch (one-minute token, confirmed once)' : 'single sign-on (OpenID Connect, PKCE)'}.</p>
<a href="/logout" style="color:#93c5fd">Sign out</a>`,
          )
        : page(
            `<h1>${APP_NAME}</h1><p><a href="/auth/sampconnect" style="color:#93c5fd">Sign in with SampConnect</a></p>`,
          ),
    );
  } catch (e) {
    res.statusCode = 500;
    res.end(page(`<h2>Error</h2><p>${e.message}</p>`));
  }
}).listen(PORT, () => console.log(`${APP_NAME} on ${APP_URL}`));
