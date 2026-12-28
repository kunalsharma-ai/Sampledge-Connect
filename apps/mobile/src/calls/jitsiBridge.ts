/**
 * Runs inside the Jitsi page on the phone (WebView). Jitsi's external API posts its events to
 * `window.parent`, which for a top-level page is the page itself: this answers Jitsi's
 * "__ready__" handshake once per id and forwards event names to the app.
 */
export const JITSI_BRIDGE_SCRIPT = `(function () {
  if (window.__sampconnectBridge) return;
  window.__sampconnectBridge = true;
  var echoed = {};
  window.addEventListener('message', function (e) {
    var m = e.data;
    try { if (typeof m === 'string') m = JSON.parse(m); } catch (_) { return; }
    if (!m || m.postis !== true || typeof m.scope !== 'string') return;
    if (m.scope.indexOf('jitsi_meet_external_api') !== 0) return;
    if (m.method === '__ready__') {
      if (echoed[m.params]) return;
      echoed[m.params] = true;
      window.postMessage(JSON.stringify({ postis: true, scope: m.scope, method: '__ready__', params: m.params }), '*');
      return;
    }
    if (m.method === 'message' && m.params && m.params.type === 'event') {
      var name = (m.params.data && m.params.data.name) || m.params.name;
      if (name && window.ReactNativeWebView)
        window.ReactNativeWebView.postMessage(JSON.stringify({ sampconnect: 'jitsi', event: name }));
    }
  });
})(); true;`;

/** Reads a message the bridge sent; the Jitsi event name, or null. */
export function bridgeEvent(data: string): string | null {
  try {
    const m = JSON.parse(data) as { sampconnect?: unknown; event?: unknown };
    return m.sampconnect === 'jitsi' && typeof m.event === 'string' ? m.event : null;
  } catch {
    return null;
  }
}

/**
 * What the voice script in our own Jitsi page says (deploy/jitsi/sampconnect-voice.js): it is
 * there, or an effect failed to start. Null for anything else.
 */
export function bridgeVoice(data: string): 'ready' | 'failed' | null {
  try {
    const m = JSON.parse(data) as { sampconnect?: unknown; error?: unknown };
    if (m.sampconnect === 'voice-ready') return 'ready';
    return m.sampconnect === 'voice-state' && m.error ? 'failed' : null;
  } catch {
    return null;
  }
}

export interface JitsiCamera {
  /** False: this Jitsi server doesn't have SampConnect's camera script (yet). */
  ready: boolean;
  /** My camera is on in the call. */
  on: boolean;
  /** 'searching': no face in the picture; 'unavailable': this phone can't follow faces here. */
  face: string;
  failed: boolean;
}
export const NO_JITSI_CAMERA: JitsiCamera = { ready: false, on: false, face: 'off', failed: false };

/** What the camera script in the page says (deploy/jitsi/sampconnect-camera.js), or null. */
export function bridgeCamera(data: string): JitsiCamera | null {
  try {
    const m = JSON.parse(data) as Record<string, unknown>;
    if (m.sampconnect === 'camera-ready') return { ...NO_JITSI_CAMERA, ready: true };
    if (m.sampconnect !== 'camera-state') return null;
    return { ready: true, on: m.on === true, face: String(m.face), failed: !!m.error };
  } catch {
    return null;
  }
}

/** Script that hands a voice or camera message to the page. */
export const pageMessageScript = (message: object): string =>
  `window.postMessage(${JSON.stringify(message)}, '*'); true;`;
