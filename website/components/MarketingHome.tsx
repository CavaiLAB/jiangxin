import { useRef, useState, type KeyboardEvent } from "react";
import { Arrow, SiteShell, siteLink } from "./SiteShell";
import mainView from "../../docs/_images/client-design/main.png";
import sessionView from "../../docs/_images/client-design/in-session.png";
import pluginView from "../../docs/_images/client-design/plugins.png";
import mascot from "../../docs/_images/website/mascot.png";
import industrialIllustration from "../assets/industrial-collaboration.png";
import productTour from "../assets/product-tour.mp4";
import productTourPoster from "../assets/product-tour-poster.png";
import productTourCaptions from "../assets/product-tour.vtt";

const views = [
  {
    title: "一个工作区",
    eyebrow: "WORKSPACE",
    heading: "从一句话开始，让工作向前一步。",
    description:
      "围绕同一件事，把对话、文件、工具和成果放在一起。减少来回切换，把注意力留给真正重要的工作。",
    image: mainView,
    alt: "匠心工作区设计示意：左侧会话、中间对话、右侧文件和应用入口",
  },
  {
    title: "人与智能体协作",
    eyebrow: "COLLABORATION",
    heading: "让智能体执行，让人掌握方向。",
    description:
      "用自然语言描述需求，在同一界面查看执行过程与修改结果。关键操作先确认，让每一步都有据可循。",
    image: sessionView,
    alt: "人机协作设计示意：智能体修改日报筛选功能，执行命令前等待用户确认",
  },
  {
    title: "用插件扩展",
    eyebrow: "EXTENSIONS",
    heading: "让熟悉的工具，成为新的能力。",
    description:
      "连接业务系统，接入专业工具，把组织的工作方法沉淀为可复用的能力。随业务需要，逐步扩展。",
    image: pluginView,
    alt: "插件管理设计示意：按分类浏览已安装插件和可用能力",
  },
];

function WorkspacePreview() {
  const [selected, setSelected] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = views[selected]!;
  const changeTab = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % views.length;
    else if (event.key === "ArrowLeft")
      next = (index + views.length - 1) % views.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = views.length - 1;
    else return;
    event.preventDefault();
    setSelected(next);
    tabRefs.current[next]?.focus();
  };
  return (
    <section
      className="site-workspace site-container"
      id="platform"
      aria-labelledby="workspace-title"
    >
      <div className="site-tabs" role="tablist" aria-label="产品设计预览">
        {views.map((view, index) => (
          <button
            key={view.title}
            ref={(element) => {
              tabRefs.current[index] = element;
            }}
            type="button"
            role="tab"
            id={`preview-tab-${index}`}
            aria-controls="workspace-preview"
            aria-selected={selected === index}
            tabIndex={selected === index ? 0 : -1}
            onClick={() => setSelected(index)}
            onKeyDown={(event) => changeTab(event, index)}
          >
            <span className="site-tab-dot" />
            {view.title}
          </button>
        ))}
      </div>
      <div
        id="workspace-preview"
        role="tabpanel"
        aria-labelledby={`preview-tab-${selected}`}
        tabIndex={0}
      >
        <div className="site-preview-frame">
          <div className="site-preview-toolbar">
            <span>
              <i />
              <i />
              <i />
            </span>
            <span>匠心 · Agent 工作区</span>
            <span className="site-preview-badge">产品设计预览</span>
          </div>
          <img
            src={current.image}
            alt={current.alt}
            width="1440"
            height="900"
          />
        </div>
        <div className="site-preview-caption">
          <div>
            <span className="site-eyebrow">{current.eyebrow}</span>
            <h2 id="workspace-title">{current.heading}</h2>
          </div>
          <p>
            {current.description}
            <small>界面为设计示意，具体功能以当前版本为准。</small>
          </p>
        </div>
      </div>
    </section>
  );
}

function ProductFilm() {
  return (
    <section
      className="site-film site-container"
      id="film"
      aria-labelledby="film-title"
      data-reveal
    >
      <div className="site-film-copy">
        <span className="site-eyebrow">A CLOSER LOOK</span>
        <h2 id="film-title">
          看见协作，
          <br />
          发生的样子。
        </h2>
        <p>20 秒，看看对话、成果与插件如何在一个工作区里相遇。</p>
        <span className="site-film-duration">
          <span aria-hidden="true">▷</span> 00:20 / 产品预览短片
        </span>
        <small id="film-description">
          产品设计示意，具体功能以当前版本为准。点击播放器开始观看，短片无音频。
        </small>
        <details className="site-film-transcript" id="film-transcript">
          <summary>短片文字说明</summary>
          <ol>
            <li>
              <strong>0–6.5 秒 · 一个工作区</strong>
              <p>左侧浏览会话，中间描述需求，右侧打开文件与工具。</p>
            </li>
            <li>
              <strong>6.5–13 秒 · 清晰的成果</strong>
              <p>文档、表格、演示稿与数据看板，在同一个工作区查看。</p>
            </li>
            <li>
              <strong>13–20 秒 · 按需启用插件</strong>
              <p>在插件页了解可用的连接器、技能和应用。</p>
            </li>
          </ol>
        </details>
      </div>
      <div className="site-film-player">
        <video
          controls
          playsInline
          preload="metadata"
          poster={productTourPoster}
          width="1280"
          height="720"
          aria-label="匠心产品设计预览短片"
          aria-describedby="film-description film-transcript"
        >
          <source src={productTour} type="video/mp4" />
          <track
            kind="captions"
            src={productTourCaptions}
            srcLang="zh"
            label="中文说明"
            default
          />
          你的浏览器暂不支持视频播放，可以查看上方产品设计预览。
        </video>
      </div>
    </section>
  );
}

function ScenarioIcon({ kind }: { kind: "factory" | "document" | "code" }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {kind === "factory" ? (
        <>
          <path d="M4 27V14l8 4v-7l8 5V5h6v22H4Z" />
          <path d="M9 22h2m5 0h2m5 0h1" />
        </>
      ) : kind === "document" ? (
        <>
          <path d="M8 4h11l6 6v18H8zM19 4v7h6M12 16h9M12 21h7" />
          <path d="M4 9v18" />
        </>
      ) : (
        <>
          <path d="m10 10-6 6 6 6m12-12 6 6-6 6M19 6l-6 20" />
        </>
      )}
    </svg>
  );
}

export default function MarketingHome() {
  return (
    <SiteShell page="home">
      <section className="site-hero" aria-labelledby="hero-title">
        <div className="site-hero-grid" aria-hidden="true" />
        <div className="site-hero-content site-container">
          <div className="site-hero-kicker">
            <span />
            面向组织 · 为工业而生
          </div>
          <h1 id="hero-title">
            让想法，成为
            <br />
            <em>可运行的系统。</em>
          </h1>
          <p className="site-hero-description">
            企业级的 AI
            原生平台。人用自然语言说清要什么，智能体把它落成可运行的系统；系统上线后在人的反馈里继续改进。
          </p>
          <div className="site-actions">
            <a
              className="site-button site-button-primary"
              href={siteLink("download.html")}
            >
              获取匠心 <Arrow />
            </a>
            <a className="site-button site-button-secondary" href="#film">
              观看产品短片 <Arrow down />
            </a>
          </div>
          <div className="site-hero-note">
            <span>自然语言构建</span>
            <i />
            <span>人机协作</span>
            <i />
            <span>持续演进</span>
          </div>
        </div>
        <div className="site-orbit site-orbit-left" aria-hidden="true">
          <span>想法</span>
          <span className="site-orbit-plus">+</span>
        </div>
        <div className="site-orbit site-orbit-right" aria-hidden="true">
          <span className="site-orbit-spark">✦</span>
          <span>行动</span>
        </div>
      </section>
      <WorkspacePreview />
      <ProductFilm />
      <section
        className="site-scenarios"
        id="scenarios"
        aria-labelledby="scenario-title"
        data-reveal
      >
        <div className="site-container">
          <div className="site-section-heading">
            <div>
              <span className="site-eyebrow">BUILT FOR REAL WORK</span>
              <h2 id="scenario-title">
                从日常工作，
                <br />
                到工业现场。
              </h2>
            </div>
            <p>
              从具体的问题出发，连接业务与技术。
              <br />
              让每个团队，都能找到自己的使用方式。
            </p>
          </div>
          <figure className="site-industry-illustration">
            <img
              src={industrialIllustration}
              width="1774"
              height="887"
              alt="工业协作概念插画：机械臂、生产线和数字工具通过蓝青色网络相连"
              loading="lazy"
            />
            <figcaption>连接工具、业务与现场经验 · 场景概念插画</figcaption>
          </figure>
          <div className="site-scenario-grid">
            <a
              className="site-scenario-card"
              href={siteLink("guide.html#conversation")}
            >
              <div className="site-card-top">
                <span className="site-scenario-icon">
                  <ScenarioIcon kind="factory" />
                </span>
                <span>01 / INDUSTRY</span>
              </div>
              <h3>走进工业现场</h3>
              <p>从设备、质量到生产协同，把现场经验变成可复用的工作方法。</p>
              <div className="site-card-tags">
                <span>设备管理</span>
                <span>质量分析</span>
                <span>生产协同</span>
              </div>
              <div className="site-card-link">
                探索工业场景 <Arrow />
              </div>
            </a>
            <a
              className="site-scenario-card"
              href={siteLink("guide.html#start")}
            >
              <div className="site-card-top">
                <span className="site-scenario-icon site-icon-teal">
                  <ScenarioIcon kind="document" />
                </span>
                <span>02 / WORKSPACE</span>
              </div>
              <h3>处理日常工作</h3>
              <p>
                整理资料、分析文件、起草内容。在同一个工作区里，推进一件完整的事。
              </p>
              <div className="site-card-tags">
                <span>资料整理</span>
                <span>数据分析</span>
                <span>内容创作</span>
              </div>
              <div className="site-card-link">
                了解工作区 <Arrow />
              </div>
            </a>
            <a className="site-scenario-card" href={siteLink("plugins.html")}>
              <div className="site-card-top">
                <span className="site-scenario-icon site-icon-violet">
                  <ScenarioIcon kind="code" />
                </span>
                <span>03 / BUILD</span>
              </div>
              <h3>构建业务应用</h3>
              <p>
                说清需求，逐步形成界面、流程与能力。以插件为基础，让业务持续生长。
              </p>
              <div className="site-card-tags">
                <span>自然语言</span>
                <span>插件扩展</span>
                <span>持续改进</span>
              </div>
              <div className="site-card-link">
                了解构建方式 <Arrow />
              </div>
            </a>
          </div>
          <p className="site-scenario-note">
            以上为应用方向示例，实际能力以组织开放的工具与当前版本为准。
          </p>
        </div>
      </section>
      <section
        className="site-foundation site-container"
        aria-labelledby="foundation-title"
        data-reveal
      >
        <div className="site-foundation-copy">
          <span className="site-eyebrow">DESIGNED FOR TEAMS</span>
          <h2 id="foundation-title">
            为组织而设计，
            <br />
            从连接开始。
          </h2>
          <p>
            让智能体进入企业的工作方式，也让权限、模型和业务系统有统一的管理入口。
          </p>
          <a className="site-text-link" href={siteLink("guide.html#plugins")}>
            了解如何连接工具 <Arrow />
          </a>
        </div>
        <div className="site-foundation-list">
          <article>
            <span>01</span>
            <div>
              <h3>模型，统一管理</h3>
              <p>管理员配置模型服务，成员使用平台开放的模型。</p>
            </div>
          </article>
          <article>
            <span>02</span>
            <div>
              <h3>工具，按需连接</h3>
              <p>通过插件与连接器，把专业能力带进工作区。</p>
            </div>
          </article>
          <article>
            <span>03</span>
            <div>
              <h3>关键步骤，由人确认</h3>
              <p>围绕人的判断设计协作过程，让执行与反馈形成闭环。</p>
            </div>
          </article>
        </div>
      </section>
      <section
        className="site-start site-container"
        aria-labelledby="start-title"
        data-reveal
      >
        <div className="site-start-art" aria-hidden="true">
          <span />
          <img src={mascot} alt="" width="240" height="240" loading="lazy" />
        </div>
        <div>
          <span className="site-eyebrow">YOUR NEXT IDEA STARTS HERE</span>
          <h2 id="start-title">
            下一件事，
            <br />
            和匠心一起开始。
          </h2>
          <p>从一件熟悉的工作开始，把目标说给匠心。</p>
          <div className="site-actions">
            <a
              className="site-button site-button-primary"
              href={siteLink("download.html")}
            >
              获取匠心 <Arrow />
            </a>
            <a
              className="site-button site-button-secondary"
              href={siteLink("guide.html")}
            >
              查看使用说明
            </a>
          </div>
        </div>
      </section>
    </SiteShell>
  );
}
