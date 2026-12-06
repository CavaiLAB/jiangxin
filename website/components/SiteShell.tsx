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
  page: "home" | "download" | "plugins" | "guide";
  children: ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const titles = {
    home: "匠心工业智能体平台 · 匠心智伴与匠心智搭",
    download: "客户端下载 - 匠心工业智能体平台",
    plugins: "插件 - 匠心工业智能体平台",
    guide: "使用说明 - 匠心工业智能体平台",
  };
  const canonical = `https://zcclaw.cn/${page === "home" ? "" : `${page}.html`}`;
  useHead({
    title: titles[page],
    link: [{ rel: "canonical", href: canonical }],
    meta: [{ property: "og:url", content: canonical }],
  });
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const elements = [
      ...document.querySelectorAll<HTMLElement>("[data-reveal]"),
    ];
    if (media.matches || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting) {
            entry.target.removeAttribute("data-reveal-pending");
            observer.unobserve(entry.target);
          }
      },
      { threshold: 0.08 },
    );
    for (const element of elements) {
      if (element.getBoundingClientRect().top > window.innerHeight)
        element.setAttribute("data-reveal-pending", "true");
      observer.observe(element);
    }
    const reduce = () => {
      if (media.matches) {
        observer.disconnect();
        elements.forEach((element) =>
          element.removeAttribute("data-reveal-pending"),
        );
      }
    };
    media.addEventListener("change", reduce);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", reduce);
    };
  }, [page]);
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
            <a
              href={siteLink()}
              aria-current={page === "home" ? "page" : undefined}
            >
              首页
            </a>
            <a href={siteLink("#scenarios")}>应用场景</a>
            <a
              href={siteLink("plugins.html")}
              aria-current={page === "plugins" ? "page" : undefined}
            >
              插件
            </a>
            <a
              href={siteLink("guide.html")}
              aria-current={page === "guide" ? "page" : undefined}
            >
              使用说明
            </a>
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
            <p>面向工业企业的办公协同与应用建设。</p>
          </div>
          <div>
            <h2>探索匠心</h2>
            <a href={siteLink()}>首页</a>
            <a href={siteLink("#scenarios")}>应用场景</a>
            <a href={siteLink("plugins.html")}>插件</a>
          </div>
          <div>
            <h2>开始使用</h2>
            <a href={siteLink("guide.html")}>使用说明</a>
            <a href={siteLink("download.html")}>下载客户端</a>
            <a href={siteLink("guide.html#faq")}>常见问题</a>
          </div>
          <div>
            <h2>与匠心一起</h2>
            <p className="site-footer-note">
              匠心智伴，协同办公；
              <br />
              匠心智搭，构建应用。
            </p>
          </div>
        </div>
        <div className="site-footer-bottom site-container">
          <span>匠心 · 办公协同与智能搭建</span>
          <span>匠心工业智能体平台 · zcclaw.cn</span>
        </div>
      </footer>
    </div>
  );
}
