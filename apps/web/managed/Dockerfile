ARG NODE_IMAGE=node:24-bookworm-slim
FROM ${NODE_IMAGE} AS dependencies
WORKDIR /opt/jx/distribution
COPY distribution/package.json distribution/package-lock.json distribution/.npmrc ./
COPY distribution/vendor ./vendor
RUN npm ci --ignore-scripts --no-fund --no-audit && node -e "require('node-pty'); require('koffi')"
FROM dependencies AS build
COPY apps/web/managed/presets.mjs /opt/jx/distribution/managed/presets.mjs
RUN node managed/presets.mjs
COPY apps/web/managed/adapter.mjs /opt/jx/distribution/managed-src/adapter.mjs
RUN npm exec --yes --package=esbuild@0.25.12 -- esbuild managed-src/adapter.mjs --bundle --platform=node --format=esm --packages=external --alias:@jx/pinned-profile=./node_modules/@deepseek-ai/dsh-llm-pi-ai/src/config.ts --outfile=managed/adapter.mjs
FROM dependencies
COPY --from=build /opt/jx/distribution/managed /opt/jx/distribution/managed
COPY distribution/bin ./bin
COPY distribution/patches ./patches
COPY apps/web/start.sh /opt/jx/apps/web/start.sh
COPY apps/web/managed/host.yml apps/web/managed/start.mjs /opt/jx/distribution/managed/
USER node
ENTRYPOINT ["node", "/opt/jx/distribution/managed/start.mjs"]
