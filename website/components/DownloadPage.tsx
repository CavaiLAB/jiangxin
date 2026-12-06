import mascot from "../../docs/_images/website/mascot.png";
import { SiteShell, siteLink } from "./SiteShell";
import "./download.css";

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
            在熟悉的桌面上，与匠心智伴协作、与匠心智搭构建。
            <br />
            从日常任务与资料，到业务应用的持续改进。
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
              <p className="download-preview-subtitle">
                办公有智伴 · 搭建有智搭
              </p>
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
            <article
              className="download-platform-card download-platform-card-featured"
              data-reveal
            >
              <div className="download-platform-top">
                <PlatformIcon platform="mac" />
                <span className="download-platform-status">暂未提供</span>
              </div>
              <h3>macOS</h3>
              <p className="download-platform-architecture">桌面客户端</p>
              <p className="download-platform-description">
                目前没有可供下载的 macOS 安装包。
              </p>
              <p className="download-unavailable">安装包尚未发布</p>
            </article>
            <article className="download-platform-card" data-reveal>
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
            <article className="download-platform-card" data-reveal>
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
          className="download-onboarding download-container"
          aria-labelledby="download-onboarding-title"
          data-reveal
        >
          <div className="download-onboarding-copy">
            <span className="download-workspace-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none">
                <rect
                  x="3"
                  y="4"
                  width="18"
                  height="16"
                  rx="3"
                  stroke="currentColor"
                  strokeWidth="1.6"
                />
                <path
                  d="M3 9h18M9 9v11m4-7h4m-4 3h3"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <div>
              <h2 id="download-onboarding-title">从你的组织开始使用</h2>
              <p>
                如果所在组织已开放匠心，请联系管理员获取平台地址、账号和客户端安装方式。
                登录后，即可使用组织向你开放的模型与工具。
              </p>
            </div>
          </div>
          <div className="download-onboarding-actions">
            <a
              className="download-button download-button-outline"
              href={siteLink("guide.html")}
            >
              阅读使用说明
              <ArrowIcon />
            </a>
            <a className="download-text-link" href={siteLink("plugins.html")}>
              了解插件 <span aria-hidden="true">→</span>
            </a>
          </div>
        </section>

        <section
          className="download-faq download-container"
          aria-labelledby="download-faq-title"
          data-reveal
        >
          <div className="download-faq-heading">
            <p className="download-eyebrow">你可能想知道</p>
            <h2 id="download-faq-title">常见问题</h2>
            <p>开始使用前，先了解这些。</p>
          </div>
          <div className="download-faq-list">
            <details>
              <summary>
                现在可以在官网下载客户端吗？<span aria-hidden="true">+</span>
              </summary>
              <p>
                目前尚未发布公开安装包。如果所在组织已提供客户端，请联系组织管理员获取安装方式。
              </p>
            </details>
            <details>
              <summary>
                第一次使用，需要准备什么？<span aria-hidden="true">+</span>
              </summary>
              <p>
                向组织管理员确认平台地址、登录账号和可用的工作空间。
                连接平台后，可按照 <a href={siteLink("guide.html")}>使用说明</a>
                开始第一次对话。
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
                可以从 <a href={siteLink("guide.html")}>使用说明</a>
                开始，或浏览 <a href={siteLink("plugins.html")}>插件介绍</a>
                。实际可用的插件以组织管理员开放的范围为准。
              </p>
            </details>
          </div>
        </section>
      </div>
    </SiteShell>
  );
}
