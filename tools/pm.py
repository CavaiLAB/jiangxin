#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# 匠心任务看板的命令。移植自 Kun 仓库的 scripts/pm.py：
#   https://github.com/CavaiLAB/kun/blob/0daaf60984433572313c9da7e024613255eb71fa/scripts/pm.py
# 命令、头部字段、状态取值与进度日志的写法照旧；编号、里程碑、工作线、领域和看板上的链接
# 换成匠心的，去掉了只对 Kun 成立的部分。和 Kun 的差别见 pm/README.md 的「和 Kun 的看板」。
#
# 原作的版权与许可声明照录如下：
#
# Copyright (c) 2026 Kun Framework Contributors
#
# Permission is hereby granted, free of charge, to any person obtaining a copy
# of this software and associated documentation files (the "Software"), to deal
# in the Software without restriction, including without limitation the rights
# to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
# copies of the Software, and to permit persons to whom the Software is
# furnished to do so, subject to the following conditions:
#
# The above copyright notice and this permission notice shall be included in all
# copies or substantial portions of the Software.
#
# THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
# IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
# FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
# AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
# LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
# OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
# SOFTWARE.
"""匠心任务看板工具：校验 pm/tasks/*.md、生成看板，并维护任务状态。

用法（在仓库根目录运行）：
  python3 tools/pm.py validate                 # 校验全部任务文件
  python3 tools/pm.py build [--out 目录]       # 生成 pm/index.html、pm/tasks.json、pm/STATUS.md（或写到指定目录）；生成物不进 git
  python3 tools/pm.py list [--status s] [--area a] [--owner o] [--stage M2] [--wave 8]
  python3 tools/pm.py stats
  python3 tools/pm.py add --by <署名> --stage MX --area ADM --wave 6 --title "..." [--priority P1 --type feature
                          --estimate 1d --depends ID,ID --ref 路径#节 --ref ...]
  python3 tools/pm.py set <id> --by <署名> [--status doing] [--owner 名字] [--note "一句话进展"]
  （--by 缺省时取环境变量 PM_ACTOR，两者都没有则报错）

只依赖 Python 3 标准库；装有 PyYAML 时用它解析头部，否则用内置的简易解析器。
"""
from __future__ import annotations

import argparse
import datetime as dt
import html
import json
import os
import posixpath
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TASKS_DIR = ROOT / "pm" / "tasks"
PM_DIR = ROOT / "pm"
TEMPLATE = PM_DIR / "_template.html"
# 看板上任务文件与 refs 的链接指向本仓库 main 上的文件；ROOT 在仓库里的前缀由 repo_prefix() 算出
REPO_BLOB = "https://github.com/CavaiLAB/jiangxin/blob/main/"
# refs 也可以写本仓库某个提交上的文件地址（40 位提交号），用于已从主干删除的文件：校验不查存在，看板照这个地址链过去
PINNED_REF = re.compile(r"^https://github\.com/CavaiLAB/jiangxin/blob/[0-9a-f]{40}/[^\s#]+(?:#\S*)?$")

# 编号写成 JX-<领域>-<三位序号>，和 Kun 的 S<阶段>-<领域>-<三位序号> 分得开
ID_PREFIX = "JX"
ID_PATTERN = re.compile(r"JX-([A-Z]+)-(\d{3})")
STATUSES = ["todo", "doing", "review", "done", "blocked"]
# stage 记路线（docs/13-roadmap.md）第 2.1 节的里程碑；文档没有写明对到哪个里程碑的任务记 MX
STAGES = {
    "M0": "迁移收口", "M1": "能问能查", "M2": "能办事", "M3": "一句话做应用", "M4": "给 Agent 加组件",
    "M5": "应用互通与市场", "M6": "历史系统", "M7": "协同与人审", "M8": "端与三级", "MX": "不挂里程碑",
}
# wave 记路线第 2.2 节的工作线编号
WAVES = {
    0: "收拢", 1: "四件要写清楚的事", 2: "Kun 的网站", 3: "模型服务的标准接口", 4: "权限统一",
    5: "两种形态、两个版本", 6: "管理端", 7: "DSH 对接与升级", 8: "既有的三条线", 9: "界面包",
    10: "标准", 11: "工业",
}
PRIORITIES = ["P0", "P1", "P2"]
# 本仓库不放决策记录，所以没有 decision 这一类：要人拍板的事写进对应文档的「待定」，见 pm/README.md
TYPES = ["feature", "fix", "doc", "infra", "test"]
AREAS = {
    "DSK": "桌面端", "WEB": "Web 端与工作区服务", "ADM": "管理端与认证页", "PKG": "插件与共享库",
    "DIST": "发行目录与 DSH 升级", "SBX": "沙箱", "DEP": "部署清单与两套装配",
    "BIZ": "业务组件与工业场景", "DOCS": "文档、文档站与开发者入口", "QA": "CI、门禁与工程检查",
    "PM": "任务看板与协作",
}
REQUIRED = ["id", "title", "status", "stage", "area", "wave", "priority", "type", "owner",
            "estimate", "depends", "refs", "updated"]
# 公开仓库里不留的两样（见 AGENTS.md「规则」）：本机路径与用户名，裁定的编号。私有产品的名字不能列在这里，靠评审把关
LOCAL_PATH = re.compile(r"/Users/[^/\s]+/|\b[A-Za-z]:\\Users\\")
RULING_NO = re.compile(r"(?<![A-Za-z0-9])P[1-9]\d{1,2}(?![A-Za-z0-9])")


# ---------------------------------------------------------------- front matter
def _mini_yaml(text: str) -> dict:
    """足够解析本项目 front matter 的简易 YAML：标量、行内列表、块列表、# 注释。"""
    data: dict = {}
    key = None
    for raw in text.splitlines():
        line = raw.split(" #")[0].rstrip() if not raw.strip().startswith("#") else ""
        if not line.strip():
            continue
        m = re.match(r"^(\w[\w-]*):\s*(.*)$", line)
        if m:
            key, val = m.group(1), m.group(2).strip()
            if val == "":
                data[key] = []  # 块列表或空
            elif val.startswith("[") and val.endswith("]"):
                inner = val[1:-1].strip()
                data[key] = [_scalar(v) for v in re.split(r",\s*", inner)] if inner else []
            else:
                data[key] = _scalar(val)
        elif re.match(r"^\s+-\s+", line) and key is not None:
            if not isinstance(data.get(key), list):
                data[key] = []
            data[key].append(_scalar(re.sub(r"^\s+-\s+", "", line)))
    return data


def _scalar(v: str):
    v = v.strip()
    if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
        return v[1:-1]
    if re.fullmatch(r"-?\d+", v):
        return int(v)
    return v


def parse_task(path: Path) -> tuple[dict, str]:
    text = path.read_text(encoding="utf-8")
    m = re.match(r"^---\n(.*?)\n---\n?(.*)$", text, re.S)
    if not m:
        raise ValueError(f"{path.name}: 缺少 front matter")
    fm_text, body = m.group(1), m.group(2)
    try:
        import yaml  # type: ignore

        fm = yaml.safe_load(fm_text) or {}
    except ImportError:
        fm = _mini_yaml(fm_text)
    for k in ("depends", "refs"):
        if k in fm and fm[k] is None:
            fm[k] = []
    if "owner" in fm and fm["owner"] is None:
        fm["owner"] = ""
    if isinstance(fm.get("updated"), (dt.date, dt.datetime)):
        fm["updated"] = fm["updated"].isoformat()[:10]
    return fm, body


def load_tasks() -> list[dict]:
    tasks = []
    for p in sorted(TASKS_DIR.glob("*.md")):
        fm, body = parse_task(p)
        fm["_file"] = p.name
        fm["_body"] = body
        tasks.append(fm)
    return tasks


# ---------------------------------------------------------------- validate
def _as_list(value) -> list:
    return value if isinstance(value, list) else []


def validate(tasks: list[dict]) -> list[str]:
    errors: list[str] = []
    ids: dict[str, str] = {}
    for t in tasks:
        f = t["_file"]
        for k in REQUIRED:
            if k not in t:
                errors.append(f"{f}: 缺字段 {k}")
        tid = str(t.get("id", ""))
        if f != f"{tid}.md":
            errors.append(f"{f}: 文件名应为 {tid}.md")
        if tid in ids:
            errors.append(f"{f}: id 重复（{ids[tid]}）")
        ids.setdefault(tid, f)
        m = ID_PATTERN.fullmatch(tid)
        if not m:
            errors.append(f"{f}: id 格式应为 {ID_PREFIX}-<AREA>-<三位序号>")
        elif m.group(1) != t.get("area"):
            errors.append(f"{f}: id 的 AREA 与 area 不一致")
        if t.get("status") not in STATUSES:
            errors.append(f"{f}: status 非法 {t.get('status')}（可选 {' | '.join(STATUSES)}）")
        if t.get("stage") not in STAGES:
            errors.append(f"{f}: stage 非法 {t.get('stage')}（可选 M0–M8，不挂里程碑写 MX）")
        if t.get("area") not in AREAS:
            errors.append(f"{f}: area 非法 {t.get('area')}（可选 {' | '.join(AREAS)}）")
        if t.get("priority") not in PRIORITIES:
            errors.append(f"{f}: priority 非法 {t.get('priority')}")
        if t.get("type") not in TYPES:
            errors.append(f"{f}: type 非法 {t.get('type')}（可选 {' | '.join(TYPES)}）")
        if type(t.get("wave")) is not int or t["wave"] not in WAVES:
            errors.append(f"{f}: wave 应为 0–11 的整数，记路线第 2.2 节的工作线")
        if not re.fullmatch(r"\d+(\.\d+)?d", str(t.get("estimate", ""))):
            errors.append(f"{f}: estimate 应形如 3d / 0.5d")
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(t.get("updated", ""))):
            errors.append(f"{f}: updated 应为 YYYY-MM-DD")
        if not isinstance(t.get("owner", ""), str):
            errors.append(f"{f}: owner 应为字符串，没有认领写 \"\"")
        if not isinstance(t.get("depends"), list) or not isinstance(t.get("refs"), list):
            errors.append(f"{f}: depends / refs 应为列表")
        for r in _as_list(t.get("refs")):
            if PINNED_REF.match(str(r)):
                continue
            rel = str(r).split("#")[0]
            if rel and not (ROOT / rel).exists():
                errors.append(f"{f}: refs 指向不存在的文件 {rel}")
        text = str(t.get("title", "")) + "\n" + t["_body"]
        if LOCAL_PATH.search(text):
            errors.append(f"{f}: 含本机路径，公开仓库里不写本机路径和用户名")
        hit = RULING_NO.search(text)
        if hit:
            errors.append(f"{f}: 含像裁定编号的「{hit.group(0)}」，本仓库不写裁定的编号")
        for sec in ("## 背景", "## 验收", "## 进度日志"):
            if sec not in t["_body"]:
                errors.append(f"{f}: 正文缺少「{sec}」")
        if "someone" in re.findall(r"^- \d{4}-\d{2}-\d{2} ([^：\s]+)：", t["_body"], flags=re.M):
            errors.append(f"{f}: 进度日志署名不能是 someone，写实际的名字（pm.py 用 --by 或 PM_ACTOR）")
    # depends 存在性与环
    for t in tasks:
        for d in _as_list(t.get("depends")):
            if d not in ids:
                errors.append(f"{t['_file']}: depends 指向不存在的任务 {d}")
    graph = {str(t["id"]): [d for d in _as_list(t.get("depends")) if d in ids] for t in tasks if "id" in t}
    state: dict[str, int] = {}

    def dfs(n: str, stack: list[str]):
        state[n] = 1
        for nxt in graph.get(n, []):
            if state.get(nxt) == 1:
                errors.append(f"依赖环：{' -> '.join(stack + [n, nxt])}")
            elif state.get(nxt) is None:
                dfs(nxt, stack + [n])
        state[n] = 2

    for n in graph:
        if state.get(n) is None:
            dfs(n, [])
    return errors


# ---------------------------------------------------------------- build
def _md_to_html(md: str) -> str:
    out: list[str] = []
    in_list = False
    for line in md.splitlines():
        s = line.rstrip()
        if not s:
            if in_list:
                out.append("</ul>")
                in_list = False
            continue
        if s.startswith("## "):
            if in_list:
                out.append("</ul>")
                in_list = False
            out.append(f"<h4>{_inline(s[3:])}</h4>")
            continue
        m = re.match(r"^\s*-\s+(\[( |x|X)\]\s+)?(.*)$", s)
        if m:
            if not in_list:
                out.append("<ul>")
                in_list = True
            if m.group(1):
                checked = m.group(2).lower() == "x"
                out.append(
                    f"<li class='chk{' done' if checked else ''}'><span class='box'>{'✓' if checked else ''}</span>{_inline(m.group(3))}</li>")
            else:
                out.append(f"<li>{_inline(m.group(3))}</li>")
            continue
        if in_list:
            out.append("</ul>")
            in_list = False
        out.append(f"<p>{_inline(s)}</p>")
    if in_list:
        out.append("</ul>")
    return "\n".join(out)


def _inline(s: str) -> str:
    s = html.escape(s)
    s = re.sub(r"`([^`]+)`", r"<code>\1</code>", s)
    s = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", s)
    return s


def _est_days(e: str) -> float:
    m = re.fullmatch(r"(\d+(?:\.\d+)?)d", str(e))
    return float(m.group(1)) if m else 0.0


def _order_ranks(tasks: list[dict]) -> dict[str, int]:
    """可做顺序：0 = 没有未完成前置（现在就能开始）；n = 等它的未完成前置里最深的一层 + 1。done 任务为 -1。"""
    by = {t["id"]: t for t in tasks}
    memo: dict[str, int] = {}

    def rank(tid: str, stack: tuple = ()) -> int:
        if tid in memo:
            return memo[tid]
        t = by.get(tid)
        if t is None or t["status"] == "done":
            memo[tid] = -1
            return -1
        if tid in stack:  # 环由 validate 报错，这里只防死循环
            return 0
        unmet = [d for d in _as_list(t.get("depends")) if d in by and by[d]["status"] != "done"]
        memo[tid] = 0 if not unmet else 1 + max(rank(d, stack + (tid,)) for d in unmet)
        return memo[tid]

    return {t["id"]: rank(t["id"]) for t in tasks}


def repo_prefix(root: Path) -> str:
    """root（pm.py 的上一级，任务文件与 refs 都相对它写）在仓库里的目录，POSIX 写法；root 就是仓库根时为空串。

    仓库根取 root 往上第一个有 .git 的目录：普通克隆里 .git 是目录，git worktree 里是文件。只看文件系统，不调 git。
    找不到 .git 时把 root 当作仓库根。
    """
    for directory in (root, *root.parents):
        if (directory / ".git").exists():
            return "" if directory == root else root.relative_to(directory).as_posix()
    return ""


def blob_url(prefix: str, rel: str) -> str:
    """相对 ROOT 的路径在本仓库 main 上的 GitHub 地址；refs 里 # 之后的小节号照旧去掉。"""
    path = posixpath.normpath(posixpath.join(prefix, rel.split("#")[0]))
    return REPO_BLOB + ("" if path == "." else path)


def ref_url(prefix: str, ref: str) -> str:
    """refs 一项的看板地址：本仓库某个提交上的文件地址照原样（去掉 # 之后的小节），其余按 blob_url 指向 main。"""
    return ref.split("#")[0] if PINNED_REF.match(ref) else blob_url(prefix, ref)


def export(tasks: list[dict]) -> list[dict]:
    done_ids = {t["id"] for t in tasks if t["status"] == "done"}
    ranks = _order_ranks(tasks)
    prefix = repo_prefix(ROOT)
    rows = []
    for t in tasks:
        acc_total = len(re.findall(r"^\s*-\s+\[( |x|X)\]", t["_body"], re.M))
        acc_done = len(re.findall(r"^\s*-\s+\[(x|X)\]", t["_body"], re.M))
        task_file = f"pm/tasks/{t['_file']}"
        depends = _as_list(t.get("depends"))
        rows.append({
            "id": t["id"], "title": t["title"], "status": t["status"],
            "stage": t["stage"], "stageName": STAGES.get(t["stage"], t["stage"]),
            "area": t["area"], "areaName": AREAS.get(t["area"], t["area"]),
            "wave": t["wave"], "waveName": WAVES.get(t["wave"], str(t["wave"])),
            "priority": t["priority"], "type": t["type"], "owner": t.get("owner") or "",
            "estimate": t["estimate"], "days": _est_days(t["estimate"]), "depends": depends,
            "blockedBy": [d for d in depends if d not in done_ids],
            "order": ranks[t["id"]],
            "readyNow": t["status"] == "todo" and not [d for d in depends if d not in done_ids],
            "refs": [{"path": str(r), "url": ref_url(prefix, str(r))} for r in _as_list(t.get("refs"))],
            "updated": str(t["updated"]), "acceptance": {"done": acc_done, "total": acc_total},
            "bodyHtml": _md_to_html(t["_body"]), "file": task_file, "fileUrl": blob_url(prefix, task_file),
        })
    return rows


def _group_key(x):
    """分组排序：工作线按数字排，其余按字符串排（里程碑 M0–M8 在前，MX 在后）。"""
    return (0, x, "") if isinstance(x, int) else (1, 0, str(x))


def status_md(rows: list[dict]) -> str:
    def bar(done: int, total: int) -> str:
        pct = 0 if total == 0 else round(done * 100 / total)
        filled = pct // 10
        return f"`{'█' * filled}{'░' * (10 - filled)}` {pct}%（{done}/{total}）"

    def label(key: str, k) -> str:
        if key == "area":
            return f"{k} {AREAS.get(k, '')}".strip()
        if key == "stage":
            return f"{k} {STAGES.get(k, '')}".strip()
        if key == "wave":
            return f"线 {k} {WAVES.get(k, '')}".strip()
        return str(k)

    lines = ["# 进度概览（由 `python3 tools/pm.py build` 生成，勿手改）", ""]
    total = len(rows)
    done = sum(r["status"] == "done" for r in rows)
    lines.append(f"- 总体：{bar(done, total)}")
    by_status = {s: sum(r['status'] == s for r in rows) for s in STATUSES}
    lines.append("- 状态：" + " · ".join(f"{s} {n}" for s, n in by_status.items()))
    lines.append(f"- 最近更新：{max((r['updated'] for r in rows), default='—')}")
    lines.append("")
    for title, key in (("按里程碑", "stage"), ("按工作线", "wave"), ("按领域", "area"), ("按负责人", "owner")):
        lines.append(f"## {title}")
        lines.append("")
        lines.append("| 分组 | 进度 | 进行中 | 阻塞 |")
        lines.append("|---|---|---|---|")
        groups: dict = {}
        for r in rows:
            k = r[key] if r[key] != "" else "（未认领）"
            groups.setdefault(k, []).append(r)
        for k in sorted(groups, key=_group_key):
            g = groups[k]
            lines.append(
                f"| {label(key, k)} | {bar(sum(r['status'] == 'done' for r in g), len(g))} | {sum(r['status'] == 'doing' for r in g)} | {sum(1 for r in g if r['status'] == 'blocked' or (r['blockedBy'] and r['status'] != 'done'))} |")
        lines.append("")
    lines.append("## 接下来可做（无未完成前置的待办，按优先级 / 里程碑 / 工作线）")
    lines.append("")
    ready = sorted([r for r in rows if r["readyNow"]], key=lambda r: (r["priority"], r["stage"], r["wave"], r["id"]))
    if ready:
        lines.append("| # | 任务 | 优先级 | 里程碑 | 工作线 | 估算 | 领域 |")
        lines.append("|---|---|---|---|---|---|---|")
        for i, r in enumerate(ready, 1):
            lines.append(f"| {i} | [{r['id']}]({r['file'].replace('pm/', '')}) {r['title']} | {r['priority']} | {r['stage']} | 线 {r['wave']} | {r['estimate']} | {r['area']} |")
    else:
        lines.append("（无）")
    lines.append("")
    lines.append("## 待办的可做层级（第 1 层 = 现在可做，第 n 层 = 等前面 n-1 层完成）")
    lines.append("")
    levels: dict = {}
    for r in rows:
        if r["status"] in ("todo", "blocked"):
            levels.setdefault(r["order"], []).append(r)
    lines.append("| 层级 | 任务数 | 合计估算 |")
    lines.append("|---|---|---|")
    for k in sorted(levels):
        g = levels[k]
        lines.append(f"| 第 {k + 1} 层 | {len(g)} | {sum(r['days'] for r in g):g}d |")
    lines.append("")
    lines.append("## 进行中")
    lines.append("")
    doing = [r for r in rows if r["status"] in ("doing", "review")]
    if doing:
        lines.append("| 任务 | 状态 | 负责人 | 更新 |")
        lines.append("|---|---|---|---|")
        for r in doing:
            lines.append(f"| [{r['id']}]({r['file'].replace('pm/', '')}) {r['title']} | {r['status']} | {r['owner'] or '—'} | {r['updated']} |")
    else:
        lines.append("（无）")
    lines.append("")
    return "\n".join(lines)


def render(rows: list[dict]) -> str:
    tpl = TEMPLATE.read_text(encoding="utf-8")
    payload = json.dumps(rows, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    return tpl.replace("/*__TASKS_JSON__*/[]", payload)


def build(out: Path | None = None) -> dict[str, str]:
    """生成三个看板文件；给了 out 时写到该目录（文件名不带 pm/ 前缀），否则写回仓库的 pm/（已被 .gitignore 忽略，不进 git）。"""
    tasks = load_tasks()
    errs = validate(tasks)
    if errs:
        print("\n".join(errs))
        sys.exit(1)
    rows = export(tasks)
    outputs = {
        "pm/tasks.json": json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
        "pm/index.html": render(rows),
        "pm/STATUS.md": status_md(rows),
    }
    if out is not None:
        out.mkdir(parents=True, exist_ok=True)
    targets = [(out / Path(rel).name) if out is not None else ROOT / rel for rel in outputs]
    for target, content in zip(targets, outputs.values()):
        target.write_text(content, encoding="utf-8")
    if out is not None:
        print(f"已生成 {', '.join(t.name for t in targets)} 到 {out}（{len(rows)} 个任务）")
    else:
        print(f"已生成 {', '.join(outputs)}（{len(rows)} 个任务）")
    return outputs


# ---------------------------------------------------------------- mutate
def next_id(area: str, tasks: list[dict]) -> str:
    nums = []
    for t in tasks:
        m = ID_PATTERN.fullmatch(str(t.get("id", "")))
        if m and m.group(1) == area:
            nums.append(int(m.group(2)))
    return f"{ID_PREFIX}-{area}-{(max(nums) + 1 if nums else 1):03d}"


def require_actor(a: argparse.Namespace) -> str:
    """进度日志必须署实际的名字，不能缺省，也不能写 someone。"""
    actor = (a.by or "").strip()
    if not actor or actor == "someone" or "：" in actor or any(ch.isspace() for ch in actor):
        sys.exit("请用 --by <署名> 或环境变量 PM_ACTOR 指明日志署名（人名或代理名，如 claude、codex），不能缺省或写 someone。")
    return actor


def cmd_add(a: argparse.Namespace) -> None:
    a.by = require_actor(a)
    tasks = load_tasks()
    tid = next_id(a.area, tasks)
    today = dt.date.today().isoformat()
    deps = [d.strip() for d in (a.depends or "").split(",") if d.strip()]
    refs = a.ref or []
    fm = [
        "---", f"id: {tid}", f"title: {a.title}", "status: todo", f"stage: {a.stage}", f"area: {a.area}",
        f"wave: {a.wave}", f"priority: {a.priority}", f"type: {a.type}", 'owner: ""', f"estimate: {a.estimate}",
        "depends: [" + ", ".join(deps) + "]",
    ]
    fm.append("refs:" if refs else "refs: []")
    fm += [f"  - {r}" for r in refs]
    fm += [f"updated: {today}", "---", "", "## 背景", "", a.background or "（待补充）", "", "## 验收", "",
           "- [ ] （待补充）", "", "## 进度日志", "", f"- {today} {a.by}：创建任务", ""]
    path = TASKS_DIR / f"{tid}.md"
    path.write_text("\n".join(fm), encoding="utf-8")
    print(f"已创建 {path.relative_to(ROOT)}")


def cmd_set(a: argparse.Namespace) -> None:
    a.by = require_actor(a)
    path = TASKS_DIR / f"{a.id}.md"
    if not path.exists():
        sys.exit(f"任务不存在：{a.id}")
    text = path.read_text(encoding="utf-8")
    today = dt.date.today().isoformat()
    if a.status:
        if a.status not in STATUSES:
            sys.exit(f"status 非法：{a.status}")
        text = re.sub(r"^status: .*$", f"status: {a.status}", text, count=1, flags=re.M)
    if a.owner is not None:
        text = re.sub(r"^owner: .*$", f'owner: "{a.owner}"', text, count=1, flags=re.M)
    text = re.sub(r"^updated: .*$", f"updated: {today}", text, count=1, flags=re.M)
    note = a.note or (f"状态 → {a.status}" if a.status else "更新")
    text = text.rstrip("\n") + f"\n- {today} {a.by}：{note}\n"
    path.write_text(text, encoding="utf-8")
    print(f"已更新 {a.id}")


def cmd_list(a: argparse.Namespace) -> None:
    rows = export(load_tasks())
    for r in rows:
        if a.status and r["status"] != a.status:
            continue
        if a.area and r["area"] != a.area:
            continue
        if a.owner is not None and r["owner"] != a.owner:
            continue
        if a.stage and r["stage"] != a.stage:
            continue
        if a.wave is not None and r["wave"] != a.wave:
            continue
        flag = " ⛔" if r["blockedBy"] and r["status"] not in ("done",) else ""
        print(f"{r['id']:<12} {r['status']:<8} {r['priority']} {r['stage']} L{r['wave']:<2} {r['owner'] or '-':<8} {r['title']}{flag}")


def cmd_stats(_: argparse.Namespace) -> None:
    print(status_md(export(load_tasks())))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("validate")
    p = sub.add_parser("build")
    p.add_argument("--out", type=Path, help="写到该目录（文件名不带 pm/ 前缀），缺省写回仓库的 pm/")
    sub.add_parser("stats")
    p = sub.add_parser("list")
    p.add_argument("--status"); p.add_argument("--area"); p.add_argument("--owner"); p.add_argument("--stage")
    p.add_argument("--wave", type=int)
    p = sub.add_parser("add")
    p.add_argument("--stage", required=True, choices=list(STAGES)); p.add_argument("--area", required=True, choices=sorted(AREAS))
    p.add_argument("--wave", required=True, type=int, choices=sorted(WAVES), help="路线第 2.2 节的工作线编号")
    p.add_argument("--title", required=True); p.add_argument("--priority", default="P1", choices=PRIORITIES)
    p.add_argument("--type", default="feature", choices=TYPES)
    p.add_argument("--estimate", default="1d"); p.add_argument("--depends"); p.add_argument("--ref", action="append")
    p.add_argument("--background"); p.add_argument("--by", default=os.environ.get("PM_ACTOR"))
    p = sub.add_parser("set")
    p.add_argument("id"); p.add_argument("--status", choices=STATUSES); p.add_argument("--owner"); p.add_argument("--note")
    p.add_argument("--by", default=os.environ.get("PM_ACTOR"))
    a = ap.parse_args()
    TASKS_DIR.mkdir(parents=True, exist_ok=True)
    if a.cmd == "validate":
        errs = validate(load_tasks())
        if errs:
            print("\n".join(errs)); sys.exit(1)
        print(f"校验通过（{len(list(TASKS_DIR.glob('*.md')))} 个任务）")
    elif a.cmd == "build":
        build(out=a.out)
    elif a.cmd == "stats":
        cmd_stats(a)
    elif a.cmd == "list":
        cmd_list(a)
    elif a.cmd == "add":
        cmd_add(a)
    elif a.cmd == "set":
        cmd_set(a)


if __name__ == "__main__":
    main()
