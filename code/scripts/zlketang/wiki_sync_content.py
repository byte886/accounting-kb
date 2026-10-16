#!/usr/bin/env python3
"""之了课堂知识详解批量覆盖写入飞书文档（只更新内容，绝不创建/删除节点）。

数据流：本地 知识详解/{NN-科目}/{章}/{篇}.md
  → strip_frontmatter（YAML 头剥离，正文从 # 标题开始）
  → 相对 .md 链接转纯文本保留（本库内部互链极少，不建 cite）
  → lark-cli docs +update --command overwrite --doc-format markdown

限流/容错（复用高顿经验）：
- 单进程新写满 --max-new（默认 20）篇即 exit 0，外层拉起新进程续跑（done 断点跳过）
- 错误分类：proxy（ext err/parse temporary token/invalid_response，原地重试1次后 exit 2 换进程）、
  http429（按 Retry-After）、network（最多3次指数退避）、fatal（不重试）
- done 标记：每篇成功落 <map 同目录>/resync_done/<标题>，重跑跳过

用法:
  python3 scripts/zlketang/wiki_sync_content.py --map <wiki_node_map.tsv> --knowledge-dir <知识详解目录>
  python3 scripts/zlketang/wiki_sync_content.py --map ... --knowledge-dir ... --dry-run
  python3 scripts/zlketang/wiki_sync_content.py --map ... --knowledge-dir ... --max-new 20 --force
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


def strip_frontmatter(text):
    if not text.startswith("---"):
        return text
    lines = text.splitlines(keepends=True)
    for i in range(1, len(lines)):
        if lines[i].strip() == "---":
            return "".join(lines[i + 1:]).lstrip("\n")
    return text


def load_map(map_file):
    m = {}
    if map_file and Path(map_file).exists():
        with open(map_file, encoding="utf-8") as f:
            for line in f:
                c = line.rstrip("\n").split("\t")
                if len(c) >= 3 and c[0]:
                    m[c[0]] = c[2]
    return m


def collect_files(knowledge_dir):
    """返回 [(标题, 本地路径)]：知识详解/{NN-科目}/{章}/{篇}.md，跳过 README。"""
    items = []
    kd = Path(knowledge_dir)
    for md in sorted(kd.rglob("*.md")):
        if md.name == "README.md":
            continue
        items.append((md.stem, str(md)))
    return items


def update_one(title, path, obj):
    raw = open(path, encoding="utf-8").read()
    resolved = strip_frontmatter(raw)
    if not resolved.strip():
        return False, "正文为空", False
    proxy_tried = 0
    net_tried = 0
    attempt = 0
    last = ""
    while True:
        attempt += 1
        proc = subprocess.run(
            ["lark-cli", "docs", "+update", "--doc", obj, "--command", "overwrite",
             "--doc-format", "markdown", "--content", "-", "--as", "user", "--format", "json"],
            input=resolved, capture_output=True, text=True, cwd=str(REPO),
        )
        last = proc.stdout + proc.stderr
        if '"ok":true' in last.replace(" ", "") or '"ok": true' in last:
            return True, "", False
        kind, ra = _classify_error(last)
        print(f"    [attempt {attempt} rc={proc.returncode} kind={kind}] {last[:200]!r}", flush=True)

        if kind == "proxy":
            if proxy_tried < PROXY_RETRY_MAX:
                proxy_tried += 1
                wait = _jitter(2.0)
                print(f"    ⚠️ 代理会话问题，原地第{proxy_tried}次重试，等 {wait:.1f}s", flush=True)
                time.sleep(wait)
                continue
            print("    ✗ 代理会话连续失败，exit 2 交外层换新进程", flush=True)
            return False, last[:300], True

        if kind in ("http429", "network"):
            if net_tried >= NET_RETRY_MAX:
                return False, last[:300], False
            net_tried += 1
            if kind == "http429" and ra:
                wait = float(ra)
                tag = "HTTP 429 按 Retry-After"
            else:
                wait = _jitter(min(30.0, BACKOFF_BASE[min(net_tried - 1, len(BACKOFF_BASE) - 1)]))
                tag = f"{kind} 第{net_tried}/{NET_RETRY_MAX}"
            print(f"    ⏳ {tag}，等 {wait:.1f}s", flush=True)
            time.sleep(wait)
            continue

        return False, last[:300], False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--map", required=True, help="wiki_node_map.tsv（title→obj_token）")
    ap.add_argument("--knowledge-dir", required=True, help="知识详解目录（含 NN-科目/章/篇）")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--max-new", type=int, default=20, help="单进程新写上限（默认20），达限 exit 0")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--only", default="", help="只同步路径包含该片段的文件")
    args = ap.parse_args()

    title2obj = load_map(args.map)
    if not title2obj:
        log("[错误] map 为空或不存在")
        sys.exit(1)

    files = collect_files(args.knowledge_dir)
    log(f"共 {len(files)} 篇待同步候选（map {len(title2obj)} 键）")

    done_dir = Path(args.map).parent / "resync_done"
    done_dir.mkdir(parents=True, exist_ok=True)

    todo = []
    for title, path in files:
        if args.only and args.only not in path:
            continue
        if title not in title2obj:
            log(f"  [无map] {title}（本地有但建树未覆盖）")
            continue
        if not args.force and (done_dir / f"{title}.done").exists():
            continue
        todo.append((title, path, title2obj[title]))

    log(f"待同步: {len(todo)} 篇")
    if args.dry_run:
        for title, path, obj in todo:
            print(f"  {title}\t{obj}\t{path}")
        return

    ok = fail = 0
    new_written = 0
    for title, path, obj in todo:
        success, err, abort = update_one(title, path, obj)
        if success:
            ok += 1
            new_written += 1
            (done_dir / f"{title}.done").write_text("", encoding="utf-8")
            print(f"  [OK] {title}（累计新写 {new_written}）", flush=True)
            if new_written >= args.max_new:
                log(f"本进程新写已达上限 {args.max_new}，exit 0 交外层续跑")
                sys.exit(0)
        else:
            fail += 1
            print(f"  [FAIL] {title}: {err[:200]}", flush=True)
            if abort:
                log("代理会话已坏，exit 2 交外层换新进程")
                sys.exit(2)

    log(f"========== 同步完成: OK={ok} FAIL={fail}（本次新写 {new_written}）==========")


if __name__ == "__main__":
    main()
