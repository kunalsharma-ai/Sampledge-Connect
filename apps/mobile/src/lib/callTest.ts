/**
 * "Test calls" on the phone. Same steps as the web app (apps/web/lib/call-test.ts): the server's
 * checks, then a real connection from this phone and network to a private test room.
 */
import { Room, RoomEvent } from 'livekit-client';
import {
  advertisedCallAddress,
  nodeIpCheck,
  type CallDiagnosticCheck,
  type CallDiagnosticSession,
  type CallServerDiagnostics,
} from '@sampledge/contracts';

/**
 * "Test calls" from this device: the server's own checks, then a real connection to a private
 * test room on the call server from this network. Each step says what was found and, when it
 * fails, what to change. Nothing here is simulated: it is the same connection a call makes.
 */
export interface DeviceCheck extends CallDiagnosticCheck {
  running?: boolean;
}

type Update = (checks: DeviceCheck[]) => void;

const PRIVATE_IP = /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|fc|fd|::1)/i;

interface Route {
  address: string;
  port: number;
  protocol: string;
  type: string;
}

/** The address and transport the browser actually uses to reach the call server. */
async function selectedRoute(room: Room): Promise<Route | null> {
  const pcm = (
    room as unknown as {
      engine?: {
        pcManager?: Record<string, { getStats?: () => Promise<RTCStatsReport> | undefined }>;
      };
    }
  ).engine?.pcManager;
  for (const t of ['publisher', 'subscriber']) {
    const stats = await pcm?.[t]?.getStats?.();
    if (!stats) continue;
    let pairId = '';
    const pairs = new Map<string, RTCIceCandidatePairStats>();
    const remotes = new Map<string, Record<string, unknown>>();
    stats.forEach((v: Record<string, unknown>) => {
      if (v.type === 'transport' && v.selectedCandidatePairId)
        pairId = String(v.selectedCandidatePairId);
      if (v.type === 'candidate-pair') {
        pairs.set(String(v.id), v as unknown as RTCIceCandidatePairStats);
        if (!pairId && (v.selected || v.nominated) && v.state === 'succeeded')
          pairId = String(v.id);
      }
      if (v.type === 'remote-candidate') remotes.set(String(v.id), v);
    });
    const pair = pairs.get(pairId);
    const rc = pair ? remotes.get(pair.remoteCandidateId) : undefined;
    if (rc)
      return {
        address: String(rc.address ?? rc.ip ?? ''),
        port: Number(rc.port ?? 0),
        protocol: String(rc.protocol ?? ''),
        type: String(rc.candidateType ?? ''),
      };
  }
  return null;
}

async function connect(
  s: CallDiagnosticSession,
  policy: RTCIceTransportPolicy,
): Promise<{ room: Room; signalled: boolean; error: Error | null; advertised: string | null }> {
  const room = new Room();
  let signalled = false;
  // The address the call server tells devices to send media to (node_ip), from the TURN URLs
  // in its join response. Read on signalling, so it is known even when media then fails.
  let advertised: string | null = null;
  room.on(RoomEvent.SignalConnected, () => {
    signalled = true;
    const join = (
      room as unknown as {
        engine?: { latestJoinResponse?: { iceServers?: { urls?: string[] }[] } };
      }
    ).engine?.latestJoinResponse;
    advertised = advertisedCallAddress((join?.iceServers ?? []).flatMap((s) => s.urls ?? []));
  });
  try {
    await room.connect(s.url, s.token, {
      autoSubscribe: false,
      peerConnectionTimeout: 12_000,
      websocketTimeout: 10_000,
      maxRetries: 0,
      rtcConfig: { iceTransportPolicy: policy },
    });
    return { room, signalled: true, error: null, advertised };
  } catch (e) {
    await room.disconnect().catch(() => undefined);
    return {
      room,
      signalled,
      error: e instanceof Error ? e : new Error(String(e)),
      advertised,
    };
  }
}

export interface CallTestApi {
  callDiagnostics(): Promise<CallServerDiagnostics>;
  callDiagnosticSession(): Promise<CallDiagnosticSession>;
}

/** The page's own host on the web preview; phones have none. */
const pageHost = (): string | null =>
  typeof location !== 'undefined' && location.hostname ? location.hostname : null;

export async function runCallTest(api: CallTestApi, update: Update): Promise<DeviceCheck[]> {
  const checks: DeviceCheck[] = [];
  const set = (c: DeviceCheck) => {
    const i = checks.findIndex((x) => x.id === c.id);
    if (i >= 0) checks[i] = c;
    else checks.push(c);
    update([...checks]);
  };
  const step = (id: string, label: string) =>
    set({ id, label, status: 'skip', detail: 'Checking…', running: true });

  // 1. The server's own view.
  step('server-checks', 'Server setup');
  let server: CallServerDiagnostics | null = null;
  try {
    server = await api.callDiagnostics();
    checks.splice(
      checks.findIndex((c) => c.id === 'server-checks'),
      1,
    );
    for (const c of server.checks) set(c);
  } catch (e) {
    set({
      id: 'server-checks',
      label: 'Server setup',
      status: 'fail',
      detail: `Couldn’t ask the server (${e instanceof Error ? e.message : 'error'}).`,
    });
    return checks;
  }

  // 2. Microphone and camera on this device.
  step('devices', 'Microphone and camera');
  try {
    if (!navigator.mediaDevices?.getUserMedia)
      throw Object.assign(new Error('insecure'), { name: 'SecurityError' });
    const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
    mic.getTracks().forEach((t) => t.stop());
    let camera = 'and camera work';
    try {
      const cam = await navigator.mediaDevices.getUserMedia({ video: true });
      cam.getTracks().forEach((t) => t.stop());
    } catch {
      camera = 'works; the camera isn’t available (voice calls are fine)';
    }
    set({
      id: 'devices',
      label: 'Microphone and camera',
      status: 'ok',
      detail: `The microphone ${camera}.`,
    });
  } catch (e) {
    const name = (e as Error).name;
    set({
      id: 'devices',
      label: 'Microphone and camera',
      status: 'fail',
      detail:
        name === 'NotAllowedError'
          ? 'This browser blocked the microphone for SampConnect.'
          : name === 'NotFoundError'
            ? 'No microphone was found on this device.'
            : name === 'SecurityError'
              ? 'The browser only allows the microphone on https:// sites.'
              : `The microphone couldn’t start (${(e as Error).message}).`,
      fix:
        name === 'NotAllowedError'
          ? 'Open the phone’s Settings → SampConnect and allow Microphone and Camera.'
          : name === 'SecurityError'
            ? 'Use the SampConnect app (a development or store build), not Expo Go.'
            : 'Plug in or turn on a microphone, or check the system’s privacy settings.',
    });
  }

  if (server.engine !== 'livekit') {
    if (server.engine === 'jitsi')
      set({
        id: 'media',
        label: 'Call connection from this device',
        status: 'skip',
        detail: 'Calls run on Jitsi Meet, which tests its own connection when a call opens.',
      });
    return checks;
  }

  // 3. A real connection to a private test room.
  step('signalling', 'Call signalling from this device');
  let session: CallDiagnosticSession;
  try {
    session = await api.callDiagnosticSession();
  } catch (e) {
    set({
      id: 'signalling',
      label: 'Call signalling from this device',
      status: 'fail',
      detail: e instanceof Error ? e.message : 'The server couldn’t open a test room.',
    });
    return checks;
  }
  if (
    typeof location !== 'undefined' &&
    location.protocol === 'https:' &&
    session.url.startsWith('ws:')
  ) {
    set({
      id: 'signalling',
      label: 'Call signalling from this device',
      status: 'fail',
      detail: `The call address ${session.url} isn’t secure (ws://), and browsers block it on an https:// site.`,
      fix: 'Use wss:// and your SampConnect domain in Integrations → Calls (LiveKit).',
    });
    return checks;
  }

  const first = await connect(session, 'all');
  if (!first.signalled) {
    set({
      id: 'signalling',
      label: 'Call signalling from this device',
      status: 'fail',
      detail: `Couldn’t open the call connection to ${session.url}/rtc (${first.error?.message ?? 'no answer'}).`,
      fix: 'In Nginx Proxy Manager, edit the proxy host for this domain: Forward to http samp-connect port 80 and switch on Websockets Support. With your own nginx, pass the Upgrade and Connection headers. Also check that the livekit container is running.',
    });
    return checks;
  }
  set({
    id: 'signalling',
    label: 'Call signalling from this device',
    status: 'ok',
    detail: `Reached the call server at ${session.url}/rtc.`,
  });

  // node_ip must be where the domain points, or media goes to the wrong machine.
  const nodeIp = nodeIpCheck(
    first.advertised,
    session.siteAddresses,
    new URL(session.url).hostname,
  );
  if (nodeIp) set(nodeIp);

  step('media', 'Audio and video path');
  if (first.error) {
    set({
      id: 'media',
      label: 'Audio and video path',
      status: 'fail',
      detail:
        'Signalling works, but audio and video can’t reach the call server from this network. This is what makes calls hang on “Connecting” and drop.',
      fix: 'Open these ports in the server firewall and in your cloud provider’s firewall or security group: TCP 7881, UDP 7882, UDP 3478 and UDP 30000-30100. Check that node_ip in environment/livekit.env is the server’s public IP, then run docker compose up -d. Don’t put a UDP “stream” proxy in front of them.',
    });
  } else {
    const route = await selectedRoute(first.room);
    const where = route ? `${route.address}:${route.port}` : 'the call server';
    if (route && PRIVATE_IP.test(route.address) && !PRIVATE_IP.test(pageHost() ?? '8.8.8.8'))
      set({
        id: 'media',
        label: 'Audio and video path',
        status: 'warn',
        detail: `Connected through ${where}, a private address. People outside your network won’t connect.`,
        fix: 'Set node_ip in environment/livekit.env to the server’s public IP, then docker compose up -d.',
      });
    else if (route?.type === 'relay')
      set({
        id: 'media',
        label: 'Audio and video path',
        status: 'warn',
        detail: `Connected, but only through the relay (${where}). Direct UDP 7882 and TCP 7881 look blocked from this network, so calls use more server bandwidth.`,
        fix: 'Open UDP 7882 and TCP 7881 in the server and cloud firewalls.',
      });
    else if (route?.protocol === 'tcp')
      set({
        id: 'media',
        label: 'Audio and video path',
        status: 'warn',
        detail: `Connected over TCP (${where}). UDP 7882 seems blocked from this network; calls work but can lag on weak connections.`,
        fix: 'Open UDP 7882 in the server and cloud firewalls.',
      });
    else
      set({
        id: 'media',
        label: 'Audio and video path',
        status: 'ok',
        detail: `Audio and video connect directly over ${route?.protocol?.toUpperCase() || 'UDP'}${route ? ` to ${where}` : ''}.`,
      });

    // 4. Send real audio for a moment.
    step('publish', 'Sending your audio');
    try {
      await first.room.localParticipant.setMicrophoneEnabled(true);
      await new Promise((r) => setTimeout(r, 1500));
      set({
        id: 'publish',
        label: 'Sending your audio',
        status: 'ok',
        detail: 'Your microphone reached the call server.',
      });
    } catch (e) {
      set({
        id: 'publish',
        label: 'Sending your audio',
        status: 'fail',
        detail: `Your audio couldn’t be sent (${e instanceof Error ? e.message : 'error'}).`,
      });
    }
  }
  await first.room.disconnect().catch(() => undefined);

  // 5. The relay, for people behind strict networks.
  step('relay', 'Relay for strict networks (TURN)');
  const relay = await connect(session, 'relay');
  await relay.room.disconnect().catch(() => undefined);
  set(
    relay.error
      ? {
          id: 'relay',
          label: 'Relay for strict networks (TURN)',
          status: first.error ? 'fail' : 'warn',
          detail:
            'The relay didn’t connect. People on hotel, office or mobile networks that block direct connections may not be able to call.',
          fix: 'Open UDP 3478 and UDP 30000-30100 in the server and cloud firewalls; turn.enabled must be true in environment/livekit.env.',
        }
      : {
          id: 'relay',
          label: 'Relay for strict networks (TURN)',
          status: 'ok',
          detail: 'The relay works, so calls connect even from strict networks.',
        },
  );
  return checks;
}
