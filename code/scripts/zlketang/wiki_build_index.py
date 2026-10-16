#!/usr/bin/env python3
"""之了课堂知识详解「两级清单」生成与写入飞书（对齐高顿 CPA 知识库做法）。

高顿做法（已验证）：
- 课程容器节点 = 课程清单页：课程定位 + 课程概览（核心数据）+ 章节导航表
- 章节点 = 章清单页：本章概述（覆盖篇数/来源/适用/更新）+ 知识点列表表（序号/知识点/核心内容）

本脚本：
- 从本地 知识详解/{NN-科目}/{章}/{篇}.md 聚合（frontmatter 的 title/description/teachers/exam_season）
- 生成课程清单 markdown + 每章清单 markdown
- 通过 lark-cli docs +update overwrite 写入容器节点 / 章节点（--doc 支持 wiki URL 解包）
- 幂等：done 断点（<map同目录>/index_done/），--force 重跑
- 限流/容错复用 wiki_sync_content.py 的经验（proxy/http429/network 分级）

用法:
  python3 scripts/zlketang/wiki_build_index.py \
    --map <wiki_node_map.tsv> --knowledge-dir <知识详解目录> \
    --course-name "审计（张恒超）" [--teacher 张恒超] [--only 第一章] [--dry-run] [--force]
"""
import argparse
import glob
import json
import os
import random
import re
import subprocess
import sys
import time
from pathlib import Path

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
        return "http429", None
    return "fatal", None


def strip_frontmatter(text):
    """返回 (frontmatter dict, 正文)。"""
    fm = {}
    if not text.startswith("---"):
        return fm, text
    lines = text.splitlines()
    end = None
    for i in range(1, len(lines)):
        if lines[i].strip() == "---":
            end = i
            break
    if end is None:
        return fm, text
    for ln in lines[1:end]:
        m = re.match(r'^(\w[\w_]*)\s*:\s*(.*)$', ln.strip())
        if m:
            k, v = m.group(1), m.group(2).strip().strip('"').strip("'")
            fm[k] = v
    body = "\n".join(lines[end + 1:]).lstrip("\n")
    return fm, body


def load_map(map_file):
    """key -> (node_token, obj_token)"""
    m = {}
    if map_file and Path(map_file).exists():
        with open(map_file, encoding="utf-8") as f:
            for line in f:
                c = line.rstrip("\n").split("\t")
                if len(c) >= 2 and c[0]:
                    m[c[0]] = (c[1], c[2] if len(c) > 2 else "")
    return m


def parse_fm_value(fm, key):
    """frontmatter 简单取值：list 形 [a, b] 取首项；普通字符串原样。"""
    v = fm.get(key, "")
    if not v:
        return ""
    v = v.strip()
    if v.startswith("[") and v.endswith("]"):
        inner = v[1:-1].strip()
        if not inner:
            return ""
        return inner.split(",")[0].strip().strip('"').strip("'")
    return v


def collect_articles(knowledge_dir):
    """返回 [{title, path, chapter, desc, teachers, season, order}]，按目录序排序。"""
    arts = []
    kd = Path(knowledge_dir)
    for md in sorted(kd.rglob("*.md")):
        if md.name == "README.md":
            continue
        raw = open(md, encoding="utf-8").read()
        fm, _ = strip_frontmatter(raw)
        rel = md.relative_to(kd)
        chapter = str(rel.parent.name)
        arts.append({
            "title": parse_fm_value(fm, "title") or md.stem,
            "path": str(md),
            "chapter": chapter,
            "desc": parse_fm_value(fm, "description"),
            "teachers": parse_fm_value(fm, "teachers"),
            "season": parse_fm_value(fm, "exam_season"),
            "rel": str(rel),
        })
    # 章内按文件名排序（01_、02_ 前缀或章节编号），章按 NN-目录排序
    arts.sort(key=lambda a: a["rel"])
    return arts


def truncate(text, n=70):
    text = re.sub(r"\s+", " ", text or "").strip()
    if len(text) <= n:
        return text
    return text[: n - 1] + "…"


def build_course_index(arts, course_name, teacher):
    """生成课程容器清单 markdown（对齐高顿格式）。"""
    chapters = []
    seen = {}
    for a in arts:
        seen.setdefault(a["chapter"], []).append(a)
    for ch, items in seen.items():
        chapters.append((ch, items))
    chapters.sort(key=lambda x: x[0])

    season = next((a["season"] for a in arts if a["season"]), "2026")
    teachers = teacher or next((a["teachers"] for a in arts if a["teachers"]), "")
    total_articles = len(arts)
    today = time.strftime("%Y-%m-%d")

    lines = []
    lines.append(f"# {course_name}")
    lines.append("")
    lines.append(f"> **课程定位**：之了课堂 CPA 备考课程全程知识详解，覆盖 {len(chapters)} 个章节 {total_articles} 个知识点单篇。")
    lines.append(f"> **讲师**：{teachers}")
    lines.append(f"> **考季**：{season}年CPA考试")
    lines.append(f"> **内容构成**：{len(chapters)} 章知识详解（OKF 四节：知识拆解/考试指导/题答解析/学员补充）+ 答疑融合 + 作业答案")
    lines.append(f"> **更新时间**：{today}")
    lines.append("")
    lines.append("---")
    lines.append("")
    lines.append("## 一、课程概览")
    lines.append("")
    lines.append("本课程知识详解基于之了课堂名师课整理，按教材章节顺序组织，每章包含若干知识点单篇，每篇按「知识拆解 / 考试指导 / 题答解析 / 学员补充」四节结构展开。")
    lines.append("")
    lines.append("**核心数据**：")
    lines.append("")
    lines.append(f"- **{len(chapters)} 个章节**")
    lines.append(f"- **{total_articles} 个核心知识点**")
    lines.append("- **题答**：作业答案按「只读拿答案」采集，融入对应知识点篇")
    lines.append("- **答疑**：有知识价值的答疑留言已融入「学员补充」节")
    lines.append("")
    lines.append("---")
    lines.append("")
    lines.append(f"## 二、章节导航（{len(chapters)} 章）")
    lines.append("")
    lines.append("> 点击各章进入章节详情页，查看本章知识点索引与摘要。")
    lines.append("")
    lines.append("| 章节 | 知识点数 | 核心内容 |")
    lines.append("|-|-|-|")
    for ch, items in chapters:
        summary = "、".join(a["title"] for a in items[:5])
        if len(items) > 5:
            summary += f" 等 {len(items)} 篇"
        lines.append(f"| {ch} | {len(items)} | {summary} |")
    lines.append("")
    return "\n".join(lines)


def build_chapter_index(chapter, items, teacher, season):
    """生成章清单 markdown（对齐高顿格式）。"""
    today = time.strftime("%Y-%m-%d")
    teachers = teacher or next((a["teachers"] for a in items if a["teachers"]), "")
    lines = []
    lines.append(f"# {chapter}")
    lines.append("")
    lines.append(f"> 覆盖知识点：{len(items)} 个")
    lines.append(f"> 讲师：{teachers} · 适用：{season} 考季 CPA · 更新：{today}")
    lines.append("")
    lines.append("## 本章概述")
    lines.append("")
    lines.append(f"本章包含 {len(items)} 个知识点单篇，每篇按「知识拆解 / 考试指导 / 题答解析 / 学员补充」四节展开，答疑与作业答案已融入对应篇。")
    lines.append("")
    lines.append("## 知识点列表")
    lines.append("")
    lines.append("| 序号 | 知识点 | 核心内容 |")
    lines.append("|-|-|-|")
    for i, a in enumerate(items, 1):
        core = truncate(a["desc"], 80) if a["desc"] else truncate(a["title"], 80)
        lines.append(f"| {i} | {a['title']} | {core} |")
    lines.append("")
    return "\n".join(lines)


def write_doc(doc_target, content, dry_run=False):
    """docs +update overwrite。doc_target 是 obj_token 或 wiki URL。"""
    if dry_run:
        return True, ""
    proxy_tried = 0
    net_tried = 0
    attempt = 0
    last = ""
    while True:
        attempt += 1
        proc = subprocess.run(
            ["lark-cli", "docs", "+update", "--doc", doc_target, "--command", "overwrite",
             "--doc-format", "markdown", "--content", "-", "--as", "user", "--format", "json"],
            input=content, capture_output=True, text=True, cwd=str(REPO),
        )
        last = proc.stdout + proc.stderr
        if '"ok":true' in last.replace(" ", "") or '"ok": true' in last:
            return True, ""
        kind, ra = _classify_error(last)
        print(f"    [attempt {attempt} rc={proc.returncode} kind={kind}] {last[:160]!r}", flush=True)
        if kind == "proxy":
            if proxy_tried < PROXY_RETRY_MAX:
                proxy_tried += 1
                time.sleep(_jitter(2.0))
                continue
            return False, last[:300]
        if kind in ("http429", "network"):
            if net_tried >= NET_RETRY_MAX:
                return False, last[:300]
            net_tried += 1
            wait = _jitter(min(30.0, BACKOFF_BASE[min(net_tried - 1, len(BACKOFF_BASE) - 1)]))
            print(f"    ⏳ {kind} 第{net_tried}/{NET_RETRY_MAX}，等 {wait:.1f}s", flush=True)
            time.sleep(wait)
            continue
        return False, last[:300]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--map", required=True, help="wiki_node_map.tsv（key→node_token|obj_token）")
    ap.add_argument("--knowledge-dir", required=True, help="知识详解目录（含 NN-科目/章/篇）")
    ap.add_argument("--course-name", required=True, help="课程容器标题，如 审计（张恒超）")
    ap.add_argument("--teacher", default="", help="讲师名（缺省从 frontmatter teachers 推断）")
    ap.add_argument("--only", default="", help="只处理章名包含该片段的章")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()

    title2node = load_map(args.map)
    if not title2node:
        log("[错误] map 为空或不存在")
        sys.exit(1)

    arts = collect_articles(args.knowledge_dir)
    log(f"本地篇数：{len(arts)}；map 键数：{len(title2node)}")

    if args.course_name not in title2node:
        log(f"[错误] map 中无课程容器键「{args.course_name}」（键示例：{list(title2node)[:3]}）")
        sys.exit(1)

    done_dir = Path(args.map).parent / "index_done"
    done_dir.mkdir(parents=True, exist_ok=True)

    # 1) 课程容器清单
    course_idx = build_course_index(arts, args.course_name, args.teacher)
    container_node, container_obj = title2node[args.course_name]
    container_target = container_obj or f"https://my.feishu.cn/wiki/{container_node}"
    if not args.dry_run and not (done_dir / f"COURSE.done").exists() or args.force:
        log(f"写入课程容器清单（{args.course_name}，{container_target}）…")
        ok, err = write_doc(container_target, course_idx, args.dry_run)
        if ok:
            (done_dir / "COURSE.done").write_text(course_idx, encoding="utf-8")
            log("  [OK] 课程容器清单")
        else:
            log(f"  [FAIL] 课程容器清单: {err[:200]}")
    else:
        log("课程容器清单已 done，跳过（--force 可重跑）")

    # 2) 章清单
    chapters = {}
    for a in arts:
        chapters.setdefault(a["chapter"], []).append(a)
    season = next((a["season"] for a in arts if a["season"]), "2026")
    for ch, items in sorted(chapters.items()):
        if args.only and args.only not in ch:
            continue
        if ch not in title2node:
            log(f"  [无map] 章「{ch}」未建树，跳过")
            continue
        node, obj = title2node[ch]
        target = obj or f"https://my.feishu.cn/wiki/{node}"
        donef = done_dir / f"CH-{ch}.done"
        if not args.force and donef.exists():
            continue
        idx = build_chapter_index(ch, items, args.teacher, season)
        log(f"写入章清单（{ch}，{len(items)} 篇，{target}）…")
        ok, err = write_doc(target, idx, args.dry_run)
        if ok:
            donef.write_text(idx, encoding="utf-8")
            print(f"  [OK] 章清单 {ch}（{len(items)} 篇）", flush=True)
        else:
            print(f"  [FAIL] 章清单 {ch}: {err[:200]}", flush=True)

    log("========== 清单生成完成 ==========")


if __name__ == "__main__":
    main()
