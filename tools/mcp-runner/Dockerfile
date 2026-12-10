FROM node:24-bookworm-slim

# 安装 Python 3 与 uv（提供 uvx 运行环境），与 Node 24（提供 npx 运行环境）共存于非特权沙箱容器
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates python3 python3-venv curl \
  && curl -LsSf https://astral.sh/uv/install.sh | env UV_INSTALL_DIR=/usr/local/bin sh \
  && apt-get purge -y --auto-remove curl \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd --gid 10001 jxrunner \
  && useradd --uid 10001 --gid 10001 --create-home --shell /usr/sbin/nologin jxrunner \
  && mkdir -p /app /tmp/jx-mcp-runner \
  && chown -R 10001:10001 /app /tmp/jx-mcp-runner

WORKDIR /app
COPY --chown=10001:10001 runner-pool.mjs server.mjs ./

USER 10001:10001
ENV MCP_RUNNER_HOST=0.0.0.0 \
    MCP_RUNNER_PORT=7085 \
    MCP_RUNNER_WORK_DIR=/tmp/jx-mcp-runner \
    MCP_RUNNER_IDLE_TIMEOUT_MS=900000

EXPOSE 7085
CMD ["node", "/app/server.mjs"]
