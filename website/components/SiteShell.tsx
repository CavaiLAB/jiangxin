import { useEffect, useRef, useState, type ReactNode } from "react";
import { useHead, withBase } from "@rspress/core/runtime";
import mascot from "../../docs/_images/website/mascot.png";
import "./site.css";

export const siteLink = (path = "") => withBase(`/${path.replace(/^\//, "")}`);

export function Arrow({ down = false }: { down?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      className={down ? "site-arrow site-arrow-down" : "site-arrow"}
    >
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

export function SiteShell({
  page,
  children,
}: {
  page: "home" | "download";
  children: ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  useHead({
    title:
      page === "download"
        ? "客户端下载 - 匠心工业智能体平台"
        : "匠心工业智能体平台 · 让想法成为可运行的系统",
  });
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape" && menuOpen) {
        setMenuOpen(false);
        menuButton.current?.focus();
      }
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [menuOpen]);
  return (
    <div className="jx-site">
      <a className="site-skip" href="#main-content">
        跳到主要内容
      </a>
      <header className="site-header">
        <div className="site-nav-wrap">
          <a
            className="site-brand"
            href={siteLink()}
            aria-label="匠心工业智能体平台首页"
          >
            <img src={mascot} alt="" width="44" height="44" />
            <span>
              <strong>匠心</strong>
              <span>工业智能体平台</span>
            </span>
          </a>
          <button
            ref={menuButton}
            type="button"
            className="site-menu-toggle"
            aria-label={menuOpen ? "收起导航" : "打开导航"}
            aria-expanded={menuOpen}
            aria-controls="site-navigation"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            <span />
            <span />
            <span />
          </button>
          <nav
            id="site-navigation"
            className={`site-navigation${menuOpen ? " is-open" : ""}`}
            aria-label="主导航"
            onClick={() => setMenuOpen(false)}
          >
            <a href={siteLink("#platform")}>产品</a>
            <a href={siteLink("#scenarios")}>应用场景</a>
            <a href={siteLink("plugins/index.html")}>插件</a>
            <a href={siteLink("overview.html")}>文档</a>
            <a
              className="site-nav-download"
              href={siteLink("download.html")}
              aria-current={page === "download" ? "page" : undefined}
            >
              下载客户端 <Arrow down />
            </a>
          </nav>
        </div>
      </header>
      <main id="main-content">{children}</main>
      <footer className="site-footer">
        <div className="site-footer-top site-container">
          <div className="site-footer-brand">
            <a className="site-brand" href={siteLink()}>
              <img src={mascot} alt="" width="44" height="44" />
              <span>
                <strong>匠心</strong>
                <span>工业智能体平台</span>
              </span>
            </a>
            <p>企业级的 AI 原生平台。</p>
          </div>
          <div>
            <h2>探索匠心</h2>
            <a href={siteLink("#platform")}>产品介绍</a>
            <a href={siteLink("download.html")}>客户端下载</a>
            <a href={siteLink("plugins/index.html")}>插件目录</a>
          </div>
          <div>
            <h2>开发与支持</h2>
            <a href={siteLink("18-quickstart.html")}>快速上手</a>
            <a href={siteLink("overview.html")}>平台文档</a>
            <a href="https://github.com/CavaiLAB/jiangxin">GitHub</a>
          </div>
          <div>
            <h2>深入了解</h2>
            <a href={siteLink("04-architecture.html")}>平台架构</a>
            <a href={siteLink("13-roadmap.html")}>产品路线</a>
            <a href="https://kun.zcclaw.cn/">Kun 框架</a>
          </div>
        </div>
        <div className="site-footer-bottom site-container">
          <span>匠心 · 让想法在工作中生长</span>
          <span>代码开源，品牌标识保留权利。</span>
        </div>
      </footer>
    </div>
  );
}
