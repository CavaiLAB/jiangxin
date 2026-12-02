'use strict';

/*
 * 启动页的页面脚本：状态由地址里的参数给出（state=starting|failed|login、name、message，隐藏标题栏时 titlebar=inset）。
 *
 * 三种状态共用一套背景：网格、淡淡的代码与工业字符、角落里的神经网络连线（这里按固定的种子画，每次一样）。
 *
 * state=login 是没登录时的欢迎页：「登录」打开主窗口里的登录层，「先不登录，直接进入」照旧。
 * 登录层是叠在这一页上的另一个透明底的视图（src/login-view.js）；这一页画它底下的背景和顶部条，
 * 按主进程发来的状态（src/login-layer.js 的 shellLayerModel）切换：欢迎页的文字淡出、顶部条的标题与按钮、
 * 换令牌时的「正在登录…」、改在系统浏览器里登录时的说明。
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

    /** 账号的原因（连不上平台、上次的登录已失效）；登录层没成的原因优先。 */
    let reasonNote = '';
    /** @type {string | null} */
    let layerNote = null;
    const showNote = () => {
      const note = byId('gate-note');
      note.textContent = layerNote ?? reasonNote;
      note.hidden = note.textContent === '';
    };
    const renderAccount = (/** @type {{ reason: string | null }} */ view) => {
      reasonNote = view.reason === 'offline' ? text.gateOffline : view.reason === 'expired' ? text.gateExpired : '';
      showNote();
    };

    let layerOpen = false;
    /** 程序里挪焦点不画焦点框（键盘用户按 Tab 时照常有）。 */
    const focusQuietly = (/** @type {HTMLElement} */ element) => {
      element.focus(/** @type {FocusOptions} */ ({ preventScroll: true, focusVisible: false }));
    };
    /**
     * 按登录层的状态画：欢迎页淡出、顶部条、正在登录、等系统浏览器。
     * @param {{ faded: boolean, title: string | null, notice: string | null, close: boolean, closeLabel: string | null,
     *   openInBrowser: string | null, status: string | null, waiting: { text: string, cancel: string } | null, note: string | null }} model
     */
    const renderLayer = (model) => {
      const wasOpen = layerOpen;
      layerOpen = model.close;
      document.body.classList.toggle('faded', model.faded);
      byId('welcome').hidden = model.status !== null || model.waiting !== null;
      byId('welcome').inert = model.faded;

      const center = byId('topbar-center');
      const centerText = model.title ?? model.notice;
      center.hidden = centerText === null;
      center.classList.toggle('notice', model.title === null && model.notice !== null);
      byId('topbar-icon').querySelector('use')?.setAttribute('href', model.title === null ? '#i-info' : '#i-sso');
      byId('topbar-text').textContent = centerText ?? '';

      const browser = byId('open-in-browser');
      browser.hidden = model.openInBrowser === null;
      byId('open-in-browser-text').textContent = model.openInBrowser ?? '';
      const close = byId('close-layer');
      close.hidden = !model.close;
      close.setAttribute('aria-label', model.closeLabel ?? '');
      close.title = model.closeLabel ?? '';

      byId('completing').hidden = model.status === null;
      byId('completing-text').textContent = model.status ?? '';
      byId('waiting').hidden = model.waiting === null;
      byId('waiting-text').textContent = model.waiting?.text ?? '';
      byId('cancel').textContent = model.waiting?.cancel ?? '';

      layerNote = model.note;
      showNote();
      // 登录层开着：键盘在视图里（卡片），这一页不留焦点；关上了：焦点回到「登录」按钮。
      if (model.faded && document.activeElement instanceof HTMLElement) document.activeElement.blur();
      if (wasOpen && !model.faded) focusQuietly(byId('sign-in'));
    };

    byId('sign-in').addEventListener('click', () => { void shell.openLogin(); });
    byId('skip').addEventListener('click', () => { void shell.enter(); });
    byId('close-layer').addEventListener('click', () => { void shell.closeLogin(); });
    byId('open-in-browser').addEventListener('click', () => { void shell.openInBrowser(); });
    byId('cancel').addEventListener('click', () => { void shell.cancelSignIn(); });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && layerOpen) void shell.closeLogin();
    });
    shell.onAccountChange(renderAccount);
    shell.onLayerChange(renderLayer);
    byId('welcome').hidden = false;
    renderAccount(info.view);
    renderLayer(info.layer);
    if (!info.layer.faded) focusQuietly(byId('sign-in'));
    // 给自检用：欢迎页已经画好。
    document.documentElement.dataset.ready = 'true';
  })();
})();
