# 改自 TencentCloud/CubeSandbox v0.8.0 的 examples/ubuntu-desktop，有改动。
# Apache-2.0，Copyright (C) 2026 Tencent

FROM ghcr.io/tencentcloud/cubesandbox-base:2026.16@sha256:127ca10b571c9790f8f08794fa91196edca86baba69acc86ff9995589bda68aa AS cube

# Playwright 1.56.1 下载的是 Chromium。构建工具只留在本阶段。
FROM cube AS browser
ENV PLAYWRIGHT_BROWSERS_PATH=/tmp/browsers
RUN curl -fsSL --retry 3 https://nodejs.org/dist/v24.14.0/node-v24.14.0-linux-x64.tar.gz -o /tmp/node.tgz \
    && echo "dbf5b8665dec15e59e6359a517fefb47b23fdb9152d8def975b9bca3dfc6d355  /tmp/node.tgz" | sha256sum -c - \
    && tar -xzf /tmp/node.tgz --strip-components=1 -C /usr/local
RUN npm install --prefix /tmp/build --no-fund --no-audit playwright-core@1.56.1 \
    && /tmp/build/node_modules/.bin/playwright-core install --no-shell chromium \
    && mv /tmp/browsers/chromium-1194/chrome-linux /opt/chromium

FROM cube AS desktop-base
ARG APT_MIRROR=https://mirrors.tencent.com/ubuntu
RUN if [ -n "${APT_MIRROR}" ]; then \
        sed -i -e "s|http://archive.ubuntu.com/ubuntu|${APT_MIRROR}|g" \
               -e "s|http://security.ubuntu.com/ubuntu|${APT_MIRROR}|g" /etc/apt/sources.list; \
    fi \
    && apt-get -o Acquire::Retries=3 update \
    && DEBIAN_FRONTEND=noninteractive apt-get -o Acquire::Retries=3 install -y --no-install-recommends \
        xfce4 xfce4-terminal thunar greybird-gtk-theme \
        xserver-xorg-core xserver-xorg-video-dummy x11-xserver-utils x11-utils xvfb xcvt \
        dbus-x11 libgl1-mesa-dri librsvg2-common \
        x11vnc novnc websockify xdotool scrot xclip wmctrl \
        fonts-noto-cjk fonts-dejavu-core iproute2 \
        libasound2 libatk-bridge2.0-0 libgbm1 libnss3 libxkbcommon0 libcups2 \
    && rm -rf /var/lib/apt/lists/* \
    && rm /etc/sudoers.d/user

ENV DISPLAY=:0 SCREEN_WIDTH=1280 SCREEN_HEIGHT=800 SCREEN_DEPTH=24 \
    XDG_CURRENT_DESKTOP=XFCE XDG_SESSION_TYPE=x11 LIBGL_ALWAYS_SOFTWARE=1
COPY --from=browser /opt/chromium /opt/chromium
COPY xorg.conf.in /etc/X11/jx-xorg.conf.in
COPY backdrop.svg /usr/share/backgrounds/jx-desktop.svg
COPY xfconf/ /etc/xdg/xfce4/xfconf/xfce-perchannel-xml/
COPY chromium.desktop /usr/share/applications/jx-chromium.desktop
COPY chromium /usr/local/bin/chromium
# 仅从应用菜单隐藏这三项，保留 XFCE 的分类和其余启动器。
RUN sed -i '/^\[Desktop Entry\]$/a NoDisplay=true' \
        /usr/share/applications/xfce4-session-logout.desktop \
        /usr/share/applications/xfce4-mail-reader.desktop \
        /usr/share/applications/x11vnc.desktop
COPY start-desktop.sh /usr/local/bin/start-desktop.sh
WORKDIR /home/user/workspace
RUN chown user:user .
EXPOSE 6080 49983
# 基础镜像的入口负责启动 envd。
CMD ["/usr/local/bin/start-desktop.sh"]

FROM desktop-base AS office
RUN apt-get -o Acquire::Retries=3 update \
    && DEBIAN_FRONTEND=noninteractive apt-get -o Acquire::Retries=3 install -y --no-install-recommends \
        libreoffice-calc libreoffice-writer libreoffice-impress poppler-utils python3-venv \
    && rm -rf /var/lib/apt/lists/*
COPY samples/office/requirements.txt /usr/local/share/jx-office/requirements.txt
RUN python3 -m venv /opt/jx-office \
    && /opt/jx-office/bin/python -m pip install --disable-pip-version-check --no-cache-dir \
        --index-url https://pypi.org/simple --only-binary=:all: --require-hashes \
        -r /usr/local/share/jx-office/requirements.txt
COPY samples/office/jx-office /usr/local/bin/jx-office

# 首版工作桌面。工具安装在镜像构建期，运行时可在断网环境使用。
FROM office AS workstation
RUN apt-get -o Acquire::Retries=3 update \
    && DEBIAN_FRONTEND=noninteractive apt-get -o Acquire::Retries=3 install -y --no-install-recommends \
        libreoffice-draw ffmpeg pulseaudio-utils postgresql-client \
        git gh gcc libc6-dev binutils make golang-go rustc cargo \
        tmux ripgrep jq file wget zip unzip picom plank \
    && rm -rf /var/lib/apt/lists/*
COPY --from=browser /usr/local/bin/node /opt/jx-node/bin/node
COPY --from=browser /usr/local/lib/node_modules/npm /opt/jx-node/lib/node_modules/npm
COPY workstation/package.json workstation/package-lock.json /opt/jx-node/
ENV PATH="/opt/jx-node/bin:/opt/jx-office/bin:${PATH}"
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /opt/jx-node/bin/npm \
    && ln -s ../lib/node_modules/npm/bin/npx-cli.js /opt/jx-node/bin/npx \
    && npm ci --prefix /opt/jx-node --ignore-scripts --no-audit --no-fund \
    && ln -s ../node_modules/corepack/dist/corepack.js /opt/jx-node/bin/corepack \
    && ln -s ../node_modules/pnpm/bin/pnpm.cjs /opt/jx-node/bin/pnpm \
    && ln -s ../node_modules/pnpm/bin/pnpx.cjs /opt/jx-node/bin/pnpx \
    && ln -s ../node_modules/@oven/bun-linux-x64-baseline/bin/bun /opt/jx-node/bin/bun \
    && ln -s bun /opt/jx-node/bin/bunx \
    && rm -rf /root/.npm
COPY workstation/requirements.txt /usr/local/share/jx-workstation/requirements.txt
RUN python -m pip install --disable-pip-version-check --no-cache-dir \
        --index-url https://pypi.org/simple --only-binary=:all: --require-hashes \
        -r /usr/local/share/jx-workstation/requirements.txt \
    && python -m pip check
# 官方 APT 仓库的签名密钥仅用于此仓库。工作桌面镜像重建时更新浏览器。
RUN install -d /etc/apt/keyrings \
    && curl -fsSL --retry 3 https://dl.google.com/linux/linux_signing_key.pub -o /etc/apt/keyrings/jx-google-chrome.asc \
    && printf '%s\n' 'deb [arch=amd64 signed-by=/etc/apt/keyrings/jx-google-chrome.asc] https://dl.google.com/linux/chrome/deb/ stable main' \
        > /etc/apt/sources.list.d/jx-google-chrome.list \
    && printf '%s\n' 'repo_add_once="false"' 'repo_reenable_on_distupgrade="false"' > /etc/default/google-chrome \
    && apt-get -o Acquire::Retries=3 update \
    && DEBIAN_FRONTEND=noninteractive apt-get -o Acquire::Retries=3 install -y --no-install-recommends google-chrome-stable \
    && rm -f /etc/apt/sources.list.d/jx-google-chrome.list /etc/apt/sources.list.d/google-chrome.list /etc/apt/keyrings/jx-google-chrome.asc \
    && rm -rf /var/lib/apt/lists/*
# 基础镜像排除了消息目录中的 mo 文件，只恢复工作桌面需要的简体中文翻译。
RUN printf '%s\n' \
        'path-include=/usr/share/locale/zh_CN/LC_MESSAGES/*.mo' \
        'path-include=/usr/share/locale/zh_Hans/LC_MESSAGES/*.mo' \
        >/etc/dpkg/dpkg.cfg.d/zz-jx-simplified-chinese \
    && apt-get -o Acquire::Retries=3 update \
    && DEBIAN_FRONTEND=noninteractive apt-get -o Acquire::Retries=3 install -y --no-install-recommends --reinstall \
        locales language-pack-zh-hans language-pack-gnome-zh-hans libreoffice-l10n-zh-cn \
        libexo-common libgarcon-common libxfce4ui-common libxfce4util-common \
        thunar-data xfce4-appfinder xfce4-panel xfce4-session xfce4-settings xfce4-terminal xfdesktop4-data xfwm4 \
    && localedef -i zh_CN -f UTF-8 zh_CN.UTF-8 \
    && localedef -i en_US -f UTF-8 en_US.UTF-8 \
    && rm -rf /var/lib/apt/lists/*
ENV LANG=zh_CN.UTF-8 LC_ALL=zh_CN.UTF-8
COPY workstation/silver-workspace.jpg /usr/share/backgrounds/jx-silver-workspace.jpg
COPY workstation/xfconf/ /etc/xdg/xfce4/xfconf/xfce-perchannel-xml/
COPY workstation/applications.menu /etc/xdg/menus/jx-workstation.menu
COPY workstation/mimeapps.list /etc/xdg/mimeapps.list
COPY workstation/launchers/ /etc/xdg/xfce4/panel/

FROM workstation AS cube-workstation
COPY verify/desktop.css verify/desktop.js verify/index.html verify/server.mjs /opt/jx-viewer/
COPY cube/start.sh /usr/local/bin/start-jx-workstation
ENV JX_VIEWER_TOKEN_FILE=/run/jx-vnc/viewer-token
EXPOSE 6081
CMD ["/usr/local/bin/start-jx-workstation"]

# 默认构建沿用桌面底座。办公镜像须显式选择 --target office。
FROM desktop-base AS desktop
