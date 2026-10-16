#!/usr/bin/env python3
"""课程库根节点总览生成与覆盖写入（课程名带 wiki 链接）。

在 v2 重建完成后运行：8 门课程容器 node_token 已知，生成根节点「课程库」总览
（保留原元数据块与使用说明，课程总览表课程名改为 wiki 链接到各课程容器），
docs +update overwrite 覆盖写入根节点 obj_token。

用法:
  python3 scripts/zlketang/gen_course_lib_overview.py --root-obj <根节点obj_token> \
      --courses <tsv>
courses.tsv 列（无表头，\t 分隔）：
  序号\t课程名\t容器node_token\t主讲\t考季\t知识点数\t章数
链接一律 https://my.feishu.cn/wiki/<node_token>；token 为空则回退纯文本并告警。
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

REPO = Path(__file__).resolve().parents[3]
os.chdir(REPO)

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


def gen_overview(courses):
    """courses = [(序号, 课程名, token, 主讲, 考季, 知识点数, 章数)]。"""
    total_docs = sum(int(c[5]) for c in courses)
    lines = ["# 课程库", ""]
    lines.append("> 2026考季 CPA 备考知识库（之了课堂），按「课程 → 章 → 知识点」整理各科内容，支持检索与备考复习。  ")
    lines.append(f"> 共{len(courses)}门课程：CPA 6科 + 初级会计 2科  ")
    lines.append(f"> 更新：{time.strftime('%Y-%m-%d')}")
    lines.append("")
    lines.append("---")
    lines.append("")
    lines.append(f"## 课程总览（{len(courses)}门）")
    lines.append("")
    lines.append("| 序号 | 课程 | 主讲老师 | 考季 | 知识点数 | 章数 |")
    lines.append("|-|-|-|-|-|-|")
    for i, (num, name, tok, teacher, season, docs, chs) in enumerate(courses, 1):
        cell = f"[{name}](https://my.feishu.cn/wiki/{tok})" if tok else name
        if not tok:
            log(f"[告警] 课程「{name}」容器 token 为空，回退纯文本")
        lines.append(f"| {i} | {cell} | {teacher} | {season} | {docs} | {chs} |")
    lines.append("")
    lines.append("---")
    lines.append("")
    lines.append("## 使用说明")
    lines.append("")
    lines.append("1. 进入课程 → 按章查看知识点单篇（每章父节点含：本章概述 / 知识点列表）")
    lines.append("2. 每篇知识点含：知识拆解 / 考试指导 / 题答解析 / 学员补充 四节结构")
    lines.append("3. 每门课程根节点为课程清单（课程概览 + 章节导航表 + 备考建议）")
    lines.append("4. 正文与作业答案、答疑均来自之了课堂原平台采集，元数据可溯源")
    lines.append("")
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root-obj", required=True, help="课程库根节点 obj_token")
    ap.add_argument("--courses", required=True, help="课程清单 tsv：序号\\t课程名\\t容器node_token\\t主讲\\t考季\\t知识点数\\t章数")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    courses = []
    with open(args.courses, encoding="utf-8") as f:
        for line in f:
            c = line.rstrip("\n").split("\t")
            if len(c) >= 7 and c[0].strip():
                courses.append((c[0].strip(), c[1].strip(), c[2].strip(),
                                c[3].strip(), c[4].strip(), c[5].strip(), c[6].strip()))
    if not courses:
        log("[错误] courses tsv 为空")
        sys.exit(1)
    # 校验 token 与标题对应：token 非空即可（写入前防御）
    bad = [c[1] for c in courses if not c[2]]
    if bad:
        log(f"[错误] 以下课程容器 token 缺失：{bad}，中止")
        sys.exit(1)

    md = gen_overview(courses)
    out = Path(args.courses).with_name("course_lib_overview.md")
    out.write_text(md, encoding="utf-8")
    log(f"[生成] 课程库总览 → {out}")
    if args.dry_run:
        return
    raw = run_cli(["lark-cli", "docs", "+update", "--doc", args.root_obj,
                   "--command", "overwrite", "--doc-format", "markdown",
                   "--content", "-", "--as", "user", "--format", "json"],
                  input_text=md)
    if raw is None or '"ok":true' not in raw.replace(" ", ""):
        log(f"[FAIL] 课程库总览写入失败: {(raw or '')[:200]}")
        sys.exit(1)
    log(f"[OK] 课程库总览写入 {args.root_obj}")


if __name__ == "__main__":
    main()
