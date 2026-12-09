#!/usr/bin/env node
// 匠心管理端独立设计样张预览台（只用 Node 自带模块，默认监听 127.0.0.1:8766，与客户端 8765 完全隔离，零文件冲突）。
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SUITE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SUITE_DIR, '..', '..');
const HOST = process.env.ADMIN_DESIGN_HOST || '127.0.0.1';
const PORT = Number(process.env.ADMIN_DESIGN_PORT || 8766);

const ALLOWED_REPO_DIRS = [
  path.join(REPO_ROOT, 'brand', 'source'),
  path.join(REPO_ROOT, 'plugins', 'brand-theme', 'src', 'client', 'assets'),
  path.join(REPO_ROOT, 'apps', 'console', 'auth', 'src', 'assets'),
  path.join(REPO_ROOT, 'plugins', 'model-services', 'src', 'assets'),
];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

function workbenchHtml() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>匠心管理端 · 独立设计样张预览台</title>
<style>
  :root { --bg:#0f1115; --panel:#161922; --panel2:#1e2330; --border:rgba(255,255,255,.09); --fg:#f3f4f6; --muted:#9ca3af; --accent:#3b82f6; --accent-bg:rgba(59,130,246,.16); }
  * { box-sizing:border-box; }
  html, body { height:100%; margin:0; background:var(--bg); color:var(--fg); font:13px/1.5 -apple-system,BlinkMacSystemFont,"PingFang SC","Segoe UI",sans-serif; overflow:hidden; }
  .app { display:flex; height:100%; }
  .sidebar { width:292px; flex:none; background:var(--panel); border-right:1px solid var(--border); display:flex; flex-direction:column; overflow:hidden; }
  .brand { padding:14px 16px; border-bottom:1px solid var(--border); display:flex; align-items:center; gap:10px; }
  .brand img { width:26px; height:26px; border-radius:6px; }
  .brand h1 { margin:0; font-size:14px; font-weight:650; }
  .brand .sub { font-size:11px; color:#93c5fd; }
  .tabs { display:flex; gap:6px; padding:10px 12px; border-bottom:1px solid var(--border); }
  .tabs button { flex:1; height:30px; border-radius:7px; border:1px solid var(--border); background:transparent; color:var(--muted); cursor:pointer; font:inherit; font-weight:500; }
  .tabs button.active { background:var(--accent-bg); border-color:rgba(59,130,246,.45); color:#93c5fd; }
  .nav { flex:1; overflow-y:auto; padding:8px 10px 24px; }
  .gtitle { font-size:11px; font-weight:600; color:var(--muted); padding:12px 8px 5px; }
  .item { width:100%; display:flex; align-items:center; justify-content:space-between; gap:8px; padding:8px 10px; border-radius:7px; border:0; background:transparent; color:var(--fg); cursor:pointer; font:inherit; text-align:left; }
  .item:hover { background:rgba(255,255,255,.06); }
  .item.active { background:var(--accent-bg); color:#bfdbfe; font-weight:600; }
  .dim { font-size:11px; color:var(--muted); font-variant-numeric:tabular-nums; flex:none; }
  .main { flex:1; min-width:0; display:flex; flex-direction:column; overflow:hidden; }
  .toolbar { height:46px; flex:none; background:var(--panel); border-bottom:1px solid var(--border); display:flex; align-items:center; gap:10px; padding:0 16px; }
  .toolbar .title { font-weight:600; }
  .toolbar .file { font-size:12px; color:var(--muted); font-family:ui-monospace,SFMono-Regular,Menlo,monospace; }
  .spacer { flex:1; }
  .btn { height:28px; padding:0 10px; border-radius:6px; border:1px solid var(--border); background:var(--panel2); color:var(--fg); cursor:pointer; font:inherit; font-size:12px; text-decoration:none; display:inline-flex; align-items:center; }
  .btn:hover { background:#283044; }
  .stage { flex:1; min-height:0; position:relative; overflow:auto; background:#14171f; display:flex; align-items:center; justify-content:center; }
  .wrap { position:relative; transform-origin:center center; box-shadow:0 24px 72px rgba(0,0,0,.55); border-radius:10px; overflow:hidden; background:#fff; }
  .wrap iframe { display:block; border:0; width:100%; height:100%; background:#fff; }
  .cv-vp { position:absolute; inset:0; overflow:hidden; cursor:grab; background-image:radial-gradient(rgba(255,255,255,.08) 1px,transparent 1px); background-size:24px 24px; }
  .cv-vp.dragging { cursor:grabbing; }
  .cv-world { position:absolute; top:0; left:0; transform-origin:0 0; }
  .cv-note { position:absolute; font-size:56px; font-weight:700; color:rgba(255,255,255,.88); white-space:nowrap; pointer-events:none; }
  .cv-board { position:absolute; }
  .cv-head { position:absolute; top:-52px; left:0; right:0; display:flex; justify-content:space-between; font-size:30px; font-weight:600; color:#e5e7eb; cursor:pointer; }
  .cv-frame { border-radius:16px; overflow:hidden; box-shadow:0 24px 80px rgba(0,0,0,.5); outline:3px solid rgba(255,255,255,.12); background:#fff; position:relative; }
  .cv-mask { position:absolute; inset:0; z-index:2; cursor:pointer; }
  .cv-mask:hover { outline:8px solid rgba(59,130,246,.85); outline-offset:-8px; }
</style>
</head>
<body>
<div class="app">
  <aside class="sidebar">
    <div class="brand">
      <img src="/plugins/brand-theme/src/client/assets/mark-96.png" alt="">
      <div><h1>匠心管理端设计样张</h1><div class="sub">design/admin-console · 独立预览台</div></div>
    </div>
    <div class="tabs">
      <button id="t-single" class="active">单页精看</button>
      <button id="t-canvas">10页全链路画布</button>
    </div>
    <nav class="nav" id="nav"></nav>
  </aside>
  <section class="main">
    <header class="toolbar">
      <span class="title" id="tb-title"></span>
      <span class="file" id="tb-file"></span>
      <div class="spacer"></div>
      <button class="btn" id="btn-theme">当前：浅色</button>
      <button class="btn" id="btn-fit">自适应缩放</button>
      <a class="btn" id="btn-open" target="_blank" rel="noopener">新标签打开 ↗</a>
    </header>
    <div class="stage" id="stage"></div>
  </section>
</div>
<script>
const initialBoard = new URLSearchParams(location.search).get('board');
let canvasData = null, mode = 'single', activeId = initialBoard || '01-FirstRun.html', fitMode = true, theme = 'light', cv = { x:48, y:84, s:0.17 };

function groupBoards(d) {
  const notes = Object.values(d.notes || {}).sort((a,b) => a.y - b.y);
  const groups = notes.map((n) => ({ title:n.text, y:n.y, items:[] }));
  for (const k of (d.order || Object.keys(d.boards || {}))) {
    const b = d.boards[k]; if (!b) continue;
    let t = groups[0]; for (const g of groups) { if (b.y >= g.y) t = g; }
    t.items.push({ id:k, title:b.title || k, w:b.w, h:b.h });
  }
  return groups;
}

function renderNav() {
  const nav = document.getElementById('nav'); nav.textContent = '';
  for (const g of groupBoards(canvasData)) {
    const h = document.createElement('div'); h.className = 'gtitle'; h.textContent = g.title; nav.appendChild(h);
    for (const it of g.items) {
      const b = document.createElement('button');
      b.className = 'item' + (mode === 'single' && activeId === it.id ? ' active' : '');
      b.innerHTML = '<span></span><span class="dim"></span>';
      b.firstChild.textContent = it.title; b.lastChild.textContent = it.w + '×' + it.h;
      b.onclick = () => { mode = 'single'; activeId = it.id; update(); };
      nav.appendChild(b);
    }
  }
}

function renderSingle() {
  const stage = document.getElementById('stage'); stage.textContent = '';
  const b = canvasData.boards[activeId] || canvasData.boards['01-FirstRun.html'];
  const url = '/boards/' + encodeURIComponent(activeId) + (theme === 'dark' ? '?theme=dark' : '');
  document.getElementById('tb-title').textContent = b.title || activeId;
  document.getElementById('tb-file').textContent = 'design/admin-console/boards/' + activeId + ' (' + b.w + '×' + b.h + ')';
  const btnFit = document.getElementById('btn-fit'), btnTheme = document.getElementById('btn-theme'), btnOpen = document.getElementById('btn-open');
  btnFit.style.display = ''; btnFit.textContent = fitMode ? '自适应缩放' : '100% 原尺寸';
  btnTheme.style.display = ''; btnTheme.textContent = theme === 'dark' ? '当前：深色' : '当前：浅色';
  btnOpen.href = url;
  const w = document.createElement('div'); w.className = 'wrap'; w.style.width = b.w + 'px'; w.style.height = b.h + 'px';
  const f = document.createElement('iframe'); f.src = url; w.appendChild(f); stage.appendChild(w);
  if (fitMode) {
    const s = Math.min(1, (stage.clientWidth - 36) / b.w, (stage.clientHeight - 36) / b.h);
    w.style.transform = 'scale(' + s.toFixed(4) + ')';
  }
}

function renderCanvas() {
  const stage = document.getElementById('stage'); stage.textContent = '';
  document.getElementById('tb-title').textContent = '管理端全链路设计（10 张画板，从初始化与登录开始）';
  document.getElementById('tb-file').textContent = 'design/admin-console/canvas.json';
  document.getElementById('btn-theme').style.display = '';
  document.getElementById('btn-theme').textContent = theme === 'dark' ? '当前：深色' : '当前：浅色';
  document.getElementById('btn-fit').style.display = ''; document.getElementById('btn-fit').textContent = '重置视角';
  document.getElementById('btn-open').href = '/index.html';
  const vp = document.createElement('div'); vp.className = 'cv-vp';
  const world = document.createElement('div'); world.className = 'cv-world';
  const sync = () => { world.style.transform = 'translate(' + cv.x + 'px,' + cv.y + 'px) scale(' + cv.s + ')'; };
  for (const n of Object.values(canvasData.notes || {})) {
    const el = document.createElement('div'); el.className = 'cv-note'; el.style.left = n.x + 'px'; el.style.top = (n.y + 80) + 'px'; el.textContent = n.text; world.appendChild(el);
  }
  for (const k of (canvasData.order || Object.keys(canvasData.boards))) {
    const b = canvasData.boards[k]; if (!b) continue;
    const box = document.createElement('div'); box.className = 'cv-board'; box.style.cssText = 'left:'+b.x+'px;top:'+b.y+'px;width:'+b.w+'px;height:'+b.h+'px';
    const head = document.createElement('div'); head.className = 'cv-head'; head.innerHTML = '<span></span><span style="font-size:22px;color:#9ca3af"></span>';
    head.firstChild.textContent = b.title || k; head.lastChild.textContent = b.w + '×' + b.h;
    head.onclick = () => { mode = 'single'; activeId = k; update(); };
    const fr = document.createElement('div'); fr.className = 'cv-frame'; fr.style.width = b.w + 'px'; fr.style.height = b.h + 'px';
    const f = document.createElement('iframe'); f.loading = 'lazy'; f.src = '/boards/' + encodeURIComponent(k) + (theme === 'dark' ? '?theme=dark' : '');
    f.style.cssText = 'border:0;width:100%;height:100%;pointer-events:none;display:block;background:#fff';
    const m = document.createElement('div'); m.className = 'cv-mask'; m.onclick = () => { mode = 'single'; activeId = k; update(); };
    fr.append(f, m); box.append(head, fr); world.appendChild(box);
  }
  sync(); vp.appendChild(world); stage.appendChild(vp);
  let drag = false, sx = 0, sy = 0, ox = 0, oy = 0;
  vp.onmousedown = (e) => { if (e.button !== 0) return; drag = true; sx = e.clientX; sy = e.clientY; ox = cv.x; oy = cv.y; vp.classList.add('dragging'); };
  window.onmousemove = (e) => { if (!drag) return; cv.x = ox + e.clientX - sx; cv.y = oy + e.clientY - sy; sync(); };
  window.onmouseup = () => { drag = false; vp.classList.remove('dragging'); };
  vp.addEventListener('wheel', (e) => {
    e.preventDefault(); const r = vp.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    const ns = Math.min(1.2, Math.max(0.05, cv.s * Math.exp(-e.deltaY * 0.0015)));
    cv.x = mx - (mx - cv.x) * (ns / cv.s); cv.y = my - (my - cv.y) * (ns / cv.s); cv.s = ns; sync();
  }, { passive:false });
}

function update() {
  document.getElementById('t-single').classList.toggle('active', mode === 'single');
  document.getElementById('t-canvas').classList.toggle('active', mode === 'canvas');
  renderNav();
  if (mode === 'single') renderSingle(); else renderCanvas();
}

document.getElementById('t-single').onclick = () => { mode = 'single'; update(); };
document.getElementById('t-canvas').onclick = () => { mode = 'canvas'; update(); };
document.getElementById('btn-fit').onclick = () => { if (mode === 'canvas') { cv = { x:48, y:84, s:0.17 }; renderCanvas(); } else { fitMode = !fitMode; renderSingle(); } };
document.getElementById('btn-theme').onclick = () => { theme = theme === 'light' ? 'dark' : 'light'; update(); };
window.onresize = () => { if (mode === 'single' && fitMode) renderSingle(); };
fetch('/canvas.json').then((r) => r.json()).then((d) => { canvasData = d; update(); });
</script>
</body>
</html>`;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  const pathname = decodeURIComponent(url.pathname);
  if (pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(workbenchHtml());
    return;
  }

  let target = path.resolve(SUITE_DIR, pathname.replace(/^\/+/, ''));
  let allowed = target.startsWith(SUITE_DIR + path.sep) && fs.existsSync(target);
  if (!allowed) {
    const repoCand = path.resolve(REPO_ROOT, pathname.replace(/^\/+/, ''));
    if (ALLOWED_REPO_DIRS.some((dir) => repoCand.startsWith(dir + path.sep)) && fs.existsSync(repoCand)) {
      target = repoCand;
      allowed = true;
    } else if (target.startsWith(SUITE_DIR + path.sep)) {
      allowed = true;
    }
  }
  if (!allowed) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
    target = path.join(target, 'index.html');
  }
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  const ext = path.extname(target).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(target).pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`匠心管理端独立设计预览台已启动：http://${HOST}:${PORT}/`);
});
