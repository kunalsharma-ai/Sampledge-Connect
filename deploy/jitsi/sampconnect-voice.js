/**
 * SampConnect voice effects and High noise cancellation inside the Jitsi page.
 *
 * The microphone of a Jitsi call lives in Jitsi's own page, so SampConnect can't reach it from
 * outside. This script (loaded by custom-config.js before Jitsi starts) swaps the sound that is
 * *sent*: Jitsi keeps working with the untouched microphone track (mute, device switch, meters),
 * and only the outgoing sender gets the processed one, made by the same two audio worklets as
 * SampConnect's own calls (/static/voice-effects/*.js, copied from apps/web/public). Everything
 * runs on this device. With Normal voice and noise cancellation below High nothing is touched.
 *
 * SampConnect tells it what to do with
 *   postMessage({ sampconnect: 'voice', params: VoiceDsp | null, denoise: boolean, hold: boolean })
 * and hears back { sampconnect: 'voice-ready' } and { sampconnect: 'voice-state', active, error }.
 * Only the page that embeds this one (or, in the phone app, the page itself) is listened to.
 */
(function () {
  if (window.__sampconnectVoice) return;
  window.__sampconnectVoice = true;
  var AC = window.AudioContext;
  var md = navigator.mediaDevices;
  if (!AC || !md || !window.RTCRtpSender || !window.AudioWorkletNode) return;

  var BASE = '/static/voice-effects/';
  var want = { params: null, denoise: false, hold: false };
  var mics = new WeakSet(); // tracks that came from the microphone
  var raw = new WeakMap(); // sender -> the track Jitsi gave it
  var senders = new Set();
  var ctx = null;
  var loading = null;
  var chain = null; // { track, source, cleaner, engine, dest }

  function tell(m) {
    var text = JSON.stringify(m);
    if (window.parent !== window) window.parent.postMessage(m, '*');
    else if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(text);
  }

  // --- know the microphone when we see it -----------------------------------------------------
  var gum = md.getUserMedia.bind(md);
  md.getUserMedia = function (c) {
    return gum(c).then(function (stream) {
      stream.getAudioTracks().forEach(function (t) {
        mics.add(t);
      });
      return stream;
    });
  };
  var clone = MediaStreamTrack.prototype.clone;
  MediaStreamTrack.prototype.clone = function () {
    var t = clone.call(this);
    if (mics.has(this)) mics.add(t);
    return t;
  };

  // --- senders: Jitsi sees its own track, the network gets ours --------------------------------
  var S = RTCRtpSender.prototype;
  var replace = S.replaceTrack;
  var trackOf = Object.getOwnPropertyDescriptor(S, 'track').get;
  Object.defineProperty(S, 'track', {
    configurable: true,
    enumerable: true,
    get: function () {
      return raw.has(this) ? raw.get(this) : trackOf.call(this);
    },
  });
  S.replaceTrack = function (track) {
    var sender = this;
    if (track && mics.has(track)) {
      raw.set(sender, track);
      senders.add(sender);
      return replace.call(sender, sending(track));
    }
    raw.delete(sender);
    senders.delete(sender);
    return replace.call(sender, track);
  };
  function adopt(sender, track) {
    if (!sender || !track || !mics.has(track)) return;
    raw.set(sender, track);
    senders.add(sender);
    if (active()) apply();
  }
  var P = RTCPeerConnection.prototype;
  var addTrack = P.addTrack;
  P.addTrack = function (track) {
    var sender = addTrack.apply(this, arguments);
    adopt(sender, track);
    return sender;
  };
  var addTransceiver = P.addTransceiver;
  P.addTransceiver = function (track) {
    var t = addTransceiver.apply(this, arguments);
    if (track instanceof MediaStreamTrack) adopt(t.sender, track);
    return t;
  };

  // --- the sound itself --------------------------------------------------------------------------
  function active() {
    return !!want.params || want.denoise || want.hold;
  }
  /** What goes out for this microphone right now. */
  function sending(track) {
    if (!active() || !chain) {
      if (active()) apply();
      return track;
    }
    if (chain.track !== track) {
      drop();
      build(track);
    }
    return chain.dest.stream.getAudioTracks()[0];
  }
  function load() {
    if (loading) return loading;
    ctx = new AC({ latencyHint: 'interactive' });
    loading = Promise.all([
      ctx.audioWorklet.addModule(BASE + 'noise-reducer.js'),
      ctx.audioWorklet.addModule(BASE + 'voice-engine.js'),
    ]).catch(function (e) {
      loading = null;
      throw e;
    });
    return loading;
  }
  /** The browser may keep audio paused until the page was clicked: never send silence then. */
  function running() {
    if (ctx.state === 'running') return Promise.resolve();
    return Promise.race([
      ctx.resume(),
      new Promise(function (_, no) {
        setTimeout(function () {
          no(new Error('audio paused'));
        }, 1500);
      }),
    ]);
  }
  var MONO = {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [1],
    channelCount: 1,
    channelCountMode: 'explicit',
  };
  function build(track) {
    chain = {
      track: track,
      source: ctx.createMediaStreamSource(new MediaStream([track])),
      cleaner: null,
      engine: new AudioWorkletNode(ctx, 'sampconnect-voice-engine', MONO),
      gain: ctx.createGain(),
      dest: ctx.createMediaStreamDestination(),
    };
    chain.engine.connect(chain.gain).connect(chain.dest);
    tune(true);
  }
  function tune(instant) {
    if (!chain) return;
    // The noise reducer is only in the path when it is wanted (it adds a little delay).
    if (want.denoise !== !!chain.cleaner || instant) {
      chain.source.disconnect();
      if (chain.cleaner) chain.cleaner.disconnect();
      chain.cleaner = null;
      if (want.denoise) {
        chain.cleaner = new AudioWorkletNode(ctx, 'sampconnect-noise-reducer', MONO);
        chain.source.connect(chain.cleaner).connect(chain.engine);
      } else chain.source.connect(chain.engine);
    }
    chain.engine.port.postMessage({ params: want.params || {}, instant: true });
    chain.gain.gain.value = want.hold ? 0 : 1;
  }
  function drop() {
    if (!chain) return;
    chain.source.disconnect();
    if (chain.cleaner) chain.cleaner.disconnect();
    chain.engine.disconnect();
    chain.gain.disconnect();
    chain = null;
  }
  function sendAll() {
    var jobs = [];
    senders.forEach(function (s) {
      var mic = raw.get(s);
      if (!mic) return;
      if (mic.readyState === 'ended') return;
      jobs.push(replace.call(s, sending(mic)));
    });
    return Promise.all(jobs);
  }

  var busy = false;
  var again = false;
  function apply() {
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    var on = active();
    var job = on
      ? load()
          .then(running)
          .then(function () {
            var mic = null;
            senders.forEach(function (s) {
              mic = raw.get(s) || mic;
            });
            if (mic && !chain) build(mic);
            else tune(false);
            return sendAll();
          })
      : sendAll().then(drop);
    job
      .then(
        function () {
          tell({ sampconnect: 'voice-state', active: on, error: null });
        },
        function (e) {
          // Couldn't start: the normal microphone keeps going.
          want = { params: null, denoise: false, hold: false };
          return sendAll()
            .then(drop, drop)
            .then(function () {
              tell({
                sampconnect: 'voice-state',
                active: false,
                error: String((e && e.message) || e),
              });
            });
        },
      )
      .then(function () {
        busy = false;
        if (again) {
          again = false;
          apply();
        }
      });
  }

  window.addEventListener('message', function (e) {
    if (e.source !== window.parent) return;
    var m = e.data;
    if (!m || m.sampconnect !== 'voice') return;
    want = {
      params: m.params && typeof m.params === 'object' && m.params.wet > 0 ? m.params : null,
      denoise: m.denoise === true,
      hold: m.hold === true,
    };
    apply();
  });
  // Answer whoever asks later, and say hello now.
  window.addEventListener('message', function (e) {
    if (e.source === window.parent && e.data && e.data.sampconnect === 'voice-hello')
      tell({ sampconnect: 'voice-ready' });
  });
  tell({ sampconnect: 'voice-ready' });
})();
