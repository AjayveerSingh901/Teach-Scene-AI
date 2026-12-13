FROM node:22-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends chromium ffmpeg fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /srv/teachscene
RUN chown node:node .
USER node

COPY --chown=node:node package.json package-lock.json ./
RUN ONNXRUNTIME_NODE_INSTALL_CUDA=skip npm ci

COPY --chown=node:node tsconfig.json ./
COPY --chown=node:node app ./app
COPY --chown=node:node prototype ./prototype
COPY --chown=node:node scripts ./scripts
RUN npm run build && node scripts/build-video.mjs

ENV NODE_ENV=production \
    TEACHSCENE_VIDEO_BUNDLE=/srv/teachscene/dist/video-bundle \
    REMOTION_BROWSER_EXECUTABLE=/usr/bin/chromium
CMD ["npm", "start"]
