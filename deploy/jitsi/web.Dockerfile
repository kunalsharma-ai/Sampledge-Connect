# registry.sampledge.com/samp-connect/jitsi-web:1.0.0 (see docker-compose.yml, docs/jitsi.md).
# Jitsi Meet's web side with SampConnect branding baked in: logo and name, no Jitsi watermark
# or app promotion, no public STUN, gravatar or analytics. Build from the repository root.
FROM jitsi/web:stable-10314
COPY deploy/jitsi/custom-config.js /config/custom-config.js
COPY deploy/jitsi/custom-interface_config.js /config/custom-interface_config.js
COPY deploy/jitsi/title.html /usr/share/jitsi-meet/title.html
COPY deploy/jitsi/branding/sampconnect-wordmark.svg /usr/share/jitsi-meet/images/watermark.svg
COPY deploy/jitsi/branding/sampconnect-mark.svg /usr/share/jitsi-meet/images/favicon.svg
COPY deploy/jitsi/branding/sampconnect-logo.png /usr/share/jitsi-meet/images/sampconnect-logo.png
COPY deploy/jitsi/branding/sampconnect-logo.png /usr/share/jitsi-meet/images/apple-touch-icon.png
# Voice effects and High noise cancellation inside the Jitsi page: the same worklets as the web app.
COPY apps/web/public/voice-effects/noise-reducer.js apps/web/public/voice-effects/voice-engine.js deploy/jitsi/sampconnect-voice.js /usr/share/jitsi-meet/static/voice-effects/
