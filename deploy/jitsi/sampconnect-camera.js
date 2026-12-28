/**
 * SampConnect face filters, looks and backgrounds inside the Jitsi page.
 *
 * The camera of a Jitsi call lives in Jitsi's own page, so SampConnect can't reach it from
 * outside. This script (loaded by custom-config.js) puts the same camera effects as in
 * SampConnect's own calls (/static/camera-effects/, built from apps/web) on the camera with
 * Jitsi's own effect interface, so the person sees them on their own tile too. Everything runs on
 * this device; the effects are only fetched when the first one is put on.
 *
 * SampConnect tells it what to do with
 *   postMessage({ sampconnect: 'camera', effects: { appearance, worn, saver, background } | null })
 * where background is { mode: 'off' | 'blur' | 'image', image: Blob | 'data:image/…' }, and hears
 * back { sampconnect: 'camera-ready' } and { sampconnect: 'camera-state', on, face, level, error }.
 * Only the page that embeds this one (or, in the phone app, the page itself) is listened to.
 */
(function () {
  if (window.__sampconnectCamera) return;
  window.__sampconnectCamera = true;
  if (!window.VideoFrame || !window.Worker) return;

  var BASE = '/static/camera-effects/';
  var want = null; // what the camera should show, or null
  var engine = null; // promise of the module
  var effect = null;
  var wearing = null; // the Jitsi track that has the effect
  var picture = { from: null, url: undefined };
  var error = null;

  function tell(m) {
    if (window.parent !== window) window.parent.postMessage(m, '*');
    else if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(m));
  }
  function camera() {
    var store = window.APP && window.APP.store;
    var tracks = (store && store.getState()['features/base/tracks']) || [];
    for (var i = 0; i < tracks.length; i++) {
      var t = tracks[i];
      if (t.local && t.mediaType === 'video' && t.videoType !== 'desktop' && t.jitsiTrack) return t;
    }
    return null;
  }

  function pictureUrl(image) {
    if (image === picture.from) return picture.url;
    if (picture.url && picture.url.indexOf('blob:') === 0) URL.revokeObjectURL(picture.url);
    picture.from = image;
    picture.url =
      image instanceof Blob
        ? URL.createObjectURL(image)
        : typeof image === 'string' && image.indexOf('data:image/') === 0
          ? image
          : undefined;
    return picture.url;
  }
  function options(m, none) {
    var b = m.background || {};
    var url = b.mode === 'image' ? pictureUrl(b.image) : undefined;
    return {
      appearance: Object.assign({}, none.appearance, m.appearance),
      worn: m.worn || {},
      saver: m.saver === true,
      background:
        b.mode === 'blur'
          ? { mode: 'blur', blurRadius: 14 }
          : url
            ? { mode: 'image', imagePath: url }
            : { mode: 'off' },
    };
  }

  /** Jitsi refuses a change while another is running: try again a moment later. */
  function put(track, e, tries) {
    return track.setEffect(e).catch(function (why) {
      if (!tries) throw why;
      return new Promise(function (ok) {
        setTimeout(ok, 400);
      }).then(function () {
        return put(track, e, tries - 1);
      });
    });
  }

  var busy = false;
  var again = false;
  function apply() {
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    var now = want;
    var t = camera();
    var track = t && t.jitsiTrack;
    var job;
    if (!now) {
      job = wearing && wearing === track ? put(track, undefined, 3) : Promise.resolve();
      job = job.then(function () {
        wearing = null;
      });
    } else {
      engine = engine || import(BASE + 'engine.js');
      job = engine.then(function (mod) {
        var o = options(now, mod.NO_EFFECTS);
        var updated = Promise.resolve();
        if (effect) updated = effect.update(o);
        else effect = new mod.JitsiCameraEffect(o, BASE + 'vision');
        if (!track || track === wearing) return updated;
        return updated
          .then(function () {
            return put(track, effect, 3);
          })
          .then(function () {
            wearing = track;
          });
      });
    }
    job
      .then(
        function () {
          error = null;
        },
        function (e) {
          engine = effect ? engine : null;
          error = String((e && e.message) || e);
        },
      )
      .then(function () {
        busy = false;
        state();
        if (again) {
          again = false;
          apply();
        }
      });
  }

  var last = '';
  function state() {
    var t = camera();
    var s = effect && want ? effect.status : { face: 'off', level: 'full' };
    var m = {
      sampconnect: 'camera-state',
      on: !!t && !t.muted,
      face: s.face,
      level: s.level,
      error: error,
    };
    var text = JSON.stringify(m);
    if (text === last) return;
    last = text;
    tell(m);
  }
  setInterval(function () {
    var t = camera();
    // The camera was opened (again) as a new track.
    if (want && !error && t && t.jitsiTrack !== wearing) apply();
    state();
  }, 500);

  window.addEventListener('message', function (e) {
    if (e.source !== window.parent) return;
    var m = e.data;
    if (!m) return;
    if (m.sampconnect === 'camera-hello') {
      last = '';
      tell({ sampconnect: 'camera-ready' });
    }
    if (m.sampconnect !== 'camera') return;
    want = m.effects && typeof m.effects === 'object' ? m.effects : null;
    apply();
  });
  tell({ sampconnect: 'camera-ready' });
})();
