# 官网媒体

## 办公协同与应用搭建插画

`assets/office-builder-collaboration.png` 是使用内置 imagegen 生成的原创官网插画，分辨率为 1774 × 887。左侧的文档、表格与任务卡表达办公协同，右侧的对话、模块化应用与验证节点表达从需求到应用的搭建过程。工业建筑仅作为远处的淡色背景暗示。画面没有文字与品牌标识，是概念插画，不表示产品已经实际执行了某个流程。

生成方式：内置 imagegen，无 CLI 或额外模型调用。使用的最终提示词：

> Use case: ads-marketing. Asset type: a wide original website illustration for an AI office collaboration and intelligent application building platform. Create one polished minimalist isometric 3D illustration in a 2:1 landscape composition, matching a refined pale ice-blue, cobalt-blue and cyan enterprise product visual style. On a seamless near-white to pale ice-blue background, show two connected, balanced groups. On the left, a small elegant collection of floating translucent white document, spreadsheet and task-board cards: an abstract document page with a few gray-blue line shapes, a grid of spreadsheet cells, and a compact board of task cards with tiny check symbols. This group communicates everyday office assistance, collaborative tasks and clear deliverables. On the right, a speech-bubble shape flows through three small modular app panels and a calm validation/checkpoint path ending in a completed application window. The modular panels suggest forms, tables and a simple business workflow; they must look like abstract application building blocks, not code screenshots. Connect the two groups with thin cobalt and muted-cyan lines, small glowing connection dots and a restrained layered platform in the middle. Emphasize the transition from a person's expressed requirement to a structured business application and a reviewable validation process. Use no text, letters, numerals or readable interface labels anywhere. Any hint of industrial work must remain tiny and abstract in the distant background, never the focus; no robotic arm, no factory equipment or conveyor as a foreground subject. Materials: soft matte white ceramic-like surfaces, frosted glass, subtle blue edges, generous negative space, smooth detailed rendering and soft ambient shadows. Keep the scene airy, inviting and professional; all objects fully inside the frame, with comfortable margins. No people, faces, mascots, brand marks, logos or watermarks. No dark background, purple neon, dramatic spotlights, busy sci-fi city or photorealistic office furniture. The image should be an original high-quality conceptual product-brand illustration, without depicting real product execution or a real factory.

## 产品预览片

`assets/product-tour.mp4` 是 20 秒静音预览，使用仓库中的三个客户端设计图制作：

| 时间 | 来源 | 画面标题 |
|---|---|---|
| 0–6.5 秒 | `docs/_images/client-design/main.png` | 匠心智伴 · 任务协作 |
| 6.5–13 秒 | `docs/_images/client-design/artifacts.png` | 匠心智伴 · 清晰成果 |
| 13–20 秒 | `docs/_images/client-design/in-session.png` | 匠心智搭 · 应用构建 |

来源是设计图，不是真实操作录像；原始设计图保持不变。第三段展示智能体修改日报班次筛选功能、查看变更并在运行验证命令前等待用户确认。片中始终显示「产品设计示意 · 具体功能以当前版本为准」，不以动画表示实际执行进度。每个场景轻微推近，场景间淡化衔接。

- 视频：H.264，1280 × 720，24 fps，yuv420p，`faststart`，20 秒，无音频轨道。
- 字幕：`assets/product-tour.vtt`，补充各画面的中文内容描述；影片没有声音。
- 封面：`assets/product-tour-poster.png`，取自影片第 2 秒。
- 页面应使用原生播放控件，默认不自动播放，`preload="metadata"`，并提供字幕及设计示意说明。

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
