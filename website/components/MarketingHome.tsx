import { useRef, useState, type KeyboardEvent } from "react";
import { Arrow, SiteShell, siteLink } from "./SiteShell";
import mainView from "../../docs/_images/client-design/main.png";
import sessionView from "../../docs/_images/client-design/in-session.png";
import pluginView from "../../docs/_images/client-design/plugins.png";
import mascot from "../../docs/_images/website/mascot.png";
import collaborationIllustration from "../assets/office-builder-collaboration.png";
import productTour from "../assets/product-tour.mp4";
import productTourPoster from "../assets/product-tour-poster.png";
import productTourCaptions from "../assets/product-tour.vtt";

const views = [
  {
    title: "智伴工作区",
    eyebrow: "AI WORK COMPANION",
    heading: "匠心智伴，与你一起推进日常工作。",
    description:
      "围绕任务办理、资料处理和业务协作，把对话、文件、工具与成果放在一起。说清目标，在人工确认与反馈中继续推进。",
    image: mainView,
    alt: "匠心工作区设计示意：左侧会话、中间对话、右侧文件和应用入口",
  },
  {
    title: "智搭协作",
    eyebrow: "AI APP BUILDER",
    heading: "匠心智搭，让业务需求逐步成形。",
    description:
      "从自然语言描述的业务需求出发，逐步构建界面与流程。检查修改、验证结果，再通过持续反馈推进应用维护。",
    image: sessionView,
    alt: "人机协作设计示意：智能体修改日报筛选功能，执行命令前等待用户确认",
  },
  {
    title: "用插件扩展",
    eyebrow: "EXTENSIONS",
    heading: "连接工作所需的工具与服务。",
    description:
      "通过组织开放的插件与连接器，为办公协作和应用建设接入所需能力。随着业务需要，逐步扩展工作方式。",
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
            <span>匠心 · 智伴与智搭</span>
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
          从办公协作，
          <br />
          看见应用成形。
        </h2>
        <p>20 秒，了解智伴的任务与成果，以及智搭的应用构建方式。</p>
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
              <strong>0–6.5 秒 · 智伴：任务协作</strong>
              <p>左侧浏览会话，中间描述需求，右侧打开文件与工具。</p>
            </li>
            <li>
              <strong>6.5–13 秒 · 智伴：清晰成果</strong>
              <p>文档、表格、演示稿与数据看板，在同一个工作区查看。</p>
            </li>
            <li>
              <strong>13–20 秒 · 智搭：应用构建</strong>
              <p>
                用自然语言提出应用修改需求，查看处理过程，并在执行操作前进行确认。
              </p>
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

function ScenarioIcon({ kind }: { kind: "tasks" | "document" | "code" }) {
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
      {kind === "tasks" ? (
        <>
          <rect x="5" y="4" width="22" height="24" rx="3" />
          <path d="m9 11 2 2 3-4m3 3h5m-13 8 2 2 3-4m3 3h5" />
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

function ProductPathways() {
  return (
    <section
      className="site-pathways site-container"
      id="capabilities"
      aria-label="匠心智伴与匠心智搭"
    >
      <article className="site-pathway-card" data-reveal>
        <div className="site-pathway-top">
          <span className="site-eyebrow">AI WORK COMPANION</span>
          <span className="site-pathway-icon" aria-hidden="true">
            <ScenarioIcon kind="tasks" />
          </span>
        </div>
        <h2>匠心智伴</h2>
        <p className="site-pathway-role">企业 AI 工作伙伴</p>
        <p className="site-pathway-description">
          面向任务办理、资料处理和业务协作。说清目标，让智能体协助推进，在你的确认与反馈中完成工作。
        </p>
        <ul className="site-pathway-features" aria-label="智伴的工作方向">
          <li>任务办理</li>
          <li>资料处理</li>
          <li>业务协作</li>
        </ul>
        <a className="site-text-link" href={siteLink("guide.html#companion")}>
          了解智伴用法 <Arrow />
        </a>
      </article>
      <article className="site-pathway-card site-pathway-builder" data-reveal>
        <div className="site-pathway-top">
          <span className="site-eyebrow">AI APP BUILDER</span>
          <span className="site-pathway-icon" aria-hidden="true">
            <ScenarioIcon kind="code" />
          </span>
        </div>
        <h2>匠心智搭</h2>
        <p className="site-pathway-role">用自然语言，推进业务应用建设</p>
        <p className="site-pathway-description">
          面向业务应用的构建、验证与维护。从一个具体需求开始，通过逐步执行、人工确认和持续反馈，让应用逐步成形。
        </p>
        <ul className="site-pathway-features" aria-label="智搭的工作方向">
          <li>应用构建</li>
          <li>结果验证</li>
          <li>持续维护</li>
        </ul>
        <a className="site-text-link" href={siteLink("guide.html#builder")}>
          了解智搭用法 <Arrow />
        </a>
      </article>
    </section>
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
            工业企业 · 办公协同与应用建设
          </div>
          <h1 id="hero-title">
            办公有智伴，
            <br />
            <em>搭建有智搭。</em>
          </h1>
          <p className="site-hero-description">
            匠心工业智能体平台是面向工业企业办公协同与应用建设的企业级 AI
            原生平台。
          </p>
          <div className="site-actions">
            <a className="site-button site-button-primary" href="#capabilities">
              了解智伴与智搭 <Arrow />
            </a>
            <a className="site-button site-button-secondary" href="#film">
              观看产品短片 <Arrow down />
            </a>
          </div>
          <div className="site-hero-note">
            <span>自然语言交互</span>
            <i />
            <span>人工确认</span>
            <i />
            <span>持续反馈</span>
          </div>
        </div>
        <div className="site-orbit site-orbit-left" aria-hidden="true">
          <span>协作</span>
          <span className="site-orbit-plus">+</span>
        </div>
        <div className="site-orbit site-orbit-right" aria-hidden="true">
          <span className="site-orbit-spark">✦</span>
          <span>搭建</span>
        </div>
      </section>
      <ProductPathways />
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
              <span className="site-eyebrow">
                WORK TOGETHER, BUILD TOGETHER
              </span>
              <h2 id="scenario-title">
                推进今天的工作，
                <br />
                搭建明天的应用。
              </h2>
            </div>
            <p>
              从工业企业每天面对的任务与需求出发。
              <br />
              让办公协作与应用建设，接上同一条工作线。
            </p>
          </div>
          <figure className="site-collaboration-illustration">
            <img
              src={collaborationIllustration}
              width="1774"
              height="887"
              alt="办公协同与应用建设概念插画：任务、资料与模块化业务应用相互连接"
              loading="lazy"
            />
            <figcaption>连接任务、资料与业务应用 · 场景概念插画</figcaption>
          </figure>
          <div className="site-scenario-grid">
            <a
              className="site-scenario-card"
              href={siteLink("guide.html#companion")}
            >
              <div className="site-card-top">
                <span className="site-scenario-icon">
                  <ScenarioIcon kind="tasks" />
                </span>
                <span>01 / TASKS</span>
              </div>
              <h3>办理办公任务</h3>
              <p>
                梳理目标、拆解步骤、推进办理。让智伴协助处理日常事务，把判断与确认留给你。
              </p>
              <div className="site-card-tags">
                <span>任务梳理</span>
                <span>协助办理</span>
                <span>人工确认</span>
              </div>
              <div className="site-card-link">
                了解任务协作 <Arrow />
              </div>
            </a>
            <a
              className="site-scenario-card"
              href={siteLink("guide.html#companion")}
            >
              <div className="site-card-top">
                <span className="site-scenario-icon site-icon-teal">
                  <ScenarioIcon kind="document" />
                </span>
                <span>02 / KNOWLEDGE</span>
              </div>
              <h3>让资料接上协作</h3>
              <p>
                整理资料、提炼结论、起草内容。在同一个工作区里，把信息变成清晰的协作成果。
              </p>
              <div className="site-card-tags">
                <span>资料整理</span>
                <span>要点提炼</span>
                <span>成果协作</span>
              </div>
              <div className="site-card-link">
                了解资料处理 <Arrow />
              </div>
            </a>
            <a
              className="site-scenario-card"
              href={siteLink("guide.html#builder")}
            >
              <div className="site-card-top">
                <span className="site-scenario-icon site-icon-violet">
                  <ScenarioIcon kind="code" />
                </span>
                <span>03 / BUILD</span>
              </div>
              <h3>构建业务应用</h3>
              <p>
                描述业务需求，与智搭逐步构建界面和流程。验证结果、提出反馈，让应用更贴合实际工作。
              </p>
              <div className="site-card-tags">
                <span>应用构建</span>
                <span>验证迭代</span>
                <span>持续维护</span>
              </div>
              <div className="site-card-link">
                了解应用建设 <Arrow />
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
          <span className="site-eyebrow">PLATFORM DESIGN GOALS</span>
          <h2 id="foundation-title">
            让工作与应用，
            <br />
            有序地持续生长。
          </h2>
          <p>
            平台以可管理、可扩展、可追溯为设计目标，融合智能体执行、身份权限、数据服务和业务工具，逐步推动需求向可运行、可维护的应用转化。
          </p>
          <a className="site-text-link" href={siteLink("guide.html#plugins")}>
            了解工具连接方式 <Arrow />
          </a>
        </div>
        <div className="site-foundation-list">
          <article>
            <span>01</span>
            <div>
              <h3>可管理，围绕组织与权限</h3>
              <p>
                以组织身份、权限范围和人工确认组织协作，让任务办理与应用建设有明确边界。
              </p>
            </div>
          </article>
          <article>
            <span>02</span>
            <div>
              <h3>可扩展，随业务逐步连接</h3>
              <p>
                通过插件、数据服务与业务工具扩展工作方式，让智伴与智搭贴合组织需求。
              </p>
            </div>
          </article>
          <article>
            <span>03</span>
            <div>
              <h3>可追溯，重视过程与反馈</h3>
              <p>
                围绕任务处理、人工确认与持续反馈组织过程，为结果核对和应用维护提供依据。
              </p>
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
          <p>日常办公找智伴，业务应用找智搭。从你的下一个需求开始。</p>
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
