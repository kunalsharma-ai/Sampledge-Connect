# registry.sampledge.com/samp-connect/jitsi-web:1.0.0 (see docker-compose.yml, docs/jitsi.md).
# Jitsi Meet's web side with SampConnect branding baked in: logo and name, no Jitsi watermark
# or app promotion, no public STUN, gravatar or analytics. Build from the repository root.

# Face filters and backgrounds for the camera: the engine of the web app, as one module.
FROM node:26.15.0-alpine AS camera
RUN npm install -g pnpm@12.21.0
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages packages
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter @sampledge/web...
COPY apps/web/scripts apps/web/scripts
COPY apps/web/public/vision apps/web/public/vision
COPY apps/web/lib apps/web/lib
RUN pnpm --filter @sampledge/contracts build && cd apps/web \
 && node scripts/copy-vision-assets.mjs && node scripts/build-jitsi-camera.mjs /out \
 && cp -r public/vision /out/vision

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
# Face filters, looks and backgrounds on the camera (docs/camera-filters.md).
COPY --from=camera /out /usr/share/jitsi-meet/static/camera-effects/
COPY deploy/jitsi/sampconnect-camera.js /usr/share/jitsi-meet/static/camera-effects/
