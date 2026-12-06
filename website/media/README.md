# 官网媒体

## 工业协作插画

`assets/industrial-collaboration.png` 是使用内置 imagegen 生成的原创官网插画，分辨率为 1774 × 887。画面为工业设备、机械臂与抽象工具卡的连接示意，不表示某个实际工厂，也没有替换匠心品牌标识。

生成方式：内置 imagegen，无 CLI 或额外模型调用。使用的最终提示词：

> Use case: ads-marketing. Asset type: wide horizontal editorial illustration for the official landing page of an industrial AI agent platform. Create a polished minimalist isometric 3D illustration, about a 2:1 landscape composition. On a seamless near-white to very pale ice-blue background, show an elegant compact industrial production line with one articulated robotic arm, a few production machines and small neutral products on a conveyor. Connect this physical workshop to three floating translucent white and pale-blue abstract tool cards using fine cobalt-blue and teal lines with tiny connection nodes. The cards contain only simple abstract shapes and diagrams, no letters or numerals. The whole composition should communicate tools and intelligent collaboration connecting industrial work, with a refined restrained enterprise aesthetic. Soft matte white ceramic-like surfaces, a little frosted glass, cobalt blue (#165DFF) and muted cyan accents, soft ambient shadows, warm inviting daylight. Keep all subjects complete inside the frame, generous negative space around the scene, clean silhouette, smooth detailed rendering, usable as a single wide website illustration with surrounding white UI. Do not include any text, letters, numbers, labels, logos, watermarks, people, faces, characters, or mascots. No dark background, no purple neon, no crowded sci-fi city. It should look like a high-quality original product-brand illustration, not a screenshot or diagram.

## 产品预览片

`assets/product-tour.mp4` 是 20 秒静音预览，使用仓库中的三个客户端设计图制作：

| 时间 | 来源 | 画面标题 |
|---|---|---|
| 0–6.5 秒 | `docs/_images/client-design/main.png` | 一个工作区，连接对话与工具 |
| 6.5–13 秒 | `docs/_images/client-design/artifacts.png` | 让每次协作，都有清晰的成果 |
| 13–20 秒 | `docs/_images/client-design/plugins.png` | 按需启用插件，扩展工作方式 |

来源是设计图，不是真实操作录像。片中始终显示「产品设计示意 · 具体功能以当前版本为准」，不以动画表示实际执行进度。每个场景轻微推近，场景间淡化衔接。

- 视频：H.264，1280 × 720，24 fps，yuv420p，`faststart`，约 1.1 MiB。
- 字幕：`assets/product-tour.vtt`，补充各画面的中文内容描述；影片没有声音。
- 封面：`assets/product-tour-poster.png`，取自影片第 2 秒。
- 页面应使用原生播放控件，默认不自动播放，`preload="none"` 或 `metadata`，并提供字幕及设计示意说明。

复现需要 FFmpeg（带 libx264、drawtext、zoompan 和 xfade）与一份支持中文的 TTF/TTC 字体。在仓库根目录运行，字体路径由使用者传入，不写进脚本：

```bash
python3 website/media/build-product-tour.py --font "$JX_MEDIA_FONT"
```

可以用 `--ffmpeg`、`--ffprobe` 选择工具，`--output` 选择视频输出位置。脚本默认写入 `website/assets/`，输出编码元信息并重新提取封面。它只读已有设计图，临时帧和片段会自动清理。

校验命令：

```bash
ffprobe -v error -show_entries format=duration,size:stream=codec_name,width,height,pix_fmt,r_frame_rate -of json website/assets/product-tour.mp4
ffmpeg -v error -i website/assets/product-tour.mp4 -f null -
```
