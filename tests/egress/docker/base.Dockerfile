# 外联检查的公共底座：Playwright 官方镜像（Ubuntu 24.04 + Node 24.21 + Chromium），
# 加上抓包用的 tcpdump，和让 DSH「默认工作区」在 Linux 上能找到「文稿」目录的 xdg-user-dirs。
FROM mcr.microsoft.com/playwright:v1.64.0-noble
# 只取 Ubuntu 二进制源，忽略上游镜像随 Node 预装的第三方软件源。
RUN sed -Ei 's@^URIs:.*@URIs: https://mirrors.bfsu.edu.cn/ubuntu/@' /etc/apt/sources.list.d/ubuntu.sources \
 && apt-get -o Dir::Etc::sourcelist=/etc/apt/sources.list.d/ubuntu.sources -o Dir::Etc::sourceparts=- -o Acquire::Retries=3 -o Acquire::Languages=none -o Acquire::IndexTargets::deb::DEP-11::DefaultEnabled=false update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends tcpdump xdg-user-dirs \
 && rm -rf /var/lib/apt/lists/* \
 && su pwuser -c 'xdg-user-dirs-update' \
 && su pwuser -c 'test -d /home/pwuser/Documents'
LABEL jx.owner="jiangxin-web-egress"
