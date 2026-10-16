#!/usr/bin/env python3
"""之了课堂飞书知识库两级清单生成与写入（对齐高顿做法）。

高顿做法：
- 课程容器节点 = 课程清单页：元数据块 + 课程概览（核心数据）+ 章节导航表 + 备考建议
- 章节点 = 章清单页：元数据头 + 本章概述 + 知识点列表（序号|知识点|核心内容）

数据来源：本地 知识详解/{NN-科目}/{章}/{篇}.md 的 frontmatter
（title / description=考点摘要 / teachers / exam_season / sources）。

写入：docs +update overwrite（仅覆盖已有节点内容，绝不创建/删除节点）。
done 断点：<map 同目录>/listing_done/<目标>.done；--force 重写。

用法:
  python3 code/scripts/zlketang/gen_wiki_listings.py \
    --course-dir "data/之了课堂/CPA/审计（张恒超）" \
    --knowledge-dir "data/之了课堂/CPA/审计（张恒超）/知识详解" \
    --map "data/_workspace/zlketang-wiki/audit/logs/wiki_node_map.tsv"
  --dry-run 只打印生成的清单到 <map>/../listings/ 并退出
"""
import argparse
import json
import os
import random
import re
import subprocess
import sys
import time
from pathlib import Path

import chapter_naming

REPO = Path(__file__).resolve().parents[3]

PROXY_ERR_MARKERS = ("invalid_response", "parse temporary token", "ext err")
PROXY_RETRY_MAX = 1
NET_RETRY_MAX = 3
BACKOFF_BASE = [1.0, 2.0, 4.0, 8.0, 16.0]


def log(msg):
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


def _jitter(base):
    return base * (1.0 + random.uniform(-0.2, 0.2))


def _classify_error(raw):
    if any(m in raw for m in PROXY_ERR_MARKERS):
        return "proxy", None
    try:
        d = json.loads(raw)
    except Exception:  # noqa: BLE001
        return "network", None
    if isinstance(d, dict) and d.get("ok"):
        return "fatal", None
    err = d.get("error") if isinstance(d, dict) else None
    code = err.get("code") or err.get("status") if isinstance(err, dict) else None
    cnum = None
    if code is not None:
        try:
            cnum = int(code)
        except (TypeError, ValueError):
            cnum = None
    if cnum == 429 or '"code":429' in raw.replace(" ", ""):
        ra = None
        if isinstance(err, dict):
            ra = err.get("retry_after") or err.get("retryAfter") or err.get("Retry-After")
        if ra is None:
            m = re.search(r'"retry[-_ ]?after"\s*:\s*"?(\d+)', raw, re.I)
            if m:
                ra = m.group(1)
        try:
            return "http429", float(ra) if ra is not None else None
        except (TypeError, ValueError):
            return "http429", None
    return "fatal", None


def run_cli(args, input_text=None, timeout=90):
    """调 lark-cli；proxy 错误返回 None 标记换进程，其他错误返回原始文本。"""
    proxy_tried = 0
    net_tried = 0
    last = ""
    while True:
        try:
            proc = subprocess.run(args, input=input_text, capture_output=True, text=True,
                                  cwd=str(REPO), timeout=timeout)
        except subprocess.TimeoutExpired:
            proc = None
            last = "timeout"
        if proc is not None:
            last = proc.stdout + proc.stderr
        if '"ok":true' in last.replace(" ", "") or '"ok": true' in last:
            return last
        kind, ra = _classify_error(last)
        if kind == "proxy":
            if proxy_tried < PROXY_RETRY_MAX:
                proxy_tried += 1
                time.sleep(_jitter(2.0))
                continue
            return None
        if kind in ("http429", "network"):
            if net_tried >= NET_RETRY_MAX:
                return last
            net_tried += 1
            if kind == "http429" and ra:
                wait = float(ra)
            else:
                wait = _jitter(min(30.0, BACKOFF_BASE[min(net_tried - 1, len(BACKOFF_BASE) - 1)]))
            time.sleep(wait)
            continue
        return last


def parse_frontmatter(path):
    """解析篇 md 的 YAML frontmatter，返回 dict。"""
    text = Path(path).read_text(encoding="utf-8")
    if not text.startswith("---"):
        return {}
    lines = text.splitlines()
    fm = []
    for i in range(1, len(lines)):
        if lines[i].strip() == "---":
            break
        fm.append(lines[i])
    data = {}
    cur_key = None
    cur_list = []
    for ln in fm:
        m = re.match(r"^([A-Za-z_]+):\s*(.*)$", ln)
        if m:
            if cur_key is not None:
                if cur_key in ("tags", "sources", "teachers"):
                    data[cur_key] = cur_list
                elif cur_key in data:
                    pass
            cur_key = m.group(1)
            val = m.group(2).strip()
            if cur_key in ("tags", "sources", "teachers"):
                if re.match(r"^\[.*\]$", val):
                    cur_list = [x.strip().strip('"').strip("'") for x in val[1:-1].split(",") if x.strip()]
                else:
                    cur_list = [val.strip().strip('"').strip("'")]
                data[cur_key] = cur_list
            elif cur_key in ("title", "description", "chapter", "exam_season"):
                data[cur_key] = val.strip('"').strip("'")
        elif cur_key is not None and ln.strip().startswith("- "):
            item = ln.strip()[2:].strip()
            if cur_key in ("tags", "sources", "teachers"):
                cur_list.append(item)
    if cur_key is not None and cur_key in ("tags", "sources", "teachers"):
        data[cur_key] = cur_list
    return data


def extract_body_first_line(path):
    """正文第一段（# 标题后的第一行非空文本，多为 > 引用块）。"""
    text = Path(path).read_text(encoding="utf-8")
    for line in text.splitlines():
        s = line.strip()
        if s.startswith("> ") or (s and not s.startswith("#") and not s.startswith("---")):
            return s.lstrip("> ").strip()
    return ""


def summarize(desc, limit=110):
    """description 截断为清单摘要。"""
    desc = re.sub(r"\s+", " ", desc).strip()
    if len(desc) <= limit:
        return desc
    cut = desc[:limit]
    if "，" in cut:
        cut = cut.rsplit("，", 1)[0]
    return cut + "…"


def load_map(map_file):
    """title → (node_token, obj_token, parent)。"""
    m = {}
    if map_file and Path(map_file).exists():
        with open(map_file, encoding="utf-8") as f:
            for line in f:
                c = line.rstrip("\n").split("\t")
                if len(c) >= 3 and c[0]:
                    m[c[0]] = (c[1], c[2], c[3] if len(c) > 3 else "")
    return m


def resolve_obj(node_token):
    """章/容器节点 obj_token 可能为空，用 node-get 解析。失败返回 None。"""
    if not node_token:
        return None
    raw = run_cli(["lark-cli", "wiki", "+node-get", "--node-token", node_token,
                   "--as", "user", "--format", "json"])
    if raw is None or '"ok":true' not in raw.replace(" ", ""):
        return None
    try:
        d = json.loads(raw)["data"]
        if d.get("obj_token"):
            return d["obj_token"]
        return d.get("node", {}).get("obj_token")
    except Exception:  # noqa: BLE001
        return None


def gen_chapter_listing(chapter_name, chapter_dir, title2map):
    """生成章清单 md。chapter_dir 含若干篇 md。知识点名带 wiki 链接（链接到篇节点）。"""
    metas = []
    for md in sorted(Path(chapter_dir).glob("*.md")):
        if md.name == "README.md":
            continue
        fm = parse_frontmatter(md)
        desc = fm.get("description") or extract_body_first_line(md) or ""
        metas.append((md.stem, desc))
    if not metas:
        return None
    teachers = set()
    season = ""
    for md in Path(chapter_dir).glob("*.md"):
        fm = parse_frontmatter(md)
        for t in fm.get("teachers", []):
            teachers.add(t)
        if fm.get("exam_season"):
            season = fm["exam_season"]
    teacher_str = "、".join(sorted(teachers)) if teachers else "—"
    lines = [f"# {chapter_name}", ""]
    head = [f"> 覆盖知识点：{len(metas)} 篇"]
    if season:
        head.append(f"适用：{season} 考季")
    head.append(f"来源：{teacher_str} 主讲")
    head.append(f"更新：{time.strftime('%Y-%m-%d')}")
    lines.append(" · ".join(head))
    lines.append("")
    lines.append("## 本章概述")
    lines.append("")
    for i, (title, desc) in enumerate(metas, 1):
        tok = title2map.get(title, ("", "", ""))[0]
        cell = f"[{title}](https://my.feishu.cn/wiki/{tok})" if tok else title
        lines.append(f"{i}. **{cell}**：{summarize(desc, 90)}")
    lines.append("")
    lines.append("## 知识点列表")
    lines.append("")
    lines.append("| 序号 | 知识点 | 核心内容 |")
    lines.append("|-|-|-|")
    for i, (title, desc) in enumerate(metas, 1):
        core = summarize(desc, 130).replace("|", "／")
        tok = title2map.get(title, ("", "", ""))[0]
        cell = f"[{title}](https://my.feishu.cn/wiki/{tok})" if tok else title
        lines.append(f"| {i} | {cell} | {core} |")
    lines.append("")
    return "\n".join(lines)


def gen_course_listing(course_name, chapters, course_desc, title2map):
    """生成课程清单 md。chapters = [(章key, 章目录, 篇数, 摘要)]。章节导航表章名带 wiki 链接。"""
    total_posts = sum(ch[2] for ch in chapters)
    lines = [f"# {course_name}", ""]
    lines.append(f"> **课程定位**：{course_desc}")
    lines.append("> **内容构成**：%d 章知识详解 + 章级清单" % len(chapters))
    lines.append(f"> **更新**：{time.strftime('%Y-%m-%d')}")
    lines.append("")
    lines.append("## 一、课程概览")
    lines.append("")
    lines.append("本课程按教材章节顺序组织，每章包含若干知识点单篇，每篇按「知识拆解 / 考试指导 / 题答解析 / 学员补充」四节结构展开。")
    lines.append("")
    lines.append("**核心数据**：")
    lines.append("")
    lines.append(f"- **{len(chapters)} 个章节**")
    lines.append(f"- **{total_posts} 个核心知识点**")
    lines.append("")
    lines.append("## 二、章节导航")
    lines.append("")
    lines.append("| 章节 | 知识点数 | 核心内容 |")
    lines.append("|-|-|-|")
    for name, _, posts, core in chapters:
        tok = title2map.get(name, ("", "", ""))[0]
        cell = f"[**{name}**](https://my.feishu.cn/wiki/{tok})" if tok else f"**{name}**"
        lines.append(f"| {cell} | {posts} | {summarize(core, 100)} |")
    lines.append("")
    lines.append("## 三、备考建议")
    lines.append("")
    lines.append("1. **按章顺序推进**：先建立章节骨架（本章概述），再进入单篇精读（知识拆解）。")
    lines.append("2. **优先攻克重难点章**：篇数多、考点集中的章节（见章节导航表知识点数）建议配合作业答案与答疑反复巩固。")
    lines.append("3. **题答解析四节结构**：每篇的「考试指导 / 题答解析」节为应试重点，先读知识拆解再做题验证。")
    lines.append("")
    return "\n".join(lines)


def write_doc(obj, md_text):
    """覆盖写入 doc（obj_token 或 wiki URL）。成功返回 True。"""
    raw = run_cli(["lark-cli", "docs", "+update", "--doc", obj, "--command", "overwrite",
                   "--doc-format", "markdown", "--content", "-", "--as", "user", "--format", "json"],
                  input_text=md_text)
    return raw is not None and '"ok":true' in raw.replace(" ", "")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--course-dir", required=True, help="课程本地目录（含 原始资源/知识详解）")
    ap.add_argument("--knowledge-dir", required=True, help="知识详解目录（含 NN-科目/章/篇）")
    ap.add_argument("--map", required=True, help="wiki_node_map.tsv（title→node_token/obj_token）")
    ap.add_argument("--course-name", default="", help="课程名（默认取 map 中容器行标题）")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--only", default="", help="只处理路径包含该片段的章")
    args = ap.parse_args()

    title2map = load_map(args.map)
    if not title2map:
        log("[错误] map 为空或不存在")
        sys.exit(1)

    kd = Path(args.knowledge_dir)
    nn_dirs = sorted(d for d in kd.iterdir() if d.is_dir())
    if not nn_dirs:
        log("[错误] 知识详解下没有 NN-科目 目录")
        sys.exit(1)

    # 收集各章（NN 科目下的章目录）：key = 序号_章名（与 v2 建树一致），按序号升序
    chapters = []  # (章key, 章目录, 篇数, 章核心摘要)
    for nn in nn_dirs:
        for ch_dir in sorted(d for d in nn.iterdir() if d.is_dir()):
            posts = [md for md in ch_dir.glob("*.md") if md.name != "README.md"]
            if not posts:
                continue
            descs = []
            for md in posts:
                fm = parse_frontmatter(md)
                descs.append(fm.get("description") or "")
            core = "；".join(d for d in descs if d)[:400]
            chapters.append((chapter_naming.chapter_title(ch_dir.name), str(ch_dir), len(posts), core))
    chapters.sort(key=lambda c: c[0])

    if args.only:
        chapters = [c for c in chapters if args.only in c[0]]
    if not chapters:
        log("[错误] 未匹配到任何章")
        sys.exit(1)

    # 课程名与容器 obj：容器行 = map 首行（v1/v2 建树脚本均先写容器行）
    course_name = args.course_name or next(iter(title2map), "")
    _first = next(iter(title2map.values()), None)
    if _first is None:
        log("[错误] map 为空，找不到课程容器行")
        sys.exit(1)
    course_node, course_obj = _first[0], _first[1]
    if not course_obj:
        course_obj = resolve_obj(course_node)
        if not course_obj:
            log("[错误] 课程容器 obj_token 解析失败")
            sys.exit(1)

    out_dir = Path(args.map).parent / "listings"
    out_dir.mkdir(parents=True, exist_ok=True)
    done_dir = Path(args.map).parent / "listing_done"
    done_dir.mkdir(parents=True, exist_ok=True)

    # 1) 课程清单
    course_md = gen_course_listing(course_name, chapters,
                                   f"CPA{course_name}科目名师课全程知识详解，按教材章节顺序组织，每章含若干知识点单篇。",
                                   title2map)
    course_file = out_dir / f"__课程清单_{course_name}.md"
    course_file.write_text(course_md, encoding="utf-8")
    log(f"[生成] 课程清单 {course_name}（{len(chapters)} 章，{sum(c[2] for c in chapters)} 篇）→ {course_file.name}")
    if not args.dry_run and (args.force or not (done_dir / f"__课程清单_{course_name}.done").exists()):
        if write_doc(course_obj, course_md):
            (done_dir / f"__课程清单_{course_name}.done").write_text("", encoding="utf-8")
            log(f"[OK] 课程清单写入 {course_obj}")
        else:
            log(f"[FAIL] 课程清单写入失败")

    # 2) 每章清单
    for name, ch_dir, posts, core in chapters:
        ch_md = gen_chapter_listing(name, ch_dir, title2map)
        if ch_md is None:
            continue
        ch_file = out_dir / f"{name}.md"
        ch_file.write_text(ch_md, encoding="utf-8")
        node, obj, parent = title2map.get(name, ("", "", ""))
        if not node:
            log(f"  [无map] 章「{name}」未建节点，跳过写入")
            continue
        if args.dry_run:
            log(f"[dry] 章清单 {name}（{posts} 篇）")
            continue
        if not args.force and (done_dir / f"{name}.done").exists():
            continue
        if not obj:
            obj = resolve_obj(node)
            if not obj:
                log(f"  [FAIL] 章「{name}」obj_token 解析失败，跳过")
                continue
        if write_doc(obj, ch_md):
            (done_dir / f"{name}.done").write_text("", encoding="utf-8")
            log(f"[OK] 章清单写入 {name}（{posts} 篇）")
        else:
            log(f"[FAIL] 章清单写入失败 {name}")

    log("========== 清单生成/写入完成 ==========")


if __name__ == "__main__":
    main()
