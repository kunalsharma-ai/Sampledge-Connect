// ---- SampConnect settings (appended to Jitsi's config.js by the container) ----
// Calls are started from SampConnect, which signs every join (JWT), so Jitsi's own welcome
// page, invite dialogs and app promotion are turned off.
config.disableDeepLinking = true;
config.welcomePage = { disabled: true };
config.prejoinConfig = { enabled: false };
config.disableInviteFunctions = true;
config.doNotStoreRoom = true;
config.hideConferenceSubject = true; // SampConnect shows the conversation's name above the call
config.defaultLogoUrl = 'images/watermark.svg';
config.defaultLanguage = 'en';
// Nothing leaves your servers: no gravatar, no analytics, no public STUN, no peer-to-peer
// (every call goes through your own videobridge), no GIPHY.
config.disableThirdPartyRequests = true;
config.analytics = { disabled: true };
config.p2p = { enabled: false };
config.giphy = { enabled: false };
config.feedbackPercentage = 0;
config.disableProfile = true;
config.readOnlyName = true;
config.enableEmailInStats = false;
config.deploymentUrls = {};
// SampConnect handles invites, recording and help; keep the call controls people need.
config.toolbarButtons = [
  'microphone',
  'camera',
  'desktop',
  'sharedvideo',
  'chat',
  'raisehand',
  'reactions',
  'participants-pane',
  'tileview',
  'select-background',
  'noisesuppression',
  'videoquality',
  'fullscreen',
  'toggle-camera',
  'settings',
  'shortcuts',
  'hangup',
];
config.legalUrls = {};
// Share video (docs/calls.md → Share your screen or play a video): YouTube links and direct
// video links (MP4/WebM) play in sync for everyone. Add your own file server's host here so its
// links are accepted.
config.sharedVideoAllowedURLDomains = [
  'youtube.com',
  'www.youtube.com',
  'youtu.be',
  'm.youtube.com',
];
// Screen sharing: smooth enough for a video playing in a shared tab, with its sound.
config.desktopSharingFrameRate = { min: 5, max: 30 };
// Connect back to whichever address the page was opened on (https → wss, http → ws), so the
// same server works behind your TLS proxy and on http://localhost for a local try-out.
config.bosh = '/' + subdir + 'http-bind';
config.websocket =
  (location.protocol === 'https:' ? 'wss://' : 'ws://') +
  location.host +
  '/' +
  subdir +
  'xmpp-websocket';
// HD video (docs/calls.md → Call quality): cameras send 720p (up to 1080p when the camera and
// link allow), every tile gets full resolution in small calls, and the videobridge steps each
// viewer down on a weak connection instead of freezing.
config.resolution = 720;
config.constraints = {
  video: { height: { ideal: 720, max: 1080, min: 240 }, frameRate: { ideal: 30, max: 30 } },
};
config.maxFullResolutionParticipants = -1;
config.videoQuality = Object.assign({}, config.videoQuality, {
  maxBitratesVideo: {
    VP8: { low: 200000, standard: 600000, high: 2500000, fullHd: 4500000 },
    VP9: { low: 100000, standard: 300000, high: 1500000, fullHd: 3000000 },
  },
  minHeightForQualityLvl: { 360: 'standard', 720: 'high', 1080: 'fullHd' },
});
// Voice effects and High noise cancellation (docs/calls.md), and face filters
// (docs/camera-filters.md): must be there before Jitsi opens the
// microphone, so it is written into the page while it is still loading. Jitsi's mobile SDK also
// reads this file, without a page. Jitsi pastes this file into its page inside a script tag, so
// neither tag may appear in one piece here: the browser would misread the rest of the page.
if (typeof document !== 'undefined' && document.readyState === 'loading') {
  document.write('<' + 'script src="/static/voice-effects/sampconnect-voice.js"></' + 'script>');
  document.write('<' + 'script src="/static/camera-effects/sampconnect-camera.js"></' + 'script>');
}
