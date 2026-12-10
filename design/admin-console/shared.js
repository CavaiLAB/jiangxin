// 匠心管理端独立设计样张共用引擎：多标签页签（Tabbar）、完整偏好设置（抽屉 + 个人中心双入口）、多布局切换、实时消息推送抽屉
(function () {
  const PREF_KEY = 'jx_admin_design_prefs_v3';
  const TABS_KEY = 'jx_admin_design_tabs_v3';

  const DEFAULT_PREFS = {
    themeMode: 'light',          // light | dark | auto
    semiDarkSidebar: false,
    semiDarkHeader: false,
    builtinTheme: 'default',     // default | jiangxin | violet | pink | yellow | sky-blue | green | custom
    colorPrimary: '#1664FF',
    bgType: 'green',             // default | blue | purple | green
    radius: '0.5',               // 0 | 0.25 | 0.5 | 0.75 | 1 (rem)
    layout: 'mixed-nav',         // mixed-nav | sidebar-nav | sidebar-mixed-nav | header-nav | full-content
    contentCompact: 'wide',      // wide | compact
    navStyle: 'rounded',         // rounded | plain
    navAccordion: true,
    sidebarVisible: true,
    sidebarCollapsed: false,
    sidebarExpandOnHover: false,
    sidebarCollapsedShowTitle: false,
    sidebarWidth: 224,
    headerVisible: true,
    headerMenuAlign: 'start',    // start | center | end
    breadcrumbEnable: false,
    breadcrumbBg: false,
    footerEnable: false,
    tabbarEnable: true,
    tabbarStyleType: 'card',     // card | chrome | plain | brisk
    tabbarShowIcon: true,
    tabbarShowMore: true,
    tabbarShowMaximize: true,
    tabbarPersist: true,
    tabbarDraggable: true,
    tabbarWheelable: true,
    tabbarMiddleClickClose: true,
    tabbarMaxCount: 0,
    transitionProgress: true,
    transitionLoading: true,
    transitionEnable: true,
    transitionName: 'fade-slide', // fade | fade-slide | fade-up | fade-down
    widgetGlobalSearch: true,
    widgetThemeToggle: true,
    widgetLanguageToggle: true,
    widgetFullscreen: true,
    widgetNotification: true,
    widgetLockScreen: true,
    widgetSidebarToggle: true,
    widgetRefresh: true,
    prefPosition: 'auto',        // auto | header | fixed
    dynamicTitle: true,
    watermark: false,
    colorWeak: false,
    colorGray: false,
    keepAlive: true,
    locale: 'zh-CN',
  };

  const THEME_SWATCHES = [
    { type: 'jiangxin', label: '匠心蓝', color: '#1664FF' },
    { type: 'default', label: '默认蓝', color: '#1A90FF' },
    { type: 'violet', label: '紫罗兰', color: '#7166F0' },
    { type: 'pink', label: '樱花粉', color: '#E84A6C' },
    { type: 'yellow', label: '柠檬黄', color: '#EFBD48' },
    { type: 'sky-blue', label: '天蓝色', color: '#4E69FD' },
    { type: 'green', label: '浅绿色', color: '#0BD092' },
  ];

  const BG_PRESETS = [
    { type: 'default', label: '经典主题', grad: 'linear-gradient(145deg,#dfe9ff 0%,#f5f7fc 65%)' },
    { type: 'blue', label: '蔚蓝星辰', grad: 'radial-gradient(circle at 22% 18%,#7da7ff 0%,#cfe5ff 42%,#f3f7fc 82%)' },
    { type: 'purple', label: '紫藤萝兰', grad: 'linear-gradient(145deg,#dcd6ff 0%,#f4f2fc 68%)' },
    { type: 'green', label: '碧绿翠风', grad: 'radial-gradient(circle at 30% 20%,#5eead4 0%,#a7f3d0 42%,#eefaf8 82%)' },
  ];

  // 菜单与模块全目录（支持顶部一级模块 + 左侧二级分组菜单联动）
  const MODULES = [
    {
      id: 'mod-home',
      title: '控制台',
      icon: 'i-home',
      groups: [
        {
          id: 'grp-dashboard',
          title: '工作台概览',
          icon: 'i-home',
          items: [
            { id: 'home', title: '概览首页', href: './06-HomeActive.html', altHrefs: ['./05-HomeOnboarding.html'], icon: 'i-home', affix: true },
            { id: 'home-init', title: '初始化引导态', href: './05-HomeOnboarding.html', icon: 'i-sparkles' },
          ],
        },
      ],
    },
    {
      id: 'mod-ai',
      title: '智能中心',
      icon: 'i-bot',
      groups: [
        {
          id: 'grp-ai-core',
          title: '模型与智能体',
          icon: 'i-bot',
          items: [
            { id: 'agent-services', title: '智能服务', href: './15-AgentServices.html', icon: 'i-bot' },
            { id: 'models', title: '模型服务', href: './08-ModelServices.html', icon: 'i-boxes' },
            { id: 'mcp-services', title: 'MCP 服务', href: './16-McpServices.html', icon: 'i-flow', badge: '1 待审' },
            { id: 'plugins', title: '插件市场', href: './09-PluginsAndSkills.html', icon: 'i-blocks', badge: '2 待审' },
          ],
        },
      ],
    },
    {
      id: 'mod-portal',
      title: '集成与门户',
      icon: 'i-layers',
      groups: [
        {
          id: 'grp-enterprise',
          title: '企业与认证门户',
          icon: 'i-id',
          items: [
            { id: 'enterprise', title: '企业信息', href: './07-EnterpriseInfo.html', icon: 'i-org' },
            { id: 'login-methods', title: '登录方式与集成', href: './10-AuthAndIntegrations.html', icon: 'i-key' },
          ],
        },
      ],
    },
    {
      id: 'mod-system',
      title: '系统管理',
      icon: 'i-shield',
      groups: [
        {
          id: 'grp-perm',
          title: '系统权限',
          icon: 'i-shield',
          items: [
            { id: 'org-directory', title: '组织管理', href: './11-OrganizationDirectory.html', icon: 'i-org' },
            { id: 'invitations', title: '用户管理与邀请', href: './12-InvitationsAndApprovals.html', icon: 'i-users', badge: '3 待审' },
            { id: 'roles-permissions', title: '角色与身份权限', href: './13-RolesAndPermissions.html', icon: 'i-shield' },
          ],
        },
        {
          id: 'grp-security',
          title: '系统日志与消息',
          icon: 'i-log',
          items: [
            { id: 'audit-notify', title: '日志审计与消息', href: './14-AuditAndNotifications.html', icon: 'i-log', badge: '实时', badgeOk: true },
          ],
        },
      ],
    },
  ];

  const ALL_PAGES = [];
  MODULES.forEach((mod) => {
    mod.groups.forEach((grp) => {
      grp.items.forEach((it) => {
        ALL_PAGES.push({ ...it, modId: mod.id, modTitle: mod.title, grpId: grp.id, grpTitle: grp.title });
      });
    });
  });

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(PREF_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      const merged = { ...DEFAULT_PREFS, ...parsed };
      if (new URLSearchParams(location.search).get('theme') === 'dark') {
        merged.themeMode = 'dark';
      }
      return merged;
    } catch (_) {
      return { ...DEFAULT_PREFS };
    }
  }

  function savePrefs(prefs) {
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
    } catch (_) {}
  }

  let prefs = loadPrefs();

  function applyRootTokens() {
    const root = document.documentElement;
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isDark = prefs.themeMode === 'dark' || (prefs.themeMode === 'auto' && prefersDark);
    if (isDark) root.setAttribute('data-theme', 'dark');
    else root.removeAttribute('data-theme');

    root.setAttribute('data-bg', prefs.bgType || 'default');
    root.style.setProperty('--brand', prefs.colorPrimary || '#1664FF');
    root.style.setProperty('--radius', `${Math.round(parseFloat(prefs.radius || '0.5') * 16)}px`);
    root.style.setProperty('--sidebar-width', `${prefs.sidebarWidth || 224}px`);

    root.classList.toggle('color-weak', !!prefs.colorWeak);
    root.classList.toggle('color-gray', !!prefs.colorGray);

    const shell = document.querySelector('.console-shell');
    if (shell) {
      shell.setAttribute('data-layout', prefs.layout);
      shell.setAttribute('data-nav-style', prefs.navStyle);
      shell.setAttribute('data-anim', prefs.transitionEnable ? prefs.transitionName : 'none');
      shell.classList.toggle('collapsed', !!prefs.sidebarCollapsed);
      shell.classList.toggle('expand-on-hover', !!prefs.sidebarExpandOnHover);
      shell.classList.toggle('collapsed-show-title', !!prefs.sidebarCollapsedShowTitle);
      shell.classList.toggle('semi-dark-sidebar', !!prefs.semiDarkSidebar);
      shell.classList.toggle('semi-dark-header', !!prefs.semiDarkHeader);
      shell.classList.toggle('sidebar-hidden', !prefs.sidebarVisible);
      shell.classList.toggle('header-hidden', !prefs.headerVisible);
      shell.classList.toggle('tabbar-hidden', !prefs.tabbarEnable);
      shell.classList.toggle('content-compact', prefs.contentCompact === 'compact');
      shell.classList.toggle('footer-visible', !!prefs.footerEnable);
    }

    const wm = document.getElementById('jx-global-watermark');
    if (wm) {
      if (prefs.watermark) {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="170"><text x="24" y="96" fill="rgba(100,116,139,0.14)" font-size="13" font-family="sans-serif" transform="rotate(-22 120 90)">林晓舟 · 华辰精工管理端</text></svg>`;
        wm.style.backgroundImage = `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
        wm.classList.add('visible');
      } else {
        wm.classList.remove('visible');
      }
    }

    const floatBtn = document.getElementById('jx-pref-float-btn');
    if (floatBtn) {
      const showFloat = prefs.prefPosition === 'fixed' || (prefs.prefPosition === 'auto' && (!prefs.headerVisible || prefs.layout === 'full-content'));
      floatBtn.classList.toggle('visible', showFloat);
    }
  }

  applyRootTokens();

  const ICONS = `
  <svg aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">
    <symbol id="i-globe" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></symbol>
    <symbol id="i-help" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5"/><path d="M9.4 9.2a2.7 2.7 0 0 1 5.1 1c0 1.8-2.5 2.2-2.5 3.8"/><circle cx="12" cy="17.2" r=".6" fill="currentColor"/></symbol>
    <symbol id="i-panel" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/></symbol>
    <symbol id="i-home" viewBox="0 0 24 24"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1v-9.5Z"/></symbol>
    <symbol id="i-bot" viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="12" rx="3"/><path d="M12 3v5M8 3h8M8.5 13.5h.01M15.5 13.5h.01M9 17h6"/></symbol>
    <symbol id="i-sparkles" viewBox="0 0 24 24"><path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z"/><path d="m19 16 .9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16Z"/></symbol>
    <symbol id="i-boxes" viewBox="0 0 24 24"><path d="M12 3 4 7.5v9L12 21l8-4.5v-9L12 3Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/></symbol>
    <symbol id="i-flow" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><path d="M10 6.5h4a3.5 3.5 0 0 1 3.5 3.5v4"/></symbol>
    <symbol id="i-blocks" viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/><path d="M14 3h6a1 1 0 0 1 1 1v6h-7V3ZM3 13h8v8H4a1 1 0 0 1-1-1v-7Z"/></symbol>
    <symbol id="i-layers" viewBox="0 0 24 24"><path d="m12 2 10 5-10 5L2 7l10-5ZM2 12l10 5 10-5M2 17l10 5 10-5"/></symbol>
    <symbol id="i-org" viewBox="0 0 24 24"><path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 10h2a2 2 0 0 1 2 2v9M2 21h20M8 7h4M8 11h4M8 15h4"/></symbol>
    <symbol id="i-id" viewBox="0 0 24 24"><path d="M12 10a2 2 0 0 0-2 2c0 1.4-.4 2.7-1.1 3.8M14 12c0 2.1-.6 4.1-1.7 5.8M8 8.8A4 4 0 0 1 16 12c0 2.6-.7 5-2 7.1M5.5 15A8 8 0 0 1 12 4a8 8 0 0 1 8 8c0 2.2-.5 4.3-1.4 6.2"/></symbol>
    <symbol id="i-key" viewBox="0 0 24 24"><circle cx="7.5" cy="15.5" r="4.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3"/></symbol>
    <symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></symbol>
    <symbol id="i-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2m-7.07-17.07 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></symbol>
    <symbol id="i-moon" viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></symbol>
    <symbol id="i-settings" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></symbol>
    <symbol id="i-copy" viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></symbol>
    <symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>
    <symbol id="i-refresh" viewBox="0 0 24 24"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></symbol>
    <symbol id="i-updown" viewBox="0 0 24 24"><path d="m7 15 5 5 5-5M7 9l5-5 5 5"/></symbol>
    <symbol id="i-chev-down" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></symbol>
    <symbol id="i-chev-left" viewBox="0 0 24 24"><path d="m11 17-5-5 5-5M18 17l-5-5 5-5"/></symbol>
    <symbol id="i-back" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></symbol>
    <symbol id="i-mail" viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></symbol>
    <symbol id="i-chat" viewBox="0 0 24 24"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></symbol>
    <symbol id="i-bell" viewBox="0 0 24 24"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></symbol>
    <symbol id="i-users" viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></symbol>
    <symbol id="i-shield" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></symbol>
    <symbol id="i-log" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h6M8 9h2"/></symbol>
    <symbol id="i-edit" viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></symbol>
    <symbol id="i-trash" viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></symbol>
    <symbol id="i-max" viewBox="0 0 24 24"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></symbol>
    <symbol id="i-lock" viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></symbol>
    <symbol id="i-star" viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></symbol>
    <symbol id="i-pin" viewBox="0 0 24 24"><path d="M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 1 1 0 0 0 1-1V4a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v1a1 1 0 0 0 1 1 1 1 0 0 1 1 1z"/></symbol>
  </svg>`;

  function resolveCurrentPage(pageId) {
    const fileName = './' + (location.pathname.split('/').pop() || '');
    return (
      ALL_PAGES.find((p) => p.href === fileName) ||
      ALL_PAGES.find((p) => p.id === pageId) ||
      ALL_PAGES[0]
    );
  }

  function loadTabs(currentPage) {
    const seed = [
      { id: 'home', title: '概览首页', href: './06-HomeActive.html', icon: 'i-home', affix: true },
      { id: 'agent-services', title: '智能服务', href: './15-AgentServices.html', icon: 'i-bot', affix: false },
      { id: 'org-directory', title: '组织管理', href: './11-OrganizationDirectory.html', icon: 'i-org', affix: false },
      { id: 'invitations', title: '用户管理与邀请', href: './12-InvitationsAndApprovals.html', icon: 'i-users', affix: false },
      { id: 'audit-notify', title: '日志审计与消息', href: './14-AuditAndNotifications.html', icon: 'i-log', affix: false },
    ];
    let tabs = seed;
    if (prefs.tabbarPersist) {
      try {
        const raw = localStorage.getItem(TABS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length) tabs = parsed;
        }
      } catch (_) {}
    } else {
      tabs = [seed[0]];
    }

    if (!tabs.some((t) => t.id === currentPage.id)) {
      if (prefs.tabbarMaxCount > 0 && tabs.length >= prefs.tabbarMaxCount) {
        const idx = tabs.findIndex((t) => !t.affix);
        if (idx >= 0) tabs.splice(idx, 1);
      }
      tabs.push({
        id: currentPage.id,
        title: currentPage.title,
        href: currentPage.href,
        icon: currentPage.icon,
        affix: !!currentPage.affix,
      });
    } else {
      tabs = tabs.map((t) => (t.id === currentPage.id ? { ...t, href: currentPage.href } : t));
    }
    saveTabs(tabs);
    return tabs;
  }

  function saveTabs(tabs) {
    try {
      localStorage.setItem(TABS_KEY, JSON.stringify(tabs));
    } catch (_) {}
  }

  function flashTopProgress() {
    if (!prefs.transitionProgress) return;
    const bar = document.getElementById('jx-top-progress');
    if (!bar) return;
    bar.style.opacity = '1';
    bar.style.width = '72%';
    setTimeout(() => { bar.style.width = '100%'; }, 150);
    setTimeout(() => { bar.style.opacity = '0'; bar.style.width = '0'; }, 380);
  }

  window.addEventListener('DOMContentLoaded', () => {
    document.body.insertAdjacentHTML('afterbegin', ICONS);
    document.body.insertAdjacentHTML('beforeend', '<div class="jx-top-progress" id="jx-top-progress"></div><div class="jx-watermark" id="jx-global-watermark"></div>');

    // 1. 登录双栏画板（01–04）保持不动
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
      applyRootTokens();
      return;
    }

    // 2. 管理端多标签工作台壳层（05–15）
    const consoleShell = document.querySelector('[data-console-page]');
    if (!consoleShell) return;

    const rawPageId = consoleShell.getAttribute('data-console-page');
    const currentPage = resolveCurrentPage(rawPageId);
    let activeModId = currentPage.modId;
    let tabs = loadTabs(currentPage);

    if (prefs.dynamicTitle) {
      document.title = `${currentPage.title} - 匠心工业智能体管理平台`;
    }

    const existingFrame = consoleShell.querySelector('.console-frame');
    const existingMain = consoleShell.querySelector('.console-main');
    const existingDock = consoleShell.querySelector('.settings-dock');

    // 清空旧顶栏，重构为：顶栏（支持混合模块导航）+ 主体行（侧栏 / 双列栏 + 右侧 Tab 页签栏 + 主内容区 + 底栏）
    const oldToolbar = existingFrame.querySelector('.console-toolbar');
    if (oldToolbar) oldToolbar.remove();

    function buildHeaderHtml() {
      const horizHtml = MODULES.map((mod) => {
        const isModActive = mod.id === activeModId;
        const popLinks = [];
        mod.groups.forEach((g) => g.items.forEach((it) => {
          popLinks.push(`<a href="${it.href}" class="${it.id === currentPage.id ? 'active' : ''}"><svg class="ic" style="width:14px;height:14px"><use href="#${it.icon}"/></svg><span>${it.title}</span></a>`);
        }));
        return `
          <div class="horiz-item">
            <button type="button" class="horiz-btn${isModActive ? ' active' : ''}" data-switch-mod="${mod.id}">
              <svg class="ic" style="width:15px;height:15px"><use href="#${mod.icon}"/></svg>
              <span>${mod.title}</span>
            </button>
            ${prefs.layout === 'header-nav' ? `<div class="horiz-pop">${popLinks.join('')}</div>` : ''}
          </div>
        `;
      }).join('');

      return `
        <header class="console-toolbar" id="jx-console-header">
          <a class="header-horiz-brand" href="./06-HomeActive.html">
            <img src="../../../plugins/brand-theme/src/client/assets/mark-192.png" alt="">
            <span>匠心工业智能体平台</span>
          </a>
          ${prefs.widgetSidebarToggle && prefs.layout === 'sidebar-nav' ? `<button type="button" class="tb-icon-btn" id="btn-hdr-collapse" title="折叠/展开侧边栏"><svg class="ic"><use href="#i-panel"/></svg></button>` : ''}
          ${prefs.widgetRefresh ? `<button type="button" class="tb-icon-btn" id="btn-hdr-refresh" title="刷新当前标签页"><svg class="ic"><use href="#i-refresh"/></svg></button>` : ''}
          <nav class="header-horiz-nav" data-align="${prefs.headerMenuAlign}">${horizHtml}</nav>
          ${prefs.breadcrumbEnable ? `
            <div class="breadcrumb${prefs.breadcrumbBg ? ' bc-bg' : ''}">
              <span>${currentPage.modTitle}</span><span>›</span><span>${currentPage.grpTitle}</span><span>›</span><strong>${currentPage.title}</strong>
            </div>` : ''}
          <div class="tb-right">
            ${prefs.widgetGlobalSearch ? `
              <button type="button" class="tb-search-pill" id="btn-open-cmdk" title="全局搜索 (⌘K)">
                <svg class="ic" style="width:13.5px;height:13.5px"><use href="#i-search"/></svg>
                <span>搜索</span>
                <kbd>⌘K</kbd>
              </button>` : ''}
            <button type="button" class="tb-tenant-pill" title="当前管理企业空间">
              <svg class="ic" style="width:14px;height:14px;color:var(--brand)"><use href="#i-org"/></svg>
              <span>华辰精工</span>
            </button>
            <button type="button" class="tb-icon-btn" id="btn-fav-page" title="收藏当前菜单"><svg class="ic"><use href="#i-star"/></svg></button>
            ${prefs.widgetNotification ? `
              <button type="button" class="tb-notify-btn" data-notify-bell title="站内实时消息推送（SSE / WebSocket 在线）">
                <svg class="ic"><use href="#i-bell"/></svg>
                <span class="tb-notify-count" id="global-unread-badge">4</span>
              </button>` : ''}
            ${prefs.widgetThemeToggle ? `
              <button type="button" class="tb-icon-btn" id="btn-hdr-theme" title="切换深浅色主题">
                <svg class="ic"><use href="#${document.documentElement.getAttribute('data-theme') === 'dark' ? 'i-moon' : 'i-sun'}"/></svg>
              </button>` : ''}
            ${prefs.widgetFullscreen ? `<button type="button" class="tb-icon-btn" id="btn-hdr-full" title="全屏"><svg class="ic"><use href="#i-max"/></svg></button>` : ''}
            ${prefs.widgetLanguageToggle ? `<button type="button" class="tb-icon-btn" id="btn-hdr-lang" title="切换语言">${prefs.locale === 'zh-CN' ? '文A' : 'EN'}</button>` : ''}
            ${prefs.widgetLockScreen ? `<button type="button" class="tb-icon-btn" id="btn-hdr-lock" title="锁定屏幕 (⌥L)"><svg class="ic"><use href="#i-lock"/></svg></button>` : ''}
            ${prefs.prefPosition !== 'fixed' ? `<button type="button" class="tb-icon-btn" id="btn-hdr-pref" title="偏好设置 & 实时预览"><svg class="ic"><use href="#i-settings"/></svg></button>` : ''}
            <div class="user-drop-wrap">
              <button type="button" class="tb-user-chip" id="btn-user-chip" title="管理员账号与个人中心">
                <span class="console-avatar">林</span>
              </button>
              <div class="user-drop-menu" id="jx-user-drop">
                <div class="user-drop-head">
                  <span class="console-avatar">林</span>
                  <div style="min-width:0"><strong style="display:block;font-size:13px">林晓舟</strong><small style="color:var(--ink-3);font-size:11px">平台超级管理员</small></div>
                </div>
                <button type="button" class="user-drop-item" data-open-profile="prefs"><svg class="ic" style="width:14px;height:14px"><use href="#i-settings"/></svg>个人中心 · 偏好设置</button>
                <button type="button" class="user-drop-item" data-open-drawer-pref><svg class="ic" style="width:14px;height:14px"><use href="#i-sparkles"/></svg>侧栏实时偏好抽屉</button>
                <button type="button" class="user-drop-item" data-do-lock><svg class="ic" style="width:14px;height:14px"><use href="#i-lock"/></svg>锁定屏幕</button>
                <div class="tab-ctx-sep"></div>
                <a class="user-drop-item" href="./02-LoginAccount.html" style="text-decoration:none"><svg class="ic" style="width:14px;height:14px"><use href="#i-back"/></svg>退出系统</a>
              </div>
            </div>
          </div>
        </header>
      `;
    }

    function buildSidebarSectionsHtml() {
      const visibleModules = prefs.layout === 'mixed-nav'
        ? MODULES.filter((m) => m.id === activeModId)
        : MODULES;

      const sections = [];
      visibleModules.forEach((mod) => {
        mod.groups.forEach((grp) => {
          const hasActive = grp.items.some((it) => it.id === currentPage.id);
          const links = grp.items.map((it) => {
            const isAct = it.id === currentPage.id;
            const badgeHtml = it.badge
              ? `<em class="nav-badge${it.badgeOk ? ' ok' : ''}">${it.badge}</em>`
              : '';
            return `<li><a class="nav-link${isAct ? ' active' : ''}" href="${it.href}" title="${it.title}"><svg class="ic"><use href="#${it.icon}"/></svg><span>${it.title}</span>${badgeHtml}</a></li>`;
          }).join('');

          sections.push(`
            <div class="nav-section${hasActive ? ' has-active' : ''}" data-grp-id="${grp.id}">
              <button type="button" class="nav-group-btn" data-toggle-grp="${grp.id}">
                <svg class="ic"><use href="#${grp.icon}"/></svg>
                <span>${grp.title}</span>
                <svg class="ic nav-chevron"><use href="#i-chev-down"/></svg>
              </button>
              <ul class="nav-tree">${links}</ul>
            </div>
          `);
        });
      });
      return sections.join('');
    }

    function buildDualRailHtml() {
      const activeMod = MODULES.find((m) => m.id === activeModId) || MODULES[0];
      const primaryBtns = MODULES.map((m) => `
        <button type="button" class="rail-cat-btn${m.id === activeMod.id ? ' active' : ''}" data-rail-mod="${m.id}">
          <svg class="ic"><use href="#${m.icon}"/></svg>
          <span>${m.title}</span>
        </button>
      `).join('');

      const secItems = [];
      activeMod.groups.forEach((g) => {
        g.items.forEach((it) => {
          const isAct = it.id === currentPage.id;
          secItems.push(`<li><a class="nav-link${isAct ? ' active' : ''}" href="${it.href}"><svg class="ic"><use href="#${it.icon}"/></svg><span>${it.title}</span></a></li>`);
        });
      });

      return `
        <div class="dual-rail-wrap" id="jx-dual-rail">
          <div class="rail-primary">
            <a class="rail-logo" href="./06-HomeActive.html"><img src="../../../plugins/brand-theme/src/client/assets/mark-192.png" alt=""></a>
            ${primaryBtns}
          </div>
          <div class="rail-secondary">
            <div class="rail-sec-title"><span>${activeMod.title}</span></div>
            <ul class="nav-top-list">${secItems.join('')}</ul>
          </div>
        </div>
      `;
    }

    function buildTabbarHtml() {
      const tabItems = tabs.map((t, idx) => {
        const isAct = t.id === currentPage.id;
        const iconHtml = prefs.tabbarShowIcon ? `<svg class="ic tab-ic"><use href="#${t.icon || 'i-layers'}"/></svg>` : '';
        const actionBtn = t.affix
          ? `<button type="button" class="tab-pin" data-unpin-tab="${t.id}" title="已固定（点击取消固定）">📌</button>`
          : (tabs.length > 1 ? `<button type="button" class="tab-close" data-close-tab="${t.id}" title="关闭标签页">✕</button>` : '');
        return `
          <div class="jx-tab${isAct ? ' active' : ''}"
               draggable="${prefs.tabbarDraggable && !t.affix}"
               data-tab-id="${t.id}" data-tab-idx="${idx}" data-tab-href="${t.href}">
            <svg class="chrome-ear-l" viewBox="0 0 7 7"><path d="M 0 7 A 7 7 0 0 0 7 0 L 7 7 Z"/></svg>
            ${iconHtml}
            <span>${t.title}</span>
            ${actionBtn}
            <svg class="chrome-ear-r" viewBox="0 0 7 7"><path d="M 0 0 A 7 7 0 0 0 7 7 L 0 7 Z"/></svg>
          </div>
        `;
      }).join('');

      return `
        <section class="console-tabbar" id="jx-tabbar" data-tab-style="${prefs.tabbarStyleType || 'card'}" aria-label="多标签工作区页签">
          <div class="tabbar-scroll" id="jx-tabbar-scroll">${tabItems}</div>
          <div class="tabbar-tools">
            ${prefs.tabbarShowMore ? `<button type="button" class="tabbar-tool-btn" id="btn-tab-more" title="标签页批量操作">▾</button>` : ''}
            ${prefs.tabbarShowMaximize ? `<button type="button" class="tabbar-tool-btn" id="btn-tab-max" title="内容区最大化 / 还原"><svg class="ic" style="width:14px;height:14px"><use href="#i-max"/></svg></button>` : ''}
          </div>
        </section>
      `;
    }

    // 组装 DOM 结构：支持 mixed-nav 顶栏通栏 & sidebar-nav 左侧通栏
    const bodyRow = document.createElement('div');
    bodyRow.className = 'mixed-body-row';
    existingFrame.parentNode.insertBefore(bodyRow, existingFrame);

    bodyRow.insertAdjacentHTML('afterbegin', `
      <aside class="console-sidebar" id="jx-sidebar" aria-label="管理端侧栏">
        <a class="console-brand" href="./06-HomeActive.html">
          <img src="../../../plugins/brand-theme/src/client/assets/mark-192.png" alt="">
          <span class="sidebar-copy"><strong>匠心管理台</strong><small>AI 原生平台</small></span>
        </a>
        <nav class="console-nav" id="jx-sidebar-nav" aria-label="管理端导航"></nav>
        <div class="sidebar-bottom-bar">
          <button type="button" class="sidebar-collapse-trigger" id="btn-side-collapse" title="折叠 / 展开菜单">
            <svg class="ic" style="width:14px;height:14px"><use href="#i-chev-left"/></svg>
          </button>
        </div>
      </aside>
      <div id="jx-dual-rail-slot"></div>
    `);
    bodyRow.appendChild(existingFrame);

    existingFrame.insertAdjacentHTML('afterbegin', '<div id="jx-frame-header-slot"></div><div id="jx-tabbar-slot"></div>');
    existingFrame.insertAdjacentHTML('beforeend', `<footer class="console-footer">Copyright © 2026 匠心工业智能体平台 · 企业级智能底座</footer>`);

    consoleShell.insertAdjacentHTML('afterbegin', '<div id="jx-top-header-slot"></div>');
    consoleShell.insertAdjacentHTML('beforeend', `<button type="button" class="console-restore-max" id="btn-restore-max">⤢ 退出内容全屏</button>`);

    // 注入：右键菜单 + 偏好设置侧栏抽屉 + 个人中心全屏偏好设置 + 消息抽屉 + 全局搜索 + 锁屏
    document.body.insertAdjacentHTML('beforeend', `
      <button type="button" class="pref-float-trigger" id="jx-pref-float-btn" title="偏好设置"><svg class="ic"><use href="#i-settings"/></svg></button>
      <div class="tab-ctx-menu" id="jx-tab-ctx"></div>

      <!-- 1. 右侧实时偏好设置抽屉（外观 / 布局 / 通用 三页签） -->
      <div class="pref-drawer-mask" id="jx-pref-mask">
        <aside class="pref-drawer" role="dialog" aria-label="偏好设置实时预览">
          <div class="pref-head">
            <div>
              <h3>偏好设置</h3>
              <p>自定义界面风格、标签栏与布局 &amp; 实时预览</p>
            </div>
            <div style="display:flex;align-items:center;gap:4px">
              <button type="button" class="tb-icon-btn pref-reset-dot-btn" id="btn-pref-reset-top" title="重置为默认偏好"><svg class="ic"><use href="#i-refresh"/></svg></button>
              <button type="button" class="tb-icon-btn" id="btn-pref-close">✕</button>
            </div>
          </div>
          <div class="pref-seg-wrap">
            <div class="pref-seg" id="jx-pref-tabs">
              <button type="button" class="active" data-ptab="appearance">外观</button>
              <button type="button" data-ptab="layout">布局与标签栏</button>
              <button type="button" data-ptab="general">动画与通用</button>
            </div>
          </div>
          <div class="pref-body" id="jx-pref-drawer-body"></div>
          <div class="pref-foot">
            <button type="button" class="btn-primary" id="btn-copy-prefs" style="justify-content:center"><svg class="ic" style="width:14px;height:14px"><use href="#i-copy"/></svg>复制偏好配置</button>
            <button type="button" class="btn-outline" id="btn-clear-prefs" style="justify-content:center">恢复默认设置</button>
          </div>
        </aside>
      </div>

      <!-- 2. 个人中心 · 偏好设置全屏工作台（1:1 对应头像下拉 -> 个人中心 -> 偏好设置） -->
      <div class="profile-pref-modal" id="jx-profile-modal" role="dialog" aria-label="个人中心与偏好设置">
        <header class="ppm-topbar">
          <div class="ppm-brand">
            <img src="../../../plugins/brand-theme/src/client/assets/mark-192.png" alt="">
            <span>匠心平台</span>
            <span class="sep">·</span>
            <span style="font-weight:500">个人中心</span>
          </div>
          <button type="button" class="ppm-close-pill" id="btn-ppm-close">关闭</button>
        </header>
        <div class="ppm-sheet">
          <aside class="ppm-nav">
            <div class="ppm-user">
              <span class="console-avatar" style="width:40px;height:40px;font-size:15px">林</span>
              <div><strong style="display:block;font-size:14px">林晓舟</strong><small style="color:var(--ink-3);font-size:12px">超级管理员</small></div>
            </div>
            <button type="button" class="ppm-nav-btn" data-ppm-sec="profile">个人资料</button>
            <button type="button" class="ppm-nav-btn" data-ppm-sec="security">账号安全</button>
            <button type="button" class="ppm-nav-btn active" data-ppm-sec="prefs">偏好设置</button>
            <button type="button" class="ppm-nav-btn" data-ppm-sec="identity">我的身份</button>
            <button type="button" class="ppm-nav-btn" data-ppm-sec="org">我的组织</button>
            <button type="button" class="ppm-nav-btn" data-ppm-sec="notify">消息接收</button>
            <button type="button" class="ppm-nav-btn" data-ppm-sec="loginlog">登录日志</button>
          </aside>
          <div class="ppm-main">
            <div class="ppm-main-head">
              <h2 id="ppm-sec-heading">偏好设置</h2>
              <button type="button" class="btn-primary" id="btn-ppm-save" style="padding:0 20px">保 存</button>
            </div>
            <div class="ppm-main-scroll" id="ppm-main-body"></div>
          </div>
        </div>
      </div>

      <!-- 3. 站内实时消息抽屉 -->
      <div class="notify-drawer-mask" id="global-notify-mask">
        <aside class="notify-drawer" role="dialog" aria-label="站内消息与实时推送中心">
          <div class="nd-head">
            <div>
              <strong>站内消息</strong>
              <span class="nd-live-dot" title="实时推送通道在线">实时推送在线</span>
            </div>
            <div style="display:flex;align-items:center;gap:10px">
              <button type="button" class="nd-link-btn" id="nd-read-all">全部已读</button>
              <button type="button" class="tb-icon-btn" id="nd-close">✕</button>
            </div>
          </div>
          <div class="nd-search">
            <svg class="ic" style="width:14px;height:14px;color:var(--ink-4)"><use href="#i-search"/></svg>
            <input type="text" placeholder="搜索消息标题、申请人或事件…">
          </div>
          <div class="nd-tabs">
            <button type="button" class="nd-tab active" data-nd-cat="all">全部</button>
            <button type="button" class="nd-tab" data-nd-cat="approval">入组审批 (2)</button>
            <button type="button" class="nd-tab" data-nd-cat="org">组织与权限 (1)</button>
            <button type="button" class="nd-tab" data-nd-cat="security">安全审计 (1)</button>
          </div>
          <div class="nd-list" id="global-nd-list">
            <a class="nd-item unread" data-cat="approval" href="./12-InvitationsAndApprovals.html">
              <span class="nd-ico flow"><svg class="ic"><use href="#i-users"/></svg></span>
              <div class="nd-txt">
                <div class="nd-title"><span>【入组待审批】陈宇 提交了邮件邀请加入申请</span><i class="nd-dot"></i></div>
                <div class="nd-sub"><span>拟入：工业智能体工程部 · 工艺知识库工程师</span><time>刚刚</time></div>
              </div>
            </a>
            <a class="nd-item unread" data-cat="approval" href="./12-InvitationsAndApprovals.html">
              <span class="nd-ico flow"><svg class="ic"><use href="#i-users"/></svg></span>
              <div class="nd-txt">
                <div class="nd-title"><span>【入组待审批】唐知微 通过部门邀请链接申请加入</span><i class="nd-dot"></i></div>
                <div class="nd-sub"><span>拟入：苏州研究院 / 产线联调实验室</span><time>35 分钟前</time></div>
              </div>
            </a>
            <a class="nd-item unread" data-cat="org" href="./11-OrganizationDirectory.html">
              <span class="nd-ico app"><svg class="ic"><use href="#i-org"/></svg></span>
              <div class="nd-txt">
                <div class="nd-title"><span>【岗位变更】林晓舟 被设为「工业智能体工程部」责任人</span><i class="nd-dot"></i></div>
                <div class="nd-sub"><span>关联责任岗位：智能体架构负责人</span><time>1 小时前</time></div>
              </div>
            </a>
            <a class="nd-item unread" data-cat="security" href="./14-AuditAndNotifications.html">
              <span class="nd-ico sys"><svg class="ic"><use href="#i-shield"/></svg></span>
              <div class="nd-txt">
                <div class="nd-title"><span>【安全审计】客户端邮箱白名单已更新为 @emergen.cn</span><i class="nd-dot"></i></div>
                <div class="nd-sub"><span>操作人：林晓舟 · 审计链哈希校验通过</span><time>2 小时前</time></div>
              </div>
            </a>
          </div>
          <div class="nd-foot">
            <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:var(--ink-2);cursor:pointer">
              <input type="checkbox" checked style="accent-color:var(--brand)"> 仅显示未读
            </label>
            <a href="./14-AuditAndNotifications.html" style="font-size:12.5px;font-weight:550">消息与审计中心 →</a>
          </div>
        </aside>
      </div>

      <div class="push-toast" id="global-push-toast" role="status" aria-live="polite"></div>

      <!-- 4. 全局菜单搜索 (⌘K) -->
      <div class="cmdk-mask" id="jx-cmdk-mask">
        <div class="cmdk-box">
          <div class="cmdk-input-row">
            <svg class="ic" style="color:var(--ink-3)"><use href="#i-search"/></svg>
            <input type="text" id="jx-cmdk-input" placeholder="搜索菜单、组织管理、智能服务、审计日志… (ESC 关闭)">
          </div>
          <div class="cmdk-list" id="jx-cmdk-list"></div>
        </div>
      </div>

      <!-- 5. 锁屏蒙层 -->
      <div class="lock-mask" id="jx-lock-mask">
        <div class="lock-clock" id="jx-lock-clock">00:36</div>
        <div style="font-size:13px;opacity:0.8">匠心工业智能体管理平台 · 屏幕已安全锁定</div>
        <div class="lock-card">
          <span class="console-avatar" style="width:46px;height:46px;font-size:17px">林</span>
          <strong>林晓舟</strong>
          <input type="password" id="jx-unlock-pwd" placeholder="输入任意锁屏密码解锁…" value="••••••••">
          <button type="button" class="btn-primary" id="btn-do-unlock" style="width:100%;justify-content:center">解锁返回工作区</button>
        </div>
      </div>
    `);

    function renderPreferencesControlsHtml(mode) {
      // mode: 'drawer' (分三页签) | 'profile' (个人中心一页完整平铺，与实测页面一致)
      const themeCards = `
        <div class="outline-grid-3">
          ${[
            { k: 'light', lbl: '浅色', ic: 'i-sun' },
            { k: 'dark', lbl: '深色', ic: 'i-moon' },
            { k: 'auto', lbl: '跟随系统', ic: 'i-sparkles' },
          ].map((m) => `
            <div class="outline-card${prefs.themeMode === m.k ? ' active' : ''}" data-set-pref="themeMode" data-val="${m.k}">
              <div class="outline-box"><svg class="ic" style="width:18px;height:18px"><use href="#${m.ic}"/></svg></div>
              <span class="outline-label">${m.lbl}</span>
            </div>
          `).join('')}
        </div>
      `;

      const swatches = `
        <div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap">
          ${THEME_SWATCHES.map((s) => {
            const act = prefs.colorPrimary.toLowerCase() === s.color.toLowerCase() && prefs.builtinTheme !== 'custom';
            return `
              <button type="button" title="${s.label}" data-pick-swatch="${s.type}" data-color="${s.color}"
                style="width:28px;height:28px;border-radius:6px;border:2px solid ${act ? 'var(--ink-1)' : 'transparent'};background:${s.color};color:#fff;display:grid;place-items:center;font-size:13px;font-weight:700">
                ${act ? '✓' : ''}
              </button>`;
          }).join('')}
          <label title="自定义主题色" style="width:28px;height:28px;border-radius:6px;cursor:pointer;position:relative;overflow:hidden;display:grid;place-items:center;background:conic-gradient(#ff4d4f,#faad14,#52c41a,#1677ff,#722ed1,#eb2f96,#ff4d4f);border:2px solid ${prefs.builtinTheme === 'custom' ? 'var(--ink-1)' : 'transparent'}">
            <input type="color" value="${prefs.colorPrimary}" data-custom-color style="opacity:0;position:absolute;inset:0;cursor:pointer">
            <span style="color:#fff;font-size:11px;font-weight:700;text-shadow:0 1px 2px rgba(0,0,0,.5)">${prefs.builtinTheme === 'custom' ? '✓' : ''}</span>
          </label>
        </div>
      `;

      const bgCards = `
        <div class="bg-preset-grid">
          ${BG_PRESETS.map((b) => `
            <div class="bg-preset-item${prefs.bgType === b.type ? ' active' : ''}" data-set-pref="bgType" data-val="${b.type}">
              <div class="bg-preset-thumb" style="background:${b.grad};padding:7px 6px 5px;display:flex;gap:4px">
                <div style="width:14px;border-radius:3px;background:rgba(255,255,255,.55)"></div>
                <div style="flex:1;border-radius:4px;background:#fff;padding:4px;display:flex;flex-direction:column;gap:3px">
                  <div style="height:4px;width:55%;background:#e2e8f0;border-radius:2px"></div>
                  <div style="height:4px;width:85%;background:#f1f5f9;border-radius:2px"></div>
                  <div style="height:4px;width:70%;background:#f1f5f9;border-radius:2px"></div>
                </div>
                <span class="bg-preset-check">✓</span>
              </div>
              <span>${b.label}</span>
            </div>
          `).join('')}
        </div>
      `;

      const radiusBtns = `
        <div class="radius-group">
          ${['0', '0.25', '0.5', '0.75', '1'].map((r) => `
            <button type="button" class="radius-btn${prefs.radius === r ? ' active' : ''}" data-set-pref="radius" data-val="${r}">${r}</button>
          `).join('')}
        </div>
      `;

      const layoutCards = `
        <div class="outline-grid-3">
          ${[
            { k: 'mixed-nav', lbl: '混合垂直' },
            { k: 'sidebar-nav', lbl: '侧边垂直' },
            { k: 'sidebar-mixed-nav', lbl: '双列菜单' },
            { k: 'header-nav', lbl: '顶部水平' },
            { k: 'full-content', lbl: '内容全屏' },
          ].map((l) => `
            <div class="outline-card${prefs.layout === l.k ? ' active' : ''}" data-set-pref="layout" data-val="${l.k}">
              <div class="outline-box" style="padding:6px">
                <div style="width:100%;height:100%;border-radius:4px;background:var(--bg-elevated);border:1px solid var(--border-l2);display:flex;flex-direction:${l.k === 'mixed-nav' || l.k === 'header-nav' ? 'column' : 'row'};overflow:hidden">
                  ${l.k === 'mixed-nav' ? '<div style="height:9px;background:var(--brand);opacity:.85"></div><div style="flex:1;display:flex"><div style="width:16px;background:var(--brand-tint)"></div><div style="flex:1"></div></div>' : ''}
                  ${l.k === 'sidebar-nav' ? '<div style="width:18px;background:var(--brand);opacity:.85"></div><div style="flex:1"></div>' : ''}
                  ${l.k === 'sidebar-mixed-nav' ? '<div style="width:10px;background:var(--brand)"></div><div style="width:14px;background:var(--brand-tint)"></div><div style="flex:1"></div>' : ''}
                  ${l.k === 'header-nav' ? '<div style="height:10px;background:var(--brand);opacity:.85"></div><div style="flex:1"></div>' : ''}
                  ${l.k === 'full-content' ? '<div style="flex:1;background:var(--brand-tint)"></div>' : ''}
                </div>
              </div>
              <span class="outline-label">${l.lbl}</span>
            </div>
          `).join('')}
        </div>
      `;

      const sw = (key, label) => `
        <div class="pref-row">
          <span>${label}</span>
          <button type="button" class="pref-switch${prefs[key] ? ' on' : ''}" data-toggle-pref="${key}" aria-pressed="${!!prefs[key]}"></button>
        </div>`;

      const tabbarBlock = `
        <div class="pref-row">
          <span>最大标签数 <small style="color:var(--ink-4)">(0 为不限)</small></span>
          <input type="number" class="pref-num" min="0" max="20" step="1" value="${prefs.tabbarMaxCount}" data-num-pref="tabbarMaxCount">
        </div>
        ${sw('tabbarEnable', '启用多标签页签栏')}
        ${sw('tabbarDraggable', '启动拖拽排序')}
        ${sw('tabbarWheelable', '启用纵向滚轮横向滚动')}
        ${sw('tabbarMiddleClickClose', '点击鼠标中键关闭标签页')}
        ${sw('tabbarShowIcon', '显示标签栏图标')}
        ${sw('tabbarShowMore', '显示右侧更多操作按钮')}
        ${sw('tabbarShowMaximize', '显示内容区最大化按钮')}
        ${sw('tabbarPersist', '持久化标签页')}
        <div class="pref-row">
          <span>标签页风格</span>
          <select class="pref-select" data-sel-pref="tabbarStyleType">
            <option value="card" ${prefs.tabbarStyleType === 'card' ? 'selected' : ''}>卡片</option>
            <option value="chrome" ${prefs.tabbarStyleType === 'chrome' ? 'selected' : ''}>谷歌</option>
            <option value="plain" ${prefs.tabbarStyleType === 'plain' ? 'selected' : ''}>朴素</option>
            <option value="brisk" ${prefs.tabbarStyleType === 'brisk' ? 'selected' : ''}>轻快</option>
          </select>
        </div>
      `;

      const sidebarAndNavBlock = `
        <div class="pref-row">
          <span>内容区域宽度</span>
          <div class="pref-mini-toggle">
            <button type="button" class="${prefs.contentCompact === 'wide' ? 'active' : ''}" data-set-pref="contentCompact" data-val="wide">流式</button>
            <button type="button" class="${prefs.contentCompact === 'compact' ? 'active' : ''}" data-set-pref="contentCompact" data-val="compact">定宽</button>
          </div>
        </div>
        <div class="pref-row">
          <span>导航菜单风格</span>
          <div class="pref-mini-toggle">
            <button type="button" class="${prefs.navStyle === 'rounded' ? 'active' : ''}" data-set-pref="navStyle" data-val="rounded">圆润</button>
            <button type="button" class="${prefs.navStyle === 'plain' ? 'active' : ''}" data-set-pref="navStyle" data-val="plain">朴素</button>
          </div>
        </div>
        <div class="pref-row">
          <span>顶栏菜单对齐</span>
          <div class="pref-mini-toggle">
            <button type="button" class="${prefs.headerMenuAlign === 'start' ? 'active' : ''}" data-set-pref="headerMenuAlign" data-val="start">左侧</button>
            <button type="button" class="${prefs.headerMenuAlign === 'center' ? 'active' : ''}" data-set-pref="headerMenuAlign" data-val="center">居中</button>
            <button type="button" class="${prefs.headerMenuAlign === 'end' ? 'active' : ''}" data-set-pref="headerMenuAlign" data-val="end">右侧</button>
          </div>
        </div>
        <div class="pref-row">
          <span>侧边栏宽度 (px)</span>
          <input type="number" class="pref-num" min="180" max="300" step="8" value="${prefs.sidebarWidth}" data-num-pref="sidebarWidth">
        </div>
        ${sw('sidebarVisible', '显示侧边栏')}
        ${sw('sidebarCollapsed', '折叠侧边菜单')}
        ${sw('sidebarExpandOnHover', '折叠后鼠标悬停展开')}
        ${sw('sidebarCollapsedShowTitle', '折叠显示菜单短标题')}
        ${sw('navAccordion', '侧边导航手风琴模式')}
        ${sw('breadcrumbEnable', '开启顶栏面包屑导航')}
        ${sw('footerEnable', '显示底部版权底栏')}
      `;

      const animBlock = `
        ${sw('transitionProgress', '页面切换顶部进度条')}
        ${sw('transitionLoading', '页面切换 Loading')}
        ${sw('transitionEnable', '页面切换过渡动画')}
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:4px">
          ${[
            { k: 'fade', lbl: '淡入' },
            { k: 'fade-slide', lbl: '滑动' },
            { k: 'fade-up', lbl: '上浮' },
            { k: 'fade-down', lbl: '下落' },
          ].map((a) => `
            <div class="outline-card${prefs.transitionName === a.k ? ' active' : ''}" data-set-pref="transitionName" data-val="${a.k}">
              <div class="outline-box" style="height:42px"><div style="width:28px;height:20px;border-radius:4px;background:var(--brand-soft);border:1px solid var(--brand-card-border)"></div></div>
              <span class="outline-label">${a.lbl}</span>
            </div>
          `).join('')}
        </div>
      `;

      const widgetsBlock = `
        ${sw('widgetGlobalSearch', '启用全局搜索 (⌘K)')}
        ${sw('widgetThemeToggle', '启用主题快速切换')}
        ${sw('widgetLanguageToggle', '启用语言切换')}
        ${sw('widgetFullscreen', '启用全屏按钮')}
        ${sw('widgetNotification', '启用实时消息通知铃铛')}
        ${sw('widgetLockScreen', '启用锁屏按钮 (⌥L)')}
        ${sw('widgetSidebarToggle', '启用侧边栏折叠按钮')}
        ${sw('widgetRefresh', '启用页面刷新按钮')}
        <div class="pref-row">
          <span>偏好设置入口位置</span>
          <select class="pref-select" data-sel-pref="prefPosition">
            <option value="auto" ${prefs.prefPosition === 'auto' ? 'selected' : ''}>自动（顶栏 + 全屏悬浮）</option>
            <option value="header" ${prefs.prefPosition === 'header' ? 'selected' : ''}>仅显示在顶栏</option>
            <option value="fixed" ${prefs.prefPosition === 'fixed' ? 'selected' : ''}>固定在屏幕右侧悬浮</option>
          </select>
        </div>
      `;

      const otherBlock = `
        ${sw('semiDarkSidebar', '浅色模式深色侧边栏')}
        ${sw('semiDarkHeader', '浅色模式深色顶栏')}
        ${sw('colorWeak', '色弱辅助模式')}
        ${sw('colorGray', '灰色纪念模式')}
        ${sw('keepAlive', '缓存已打开标签页状态')}
        ${sw('dynamicTitle', '动态浏览器标签标题')}
        ${sw('watermark', '开启全局安全水印')}
      `;

      if (mode === 'profile') {
        return `
          <div class="ppm-pref-wrap">
            <div><h3 class="ppm-sec-title">主题</h3>${themeCards}</div>
            <div><h3 class="ppm-sec-title">内置主题</h3>${swatches}</div>
            <div><h3 class="ppm-sec-title">系统背景</h3>${bgCards}</div>
            <div><h3 class="ppm-sec-title">导航布局与圆角</h3>${layoutCards}<div style="margin-top:10px">${radiusBtns}</div></div>
            <div><h3 class="ppm-sec-title">动画</h3>${animBlock}</div>
            <div><h3 class="ppm-sec-title">标签栏</h3>${tabbarBlock}</div>
            <div><h3 class="ppm-sec-title">侧边栏与导航细节</h3>${sidebarAndNavBlock}</div>
            <div><h3 class="ppm-sec-title">小部件</h3>${widgetsBlock}</div>
            <div><h3 class="ppm-sec-title">其它</h3>${otherBlock}</div>
          </div>
        `;
      }

      const activePane = document.querySelector('#jx-pref-tabs button.active')?.getAttribute('data-ptab') || 'appearance';
      return `
        <div class="pref-pane${activePane === 'appearance' ? ' active' : ''}" data-ppane="appearance">
          <div class="pref-block"><h4 class="pref-block-title">主题</h4>${themeCards}</div>
          <div class="pref-block"><h4 class="pref-block-title">内置主题</h4>${swatches}</div>
          <div class="pref-block"><h4 class="pref-block-title">系统背景</h4>${bgCards}</div>
          <div class="pref-block"><h4 class="pref-block-title">圆角大小 (rem)</h4>${radiusBtns}</div>
          <div class="pref-block"><h4 class="pref-block-title">深色局部与视觉辅助</h4>
            ${sw('semiDarkSidebar', '深色侧边栏')}
            ${sw('semiDarkHeader', '深色顶栏')}
            ${sw('colorWeak', '色弱模式')}
            ${sw('colorGray', '灰色模式')}
          </div>
        </div>
        <div class="pref-pane${activePane === 'layout' ? ' active' : ''}" data-ppane="layout">
          <div class="pref-block"><h4 class="pref-block-title">整体导航布局</h4>${layoutCards}</div>
          <div class="pref-block"><h4 class="pref-block-title">标签栏 (Tab页签)</h4>${tabbarBlock}</div>
          <div class="pref-block"><h4 class="pref-block-title">侧边栏与内容区</h4>${sidebarAndNavBlock}</div>
        </div>
        <div class="pref-pane${activePane === 'general' ? ' active' : ''}" data-ppane="general">
          <div class="pref-block"><h4 class="pref-block-title">页面切换动画</h4>${animBlock}</div>
          <div class="pref-block"><h4 class="pref-block-title">顶栏小部件</h4>${widgetsBlock}</div>
          <div class="pref-block"><h4 class="pref-block-title">通用与安全</h4>
            ${sw('keepAlive', '缓存页面')}
            ${sw('dynamicTitle', '动态页面标题')}
            ${sw('watermark', '全局防截屏水印')}
          </div>
        </div>
      `;
    }

    function renderShell() {
      applyRootTokens();

      // Header 位置：mixed-nav 时位于最顶层通栏；其他模式位于 console-frame 顶部
      const topSlot = document.getElementById('jx-top-header-slot');
      const frameSlot = document.getElementById('jx-frame-header-slot');
      if (prefs.layout === 'mixed-nav') {
        topSlot.innerHTML = buildHeaderHtml();
        frameSlot.innerHTML = '';
      } else {
        topSlot.innerHTML = '';
        frameSlot.innerHTML = buildHeaderHtml();
      }

      document.getElementById('jx-sidebar-nav').innerHTML = buildSidebarSectionsHtml();
      document.getElementById('jx-dual-rail-slot').innerHTML = buildDualRailHtml();
      document.getElementById('jx-tabbar-slot').innerHTML = buildTabbarHtml();

      const drawerBody = document.getElementById('jx-pref-drawer-body');
      if (drawerBody) drawerBody.innerHTML = renderPreferencesControlsHtml('drawer');

      const ppmBody = document.getElementById('ppm-main-body');
      const activePpmSec = document.querySelector('.ppm-nav-btn.active')?.getAttribute('data-ppm-sec') || 'prefs';
      if (ppmBody && activePpmSec === 'prefs') {
        ppmBody.innerHTML = renderPreferencesControlsHtml('profile');
      }

      const isDirty = JSON.stringify(prefs) !== JSON.stringify(DEFAULT_PREFS);
      document.getElementById('btn-pref-reset-top')?.classList.toggle('dirty', isDirty);

      bindDynamicShellEvents();
    }

    function openContextMenu(x, y, targetTabId) {
      const menu = document.getElementById('jx-tab-ctx');
      const idx = tabs.findIndex((t) => t.id === targetTabId);
      if (idx < 0) return;
      const tab = tabs[idx];
      const canClose = !tab.affix && tabs.length > 1;
      const hasLeft = tabs.slice(0, idx).some((t) => !t.affix);
      const hasRight = tabs.slice(idx + 1).some((t) => !t.affix);
      const hasOther = tabs.some((t, i) => i !== idx && !t.affix);
      const isMax = consoleShell.classList.contains('content-maximized');

      menu.innerHTML = `
        <button type="button" data-ctx="close" ${canClose ? '' : 'disabled'}>✕ &nbsp;关闭</button>
        <button type="button" data-ctx="pin">📌 &nbsp;${tab.affix ? '取消固定' : '固定'}</button>
        <button type="button" data-ctx="max">⤢ &nbsp;${isMax ? '还原窗口' : '最大化内容区'}</button>
        <div class="tab-ctx-sep"></div>
        <button type="button" data-ctx="reload">↻ &nbsp;重新加载</button>
        <button type="button" data-ctx="close-left" ${hasLeft ? '' : 'disabled'}>⇤ &nbsp;关闭左侧标签页</button>
        <button type="button" data-ctx="close-right" ${hasRight ? '' : 'disabled'}>⇥ &nbsp;关闭右侧标签页</button>
        <div class="tab-ctx-sep"></div>
        <button type="button" data-ctx="close-other" ${hasOther ? '' : 'disabled'}>⇄ &nbsp;关闭其它标签页</button>
        <button type="button" data-ctx="close-all" ${tabs.some((t) => !t.affix) ? '' : 'disabled'}>⊘ &nbsp;关闭全部标签页</button>
        <div class="tab-ctx-sep"></div>
        <button type="button" data-ctx="collect">☆ &nbsp;收藏菜单</button>
      `;
      menu.style.left = `${Math.min(x, window.innerWidth - 180)}px`;
      menu.style.top = `${Math.min(y, window.innerHeight - 310)}px`;
      menu.classList.add('open');

      menu.querySelectorAll('button[data-ctx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const act = btn.getAttribute('data-ctx');
          menu.classList.remove('open');
          if (act === 'close' && canClose) closeTab(targetTabId);
          else if (act === 'pin') {
            tab.affix = !tab.affix;
            saveTabs(tabs);
            renderShell();
          } else if (act === 'max') {
            consoleShell.classList.toggle('content-maximized');
          } else if (act === 'reload') {
            flashTopProgress();
            existingMain.style.animation = 'none';
            void existingMain.offsetWidth;
            existingMain.style.animation = '';
          } else if (act === 'close-left') {
            tabs = tabs.filter((t, i) => i >= idx || t.affix);
            saveTabs(tabs);
            ensureActiveTabAlive();
          } else if (act === 'close-right') {
            tabs = tabs.filter((t, i) => i <= idx || t.affix);
            saveTabs(tabs);
            ensureActiveTabAlive();
          } else if (act === 'close-other') {
            tabs = tabs.filter((t, i) => i === idx || t.affix);
            saveTabs(tabs);
            ensureActiveTabAlive();
          } else if (act === 'close-all') {
            tabs = tabs.filter((t) => t.affix);
            if (!tabs.length) tabs = [{ id: 'home', title: '概览首页', href: './06-HomeActive.html', icon: 'i-home', affix: true }];
            saveTabs(tabs);
            ensureActiveTabAlive();
          } else if (act === 'collect') {
            window.__triggerLivePush && window.__triggerLivePush('已加入快捷收藏', `「${tab.title}」已添加到顶栏收藏夹`);
          }
        });
      });
    }

    function closeTab(tabId) {
      const idx = tabs.findIndex((t) => t.id === tabId);
      if (idx < 0 || tabs[idx].affix || tabs.length <= 1) return;
      tabs.splice(idx, 1);
      saveTabs(tabs);
      if (tabId === currentPage.id) {
        const next = tabs[Math.min(idx, tabs.length - 1)];
        if (next && next.href) location.href = next.href;
      } else {
        renderShell();
      }
    }

    function ensureActiveTabAlive() {
      if (!tabs.some((t) => t.id === currentPage.id)) {
        const fallback = tabs[tabs.length - 1];
        if (fallback && fallback.href) location.href = fallback.href;
      } else {
        renderShell();
      }
    }

    function bindDynamicShellEvents() {
      // 顶部模块切换（mixed-nav 时切换左侧子菜单；如果点击模块且开启自动激活也可直接展示侧栏）
      document.querySelectorAll('[data-switch-mod]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextModId = btn.getAttribute('data-switch-mod');
          if (prefs.layout === 'mixed-nav') {
            activeModId = nextModId;
            renderShell();
          }
        });
      });

      // 双列菜单主栏切换
      document.querySelectorAll('[data-rail-mod]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeModId = btn.getAttribute('data-rail-mod');
          renderShell();
        });
      });

      // 侧栏分组折叠（展开态手风琴 + 折叠态白底圆角子菜单悬停浮层）
      let popCloseTimer = null;
      let popEl = document.getElementById('jx-collapsed-sub-popover');
      if (!popEl) {
        popEl = document.createElement('div');
        popEl.id = 'jx-collapsed-sub-popover';
        popEl.className = 'jx-collapsed-sub-popover';
        document.body.appendChild(popEl);
      }
      popEl.classList.remove('open');

      const cancelPopClose = () => {
        if (popCloseTimer) { clearTimeout(popCloseTimer); popCloseTimer = null; }
      };
      const schedulePopClose = () => {
        cancelPopClose();
        popCloseTimer = setTimeout(() => popEl.classList.remove('open'), 160);
      };
      popEl.addEventListener('mouseenter', cancelPopClose);
      popEl.addEventListener('mouseleave', schedulePopClose);

      document.querySelectorAll('[data-toggle-grp]').forEach((btn) => {
        const sec = btn.closest('.nav-section');
        btn.addEventListener('mouseenter', () => {
          if (!prefs.sidebarCollapsed || prefs.sidebarExpandOnHover) return;
          cancelPopClose();
          const tree = sec.querySelector('.nav-tree');
          if (!tree) return;
          const rect = btn.getBoundingClientRect();
          popEl.innerHTML = `<ul class="jx-collapsed-sub-list">${tree.innerHTML}</ul>`;
          popEl.style.left = `${Math.round(rect.right + 10)}px`;
          popEl.style.top = `${Math.max(8, Math.round(rect.top - 4))}px`;
          popEl.classList.add('open');
        });
        btn.addEventListener('mouseleave', () => {
          if (!prefs.sidebarCollapsed || prefs.sidebarExpandOnHover) return;
          schedulePopClose();
        });
        btn.addEventListener('click', () => {
          if (prefs.sidebarCollapsed && !prefs.sidebarExpandOnHover) return;
          const willOpen = sec.classList.contains('collapsed-group');
          if (prefs.navAccordion && willOpen) {
            document.querySelectorAll('#jx-sidebar-nav .nav-section').forEach((s) => s.classList.add('collapsed-group'));
          }
          sec.classList.toggle('collapsed-group');
        });
      });

      // 侧栏底部折叠与顶栏折叠
      const toggleCollapse = () => {
        prefs.sidebarCollapsed = !prefs.sidebarCollapsed;
        savePrefs(prefs);
        renderShell();
      };
      document.getElementById('btn-side-collapse')?.addEventListener('click', toggleCollapse);
      document.getElementById('btn-hdr-collapse')?.addEventListener('click', toggleCollapse);

      // 顶栏小部件事件
      document.getElementById('btn-hdr-refresh')?.addEventListener('click', () => {
        flashTopProgress();
        existingMain.style.animation = 'none';
        void existingMain.offsetWidth;
        existingMain.style.animation = '';
      });
      document.getElementById('btn-hdr-theme')?.addEventListener('click', () => {
        prefs.themeMode = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        savePrefs(prefs);
        renderShell();
      });
      document.getElementById('btn-hdr-lang')?.addEventListener('click', () => {
        prefs.locale = prefs.locale === 'zh-CN' ? 'en-US' : 'zh-CN';
        savePrefs(prefs);
        renderShell();
      });
      document.getElementById('btn-hdr-full')?.addEventListener('click', () => {
        if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
        else document.exitFullscreen?.();
      });
      document.getElementById('btn-hdr-lock')?.addEventListener('click', openLockScreen);
      document.getElementById('btn-hdr-pref')?.addEventListener('click', () => {
        document.getElementById('jx-pref-mask').classList.add('open');
      });
      document.getElementById('btn-open-cmdk')?.addEventListener('click', openCmdK);
      document.getElementById('btn-fav-page')?.addEventListener('click', () => {
        window.__triggerLivePush && window.__triggerLivePush('菜单已收藏', `已将「${currentPage.title}」加入个人快捷菜单`);
      });

      // 通知铃铛
      document.querySelector('[data-notify-bell]')?.addEventListener('click', () => {
        document.getElementById('global-notify-mask').classList.add('open');
      });

      // 用户头像下拉
      const userChip = document.getElementById('btn-user-chip');
      const userDrop = document.getElementById('jx-user-drop');
      if (userChip && userDrop) {
        userChip.addEventListener('click', (e) => {
          e.stopPropagation();
          userDrop.classList.toggle('open');
        });
        userDrop.querySelector('[data-open-profile]')?.addEventListener('click', () => {
          userDrop.classList.remove('open');
          openProfilePreferencesModal();
        });
        userDrop.querySelector('[data-open-drawer-pref]')?.addEventListener('click', () => {
          userDrop.classList.remove('open');
          document.getElementById('jx-pref-mask').classList.add('open');
        });
        userDrop.querySelector('[data-do-lock]')?.addEventListener('click', () => {
          userDrop.classList.remove('open');
          openLockScreen();
        });
      }

      // Tabbar 点击、关闭、中键关闭、右键菜单、滚轮横向、拖拽排序
      const tabScroll = document.getElementById('jx-tabbar-scroll');
      if (tabScroll && prefs.tabbarWheelable) {
        tabScroll.addEventListener('wheel', (e) => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            e.preventDefault();
            tabScroll.scrollLeft += e.deltaY;
          }
        }, { passive: false });
      }

      let dragSrcIdx = null;
      document.querySelectorAll('.jx-tab').forEach((tabEl) => {
        const tabId = tabEl.getAttribute('data-tab-id');
        const href = tabEl.getAttribute('data-tab-href');

        tabEl.addEventListener('click', (e) => {
          if (e.target.closest('[data-close-tab]') || e.target.closest('[data-unpin-tab]')) return;
          if (tabId !== currentPage.id && href) {
            flashTopProgress();
            location.href = href;
          }
        });

        tabEl.addEventListener('mousedown', (e) => {
          if (e.button === 1 && prefs.tabbarMiddleClickClose) {
            e.preventDefault();
            closeTab(tabId);
          }
        });

        tabEl.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          openContextMenu(e.clientX, e.clientY, tabId);
        });

        if (prefs.tabbarDraggable) {
          tabEl.addEventListener('dragstart', () => {
            dragSrcIdx = Number(tabEl.getAttribute('data-tab-idx'));
          });
          tabEl.addEventListener('dragover', (e) => e.preventDefault());
          tabEl.addEventListener('drop', (e) => {
            e.preventDefault();
            const targetIdx = Number(tabEl.getAttribute('data-tab-idx'));
            if (dragSrcIdx === null || dragSrcIdx === targetIdx) return;
            if (tabs[dragSrcIdx]?.affix || tabs[targetIdx]?.affix) return;
            const [moved] = tabs.splice(dragSrcIdx, 1);
            tabs.splice(targetIdx, 0, moved);
            saveTabs(tabs);
            renderShell();
          });
        }
      });

      document.querySelectorAll('[data-close-tab]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          closeTab(btn.getAttribute('data-close-tab'));
        });
      });
      document.querySelectorAll('[data-unpin-tab]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const t = tabs.find((item) => item.id === btn.getAttribute('data-unpin-tab'));
          if (t && tabs.length > 1) {
            t.affix = false;
            saveTabs(tabs);
            renderShell();
          }
        });
      });

      document.getElementById('btn-tab-more')?.addEventListener('click', (e) => {
        e.stopPropagation();
        const rect = e.currentTarget.getBoundingClientRect();
        openContextMenu(rect.right - 160, rect.bottom + 4, currentPage.id);
      });
      document.getElementById('btn-tab-max')?.addEventListener('click', () => {
        consoleShell.classList.toggle('content-maximized');
      });

      // 偏好设置控件双向绑定（抽屉与个人中心共用）
      document.querySelectorAll('[data-set-pref]').forEach((el) => {
        el.addEventListener('click', () => {
          const k = el.getAttribute('data-set-pref');
          prefs[k] = el.getAttribute('data-val');
          savePrefs(prefs);
          renderShell();
        });
      });
      document.querySelectorAll('[data-toggle-pref]').forEach((el) => {
        el.addEventListener('click', () => {
          const k = el.getAttribute('data-toggle-pref');
          prefs[k] = !prefs[k];
          savePrefs(prefs);
          renderShell();
        });
      });
      document.querySelectorAll('[data-sel-pref]').forEach((el) => {
        el.addEventListener('change', () => {
          prefs[el.getAttribute('data-sel-pref')] = el.value;
          savePrefs(prefs);
          renderShell();
        });
      });
      document.querySelectorAll('[data-num-pref]').forEach((el) => {
        el.addEventListener('change', () => {
          prefs[el.getAttribute('data-num-pref')] = Number(el.value) || 0;
          savePrefs(prefs);
          renderShell();
        });
      });
      document.querySelectorAll('[data-pick-swatch]').forEach((el) => {
        el.addEventListener('click', () => {
          prefs.builtinTheme = el.getAttribute('data-pick-swatch');
          prefs.colorPrimary = el.getAttribute('data-color');
          savePrefs(prefs);
          renderShell();
        });
      });
      document.querySelectorAll('[data-custom-color]').forEach((el) => {
        el.addEventListener('input', () => {
          prefs.builtinTheme = 'custom';
          prefs.colorPrimary = el.value;
          savePrefs(prefs);
          applyRootTokens();
        });
        el.addEventListener('change', () => renderShell());
      });
    }

    // 固定全局浮层事件
    document.getElementById('jx-pref-float-btn').addEventListener('click', () => {
      document.getElementById('jx-pref-mask').classList.add('open');
    });
    document.getElementById('btn-restore-max').addEventListener('click', () => {
      consoleShell.classList.remove('content-maximized');
      if (prefs.layout === 'full-content') {
        prefs.layout = 'mixed-nav';
        savePrefs(prefs);
        renderShell();
      }
    });

    const prefMask = document.getElementById('jx-pref-mask');
    document.getElementById('btn-pref-close').addEventListener('click', () => prefMask.classList.remove('open'));
    prefMask.addEventListener('click', (e) => { if (e.target === prefMask) prefMask.classList.remove('open'); });
    document.querySelectorAll('#jx-pref-tabs button').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#jx-pref-tabs button').forEach((b) => b.classList.toggle('active', b === btn));
        renderShell();
      });
    });

    const resetAllPrefs = () => {
      prefs = { ...DEFAULT_PREFS };
      savePrefs(prefs);
      renderShell();
      window.__triggerLivePush && window.__triggerLivePush('偏好设置已重置', '已恢复为管理端默认主题与卡片式标签栏配置');
    };
    document.getElementById('btn-pref-reset-top').addEventListener('click', resetAllPrefs);
    document.getElementById('btn-clear-prefs').addEventListener('click', resetAllPrefs);
    document.getElementById('btn-copy-prefs').addEventListener('click', () => {
      navigator.clipboard?.writeText(JSON.stringify(prefs, null, 2)).catch(() => {});
      window.__triggerLivePush && window.__triggerLivePush('偏好设置已复制', '当前主题、布局与标签页签 JSON 配置已写入剪贴板');
    });

    // 个人中心 · 偏好设置全屏弹窗逻辑
    const profileModal = document.getElementById('jx-profile-modal');
    function openProfilePreferencesModal() {
      profileModal.classList.add('open');
      renderShell();
    }
    document.getElementById('btn-ppm-close').addEventListener('click', () => profileModal.classList.remove('open'));
    document.getElementById('btn-ppm-save').addEventListener('click', () => {
      savePrefs(prefs);
      window.__triggerLivePush && window.__triggerLivePush('偏好设置已保存', '个人偏好已同步生效并持久化保存');
      profileModal.classList.remove('open');
    });
    document.querySelectorAll('.ppm-nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.ppm-nav-btn').forEach((b) => b.classList.toggle('active', b === btn));
        const sec = btn.getAttribute('data-ppm-sec');
        document.getElementById('ppm-sec-heading').textContent = btn.textContent;
        const body = document.getElementById('ppm-main-body');
        if (sec === 'prefs') {
          renderShell();
        } else {
          body.innerHTML = `<div class="card" style="padding:20px;max-width:560px"><strong style="font-size:14.5px">个人中心 · ${btn.textContent}</strong><p style="color:var(--ink-3);margin:8px 0 0">当前账号：林晓舟（平台超级管理员 / 华辰精工科技有限公司 · 工业智能体工程部负责人）。点击左侧「偏好设置」可实时定制主题、系统背景、动画与多标签栏风格。</p></div>`;
        }
      });
    });

    // 全局搜索 (⌘K)
    const cmdkMask = document.getElementById('jx-cmdk-mask');
    const cmdkInput = document.getElementById('jx-cmdk-input');
    const cmdkList = document.getElementById('jx-cmdk-list');
    function renderCmdKList(q) {
      const kw = (q || '').trim().toLowerCase();
      const matched = ALL_PAGES.filter((p) => !kw || p.title.toLowerCase().includes(kw) || p.modTitle.toLowerCase().includes(kw));
      cmdkList.innerHTML = matched.map((p) => `
        <a class="cmdk-item" href="${p.href}">
          <span style="display:inline-flex;align-items:center;gap:8px"><svg class="ic" style="width:15px;height:15px;color:var(--brand)"><use href="#${p.icon}"/></svg><strong>${p.title}</strong></span>
          <small style="color:var(--ink-4)">${p.modTitle} › ${p.grpTitle}</small>
        </a>
      `).join('') || '<div style="padding:18px;text-align:center;color:var(--ink-4)">未找到匹配的功能页面</div>';
    }
    function openCmdK() {
      cmdkMask.classList.add('open');
      cmdkInput.value = '';
      renderCmdKList('');
      setTimeout(() => cmdkInput.focus(), 30);
    }
    cmdkInput.addEventListener('input', () => renderCmdKList(cmdkInput.value));
    cmdkMask.addEventListener('click', (e) => { if (e.target === cmdkMask) cmdkMask.classList.remove('open'); });

    // 锁屏逻辑
    const lockMask = document.getElementById('jx-lock-mask');
    function openLockScreen() {
      const now = new Date();
      document.getElementById('jx-lock-clock').textContent =
        String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
      lockMask.classList.add('open');
    }
    document.getElementById('btn-do-unlock').addEventListener('click', () => lockMask.classList.remove('open'));

    // 全局快捷键与点击空白收起菜单
    window.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openCmdK();
      } else if ((e.metaKey || e.ctrlKey) && e.key === ',') {
        e.preventDefault();
        prefMask.classList.add('open');
      } else if (e.altKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        openLockScreen();
      } else if (e.key === 'Escape') {
        cmdkMask.classList.remove('open');
        prefMask.classList.remove('open');
        profileModal.classList.remove('open');
        document.getElementById('jx-tab-ctx').classList.remove('open');
        document.getElementById('global-notify-mask').classList.remove('open');
      }
    });
    window.addEventListener('click', (e) => {
      if (!e.target.closest('#jx-tab-ctx')) document.getElementById('jx-tab-ctx').classList.remove('open');
      if (!e.target.closest('.user-drop-wrap')) document.getElementById('jx-user-drop')?.classList.remove('open');
    });

    // 站内消息抽屉与实时推送全局 API
    const notifyMask = document.getElementById('global-notify-mask');
    document.getElementById('nd-close').addEventListener('click', () => notifyMask.classList.remove('open'));
    notifyMask.addEventListener('click', (e) => { if (e.target === notifyMask) notifyMask.classList.remove('open'); });
    document.getElementById('nd-read-all').addEventListener('click', () => {
      document.querySelectorAll('#global-nd-list .nd-dot').forEach((d) => d.remove());
      document.querySelectorAll('#global-nd-list .nd-item').forEach((i) => i.classList.remove('unread'));
      const badgeEl = document.getElementById('global-unread-badge');
      if (badgeEl) badgeEl.style.display = 'none';
    });
    document.querySelectorAll('[data-nd-cat]').forEach((tab) => {
      tab.addEventListener('click', () => {
        const cat = tab.getAttribute('data-nd-cat');
        document.querySelectorAll('[data-nd-cat]').forEach((t) => t.classList.toggle('active', t === tab));
        document.querySelectorAll('#global-nd-list .nd-item').forEach((item) => {
          item.style.display = (cat === 'all' || item.getAttribute('data-cat') === cat) ? 'flex' : 'none';
        });
      });
    });

    window.__triggerLivePush = function (title, detail, href) {
      const toast = document.getElementById('global-push-toast');
      const badgeEl = document.getElementById('global-unread-badge');
      if (badgeEl) {
        badgeEl.style.display = 'inline-grid';
        badgeEl.textContent = String((Number(badgeEl.textContent) || 0) + 1);
      }
      if (toast) {
        const strongEl = document.createElement('strong');
        strongEl.textContent = '🔔 ' + String(title ?? '');
        const spanEl = document.createElement('span');
        spanEl.textContent = String(detail ?? '');
        const children = [strongEl, spanEl];
        if (href && /^\.?\/[a-zA-Z0-9_./#-]+$/.test(String(href))) {
          const linkEl = document.createElement('a');
          linkEl.setAttribute('href', String(href));
          linkEl.textContent = '立即查看 →';
          children.push(linkEl);
        }
        toast.replaceChildren(...children);
        toast.classList.add('show');
        clearTimeout(window.__pushTimer);
        window.__pushTimer = setTimeout(() => toast.classList.remove('show'), 4200);
      }
    };

    window.__openPreferences = openProfilePreferencesModal;

    renderShell();
  });
})();
