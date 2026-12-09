// 管理端独立设计样张共用脚本：支持 ?theme=dark 深浅色切换、双栏登录左栏挂载与管理端侧栏挂载
(function () {
  if (new URLSearchParams(location.search).get('theme') === 'dark') {
    document.documentElement.setAttribute('data-theme', 'dark');
  }

  const ICONS = `
  <svg aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">
    <symbol id="i-globe" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></symbol>
    <symbol id="i-help" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5"/><path d="M9.4 9.2a2.7 2.7 0 0 1 5.1 1c0 1.8-2.5 2.2-2.5 3.8"/><circle cx="12" cy="17.2" r=".6" fill="currentColor"/></symbol>
    <symbol id="i-panel" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/></symbol>
    <symbol id="i-home" viewBox="0 0 24 24"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1v-9.5Z"/></symbol>
    <symbol id="i-boxes" viewBox="0 0 24 24"><path d="M12 3 4 7.5v9L12 21l8-4.5v-9L12 3Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/></symbol>
    <symbol id="i-flow" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><path d="M10 6.5h4a3.5 3.5 0 0 1 3.5 3.5v4"/></symbol>
    <symbol id="i-blocks" viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/><path d="M14 3h6a1 1 0 0 1 1 1v6h-7V3ZM3 13h8v8H4a1 1 0 0 1-1-1v-7Z"/></symbol>
    <symbol id="i-layers" viewBox="0 0 24 24"><path d="m12 2 10 5-10 5L2 7l10-5ZM2 12l10 5 10-5M2 17l10 5 10-5"/></symbol>
    <symbol id="i-org" viewBox="0 0 24 24"><path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 10h2a2 2 0 0 1 2 2v9M2 21h20M8 7h4M8 11h4M8 15h4"/></symbol>
    <symbol id="i-id" viewBox="0 0 24 24"><path d="M12 10a2 2 0 0 0-2 2c0 1.4-.4 2.7-1.1 3.8M14 12c0 2.1-.6 4.1-1.7 5.8M8 8.8A4 4 0 0 1 16 12c0 2.6-.7 5-2 7.1M5.5 15A8 8 0 0 1 12 4a8 8 0 0 1 8 8c0 2.2-.5 4.3-1.4 6.2"/></symbol>
    <symbol id="i-key" viewBox="0 0 24 24"><circle cx="7.5" cy="15.5" r="4.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3"/></symbol>
    <symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></symbol>
    <symbol id="i-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2m-7.07-17.07 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></symbol>
    <symbol id="i-copy" viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></symbol>
    <symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>
    <symbol id="i-refresh" viewBox="0 0 24 24"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></symbol>
    <symbol id="i-updown" viewBox="0 0 24 24"><path d="m7 15 5 5 5-5M7 9l5-5 5 5"/></symbol>
    <symbol id="i-back" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></symbol>
    <symbol id="i-mail" viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></symbol>
    <symbol id="i-chat" viewBox="0 0 24 24"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></symbol>
  </svg>`;

  window.addEventListener('DOMContentLoaded', () => {
    document.body.insertAdjacentHTML('afterbegin', ICONS);

    // 1. 双栏登录页左侧品牌展台自动挂载
    const authShell = document.querySelector('[data-auth-shell]');
    if (authShell) {
      authShell.insertAdjacentHTML('afterbegin', `
        <header class="auth-header">
          <div class="auth-lockup">
            <img src="../../../plugins/brand-theme/src/client/assets/mark-192.png" alt="">
            <span>匠心工业智能体平台</span>
          </div>
          <button type="button" class="lang-btn">
            <svg class="ic"><use href="#i-globe"/></svg>
            English
          </button>
        </header>
        <aside class="brand-panel" aria-label="匠心工业智能体平台">
          <div class="brand-inner">
            <div class="brand-hero">
              <h2>企业级的<strong>AI 原生平台。</strong></h2>
              <p>面向工业企业办公协同与应用建设，让模型、工具和团队在同一个工作区协作。</p>
              <img src="../../../apps/console/auth/src/assets/workcell.webp" alt="">
            </div>
            <ul class="feature-grid">
              <li><span class="feat-ico"><svg class="ic"><use href="#i-boxes"/></svg></span><h3>模型服务</h3><p>接入企业本地与兼容模型，按需调用。</p></li>
              <li><span class="feat-ico"><svg class="ic"><use href="#i-flow"/></svg></span><h3>智能体工作区</h3><p>基于 DSH 运行时发起任务，查看成果。</p></li>
              <li><span class="feat-ico"><svg class="ic"><use href="#i-org"/></svg></span><h3>多组织空间</h3><p>在已授权的企业组织身份之间切换。</p></li>
              <li><span class="feat-ico"><svg class="ic"><use href="#i-id"/></svg></span><h3>统一身份</h3><p>用企业账号登录，按角色访问资源。</p></li>
            </ul>
          </div>
        </aside>
      `);
    }

    // 2. 管理端 ConsoleShell 侧栏自动挂载
    const consoleShell = document.querySelector('[data-console-page]');
    if (consoleShell) {
      const pageId = consoleShell.getAttribute('data-console-page');
      const entConfigured = consoleShell.getAttribute('data-ent-configured') === 'true';
      const active = (id) => pageId === id ? ' active' : '';
      const badge = entConfigured
        ? '<em class="nav-badge ok">已配置</em>'
        : '<em class="nav-badge">待设置</em>';
      const subName = entConfigured ? '华辰精工 · 管理员' : '平台超级管理员';

      consoleShell.insertAdjacentHTML('afterbegin', `
        <aside class="console-sidebar" aria-label="管理端侧栏">
          <a class="console-brand" href="./05-HomeOnboarding.html">
            <img src="../../../plugins/brand-theme/src/client/assets/mark-192.png" alt="">
            <span class="sidebar-copy"><strong>匠心</strong><small>工业智能体平台</small></span>
          </a>
          <nav class="console-nav" aria-label="管理端导航">
            <ul class="nav-top-list">
              <li><a class="nav-link${active('home')}" href="./05-HomeOnboarding.html"><svg class="ic"><use href="#i-home"/></svg><span>概览首页</span></a></li>
            </ul>
            <div>
              <p class="sidebar-caption">智能体与模型</p>
              <div class="nav-group-label"><svg class="ic"><use href="#i-layers"/></svg><span>服务管理</span></div>
              <ul class="nav-tree">
                <li><a class="nav-link${active('models')}" href="./08-ModelServices.html"><svg class="ic"><use href="#i-boxes"/></svg><span>模型服务</span></a></li>
                <li><a class="nav-link${active('plugins')}" href="./09-PluginsAndSkills.html"><svg class="ic"><use href="#i-blocks"/></svg><span>插件与技能</span></a></li>
                <li><a class="nav-link${active('integrations')}" href="./10-AuthAndIntegrations.html"><svg class="ic"><use href="#i-mail"/></svg><span>集成中心</span></a></li>
              </ul>
            </div>
            <div>
              <div class="nav-group-label"><svg class="ic"><use href="#i-org"/></svg><span>企业与身份</span></div>
              <ul class="nav-tree">
                <li><a class="nav-link${active('enterprise')}" href="./07-EnterpriseInfo.html"><svg class="ic"><use href="#i-org"/></svg><span>企业信息</span>${badge}</a></li>
                <li><a class="nav-link${active('login-methods')}" href="./10-AuthAndIntegrations.html"><svg class="ic"><use href="#i-key"/></svg><span>登录方式</span></a></li>
              </ul>
            </div>
          </nav>
          <div class="sidebar-footer">
            <button type="button" class="sidebar-account">
              <span class="console-avatar">林</span>
              <span class="acc-copy"><strong>林晓舟</strong><small>${subName}</small></span>
              <svg class="ic" style="width:14px;height:14px;color:var(--ink-4)"><use href="#i-updown"/></svg>
            </button>
          </div>
        </aside>
      `);

      const collapseBtn = consoleShell.querySelector('[data-collapse-btn]');
      if (collapseBtn) {
        collapseBtn.addEventListener('click', () => consoleShell.classList.toggle('collapsed'));
      }
    }
  });
})();
