# 办公镜像新增软件与许可

2026-12-02 对比同一版本的 `linux/amd64` 桌面目标和办公目标。Ubuntu 软件包从 440 个增至 529 个，新增 89 个，已有包的版本保持一致。办公虚拟环境包含 10 个 Python 发行包，其中 8 个来自锁定 SHA-256 的 PyPI wheel，pip 和 setuptools 来自 Ubuntu 随附的引导 wheel。[Python 依赖与哈希](requirements.txt)

镜像直接安装 Writer、Calc、Impress、Poppler 工具和 Python 虚拟环境。Draw 随 Impress 安装，OpenSymbol 提供 LibreOffice 所需的符号字形，中文字体沿用桌面目标已有的 Noto CJK。Python 直接依赖为 openpyxl、python-docx、python-pptx。

## 安装清单

Ubuntu 行给出实际安装的二进制包版本、发行渠道及源包链接。许可摘要取自镜像内的 `/usr/share/doc/<包名>/copyright`，同一源包的共同公告可能也涵盖其他二进制、素材、测试或打包文件。Python 行据 wheel 的元数据和随附许可填写。

**GPL 栏**标出公告中明列 GPL、可选 GPL 或附例外 GPL 的项目，共 55 个 Ubuntu 包和 2 个 Python 发行包。例如，Poppler 工具采用 GPL，lxml 的公告提及上游测试脚本，Pillow 的 wheel 包含可按 FTL 或 GPL 使用的 FreeType。具体适用文件以各公告为准，单列 LGPL 的公告在此栏记作「—」。

| 安装形式 | 软件 | 安装版本 | 来源 | 许可摘要 | 公告列有 GPL |
|---|---|---|---|---|---|
| Ubuntu | `dirmngr` | `2.2.27-3ubuntu2.5` | jammy-updates/main，[gnupg2](https://launchpad.net/ubuntu/+source/gnupg2/2.2.27-3ubuntu2.5) | GPL-3+；permissive；LGPL-2.1+；Expat；GPL-3+ or BSD-3-clause；LGPL-3+；RFC-Reference；TinySCHEME；CC0-1.0；BSD-3-clause | 是 |
| Ubuntu | `fonts-opensymbol` | `2:102.12+LibO7.3.7-0ubuntu0.22.04.13` | jammy-updates/main，[libreoffice](https://launchpad.net/ubuntu/+source/libreoffice/1:7.3.7-0ubuntu0.22.04.13) | OpenSymbol.sfd 为 MPL-2.0；同源 LibreOffice 公告也列其他组件的 GPL 等条款 | 是 |
| Ubuntu | `gnupg` | `2.2.27-3ubuntu2.5` | jammy-updates/main，[gnupg2](https://launchpad.net/ubuntu/+source/gnupg2/2.2.27-3ubuntu2.5) | GPL-3+；permissive；LGPL-2.1+；Expat；GPL-3+ or BSD-3-clause；LGPL-3+；RFC-Reference；TinySCHEME；CC0-1.0；BSD-3-clause | 是 |
| Ubuntu | `gnupg-l10n` | `2.2.27-3ubuntu2.5` | jammy-updates/main，[gnupg2](https://launchpad.net/ubuntu/+source/gnupg2/2.2.27-3ubuntu2.5) | GPL-3+；permissive；LGPL-2.1+；Expat；GPL-3+ or BSD-3-clause；LGPL-3+；RFC-Reference；TinySCHEME；CC0-1.0；BSD-3-clause | 是 |
| Ubuntu | `gnupg-utils` | `2.2.27-3ubuntu2.5` | jammy-updates/main，[gnupg2](https://launchpad.net/ubuntu/+source/gnupg2/2.2.27-3ubuntu2.5) | GPL-3+；permissive；LGPL-2.1+；Expat；GPL-3+ or BSD-3-clause；LGPL-3+；RFC-Reference；TinySCHEME；CC0-1.0；BSD-3-clause | 是 |
| Ubuntu | `gpg` | `2.2.27-3ubuntu2.5` | jammy-updates/main，[gnupg2](https://launchpad.net/ubuntu/+source/gnupg2/2.2.27-3ubuntu2.5) | GPL-3+；permissive；LGPL-2.1+；Expat；GPL-3+ or BSD-3-clause；LGPL-3+；RFC-Reference；TinySCHEME；CC0-1.0；BSD-3-clause | 是 |
| Ubuntu | `gpg-agent` | `2.2.27-3ubuntu2.5` | jammy-updates/main，[gnupg2](https://launchpad.net/ubuntu/+source/gnupg2/2.2.27-3ubuntu2.5) | GPL-3+；permissive；LGPL-2.1+；Expat；GPL-3+ or BSD-3-clause；LGPL-3+；RFC-Reference；TinySCHEME；CC0-1.0；BSD-3-clause | 是 |
| Ubuntu | `gpg-wks-client` | `2.2.27-3ubuntu2.5` | jammy-updates/main，[gnupg2](https://launchpad.net/ubuntu/+source/gnupg2/2.2.27-3ubuntu2.5) | GPL-3+；permissive；LGPL-2.1+；Expat；GPL-3+ or BSD-3-clause；LGPL-3+；RFC-Reference；TinySCHEME；CC0-1.0；BSD-3-clause | 是 |
| Ubuntu | `gpg-wks-server` | `2.2.27-3ubuntu2.5` | jammy-updates/main，[gnupg2](https://launchpad.net/ubuntu/+source/gnupg2/2.2.27-3ubuntu2.5) | GPL-3+；permissive；LGPL-2.1+；Expat；GPL-3+ or BSD-3-clause；LGPL-3+；RFC-Reference；TinySCHEME；CC0-1.0；BSD-3-clause | 是 |
| Ubuntu | `gpgconf` | `2.2.27-3ubuntu2.5` | jammy-updates/main，[gnupg2](https://launchpad.net/ubuntu/+source/gnupg2/2.2.27-3ubuntu2.5) | GPL-3+；permissive；LGPL-2.1+；Expat；GPL-3+ or BSD-3-clause；LGPL-3+；RFC-Reference；TinySCHEME；CC0-1.0；BSD-3-clause | 是 |
| Ubuntu | `gpgsm` | `2.2.27-3ubuntu2.5` | jammy-updates/main，[gnupg2](https://launchpad.net/ubuntu/+source/gnupg2/2.2.27-3ubuntu2.5) | GPL-3+；permissive；LGPL-2.1+；Expat；GPL-3+ or BSD-3-clause；LGPL-3+；RFC-Reference；TinySCHEME；CC0-1.0；BSD-3-clause | 是 |
| Ubuntu | `iso-codes` | `4.9.0-1` | jammy/main，[iso-codes](https://launchpad.net/ubuntu/+source/iso-codes/4.9.0-1) | LGPL-2.1+ | — |
| Ubuntu | `libabsl20210324` | `0~20210324.2-2ubuntu0.3` | jammy-updates/main，[abseil](https://launchpad.net/ubuntu/+source/abseil/0~20210324.2-2ubuntu0.3) | Apache-2.0 | — |
| Ubuntu | `libabw-0.1-1` | `0.1.3-1build3` | jammy/main，[libabw](https://launchpad.net/ubuntu/+source/libabw/0.1.3-1build3) | MPL-2.0；MPL-1.1 或 GPL-3 或 LGPL-3 | 是 |
| Ubuntu | `libassuan0` | `2.5.5-1build1` | jammy/main，[libassuan](https://launchpad.net/ubuntu/+source/libassuan/2.5.5-1build1) | LGPL-2.1+；GAP~FSF；LGPL-3+；GPL-2+ with libtool exception；GPL-3+；GAP；GPL-2+ | 是 |
| Ubuntu | `libboost-filesystem1.74.0` | `1.74.0-14ubuntu3` | jammy/main，[boost1.74](https://launchpad.net/ubuntu/+source/boost1.74/1.74.0-14ubuntu3) | 主体 BSL-1.0；公告列 BSD、MIT、Zlib、Apache-2.0、Python、旧 Boost、自定义等逐文件条款 | — |
| Ubuntu | `libboost-iostreams1.74.0` | `1.74.0-14ubuntu3` | jammy/main，[boost1.74](https://launchpad.net/ubuntu/+source/boost1.74/1.74.0-14ubuntu3) | 主体 BSL-1.0；公告列 BSD、MIT、Zlib、Apache-2.0、Python、旧 Boost、自定义等逐文件条款 | — |
| Ubuntu | `libboost-locale1.74.0` | `1.74.0-14ubuntu3` | jammy/main，[boost1.74](https://launchpad.net/ubuntu/+source/boost1.74/1.74.0-14ubuntu3) | 主体 BSL-1.0；公告列 BSD、MIT、Zlib、Apache-2.0、Python、旧 Boost、自定义等逐文件条款 | — |
| Ubuntu | `libboost-thread1.74.0` | `1.74.0-14ubuntu3` | jammy/main，[boost1.74](https://launchpad.net/ubuntu/+source/boost1.74/1.74.0-14ubuntu3) | 主体 BSL-1.0；公告列 BSD、MIT、Zlib、Apache-2.0、Python、旧 Boost、自定义等逐文件条款 | — |
| Ubuntu | `libcdr-0.1-1` | `0.1.6-2build2` | jammy/main，[libcdr](https://launchpad.net/ubuntu/+source/libcdr/0.1.6-2build2) | MPL-2.0 | — |
| Ubuntu | `libclucene-contribs1v5` | `2.3.3.4+dfsg-1ubuntu5` | jammy/main，[clucene-core](https://launchpad.net/ubuntu/+source/clucene-core/2.3.3.4+dfsg-1ubuntu5) | LGPL-2.1 or Apache-2.0；Reuters-21578 - Distribution 1.0 | — |
| Ubuntu | `libclucene-core1v5` | `2.3.3.4+dfsg-1ubuntu5` | jammy/main，[clucene-core](https://launchpad.net/ubuntu/+source/clucene-core/2.3.3.4+dfsg-1ubuntu5) | LGPL-2.1 or Apache-2.0；Reuters-21578 - Distribution 1.0 | — |
| Ubuntu | `libcolamd2` | `1:5.10.1+dfsg-4build1` | jammy/main，[suitesparse](https://launchpad.net/ubuntu/+source/suitesparse/1:5.10.1+dfsg-4build1) | LGPL-2.1+；BSD-3-clause；GPL-2+；permissive；Apache-2.0；BSD-2-clause-lagraph；BSD-2-clause；GPL-3+；LGPL-3+ or GPL-2+；permissive-2；LGPL-3+ | 是 |
| Ubuntu | `libcurl3-gnutls` | `7.81.0-1ubuntu1.30` | jammy-updates/main，[curl](https://launchpad.net/ubuntu/+source/curl/7.81.0-1ubuntu1.30) | curl；ISC；BSD-3-Clause；public-domain；BSD-4-Clause；other | — |
| Ubuntu | `libdw1` | `0.186-1ubuntu0.2` | jammy-updates/main，[elfutils](https://launchpad.net/ubuntu/+source/elfutils/0.186-1ubuntu0.2) | libdw 可选 LGPL-3+ 或 GPL-2+；其它源文件另有 GPL-3+ | 是 |
| Ubuntu | `libe-book-0.1-1` | `0.1.3-2build2` | jammy/main，[libe-book](https://launchpad.net/ubuntu/+source/libe-book/0.1.3-2build2) | MPL-2.0 | — |
| Ubuntu | `libeot0` | `0.01-5build2` | jammy/main，[libeot](https://launchpad.net/ubuntu/+source/libeot/0.01-5build2) | MPL-2.0；GPL-2+；other | 是 |
| Ubuntu | `libepubgen-0.1-1` | `0.1.1-1ubuntu5` | jammy/main，[libepubgen](https://launchpad.net/ubuntu/+source/libepubgen/0.1.1-1ubuntu5) | MPL-2.0；other | — |
| Ubuntu | `libetonyek-0.1-1` | `0.1.10-3build1` | jammy/main，[libetonyek](https://launchpad.net/ubuntu/+source/libetonyek/0.1.10-3build1) | MPL 2.0 | — |
| Ubuntu | `libexttextcat-2.0-0` | `3.4.5-1build2` | jammy/main，[libexttextcat](https://launchpad.net/ubuntu/+source/libexttextcat/3.4.5-1build2) | BSD-3-Clause（按三项条件正文辨认） | — |
| Ubuntu | `libexttextcat-data` | `3.4.5-1build2` | jammy/main，[libexttextcat](https://launchpad.net/ubuntu/+source/libexttextcat/3.4.5-1build2) | BSD-3-Clause（按三项条件正文辨认） | — |
| Ubuntu | `libfreehand-0.1-1` | `0.1.2-3build2` | jammy/main，[libfreehand](https://launchpad.net/ubuntu/+source/libfreehand/0.1.2-3build2) | MPL-2.0；MPL-1.1 或 GPL-3+ 或 LGPL-3+ | 是 |
| Ubuntu | `libgpgme11` | `1.16.0-1.2ubuntu4.2` | jammy-updates/main，[gpgme1.0](https://launchpad.net/ubuntu/+source/gpgme1.0/1.16.0-1.2ubuntu4.2) | LGPL-2.1+；LGPL-3+ or GPL-2+；GPL-3+；GPL-2+；LGPL-2+；LGPL-3+ | 是 |
| Ubuntu | `libgpgmepp6` | `1.16.0-1.2ubuntu4.2` | jammy-updates/main，[gpgme1.0](https://launchpad.net/ubuntu/+source/gpgme1.0/1.16.0-1.2ubuntu4.2) | LGPL-2.1+；LGPL-3+ or GPL-2+；GPL-3+；GPL-2+；LGPL-2+；LGPL-3+ | 是 |
| Ubuntu | `libgstreamer-plugins-base1.0-0` | `1.20.1-1ubuntu0.9` | jammy-updates/main，[gst-plugins-base1.0](https://launchpad.net/ubuntu/+source/gst-plugins-base1.0/1.20.1-1ubuntu0.9) | LGPL-2+；BSD (2 clause)；MIT/X11 (BSD like) LGPL-2+；BSD (3 clause)；GPL-2+ | 是 |
| Ubuntu | `libgstreamer1.0-0` | `1.20.3-0ubuntu1.2` | jammy-updates/main，[gstreamer1.0](https://launchpad.net/ubuntu/+source/gstreamer1.0/1.20.3-0ubuntu1.2) | LGPL-2+；LGPL-2.1+；GPL-2+；GPL-3+ | 是 |
| Ubuntu | `libharfbuzz-icu0` | `2.7.4-1ubuntu3.2` | jammy-updates/main，[harfbuzz](https://launchpad.net/ubuntu/+source/harfbuzz/2.7.4-1ubuntu3.2) | MIT | — |
| Ubuntu | `libhunspell-1.7-0` | `1.7.0-4build1` | jammy/main，[hunspell](https://launchpad.net/ubuntu/+source/hunspell/1.7.0-4build1) | MPL 1.1/GPL 2.0/LGPL 2.1 | 是 |
| Ubuntu | `libhyphen0` | `2.8.8-7build2` | jammy/main，[hyphen](https://launchpad.net/ubuntu/+source/hyphen/2.8.8-7build2) | GPL-2+ or LGPL-2.1+ or MPL-1.1+；GPL-2+；LGPL-2.1+；MPL-1.1+ | 是 |
| Ubuntu | `libksba8` | `1.6.0-2ubuntu0.2` | jammy-updates/main，[libksba](https://launchpad.net/ubuntu/+source/libksba/1.6.0-2ubuntu0.2) | 主体 LGPL-3+ 或 GPL-2+；辅助文件 GPL-3+、FSFUL、LGPL-2.1+ 等 | 是 |
| Ubuntu | `liblangtag-common` | `0.6.3-2ubuntu1` | jammy/main，[liblangtag](https://launchpad.net/ubuntu/+source/liblangtag/0.6.3-2ubuntu1) | LGPL 或 MPL；GPL-2+ | 是 |
| Ubuntu | `liblangtag1` | `0.6.3-2ubuntu1` | jammy/main，[liblangtag](https://launchpad.net/ubuntu/+source/liblangtag/0.6.3-2ubuntu1) | LGPL 或 MPL；GPL-2+ | 是 |
| Ubuntu | `libltdl7` | `2.4.6-15build2` | jammy/main，[libtool](https://launchpad.net/ubuntu/+source/libtool/2.4.6-15build2) | GNU GPL-2+ 加 libtool 链接例外；文档 GFDL-1.3+ | 是 |
| Ubuntu | `libmhash2` | `0.9.9.9-9build2` | jammy/main，[mhash](https://launchpad.net/ubuntu/+source/mhash/0.9.9.9-9build2) | LGPL-2+ | — |
| Ubuntu | `libmspub-0.1-1` | `0.1.4-3build3` | jammy/main，[libmspub](https://launchpad.net/ubuntu/+source/libmspub/0.1.4-3build3) | MPL-2.0 | — |
| Ubuntu | `libmwaw-0.3-3` | `0.3.21-1build1` | jammy/main，[libmwaw](https://launchpad.net/ubuntu/+source/libmwaw/0.3.21-1build1) | MPL2.0 或 LGPL-2+；BSD | — |
| Ubuntu | `libmythes-1.2-0` | `2:1.2.4-4build1` | jammy/main，[mythes](https://launchpad.net/ubuntu/+source/mythes/2:1.2.4-4build1) | BSD-3-clause；custom | — |
| Ubuntu | `libnpth0` | `1.6-3build2` | jammy/main，[npth](https://launchpad.net/ubuntu/+source/npth/1.6-3build2) | LGPL-2.1+ | — |
| Ubuntu | `libodfgen-0.1-1` | `0.1.8-2build2` | jammy/main，[libodfgen](https://launchpad.net/ubuntu/+source/libodfgen/0.1.8-2build2) | MPL-2.0 或 LGPL-2+ | — |
| Ubuntu | `liborc-0.4-0` | `1:0.4.32-2ubuntu0.1` | jammy-updates/main，[orc](https://launchpad.net/ubuntu/+source/orc/1:0.4.32-2ubuntu0.1) | 主体 BSD-2-Clause，mt19937ar 示例 BSD-3-Clause | — |
| Ubuntu | `liborcus-0.17-0` | `0.17.2-2` | jammy/main，[liborcus](https://launchpad.net/ubuntu/+source/liborcus/0.17.2-2) | MPL-2.0；MIT；GPL-2 or GPL-3；other；GPL-3+ with autoconf exception；Expat；GPL-2+；GPL-2；GPL-3 | 是 |
| Ubuntu | `liborcus-parser-0.17-0` | `0.17.2-2` | jammy/main，[liborcus](https://launchpad.net/ubuntu/+source/liborcus/0.17.2-2) | MPL-2.0；MIT；GPL-2 or GPL-3；other；GPL-3+ with autoconf exception；Expat；GPL-2+；GPL-2；GPL-3 | 是 |
| Ubuntu | `libpagemaker-0.0-0` | `0.0.4-1build3` | jammy/main，[libpagemaker](https://launchpad.net/ubuntu/+source/libpagemaker/0.0.4-1build3) | MPL-2.0 | — |
| Ubuntu | `libpoppler118` | `22.02.0-2ubuntu0.15` | jammy-updates/main，[poppler](https://launchpad.net/ubuntu/+source/poppler/22.02.0-2ubuntu0.15) | GPL-2 or GPL-3；GPL-2；GPL-3；Apache-2.0 | 是 |
| Ubuntu | `libraptor2-0` | `2.0.15-0ubuntu4.1` | jammy-updates/main，[raptor2](https://launchpad.net/ubuntu/+source/raptor2/2.0.15-0ubuntu4.1) | 主体 LGPL-2.1+ 或 Apache-2.0（公告亦写可选 GPL-2+）；其它文件含 GPL-3+ Bison 例外等 | 是 |
| Ubuntu | `librasqal3` | `0.9.33-0.2ubuntu1` | jammy/main，[rasqal](https://launchpad.net/ubuntu/+source/rasqal/0.9.33-0.2ubuntu1) | LGPL-2.1+ or GPL-2+ or Apache-2.0+；LGPL-2.1+；GPL-2+；Apache-2.0+；public-domain | 是 |
| Ubuntu | `librdf0` | `1.0.17-1.1ubuntu3` | jammy/main，[redland](https://launchpad.net/ubuntu/+source/redland/1.0.17-1.1ubuntu3) | LGPL-2.1+ 或 Apache-2.0，公告列出改选 GPL-2+ 的条件 | 是 |
| Ubuntu | `libreoffice-base-core` | `1:7.3.7-0ubuntu0.22.04.13` | jammy-updates/main，[libreoffice](https://launchpad.net/ubuntu/+source/libreoffice/1:7.3.7-0ubuntu0.22.04.13) | 主体 MPL-2.0；共同源包公告还列 Apache-2.0、GPL-2、GPL-2+、GPL-3+、LGPL-3/3+、CC-BY-SA-3.0、CC0-1.0、BSD 等，覆盖范围按 Files 段 | 是 |
| Ubuntu | `libreoffice-calc` | `1:7.3.7-0ubuntu0.22.04.13` | jammy-updates/main，[libreoffice](https://launchpad.net/ubuntu/+source/libreoffice/1:7.3.7-0ubuntu0.22.04.13) | 主体 MPL-2.0；共同源包公告还列 Apache-2.0、GPL-2、GPL-2+、GPL-3+、LGPL-3/3+、CC-BY-SA-3.0、CC0-1.0、BSD 等，覆盖范围按 Files 段 | 是 |
| Ubuntu | `libreoffice-common` | `1:7.3.7-0ubuntu0.22.04.13` | jammy-updates/main，[libreoffice](https://launchpad.net/ubuntu/+source/libreoffice/1:7.3.7-0ubuntu0.22.04.13) | 主体 MPL-2.0；共同源包公告还列 Apache-2.0、GPL-2、GPL-2+、GPL-3+、LGPL-3/3+、CC-BY-SA-3.0、CC0-1.0、BSD 等，覆盖范围按 Files 段 | 是 |
| Ubuntu | `libreoffice-core` | `1:7.3.7-0ubuntu0.22.04.13` | jammy-updates/main，[libreoffice](https://launchpad.net/ubuntu/+source/libreoffice/1:7.3.7-0ubuntu0.22.04.13) | 主体 MPL-2.0；共同源包公告还列 Apache-2.0、GPL-2、GPL-2+、GPL-3+、LGPL-3/3+、CC-BY-SA-3.0、CC0-1.0、BSD 等，覆盖范围按 Files 段 | 是 |
| Ubuntu | `libreoffice-draw` | `1:7.3.7-0ubuntu0.22.04.13` | jammy-updates/main，[libreoffice](https://launchpad.net/ubuntu/+source/libreoffice/1:7.3.7-0ubuntu0.22.04.13) | 主体 MPL-2.0；共同源包公告还列 Apache-2.0、GPL-2、GPL-2+、GPL-3+、LGPL-3/3+、CC-BY-SA-3.0、CC0-1.0、BSD 等，覆盖范围按 Files 段 | 是 |
| Ubuntu | `libreoffice-impress` | `1:7.3.7-0ubuntu0.22.04.13` | jammy-updates/main，[libreoffice](https://launchpad.net/ubuntu/+source/libreoffice/1:7.3.7-0ubuntu0.22.04.13) | 主体 MPL-2.0；共同源包公告还列 Apache-2.0、GPL-2、GPL-2+、GPL-3+、LGPL-3/3+、CC-BY-SA-3.0、CC0-1.0、BSD 等，覆盖范围按 Files 段 | 是 |
| Ubuntu | `libreoffice-style-colibre` | `1:7.3.7-0ubuntu0.22.04.13` | jammy-updates/main，[libreoffice](https://launchpad.net/ubuntu/+source/libreoffice/1:7.3.7-0ubuntu0.22.04.13) | 主体 MPL-2.0；共同源包公告还列 Apache-2.0、GPL-2、GPL-2+、GPL-3+、LGPL-3/3+、CC-BY-SA-3.0、CC0-1.0、BSD 等，覆盖范围按 Files 段 | 是 |
| Ubuntu | `libreoffice-writer` | `1:7.3.7-0ubuntu0.22.04.13` | jammy-updates/main，[libreoffice](https://launchpad.net/ubuntu/+source/libreoffice/1:7.3.7-0ubuntu0.22.04.13) | 主体 MPL-2.0；共同源包公告还列 Apache-2.0、GPL-2、GPL-2+、GPL-3+、LGPL-3/3+、CC-BY-SA-3.0、CC0-1.0、BSD 等，覆盖范围按 Files 段 | 是 |
| Ubuntu | `librevenge-0.0-0` | `0.0.4-6ubuntu7` | jammy/main，[librevenge](https://launchpad.net/ubuntu/+source/librevenge/0.0.4-6ubuntu7) | MPL-2.0；MPL-1.1 或 GPL-3+ 或 LGPL-3+ | 是 |
| Ubuntu | `libsuitesparseconfig5` | `1:5.10.1+dfsg-4build1` | jammy/main，[suitesparse](https://launchpad.net/ubuntu/+source/suitesparse/1:5.10.1+dfsg-4build1) | LGPL-2.1+；BSD-3-clause；GPL-2+；permissive；Apache-2.0；BSD-2-clause-lagraph；BSD-2-clause；GPL-3+；LGPL-3+ or GPL-2+；permissive-2；LGPL-3+ | 是 |
| Ubuntu | `libuno-cppu3` | `1:7.3.7-0ubuntu0.22.04.13` | jammy-updates/main，[libreoffice](https://launchpad.net/ubuntu/+source/libreoffice/1:7.3.7-0ubuntu0.22.04.13) | 主体 MPL-2.0；共同源包公告还列 Apache-2.0、GPL-2、GPL-2+、GPL-3+、LGPL-3/3+、CC-BY-SA-3.0、CC0-1.0、BSD 等，覆盖范围按 Files 段 | 是 |
| Ubuntu | `libuno-cppuhelpergcc3-3` | `1:7.3.7-0ubuntu0.22.04.13` | jammy-updates/main，[libreoffice](https://launchpad.net/ubuntu/+source/libreoffice/1:7.3.7-0ubuntu0.22.04.13) | 主体 MPL-2.0；共同源包公告还列 Apache-2.0、GPL-2、GPL-2+、GPL-3+、LGPL-3/3+、CC-BY-SA-3.0、CC0-1.0、BSD 等，覆盖范围按 Files 段 | 是 |
| Ubuntu | `libuno-purpenvhelpergcc3-3` | `1:7.3.7-0ubuntu0.22.04.13` | jammy-updates/main，[libreoffice](https://launchpad.net/ubuntu/+source/libreoffice/1:7.3.7-0ubuntu0.22.04.13) | 主体 MPL-2.0；共同源包公告还列 Apache-2.0、GPL-2、GPL-2+、GPL-3+、LGPL-3/3+、CC-BY-SA-3.0、CC0-1.0、BSD 等，覆盖范围按 Files 段 | 是 |
| Ubuntu | `libuno-sal3` | `1:7.3.7-0ubuntu0.22.04.13` | jammy-updates/main，[libreoffice](https://launchpad.net/ubuntu/+source/libreoffice/1:7.3.7-0ubuntu0.22.04.13) | 主体 MPL-2.0；共同源包公告还列 Apache-2.0、GPL-2、GPL-2+、GPL-3+、LGPL-3/3+、CC-BY-SA-3.0、CC0-1.0、BSD 等，覆盖范围按 Files 段 | 是 |
| Ubuntu | `libuno-salhelpergcc3-3` | `1:7.3.7-0ubuntu0.22.04.13` | jammy-updates/main，[libreoffice](https://launchpad.net/ubuntu/+source/libreoffice/1:7.3.7-0ubuntu0.22.04.13) | 主体 MPL-2.0；共同源包公告还列 Apache-2.0、GPL-2、GPL-2+、GPL-3+、LGPL-3/3+、CC-BY-SA-3.0、CC0-1.0、BSD 等，覆盖范围按 Files 段 | 是 |
| Ubuntu | `libvisio-0.1-1` | `0.1.7-1build5` | jammy/main，[libvisio](https://launchpad.net/ubuntu/+source/libvisio/0.1.7-1build5) | MPL-2.0；MIT 或 GPL-2 | 是 |
| Ubuntu | `libwpd-0.10-10` | `0.10.3-2build1` | jammy/main，[libwpd](https://launchpad.net/ubuntu/+source/libwpd/0.10.3-2build1) | MPL-2.0 或 LGPL-2+；部分文件仅 MPL-2.0 | — |
| Ubuntu | `libwpg-0.3-3` | `0.3.3-1build3` | jammy/main，[libwpg](https://launchpad.net/ubuntu/+source/libwpg/0.3.3-1build3) | MPL-2.0 或 LGPL-2.1+ | — |
| Ubuntu | `libwps-0.4-4` | `0.4.12-2build1` | jammy/main，[libwps](https://launchpad.net/ubuntu/+source/libwps/0.4.12-2build1) | MPL-2.0 or LGPL-2.1+；LGPL-2.1+；MPL-2.0 | — |
| Ubuntu | `libxmlsec1` | `1.2.33-1build2` | jammy/main，[xmlsec1](https://launchpad.net/ubuntu/+source/xmlsec1/1.2.33-1build2) | MIT/X11 型，另有背书及名称使用限制；未给统一 SPDX 标识 | — |
| Ubuntu | `libxmlsec1-nss` | `1.2.33-1build2` | jammy/main，[xmlsec1](https://launchpad.net/ubuntu/+source/xmlsec1/1.2.33-1build2) | MIT/X11 型，另有背书及名称使用限制；未给统一 SPDX 标识 | — |
| Ubuntu | `libxslt1.1` | `1.1.34-4ubuntu0.22.04.5` | jammy-updates/main，[libxslt](https://launchpad.net/ubuntu/+source/libxslt/1.1.34-4ubuntu0.22.04.5) | MIT/X11、MIT 型条款按文件，有名称使用限制 | — |
| Ubuntu | `libyajl2` | `2.1.0-3ubuntu0.22.04.1` | jammy-updates/main，[yajl](https://launchpad.net/ubuntu/+source/yajl/2.1.0-3ubuntu0.22.04.1) | ISC | — |
| Ubuntu | `lp-solve` | `5.5.2.5-2build2` | jammy/main，[lp-solve](https://launchpad.net/ubuntu/+source/lp-solve/5.5.2.5-2build2) | lp_solve 主体 LGPL（公告未明确版本）；Bison 解析器 GPL-2+ 加例外，另有 NIST、COLAMD 等条款 | 是 |
| Ubuntu | `pinentry-curses` | `1.1.1-1build2` | jammy/main，[pinentry](https://launchpad.net/ubuntu/+source/pinentry/1.1.1-1build2) | GPL-2+；GPL-2；X11；LGPL-3+ or GPL-2+；LGPL-3+ | 是 |
| Ubuntu | `poppler-utils` | `22.02.0-2ubuntu0.15` | jammy-updates/main，[poppler](https://launchpad.net/ubuntu/+source/poppler/22.02.0-2ubuntu0.15) | GPL-2 or GPL-3；GPL-2；GPL-3；Apache-2.0 | 是 |
| Ubuntu | `python3-pip-whl` | `22.0.2+dfsg-1ubuntu0.7` | jammy-updates/universe，[python-pip](https://launchpad.net/ubuntu/+source/python-pip/22.0.2+dfsg-1ubuntu0.7) | Expat；Apache-2.0；MPL-2；LGPL-2.1+；BSD-3；Python；Apache-2.0 OR BSD-2；ISC；BSD-2 | — |
| Ubuntu | `python3-setuptools-whl` | `59.6.0-1.2ubuntu0.22.04.3` | jammy-updates/universe，[setuptools](https://launchpad.net/ubuntu/+source/setuptools/59.6.0-1.2ubuntu0.22.04.3) | setuptools 主体 MIT；另有 Apache-2.0、BSD-3-Clause 等 | — |
| Ubuntu | `python3-venv` | `3.10.6-1~22.04.1` | jammy-updates/universe，[python3-defaults](https://launchpad.net/ubuntu/+source/python3-defaults/3.10.6-1~22.04.1) | PSF-2.0 与 BeOpen、CNRI、CWI 历史条款等 | — |
| Ubuntu | `python3.10-venv` | `3.10.12-1~22.04.18` | jammy-updates/universe，[python3.10](https://launchpad.net/ubuntu/+source/python3.10/3.10.12-1~22.04.18) | PSF-2.0 与历史条款等；公告单列 readline 模块 GPL 与其他逐文件条款 | 是 |
| Ubuntu | `uno-libs-private` | `1:7.3.7-0ubuntu0.22.04.13` | jammy-updates/main，[libreoffice](https://launchpad.net/ubuntu/+source/libreoffice/1:7.3.7-0ubuntu0.22.04.13) | 主体 MPL-2.0；共同源包公告还列 Apache-2.0、GPL-2、GPL-2+、GPL-3+、LGPL-3/3+、CC-BY-SA-3.0、CC0-1.0、BSD 等，覆盖范围按 Files 段 | 是 |
| Ubuntu | `ure` | `1:7.3.7-0ubuntu0.22.04.13` | jammy-updates/main，[libreoffice](https://launchpad.net/ubuntu/+source/libreoffice/1:7.3.7-0ubuntu0.22.04.13) | 主体 MPL-2.0；共同源包公告还列 Apache-2.0、GPL-2、GPL-2+、GPL-3+、LGPL-3/3+、CC-BY-SA-3.0、CC0-1.0、BSD 等，覆盖范围按 Files 段 | 是 |
| Python | `et_xmlfile` | `2.0.0` | [PyPI wheel](https://pypi.org/project/et_xmlfile/2.0.0/) | MIT；另附 Python 历史许可 | — |
| Python | `lxml` | `6.0.2` | [PyPI wheel](https://pypi.org/project/lxml/6.0.2/) | lxml 主体为 BSD-3-Clause。wheel 静态链接 libxml2 2.14.6、libxslt 1.1.43（均为 MIT）、zlib 1.3.1（Zlib）和 GNU libiconv 1.18（库为 LGPL-2.1-or-later）。版本分别取自 lxml.etree 的运行时版本、扩展模块的 zlibVersion() 与 _libiconv_version。公告另列 ElementTree、ISO Schematron 等条款及上游测试脚本的 GPL 声明 | 是 |
| Python | `openpyxl` | `3.1.5` | [PyPI wheel](https://pypi.org/project/openpyxl/3.1.5/) | MIT | — |
| Python | `pillow` | `12.2.0` | [PyPI wheel](https://pypi.org/project/pillow/12.2.0/) | MIT-CMU；wheel 随附 FreeType（FTL 或 GPL-2+）及其他依赖条款 | 是 |
| Python | `pip` | `22.0.2` | Ubuntu jammy-updates/universe 的 `python3-pip-whl`（ensurepip 引导） | MIT；随包第三方组件另有条款，见 Ubuntu wheel 公告 | — |
| Python | `python-docx` | `1.2.0` | [PyPI wheel](https://pypi.org/project/python-docx/1.2.0/) | MIT | — |
| Python | `python-pptx` | `1.0.2` | [PyPI wheel](https://pypi.org/project/python-pptx/1.0.2/) | MIT | — |
| Python | `setuptools` | `59.6.0` | Ubuntu jammy-updates/universe 的 `python3-setuptools-whl`（ensurepip 引导） | MIT；随包第三方组件另有条款，见 Ubuntu wheel 公告 | — |
| Python | `typing_extensions` | `4.15.0` | [PyPI wheel](https://pypi.org/project/typing_extensions/4.15.0/) | PSF-2.0 | — |
| Python | `xlsxwriter` | `3.2.9` | [PyPI wheel](https://pypi.org/project/xlsxwriter/3.2.9/) | BSD-2-Clause | — |

## 复核实装版本

在本机已有该版本两个目标镜像后，可用 Bash 列出办公目标新增的包，并反向检查桌面目标原有的包与版本。下例第一条 `comm` 输出 89 行，第二条输出为空。

```bash
packages() {
  docker run --rm --pull never --network none --platform linux/amd64 \
    --entrypoint dpkg-query "$1" -W '-f=${Package}\t${Version}\n' | LC_ALL=C sort
}
LC_ALL=C comm -13 <(packages jx-sandbox-desktop:dev) <(packages jx-sandbox-desktop:office-dev)
LC_ALL=C comm -23 <(packages jx-sandbox-desktop:dev) <(packages jx-sandbox-desktop:office-dev)
```

虚拟环境中的 10 个发行包可从镜像直接读取。

```sh
docker run --rm --pull never --network none --platform linux/amd64 \
  --entrypoint /opt/jx-office/bin/python jx-sandbox-desktop:office-dev \
  -c 'from importlib.metadata import distributions; print("\n".join(sorted(d.metadata["Name"] + " " + d.version for d in distributions())))'
```
