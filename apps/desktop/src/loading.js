'use strict';

/*
 * 启动页的页面脚本：状态由地址里的参数给出（state=starting|failed|login、name、message，隐藏标题栏时 titlebar=inset）。
 *
 * 三种状态共用一套背景：网格、淡淡的代码与工业字符、角落里的神经网络连线（按固定种子画，每次一样）。
 *
 * state=login 是没登录时的欢迎页：「登录」打开系统浏览器进行验证（与 Claude 等客户端流程一致），
 * 登录期间显示等待提示与「取消」按钮；「先不登录，直接进入」照旧；底部展示服务条款与隐私政策链接。
 * 文字和登录状态都向主进程要（window.jxShell，见 preload.js）；页面只知道登录了没有，碰不到令牌。
 */

(() => {
  const params = new URLSearchParams(location.search);
  const name = params.get('name') ?? '';
  const state = params.get('state') ?? 'starting';
  const byId = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
  const SVG_NS = 'http://www.w3.org/2000/svg';

  document.body.dataset.state = state;
  if (params.get('titlebar') === 'inset') document.body.classList.add('inset');
  byId('name').textContent = name;

  // ── 背景 ──

  /** 固定种子的伪随机数：每次打开画出来的背景一样。 */
  const rng = (/** @type {number} */ seed) => () => {
    seed |= 0;
    seed = (seed + 0x6D2B79F5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };

  /** 背景里的字符：代码、智能体与工业现场的词。 */
  const GLYPHS = ['agent.plan()', 'tool_call', '{ }', '=>', 'fn', 'await run()', '</>', 'λ', '∑', '∂', '0x1F', 'PLC', 'MES', 'OPC UA',
    'Δt 12ms', 'rpm 1450', 'yield 98.2%', 'SELECT *', 'embed()', '[ ]', 'if ( )', '⟨ctx⟩', 'σ', '→', '∞', 'WMS', 'APS', 'LLM', 'tokens',
    '0101', '∫', 'ε', 'torque', 'ctx.memory', 'plan → act'];

  /** 撒字符：避开中间放吉祥物和文字的那块椭圆，彼此不重叠。 */
  const scatter = () => {
    const box = byId('glyphs');
    const next = rng(11);
    const width = window.innerWidth || 1120;
    const height = window.innerHeight || 720;
    const avoid = { cx: 0.5, cy: 0.5, rx: 0.27, ry: 0.46 };
    /** @type {Array<{ x: number, y: number, w: number, h: number }>} */
    const taken = [];
    box.textContent = '';
    for (let placed = 0, tries = 0; placed < 46 && tries < 46 * 60; tries++) {
      const x = 0.02 + next() * 0.9;
      const y = 0.06 + next() * 0.88;
      const dx = (x + 0.04 - avoid.cx) / avoid.rx;
      const dy = (y - avoid.cy) / avoid.ry;
      if (dx * dx + dy * dy < 1) continue;
      const text = GLYPHS[Math.floor(next() * GLYPHS.length)] ?? '';
      const size = 10 + Math.floor(next() * 5);
      const rect = { x: x * width - 10, y: y * height - 8, w: text.length * size * 0.64 + 20, h: size * 1.5 + 16 };
      if (taken.some((other) => rect.x < other.x + other.w && rect.x + rect.w > other.x && rect.y < other.y + other.h && rect.y + rect.h > other.y)) continue;
      taken.push(rect);
      const span = document.createElement('span');
      span.textContent = text;
      span.className = next() < 0.45 ? 'cyan' : 'blue';
      span.style.setProperty('--a', (0.16 + next() * 0.22).toFixed(2));
      span.style.left = `${(x * 100).toFixed(1)}%`;
      span.style.top = `${(y * 100).toFixed(1)}%`;
      span.style.fontSize = `${String(size)}px`;
      if (next() < 0.3) span.classList.add('soft');
      box.appendChild(span);
      placed += 1;
    }
  };

  /**
   * 角落里的一小片神经网络：随机撒点，每个点连最近的两个。
   * @param {string} id
   * @param {number} seed
   * @param {number} width
   * @param {number} height
   * @param {number} count
   */
  const constellation = (id, seed, width, height, count) => {
    const svg = byId(id);
    const next = rng(seed);
    const points = Array.from({ length: count }, () => [8 + next() * (width - 16), 8 + next() * (height - 16)]);
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    svg.setAttribute('viewBox', `0 0 ${String(width)} ${String(height)}`);
    svg.textContent = '';
    points.forEach((point, i) => {
      const nearest = points
        .map((other, j) => /** @type {[number, number]} */ ([j, Math.hypot(point[0] - other[0], point[1] - other[1])]))
        .filter(([j]) => j !== i)
        .sort((a, b) => a[1] - b[1])
        .slice(0, 2);
      for (const [j] of nearest) {
        if (j <= i) continue;
        const line = document.createElementNS(SVG_NS, 'line');
        line.setAttribute('x1', point[0].toFixed(1));
        line.setAttribute('y1', point[1].toFixed(1));
        line.setAttribute('x2', points[j][0].toFixed(1));
        line.setAttribute('y2', points[j][1].toFixed(1));
        svg.appendChild(line);
      }
    });
    points.forEach((point, i) => {
      const dot = document.createElementNS(SVG_NS, 'circle');
      dot.setAttribute('cx', point[0].toFixed(1));
      dot.setAttribute('cy', point[1].toFixed(1));
      dot.setAttribute('r', i % 4 === 0 ? '3' : '1.8');
      if (i % 4 === 0) dot.setAttribute('class', 'hub');
      svg.appendChild(dot);
    });
  };

  scatter();
  constellation('net-a', 12, 240, 150, 9);
  constellation('net-b', 13, 220, 140, 8);
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(scatter, 150);
  });

  // 减少动效：轨道上的光点停下（光标闪烁、进度条、转圈由样式表停）。
  const holo = /** @type {SVGSVGElement | null} */ (document.getElementById('holo'));
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const applyMotion = () => {
    if (holo === null) return;
    if (reduced.matches) holo.pauseAnimations();
    else holo.unpauseAnimations();
    byId('orbit-dot').style.display = reduced.matches ? 'none' : '';
  };
  applyMotion();
  reduced.addEventListener('change', applyMotion);

  // ── 状态 ──

  if (state === 'failed') {
    document.title = `${name} 无法启动`;
    byId('status').textContent = '没能启动。可以从菜单「帮助 → 打开日志目录」查看日志。';
    byId('bar').hidden = true;
    const detail = byId('detail');
    detail.textContent = params.get('message') ?? '';
    detail.hidden = detail.textContent === '';
    return;
  }
  if (state !== 'login' || window.jxShell === undefined) {
    document.title = `${name} 正在启动`;
    return;
  }

  document.title = name;
  byId('boot').hidden = true;

  void (async () => {
    const shell = window.jxShell;
    // 先订阅再拉快照，避免主进程在 gate() 返回前推送 { waiting: true } 被漏掉或被旧快照覆盖。
    let initialized = false;
    /** @type {{ reason: string | null } | undefined} */
    let pendingAccount;
    /** @type {{ waiting: boolean, note: string | null } | undefined} */
    let pendingGate;
    /** @type {(view: { reason: string | null }) => void} */
    let renderAccount = (view) => { pendingAccount = view; };
    /** @type {(model: { waiting: boolean, note: string | null }) => void} */
    let renderGate = (model) => { pendingGate = model; };
    shell.onAccountChange((view) => {
      if (initialized) renderAccount(view);
      else pendingAccount = view;
    });
    shell.onGateChange((model) => {
      if (initialized) renderGate(model);
      else pendingGate = model;
    });

    const info = await shell.gate();
    if (info === null) return;
    const text = info.text;
    document.documentElement.lang = info.lang === 'zh' ? 'zh-CN' : 'en';
    byId('welcome-title').textContent = text.welcomeTitle;
    byId('welcome-lead').textContent = text.welcomeLead;
    byId('chip-ask').textContent = text.welcomeChipAsk;
    byId('chip-build').textContent = text.welcomeChipBuild;
    byId('chip-improve').textContent = text.welcomeChipImprove;
    byId('sign-in').textContent = text.gateSignIn;
    byId('skip').textContent = text.gateSkip;
    byId('waiting-text').textContent = text.gateWaiting;
    byId('cancel').textContent = text.gateCancel;
    byId('legal-lead').textContent = text.welcomeTermsLead;
    byId('legal-terms').textContent = text.welcomeTermsService;
    byId('legal-and').textContent = text.welcomeTermsAnd;
    byId('legal-privacy').textContent = text.welcomeTermsPrivacy;
    if (info.legal?.terms) byId('legal-terms').setAttribute('href', info.legal.terms);
    if (info.legal?.privacy) byId('legal-privacy').setAttribute('href', info.legal.privacy);

    /** 账号的原因（连不上平台、上次的登录已失效）；最近一次登录失败的原因优先。 */
    let reasonNote = '';
    /** @type {string | null} */
    let gateNote = null;
    const showNote = () => {
      const note = byId('gate-note');
      note.textContent = gateNote ?? reasonNote;
      note.hidden = note.textContent === '';
    };
    renderAccount = (view) => {
      reasonNote = view.reason === 'offline' ? text.gateOffline : view.reason === 'expired' ? text.gateExpired : '';
      showNote();
    };

    let waiting = false;
    let entering = false;
    const signInBtn = /** @type {HTMLButtonElement} */ (byId('sign-in'));
    const skipBtn = /** @type {HTMLButtonElement} */ (byId('skip'));
    /** 程序里挪焦点不画焦点框（键盘用户按 Tab 时照常有）。 */
    const focusQuietly = (/** @type {HTMLElement} */ element) => {
      element.focus(/** @type {FocusOptions} */ ({ preventScroll: true, focusVisible: false }));
    };
    renderGate = (model) => {
      const wasWaiting = waiting;
      waiting = model.waiting;
      byId('welcome').hidden = waiting;
      byId('waiting').hidden = !waiting;
      byId('legal').hidden = waiting;
      gateNote = model.note;
      showNote();
      if (wasWaiting && !waiting) focusQuietly(signInBtn);
    };

    signInBtn.addEventListener('click', () => {
      if (entering) return;
      void shell.signIn();
    });
    skipBtn.addEventListener('click', () => {
      if (entering || waiting) return;
      entering = true;
      signInBtn.disabled = true;
      skipBtn.disabled = true;
      void shell.enter();
    });
    byId('cancel').addEventListener('click', () => { void shell.cancelSignIn(); });
    byId('legal-terms').addEventListener('click', (event) => {
      event.preventDefault();
      void shell.openLegal('terms');
    });
    byId('legal-privacy').addEventListener('click', (event) => {
      event.preventDefault();
      void shell.openLegal('privacy');
    });
    initialized = true;
    const initialAccount = pendingAccount ?? info.view;
    const initialGate = pendingGate ?? info.gate;
    renderAccount(initialAccount);
    renderGate(initialGate);
    if (!initialGate.waiting) focusQuietly(signInBtn);
    // 给自检用：欢迎页已经画好。
    document.documentElement.dataset.ready = 'true';
  })();
})();
