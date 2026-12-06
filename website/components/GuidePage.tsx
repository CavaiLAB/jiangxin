import { useState } from "react";
import { Arrow, SiteShell, siteLink } from "./SiteShell";
import "./pages.css";

const prompts = [
  {
    title: "整理资料",
    tag: "日常办公",
    text: "请根据我提供的资料，整理关键结论、待确认的问题和下一步行动，输出一份简洁清单。",
  },
  {
    title: "梳理工业场景",
    tag: "工业现场",
    text: "我想梳理设备巡检的工作流程。请先帮我列出需要确认的信息，再整理记录字段、处理步骤和人员分工。",
  },
  {
    title: "改进工作方法",
    tag: "协作与改进",
    text: "这是我们目前的工作流程。请找出重复操作和信息遗漏的环节，先给出改进建议，等我确认后再继续。",
  },
];
function PromptCard({ title, tag, text }: (typeof prompts)[number]) {
  const [message, setMessage] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setMessage("已复制，可以粘贴到匠心对话中。");
    } catch {
      setMessage("请选中上方文字进行复制。");
    }
  };
  return (
    <article className="public-prompt-card">
      <span>{tag}</span>
      <h3>{title}</h3>
      <p>{text}</p>
      <button type="button" onClick={copy} aria-label={`复制${title}的示例`}>
        复制示例 <span aria-hidden="true">↗</span>
      </button>
      <small role="status">{message}</small>
    </article>
  );
}
export default function GuidePage() {
  return (
    <SiteShell page="guide">
      <section className="public-hero site-container">
        <span className="site-eyebrow">GET STARTED WITH JIANGXIN</span>
        <h1>
          从第一句话，
          <br />
          <em>开始使用匠心。</em>
        </h1>
        <p>
          登录、选择工作区、说清目标。
          <br />
          把注意力留给工作，让匠心和你一起推进。
        </p>
        <a
          className="site-button site-button-primary"
          href={siteLink("download.html")}
        >
          获取客户端 <Arrow />
        </a>
      </section>
      <nav
        className="public-guide-nav site-container"
        aria-label="使用说明目录"
      >
        <a href="#start">开始使用</a>
        <a href="#conversation">描述需求</a>
        <a href="#plugins">使用插件</a>
        <a href="#faq">常见问题</a>
      </nav>
      <section
        id="start"
        className="public-guide-section site-container"
        aria-labelledby="start-guide-title"
        data-reveal
      >
        <div className="public-section-title">
          <span className="site-eyebrow">01 / GET READY</span>
          <h2 id="start-guide-title">四步，进入工作状态。</h2>
          <p>首次使用，请向所在组织的管理员确认客户端与登录方式。</p>
        </div>
        <div className="public-steps">
          <article>
            <span>01</span>
            <h3>登录匠心</h3>
            <p>
              打开客户端并点击「登录」，在浏览器中按提示完成验证与授权，然后回到匠心。
            </p>
          </article>
          <article>
            <span>02</span>
            <h3>准备工作内容</h3>
            <p>
              进入对应的工作区，准备相关文件和资料。使用组织向你开放的模型与工具。
            </p>
          </article>
          <article>
            <span>03</span>
            <h3>说明你的目标</h3>
            <p>告诉匠心你想完成什么、有哪些资料，以及希望获得什么样的结果。</p>
          </article>
          <article>
            <span>04</span>
            <h3>检查并继续</h3>
            <p>
              查看过程和结果，补充意见。遇到需要授权的操作，先确认内容和范围，再决定是否继续。
            </p>
          </article>
        </div>
      </section>
      <section
        id="conversation"
        className="public-guide-section public-guide-tint"
        aria-labelledby="conversation-title"
      >
        <div className="site-container" data-reveal>
          <div className="public-section-title">
            <span className="site-eyebrow">02 / SAY WHAT YOU NEED</span>
            <h2 id="conversation-title">把需求说具体一点。</h2>
            <p>
              好的开始，通常包含目标、背景和预期结果。下面的例子可以复制后按实际工作调整。
            </p>
          </div>
          <div className="public-prompt-grid">
            {prompts.map((prompt) => (
              <PromptCard key={prompt.title} {...prompt} />
            ))}
          </div>
          <p className="public-guide-note">
            示例用于帮助描述需求，实际执行能力取决于工作区已开放的工具与权限。
          </p>
        </div>
      </section>
      <section
        id="plugins"
        className="public-guide-section site-container public-guide-plugins"
        aria-labelledby="plugin-guide-title"
        data-reveal
      >
        <div className="public-section-title">
          <span className="site-eyebrow">03 / CONNECT YOUR TOOLS</span>
          <h2 id="plugin-guide-title">
            需要更多能力时，
            <br />
            从插件开始。
          </h2>
          <p>
            插件让匠心连接专业工具。先了解组织已开放的内容，再完成必要的账号授权。
          </p>
          <a className="site-text-link" href={siteLink("plugins.html")}>
            浏览插件能力 <Arrow />
          </a>
        </div>
        <ol>
          <li>
            <strong>查看可用能力</strong>
            <p>在工作区查看已开放的插件，了解它适合处理什么工作。</p>
          </li>
          <li>
            <strong>按提示完成连接</strong>
            <p>
              涉及第三方账号时，按提示授权。没有找到需要的工具，可以联系管理员。
            </p>
          </li>
          <li>
            <strong>在对话中使用</strong>
            <p>
              描述要处理的事情，核对调用内容。连接失效时，可重新授权或断开。
            </p>
          </li>
        </ol>
      </section>
      <section
        id="faq"
        className="public-guide-section public-guide-faq site-container"
        aria-labelledby="guide-faq-title"
        data-reveal
      >
        <div className="public-section-title">
          <span className="site-eyebrow">04 / QUESTIONS & ANSWERS</span>
          <h2 id="guide-faq-title">常见问题</h2>
        </div>
        <div className="public-faq-list">
          <details>
            <summary>
              现在在哪里获取客户端？<span aria-hidden="true">+</span>
            </summary>
            <p>
              请查看<a href={siteLink("download.html")}>客户端下载页</a>
              的最新开放状态。组织内部使用请联系管理员获取可用版本。
            </p>
          </details>
          <details>
            <summary>
              需要自己配置模型地址和密钥吗？<span aria-hidden="true">+</span>
            </summary>
            <p>
              不需要。模型服务由平台管理员统一配置，你只需选择组织向你开放的模型。
            </p>
          </details>
          <details>
            <summary>
              登录完成后，怎样回到客户端？<span aria-hidden="true">+</span>
            </summary>
            <p>
              在浏览器完成验证与授权后，点击页面上的「打开匠心」，返回客户端继续使用。
            </p>
          </details>
          <details>
            <summary>
              为什么看不到某个插件或工具？<span aria-hidden="true">+</span>
            </summary>
            <p>
              可用内容由组织配置与账号权限决定。请先确认当前工作空间；仍找不到时，联系管理员确认是否已经开放。
            </p>
          </details>
          <details>
            <summary>
              遇到确认提示时应该怎么做？<span aria-hidden="true">+</span>
            </summary>
            <p>
              先阅读将要执行的操作及影响范围。确定符合预期再允许；不确定时可以拒绝，并在对话里补充要求。
            </p>
          </details>
        </div>
      </section>
    </SiteShell>
  );
}
