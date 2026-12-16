FROM node:22-bookworm-slim AS build

ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1
WORKDIR /build

# Root dev dependencies are only needed to compile the Vue renderer.
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund

COPY . .

# The renderer imports vue, vue-router, etc. from app/node_modules, so app
# dependencies must exist before webpack runs. Electron is a devDependency and
# is skipped; the native packages use prebuilt binaries (no install scripts).
WORKDIR /build/app
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

# Generate editor vendor assets and compile the renderer.
WORKDIR /build
RUN npm run prepare-editor && npm run prepare-editor-css && npm run prod

FROM node:22-bookworm-slim

WORKDIR /publii
COPY --from=build /build/app ./

ENV NODE_ENV=production \
    PORT=8080 \
    PUBLII_DATA_DIR=/data

VOLUME /data
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD \
    node -e "fetch('http://127.0.0.1:8080/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "--experimental-sqlite", "server/index.js"]
