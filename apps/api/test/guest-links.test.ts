import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { jwtVerify } from 'jose';
import { SMTPServer } from 'smtp-server';
import type {
  Call,
  CallJoinResponse,
  GuestJoinState,
  GuestMeetingView,
  Meeting,
  MeetingGuestLink,
  OpenInviteJoinResponse,
  OpenInviteView,
  Session,
} from '@sampledge/contracts';
import { GuestsService } from '../src/meetings/guests.service.js';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

const KEY = 'sampledge';
const SECRET = 'test-secret-test-secret-test-secret-1234';

function smtpSink() {
  const inbox: { to: string[]; raw: string }[] = [];
  const server = new SMTPServer({
    authOptional: true,
    disabledCommands: ['STARTTLS'],
    logger: false,
    onData(stream, session, cb) {
      let raw = '';
      stream.on('data', (c: Buffer) => (raw += c.toString('utf8')));
      stream.on('end', () => {
        inbox.push({ to: session.envelope.rcptTo.map((r) => r.address), raw });
        cb();
      });
    },
  });
  return { server, inbox };
}

/** Minimal LiveKit RoomService stand-in. */
function fakeSfu() {
  const rooms = new Map<string, Set<string>>();
  const server: Server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', async () => {
      const method = req.url!.split('/').pop()!;
      try {
        const auth = (req.headers.authorization ?? '').replace('Bearer ', '');
        await jwtVerify(auth, new TextEncoder().encode(SECRET), { issuer: KEY });
      } catch {
        res.writeHead(401).end('{}');
        return;
      }
      const body = JSON.parse(raw || '{}');
      res.setHeader('content-type', 'application/json');
      if (method === 'CreateRoom') {
        rooms.set(body.name, new Set());
        return res.end(JSON.stringify({ name: body.name }));
      }
      if (method === 'ListParticipants')
        return res.end(
          JSON.stringify({
            participants: [...(rooms.get(body.room) ?? [])].map((identity) => ({ identity })),
          }),
        );
      res.end('{}');
    });
  });
  return { server };
}

let h: Harness;
let smtp: ReturnType<typeof smtpSink>;
let sfu: ReturnType<typeof fakeSfu>;
let owner: Session;
let ravi: Session;
let slug: string;

const inMinutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();
const flush = () => h.app.get(GuestsService).flush();
const codeFor = (email: string) => {
  const mails = smtp.inbox.filter((m) => m.to.includes(email));
  const raw = mails.at(-1)?.raw ?? '';
  return /Subject: (\d{6}) is your code/.exec(raw)?.[1] ?? null;
};
const linkToken = (url: string) => /\/join\/m\/([^/?#]+)$/.exec(url)![1]!;

beforeAll(async () => {
  smtp = smtpSink();
  await new Promise<void>((r) => smtp.server.listen(0, '127.0.0.1', r));
  sfu = fakeSfu();
  await new Promise<void>((r) => sfu.server.listen(0, '127.0.0.1', r));
  h = await startHarness({
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: String((smtp.server.server.address() as AddressInfo).port),
    SMTP_FROM: 'Acme Meetings <meetings@acme.test>',
    PUBLIC_WEB_URL: 'https://connect.acme.test',
    FILES_URL_SECRET: 'x'.repeat(40),
    LIVEKIT_PUBLIC_URL: 'ws://rtc.example.test',
    LIVEKIT_API_URL: `http://127.0.0.1:${(sfu.server.address() as AddressInfo).port}`,
    LIVEKIT_API_KEY: KEY,
    LIVEKIT_API_SECRET: SECRET,
  });
  const t = await registerTenant(h);
  slug = t.slug;
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, slug, 'Ravi Kumar');
});
afterAll(async () => {
  await flush().catch(() => undefined);
  // Let fire-and-forget work (meeting cards, pushes) finish before Redis closes.
  await new Promise((r) => setTimeout(r, 500));
  await h?.close();
  await new Promise((r) => smtp.server.close(() => r(undefined)));
  sfu.server.close();
});

describe("a meeting's guest link (anyone with the link)", () => {
  let meeting: Meeting;
  let link: MeetingGuestLink;
  let token: string;
  let personal: string;

  it('gives the organizer one shareable link; attendees can copy it but not change it', async () => {
    meeting = (
      await api<Meeting>(h, 'POST', '/v1/meetings', {
        token: owner.accessToken,
        body: {
          title: 'Proposal walkthrough',
          startsAt: inMinutes(-5),
          endsAt: inMinutes(40),
          attendeeIds: [ravi.user.userId],
          media: 'audio',
        },
      })
    ).body;
    const res = await api<MeetingGuestLink>(
      h,
      'GET',
      `/v1/meetings/${meeting.meetingId}/guest-link`,
      {
        token: owner.accessToken,
      },
    );
    expect(res.status).toBe(200);
    link = res.body;
    // No email code by default (spam folders kept outsiders out); the lobby protects it.
    expect(link).toMatchObject({
      enabled: true,
      verifyEmail: false,
      emailEnabled: true,
      canManage: true,
      admission: 'lobby',
      passcode: null,
      locked: false,
      problems: [],
    });
    expect(link.url).toMatch(/^https:\/\/connect\.acme\.test\/join\/m\/[0-9a-f]{24}\.[\w-]{32}$/);
    token = linkToken(link.url);
    // The organizer can still ask for an email code.
    const verify = await api<MeetingGuestLink>(
      h,
      'PATCH',
      `/v1/meetings/${meeting.meetingId}/guest-link`,
      { token: owner.accessToken, body: { verifyEmail: true } },
    );
    expect(verify.body.verifyEmail).toBe(true);

    const asRavi = await api<MeetingGuestLink>(
      h,
      'GET',
      `/v1/meetings/${meeting.meetingId}/guest-link`,
      {
        token: ravi.accessToken,
      },
    );
    expect(asRavi.body).toMatchObject({ url: link.url, canManage: false });
    const change = await api(h, 'PATCH', `/v1/meetings/${meeting.meetingId}/guest-link`, {
      token: ravi.accessToken,
      body: { enabled: false },
    });
    expect(change.status).toBe(403);
  });

  it('shows an outsider the meeting without an account; forged links are 404', async () => {
    const view = await api<OpenInviteView>(h, 'GET', `/v1/guest-link/${token}`);
    expect(view.status).toBe(200);
    expect(view.body).toMatchObject({
      title: 'Proposal walkthrough',
      media: 'audio',
      status: 'scheduled',
      organizerName: 'Priya Owner',
      organizationName: 'Acme Research',
      verifyEmail: true,
    });
    expect(JSON.stringify(view.body)).not.toContain(ravi.user.userId);
    const forged = token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A');
    expect((await api(h, 'GET', `/v1/guest-link/${forged}`)).status).toBe(404);
    // A guest's personal link token isn't a meeting link.
    expect((await api(h, 'GET', `/v1/guest-link/nonsense`)).status).toBe(404);
  });

  it('emails a one-time code and only lets the right code in', async () => {
    const body = { name: 'Zara Client', email: 'Zara@Outside.example' };
    const noCode = await api(h, 'POST', `/v1/guest-link/${token}/join`, { body });
    expect(noCode.status).toBe(400);

    const sent = await api(h, 'POST', `/v1/guest-link/${token}/code`, { body });
    expect(sent.status).toBe(200);
    const code = codeFor('zara@outside.example');
    expect(code).toMatch(/^\d{6}$/);

    const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0');
    const bad = await api(h, 'POST', `/v1/guest-link/${token}/join`, {
      body: { ...body, code: wrong },
    });
    expect(bad.status).toBe(400);
    expect(JSON.stringify(bad.body)).toContain("isn't right");

    const ok = await api<OpenInviteJoinResponse>(h, 'POST', `/v1/guest-link/${token}/join`, {
      body: { ...body, code },
    });
    expect(ok.status).toBe(200);
    personal = ok.body.token;
    expect(ok.body.url).toBe(`https://connect.acme.test/join/${personal}`);
    // The code is used up.
    const again = await api(h, 'POST', `/v1/guest-link/${token}/join`, { body: { ...body, code } });
    expect(again.status).toBe(400);

    const m = (
      await api<Meeting>(h, 'GET', `/v1/meetings/${meeting.meetingId}`, {
        token: owner.accessToken,
      })
    ).body;
    expect(m.guests).toEqual([
      expect.objectContaining({
        email: 'zara@outside.example',
        name: 'Zara Client',
        via: 'link',
        emailVerified: true,
      }),
    ]);
    // They also get the normal invitation with the calendar file and their own link.
    await flush();
    const invite = smtp.inbox.find(
      (x) => x.to.includes('zara@outside.example') && x.raw.includes('Subject: Invitation'),
    );
    expect(invite).toBeTruthy();
  });

  it('then works like any guest: lobby, admitted by someone in the call, voice join', async () => {
    const view = await api<GuestMeetingView>(h, 'GET', `/v1/guest/${personal}`);
    expect(view.body.guest).toMatchObject({ name: 'Zara Client', email: 'zara@outside.example' });
    const started = await api<CallJoinResponse>(
      h,
      'POST',
      `/v1/conversations/${meeting.conversationId}/calls`,
      { token: owner.accessToken, body: { media: 'audio' } },
    );
    const call: Call = started.body.call;
    const asked = await api<GuestJoinState>(h, 'POST', `/v1/guest/${personal}/lobby`, {
      body: { name: 'Zara Client' },
    });
    expect(asked.body.state).toBe('waiting');
    const guestId = view.body.guest.guestId;
    const admit = await api<Call>(h, 'POST', `/v1/calls/${call.callId}/lobby/${guestId}/admit`, {
      token: owner.accessToken,
    });
    expect(admit.status).toBe(200);
    const state = await api<GuestJoinState>(h, 'GET', `/v1/guest/${personal}/lobby`);
    expect(state.body.state).toBe('admitted');
    expect(state.body.join?.token).toBeTruthy();
  });

  it('refuses people who have an account in the organization', async () => {
    const res = await api(h, 'POST', `/v1/guest-link/${token}/code`, {
      body: { name: 'Ravi', email: `ravi.kumar@${slug}.test` },
    });
    expect(res.status).toBe(409);
    expect(JSON.stringify(res.body)).toContain('Sign in');
  });

  it('can skip email codes, but never hands out a personally invited guest', async () => {
    const off = await api<MeetingGuestLink>(
      h,
      'PATCH',
      `/v1/meetings/${meeting.meetingId}/guest-link`,
      {
        token: owner.accessToken,
        body: { verifyEmail: false },
      },
    );
    expect(off.body.verifyEmail).toBe(false);
    expect((await api<OpenInviteView>(h, 'GET', `/v1/guest-link/${token}`)).body.verifyEmail).toBe(
      false,
    );
    const quick = await api<OpenInviteJoinResponse>(h, 'POST', `/v1/guest-link/${token}/join`, {
      body: { name: 'Sam Vendor', email: 'sam@vendor.example' },
    });
    expect(quick.status).toBe(200);

    await api(h, 'PATCH', `/v1/meetings/${meeting.meetingId}`, {
      token: owner.accessToken,
      body: { addGuests: [{ email: 'vip@client.example', name: 'VIP' }] },
    });
    const steal = await api(h, 'POST', `/v1/guest-link/${token}/join`, {
      body: { name: 'Not VIP', email: 'vip@client.example' },
    });
    expect(steal.status).toBe(409);
    expect(JSON.stringify(steal.body)).toContain('invitation email');
  });

  it('a new link kills the old one, and a link switched off is 404', async () => {
    const fresh = await api<MeetingGuestLink>(
      h,
      'PATCH',
      `/v1/meetings/${meeting.meetingId}/guest-link`,
      {
        token: owner.accessToken,
        body: { reset: true },
      },
    );
    expect(fresh.body.url).not.toBe(link.url);
    expect((await api(h, 'GET', `/v1/guest-link/${token}`)).status).toBe(404);
    const next = linkToken(fresh.body.url);
    expect((await api(h, 'GET', `/v1/guest-link/${next}`)).status).toBe(200);

    await api(h, 'PATCH', `/v1/meetings/${meeting.meetingId}/guest-link`, {
      token: owner.accessToken,
      body: { enabled: false },
    });
    expect((await api(h, 'GET', `/v1/guest-link/${next}`)).status).toBe(404);
    const ravis = await api(h, 'GET', `/v1/meetings/${meeting.meetingId}/guest-link`, {
      token: ravi.accessToken,
    });
    expect(ravis.status).toBe(403);
  });

  it('a recurring meeting has one link that opens the meeting happening now', async () => {
    const created = await api<Meeting>(h, 'POST', '/v1/meetings', {
      token: owner.accessToken,
      body: {
        title: 'Weekly client sync',
        attendeeIds: [ravi.user.userId],
        startsAt: inMinutes(-10),
        endsAt: inMinutes(20),
        recurrence: { frequency: 'weekly', endsAfter: 4 },
      },
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const series = created.body;
    expect(series.series).toBeTruthy();
    const l = (
      await api<MeetingGuestLink>(h, 'GET', `/v1/meetings/${series.meetingId}/guest-link`, {
        token: owner.accessToken,
      })
    ).body;
    await api(h, 'PATCH', `/v1/meetings/${series.meetingId}/guest-link`, {
      token: owner.accessToken,
      body: { verifyEmail: false },
    });
    const t = linkToken(l.url);
    const j = await api<OpenInviteJoinResponse>(h, 'POST', `/v1/guest-link/${t}/join`, {
      body: { name: 'Lee', email: 'lee@client.example' },
    });
    expect(j.status).toBe(200);
    const v = await api<GuestMeetingView>(h, 'GET', `/v1/guest/${j.body.token}`);
    expect(v.body.meetingId).toBe(series.meetingId);
    // Today's meeting of the series, not next week's: the guest can join now.
    const st = (await api<GuestJoinState>(h, 'GET', `/v1/guest/${j.body.token}/lobby`)).body.state;
    expect(['not_started', 'ready']).toContain(st);
    await flush();
  });

  describe('guest access: passcode, lock, straight in, accept from the email', () => {
    let m: Meeting;
    let t: string;
    const patch = (body: object) =>
      api<MeetingGuestLink>(h, 'PATCH', `/v1/meetings/${m.meetingId}/guest-link`, {
        token: owner.accessToken,
        body,
      });

    it('asks for the passcode when one is set, and tells guests clearly when it is wrong', async () => {
      m = (
        await api<Meeting>(h, 'POST', '/v1/meetings', {
          token: owner.accessToken,
          body: {
            title: 'Supplier review',
            startsAt: inMinutes(-5),
            endsAt: inMinutes(40),
            attendeeIds: [ravi.user.userId],
            media: 'video',
          },
        })
      ).body;
      const l = (
        await api<MeetingGuestLink>(h, 'GET', `/v1/meetings/${m.meetingId}/guest-link`, {
          token: owner.accessToken,
        })
      ).body;
      t = linkToken(l.url);
      expect((await patch({ passcode: 'ab' })).status).toBe(400);
      const set = await patch({ passcode: 'K7Q2PX' });
      expect(set.body.passcode).toBe('K7Q2PX');
      const view = (await api<OpenInviteView>(h, 'GET', `/v1/guest-link/${t}`)).body;
      expect(view).toMatchObject({ passcodeRequired: true, locked: false, admission: 'lobby' });
      // The passcode itself is never shown to outsiders.
      expect(JSON.stringify(view)).not.toContain('K7Q2PX');

      const who = { name: 'Gina Gmail', email: 'gina.outside@gmail.com' };
      const none = await api(h, 'POST', `/v1/guest-link/${t}/join`, { body: who });
      expect(none.status).toBe(400);
      expect(JSON.stringify(none.body)).toContain('passcode');
      const wrong = await api(h, 'POST', `/v1/guest-link/${t}/join`, {
        body: { ...who, passcode: 'NOPE11' },
      });
      expect(wrong.status).toBe(400);
      expect(JSON.stringify(wrong.body)).toContain("isn't right");
      // Any email provider works; letters are not case-sensitive.
      const ok = await api<OpenInviteJoinResponse>(h, 'POST', `/v1/guest-link/${t}/join`, {
        body: { ...who, passcode: 'k7q2px' },
      });
      expect(ok.status).toBe(200);
      const zoho = await api(h, 'POST', `/v1/guest-link/${t}/join`, {
        body: { name: 'Zed Zoho', email: 'zed@zohomail.in', passcode: 'K7Q2PX' },
      });
      expect(zoho.status).toBe(200);
    });

    it('a locked meeting lets nobody new in, on the link or from the lobby', async () => {
      const locked = await patch({ locked: true });
      expect(locked.body.locked).toBe(true);
      expect((await api<OpenInviteView>(h, 'GET', `/v1/guest-link/${t}`)).body.locked).toBe(true);
      const refused = await api(h, 'POST', `/v1/guest-link/${t}/join`, {
        body: { name: 'Late', email: 'late@outlook.com', passcode: 'K7Q2PX' },
      });
      expect(refused.status).toBe(409);
      expect(JSON.stringify(refused.body)).toContain('locked');

      // An invited guest can't enter the lobby of the live call either.
      await api(h, 'PATCH', `/v1/meetings/${m.meetingId}`, {
        token: owner.accessToken,
        body: { addGuests: [{ email: 'olivia@outlook.com', name: 'Olivia' }] },
      });
      const fresh = (
        await api<Meeting>(h, 'GET', `/v1/meetings/${m.meetingId}`, { token: owner.accessToken })
      ).body;
      const olivia = fresh.guests!.find((g) => g.email === 'olivia@outlook.com')!;
      const url = (
        await api<{ url: string }>(
          h,
          'GET',
          `/v1/meetings/${m.meetingId}/guests/${olivia.guestId}/link`,
          { token: owner.accessToken },
        )
      ).body.url;
      const personal = url.split('/join/')[1]!;
      await api(h, 'POST', `/v1/conversations/${m.conversationId}/calls`, {
        token: owner.accessToken,
        body: { media: 'video' },
      });
      const asked = await api<GuestJoinState>(h, 'POST', `/v1/guest/${personal}/lobby`, {
        body: { name: 'Olivia' },
      });
      expect(asked.body.state).toBe('locked');

      // "Let in automatically" + unlock: straight into the call, nobody has to press Admit.
      const open = await patch({ locked: false, admission: 'auto' });
      expect(open.body).toMatchObject({ locked: false, admission: 'auto' });
      const view = (await api<GuestMeetingView>(h, 'GET', `/v1/guest/${personal}`)).body;
      expect(view.admission).toBe('auto');
      const inNow = await api<GuestJoinState>(h, 'POST', `/v1/guest/${personal}/lobby`, {
        body: { name: 'Olivia' },
      });
      expect(inNow.body.state).toBe('admitted');
      expect(inNow.body.join?.token).toBeTruthy();
    });

    it('the host can remove a guest from the call', async () => {
      const live = (
        await api<{ call: Call | null }>(
          h,
          'GET',
          `/v1/conversations/${m.conversationId}/calls/active`,
          { token: owner.accessToken },
        )
      ).body.call;
      const callId = live?.callId;
      expect(callId).toBeTruthy();
      const guest = live!.guests?.[0];
      expect(guest).toBeTruthy();
      const res = await api<Call>(
        h,
        'POST',
        `/v1/calls/${callId}/participants/${encodeURIComponent(`guest:${guest!.guestId}`)}/remove`,
        { token: owner.accessToken },
      );
      expect(res.status).toBe(200);
      expect(res.body.guests?.find((g) => g.guestId === guest!.guestId)?.state).toBe('denied');
    });

    it('invitation emails carry Accept / Decline and add-to-calendar links; ?rsvp= answers', async () => {
      await flush();
      const mail = smtp.inbox.find(
        (x) => x.to.includes('olivia@outlook.com') && x.raw.includes('Subject: Invitation'),
      );
      expect(mail).toBeTruthy();
      const raw = mail!.raw.replace(/=\r?\n/g, '').replace(/=3D/g, '=');
      expect(raw).toContain('?rsvp=accepted');
      expect(raw).toContain('?rsvp=declined');
      expect(raw).toContain('calendar.google.com/calendar/render');
      expect(raw).toContain('outlook.live.com/calendar');
    });
  });
});
