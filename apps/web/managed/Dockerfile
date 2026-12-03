ARG NODE_IMAGE=node:24-bookworm-slim
FROM ${NODE_IMAGE} AS dependencies
WORKDIR /opt/jx/distribution
COPY distribution/package.json distribution/package-lock.json distribution/.npmrc ./
COPY distribution/vendor ./vendor
RUN npm ci --ignore-scripts --no-fund --no-audit && node -e "require('node-pty'); require('koffi')"
FROM dependencies AS build
# 会话预设：presets.mjs 按仓库里的相对位置引用发行目录的 scripts/preset-rows.mjs（压缩的参数只写在那里），
# 所以两个文件照仓库的目录关系放。生成的 presets.yml 要放在发行目录里：预设里的 !!js 从补丁所在的位置找包。
COPY distribution/scripts/preset-rows.mjs ./scripts/preset-rows.mjs
COPY apps/web/managed/presets.mjs /opt/jx/apps/web/managed/presets.mjs
RUN node /opt/jx/apps/web/managed/presets.mjs managed/presets.yml
COPY apps/web/managed/adapter.mjs /opt/jx/distribution/managed-src/adapter.mjs
RUN npm exec --yes --package=esbuild@0.25.12 -- esbuild managed-src/adapter.mjs --bundle --platform=node --format=esm --packages=external --alias:@jx/pinned-profile=./node_modules/@deepseek-ai/dsh-llm-pi-ai/src/config.ts --outfile=managed/adapter.mjs
COPY apps/web/managed/connectors.mjs /opt/jx/apps/web/managed/connectors.mjs
COPY plugins/mcp-apps/src/host/tool-names.ts /opt/jx/plugins/mcp-apps/src/host/tool-names.ts
RUN npm exec --yes --package=esbuild@0.25.12 -- esbuild /opt/jx/apps/web/managed/connectors.mjs --bundle --platform=node --format=esm --packages=external --outfile=managed/connectors.mjs
FROM dependencies
COPY --from=build /opt/jx/distribution/managed /opt/jx/distribution/managed
COPY distribution/bin ./bin
COPY distribution/patches ./patches
# 冒烟（smoke.mjs）从这里取压缩的参数，核对 presets.yml 和运行中实例的预设。
COPY distribution/scripts/preset-rows.mjs ./scripts/preset-rows.mjs
COPY apps/web/start.sh /opt/jx/apps/web/start.sh
COPY apps/web/managed/host.yml apps/web/managed/start.mjs /opt/jx/distribution/managed/
RUN mkdir -p /etc/jiangxin && echo '{"connectors":[]}' > /etc/jiangxin/connectors.json
USER node
ENTRYPOINT ["node", "/opt/jx/distribution/managed/start.mjs"]
