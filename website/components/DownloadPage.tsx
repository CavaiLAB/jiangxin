import mascot from "../../docs/_images/website/mascot.png";
import { SiteShell, siteLink } from "./SiteShell";
import "./download.css";

const REPOSITORY = "https://github.com/CavaiLAB/jiangxin";
const BUILD_GUIDE = `${REPOSITORY}/blob/main/apps/desktop/README.md#打包`;

function ArrowIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M5 12h14m-5-5 5 5-5 5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PlatformIcon({ platform }: { platform: "mac" | "windows" | "linux" }) {
  if (platform === "mac") {
    return (
      <svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
        <path d="M22.3 17.2c0-3.1 2.5-4.6 2.6-4.7-1.4-2.1-3.7-2.3-4.5-2.3-1.9-.2-3.7 1.1-4.7 1.1s-2.4-1.1-4-1.1c-2.1 0-4.1 1.2-5.2 3.1-2.2 3.8-.6 9.4 1.6 12.5 1.1 1.5 2.3 3.1 3.9 3 1.6-.1 2.2-1 4.1-1s2.5 1 4.2 1c1.8 0 2.9-1.6 3.9-3.1 1.2-1.8 1.7-3.5 1.8-3.6-.1 0-3.7-1.4-3.7-4.9ZM19.2 8.3c.9-1.2 1.6-2.8 1.4-4.4-1.4.1-3.1.9-4.1 2.1-.9 1.1-1.7 2.7-1.5 4.2 1.6.1 3.2-.8 4.2-1.9Z" />
      </svg>
    );
  }
  if (platform === "windows") {
    return (
      <svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
        <path d="m3 6 11-1.5v10.3H3V6Zm13-1.8L29 2.5v12.3H16V4.2ZM3 17h11v10.3L3 25.8V17Zm13 0h13v12.3l-13-1.7V17Z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect
        x="3"
        y="5"
        width="26"
        height="22"
        rx="4"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        d="m9 12 4 4-4 4m8 0h6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function DownloadPage() {
  return (
    <SiteShell page="download">
      <div className="download-page">
        <section className="download-hero" aria-labelledby="download-title">
          <p className="download-eyebrow">桌面客户端</p>
          <h1 id="download-title">
            让匠心，<span>与你一起工作。</span>
          </h1>
          <p className="download-intro">
            在熟悉的桌面上，与智能体对话、探索和协作。
            <br />
            把你的想法，带进每一天的工作。
          </p>
          <p className="download-release-note">
            <span aria-hidden="true" />
            公开安装包尚未发布
          </p>
          <figure className="download-preview">
            <div className="download-preview-bar" aria-hidden="true">
              <span className="download-window-dots">
                <i />
                <i />
                <i />
              </span>
              <span>匠心工业智能体平台</span>
              <span className="download-window-spacer" />
            </div>
            <div className="download-preview-content">
              <span
                className="download-orbit download-orbit-one"
                aria-hidden="true"
              />
              <span
                className="download-orbit download-orbit-two"
                aria-hidden="true"
              />
              <div
                className="download-preview-label download-preview-label-left"
                aria-hidden="true"
              >
                <span>✧</span> 从一个想法开始
              </div>
              <div
                className="download-preview-label download-preview-label-right"
                aria-hidden="true"
              >
                <span>↗</span> 与匠心一起探索
              </div>
              <img
                src={mascot}
                width="240"
                height="240"
                alt="戴着工程帽的匠心吉祥物"
                className="download-mascot"
                fetchPriority="high"
              />
              <p className="download-preview-greeting">你好，我是匠心</p>
              <p className="download-preview-subtitle">企业级的 AI 原生平台</p>
            </div>
            <figcaption>客户端界面示意</figcaption>
          </figure>
        </section>

        <section
          className="download-platforms download-container"
          aria-labelledby="download-platform-title"
        >
          <div className="download-section-heading">
            <div>
              <p className="download-eyebrow">选择你的平台</p>
              <h2 id="download-platform-title">从这里开始</h2>
            </div>
            <p>客户端发布后，可在这里获取对应版本。</p>
          </div>
          <div className="download-platform-grid">
            <article className="download-platform-card download-platform-card-featured">
              <div className="download-platform-top">
                <PlatformIcon platform="mac" />
                <span className="download-platform-status download-platform-status-preview">
                  开发预览
                </span>
              </div>
              <h3>macOS</h3>
              <p className="download-platform-architecture">Apple 芯片</p>
              <p className="download-platform-description">
                已有本机构建方式，公开安装包尚未发布。开发者可按指南体验。
              </p>
              <a
                className="download-button download-button-primary"
                href={BUILD_GUIDE}
                target="_blank"
                rel="noopener noreferrer"
              >
                查看构建指南
                <ArrowIcon />
              </a>
              <a
                className="download-text-link"
                href={`${REPOSITORY}/releases`}
                target="_blank"
                rel="noopener noreferrer"
              >
                查看版本发布 <span aria-hidden="true">↗</span>
              </a>
            </article>
            <article className="download-platform-card">
              <div className="download-platform-top">
                <PlatformIcon platform="windows" />
                <span className="download-platform-status">暂未提供</span>
              </div>
              <h3>Windows</h3>
              <p className="download-platform-architecture">桌面客户端</p>
              <p className="download-platform-description">
                目前没有可供下载的 Windows 安装包。
              </p>
              <p className="download-unavailable">安装包尚未发布</p>
            </article>
            <article className="download-platform-card">
              <div className="download-platform-top">
                <PlatformIcon platform="linux" />
                <span className="download-platform-status">暂未提供</span>
              </div>
              <h3>Linux</h3>
              <p className="download-platform-architecture">桌面客户端</p>
              <p className="download-platform-description">
                目前没有可供下载的 Linux 安装包。
              </p>
              <p className="download-unavailable">安装包尚未发布</p>
            </article>
          </div>
        </section>

        <section
          className="download-developer download-container"
          aria-labelledby="download-developer-title"
        >
          <div className="download-developer-copy">
            <span className="download-code-mark" aria-hidden="true">
              &lt;/&gt;
            </span>
            <div>
              <h2 id="download-developer-title">想先动手探索？</h2>
              <p>获取项目源码，跟随文档了解匠心，或构建自己的本地开发环境。</p>
              <p className="download-source-note">
                源码 ZIP 包用于开发，不是客户端安装包。
              </p>
            </div>
          </div>
          <div className="download-developer-actions">
            <a
              className="download-button download-button-outline"
              href={`${REPOSITORY}/archive/refs/heads/main.zip`}
            >
              下载源码 ZIP
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </a>
            <a
              className="download-text-link"
              href={siteLink("18-quickstart.html")}
            >
              阅读快速上手 <span aria-hidden="true">→</span>
            </a>
          </div>
        </section>

        <section
          className="download-faq download-container"
          aria-labelledby="download-faq-title"
        >
          <div className="download-faq-heading">
            <p className="download-eyebrow">你可能想知道</p>
            <h2 id="download-faq-title">常见问题</h2>
            <p>开始使用前，先了解这些。</p>
          </div>
          <div className="download-faq-list">
            <details>
              <summary>
                现在可以下载安装匠心吗？<span aria-hidden="true">+</span>
              </summary>
              <p>
                目前尚未发布公开安装包。开发者可以参考 macOS
                构建指南在本机体验；正式发布信息会记录在{" "}
                <a
                  href={`${REPOSITORY}/releases`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  版本发布页
                </a>
                。
              </p>
            </details>
            <details>
              <summary>
                macOS 的开发预览支持哪些电脑？<span aria-hidden="true">+</span>
              </summary>
              <p>
                当前本机构建支持搭载 Apple 芯片的
                Mac。构建产物用于开发体验，尚未签名或公证。准备条件和操作步骤请看{" "}
                <a href={BUILD_GUIDE} target="_blank" rel="noopener noreferrer">
                  构建指南
                </a>
                。
              </p>
            </details>
            <details>
              <summary>
                使用时需要自己配置模型吗？<span aria-hidden="true">+</span>
              </summary>
              <p>
                平台管理员统一配置模型服务。连接平台并登录后，你可以选择管理员向你开放的模型；无需自行填写模型地址或
                API 密钥。
              </p>
            </details>
            <details>
              <summary>
                在哪里了解使用方式和插件？<span aria-hidden="true">+</span>
              </summary>
              <p>
                可以从 <a href={siteLink("18-quickstart.html")}>快速上手</a>
                开始，或浏览{" "}
                <a href={siteLink("plugins/index.html")}>插件目录</a>
                ，查看各个插件的功能介绍和使用方式。
              </p>
            </details>
          </div>
        </section>
      </div>
    </SiteShell>
  );
}
