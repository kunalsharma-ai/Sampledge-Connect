# registry.sampledge.com/samp-intel-ai/jitsi-web:1.0.0 (see docker-compose.yml, docs/jitsi.md).
# Jitsi Meet's web side with SampConnect branding baked in: logo and name, no Jitsi watermark
# or app promotion, no public STUN, gravatar or analytics.
FROM jitsi/web:stable-10314
COPY custom-config.js /config/custom-config.js
COPY custom-interface_config.js /config/custom-interface_config.js
COPY title.html /usr/share/jitsi-meet/title.html
COPY branding/sampconnect-wordmark.svg /usr/share/jitsi-meet/images/watermark.svg
COPY branding/sampconnect-mark.svg /usr/share/jitsi-meet/images/favicon.svg
COPY branding/sampconnect-logo.png /usr/share/jitsi-meet/images/sampconnect-logo.png
COPY branding/sampconnect-logo.png /usr/share/jitsi-meet/images/apple-touch-icon.png
