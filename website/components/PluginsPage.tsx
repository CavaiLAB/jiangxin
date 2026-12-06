import { useState } from "react";
import { Arrow, SiteShell, siteLink } from "./SiteShell";
import "./pages.css";

const categories = ["全部", "创作与表达", "任务协作", "账号与连接"] as const;
const plugins = [
  {
    name: "可视化绘图",
    category: "创作与表达",
    icon: "draw",
    tag: "绘图示例",
    color: "purple",
    description: "把流程、思路与系统关系整理成图，让复杂的事情更容易说明白。",
    usage:
      "在组织开放绘图工具后，用自然语言说明要画的流程、节点与关系，再结合预览继续调整。",
    example: "帮我把这份跨部门协作流程整理成一张流程图。",
  },
  {
    name: "任务看板",
    category: "任务协作",
    icon: "tasks",
    tag: "任务管理",
    color: "blue",
    description:
      "集中查看任务、负责人和进度，让一次对话接上团队正在推进的工作。",
    usage:
      "打开工作区中的任务看板，查看任务详情；需要协助时，可将任务交给智能体，并核对发送的内容。",
    example: "整理这项任务的目标、待办步骤和验收要求。",
  },
  {
    name: "GitHub 协作",
    category: "任务协作",
    icon: "branch",
    tag: "连接器示例",
    color: "ink",
    description: "围绕仓库整理问题，检查重复内容，并在确认后提交清晰的 Issue。",
    usage:
      "由管理员准备并开放连接器后，提供仓库与问题描述；先检查草稿，再决定是否提交。",
    example: "根据这份问题报告，帮我起草一条 Issue，先不要提交。",
  },
  {
    name: "设备台账",
    category: "任务协作",
    icon: "factory",
    tag: "场景示例",
    color: "teal",
    description: "以设备信息为起点，探索适合工业现场的查询、筛选与业务界面。",
    usage:
      "在已开放的设备台账示例中浏览和筛选记录。示例数据用于展示，实际业务数据需由组织接入。",
    example: "围绕我们的设备信息，梳理需要记录和查看的字段。",
  },
  {
    name: "工具与账号连接",
    category: "账号与连接",
    icon: "link",
    tag: "组织开放",
    color: "blue",
    description:
      "按需连接组织允许使用的第三方工具，让智能体能协助处理更多事情。",
    usage:
      "选择组织已开放的连接器，按提示前往对应服务完成授权；连接失效时，可以重新授权或断开。",
    example: "查看当前可使用的工具，并说明它们适合处理什么工作。",
  },
  {
    name: "账号与登录",
    category: "账号与连接",
    icon: "user",
    tag: "基础能力",
    color: "teal",
    description: "通过组织配置的登录方式进入匠心，在自己的工作空间中开始协作。",
    usage:
      "在客户端点击登录，跟随浏览器中的提示完成验证与授权，再回到匠心。侧栏账号入口可以查看当前工作空间或退出登录。",
    example: "先登录，再选择组织向你开放的模型与工具。",
  },
];

export function PublicIcon({ kind }: { kind: string }) {
  const shapes: Record<string, string> = {
    draw: "M5 22l2-7L19 3l5 5-12 12-7 2zM16 6l5 5M6 16l5 5",
    tasks: "M5 4h18v20H5zM9 9h3m3 0h4M9 14h3m3 0h4M9 19h3m3 0h4",
    branch:
      "M8 8v12M8 11h7a5 5 0 0 0 5-5M5 5a3 3 0 1 0 6 0 3 3 0 0 0-6 0M5 23a3 3 0 1 0 6 0 3 3 0 0 0-6 0M17 3a3 3 0 1 0 6 0 3 3 0 0 0-6 0",
    factory: "M3 24V12l7 4V9l8 5V3h7v21H3zM7 20h3m5 0h3m3 0h1",
    link: "M11 18l-2 2a5 5 0 0 1-7-7l5-5a5 5 0 0 1 7 0M17 10l2-2a5 5 0 0 1 7 7l-5 5a5 5 0 0 1-7 0M9 17l10-10",
    user: "M9 8a5 5 0 1 0 10 0 5 5 0 0 0-10 0M4 25v-3a10 10 0 0 1 20 0v3",
  };
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 28 28"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={shapes[kind] ?? shapes.tasks} />
    </svg>
  );
}

export default function PluginsPage() {
  const [category, setCategory] = useState<(typeof categories)[number]>("全部");
  const visible = plugins.filter(
    (plugin) => category === "全部" || plugin.category === category,
  );
  return (
    <SiteShell page="plugins">
      <section className="public-hero site-container">
        <span className="site-eyebrow">CONNECTED POSSIBILITIES</span>
        <h1>
          让专业工具，
          <br />
          <em>成为你的工作伙伴。</em>
        </h1>
        <p>
          连接资料、任务与业务工具，
          <br />
          为匠心智伴的办公协同、匠心智搭的应用建设扩展能力。
        </p>
      </section>
      <section
        className="public-plugin-section site-container"
        aria-label="插件能力"
      >
        <div
          className="public-filters"
          role="group"
          aria-label="按插件类型筛选"
        >
          {categories.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={item === category}
              onClick={() => setCategory(item)}
            >
              {item}
            </button>
          ))}
        </div>
        <p className="public-plugin-note">
          以下为插件能力介绍与场景示例，实际可用插件以所在组织开放的内容为准。
        </p>
        <p className="public-result-count" role="status">
          {category} · {visible.length} 项能力
        </p>
        <div className="public-plugin-grid">
          {visible.map((plugin) => (
            <article className="public-plugin-card" key={plugin.name}>
              <div className="public-plugin-top">
                <span className={`public-icon public-icon-${plugin.color}`}>
                  <PublicIcon kind={plugin.icon} />
                </span>
                <span>{plugin.tag}</span>
              </div>
              <h2>{plugin.name}</h2>
              <p>{plugin.description}</p>
              <details>
                <summary>
                  如何使用 <span aria-hidden="true">+</span>
                </summary>
                <p>{plugin.usage}</p>
                <div className="public-plugin-example">
                  <span>可以这样开始</span>
                  <p>“{plugin.example}”</p>
                </div>
              </details>
            </article>
          ))}
        </div>
      </section>
      <section className="public-bottom-cta site-container" data-reveal>
        <div>
          <h2>先从一件熟悉的工作开始。</h2>
          <p>说明你的目标，让工具跟上工作的节奏。</p>
        </div>
        <a
          className="site-button site-button-primary"
          href={siteLink("guide.html#plugins")}
        >
          了解插件用法 <Arrow />
        </a>
      </section>
    </SiteShell>
  );
}
