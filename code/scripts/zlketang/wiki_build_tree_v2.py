#!/usr/bin/env python3
"""之了课堂飞书知识库建树脚本 v2（去 NN 夹层 + 章名序号化）。

相对 v1（wiki_build_tree.py）的改动：
1. 去掉 NN-科目 夹层：课程容器节点下直接挂章（本地 NN-科目 目录仅作数据来源，
   不再在飞书侧建该层）。
2. 课程容器标题 = 序号_课程名（如「01_审计（张恒超）」），序号由 --course-num 指定
   （对应本地 NN-科目 编号，如 06-会计 → 06）。
3. 章标题 = 序号_章名（如「01_审计概述」）：序号由章目录名首部序数解析
   （支持中文「第一章~第二十四章」、阿拉伯「第1章~第30章」、合并章「第九、十章」），
   按教材序升序创建节点——飞书 wiki 子节点按创建顺序展示、无排序 API，
   因此创建顺序即最终展示顺序。
4. 幂等与 v1 相同：map 中已有标题的节点直接复用，只补缺，可重跑。

用法:
  python3 scripts/zlketang/wiki_build_tree_v2.py --space-id <id> --root-token <根token> \
      --course-dir "data/之了课堂/CPA/会计（注会）" --course-name "会计（注会）" \
      --course-num 06 --map data/_workspace/zlketang-wiki/accounting/logs/wiki_node_map_v2.tsv
"""
import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path

import chapter_naming

PROJECT_DIR = Path(__file__).resolve().parents[3]
os.chdir(PROJECT_DIR)

SPACE_ID = ""


def log(msg):
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


def run_lark(args):
    cmd = ["lark-cli"] + args + ["--as", "user", "--format", "json"]
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
        return json.loads(result.stdout)
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "error": f"{e}"}


_children_cache = {}


def get_children(parent_token):
    if parent_token in _children_cache:
        return _children_cache[parent_token]
    items, page_token = [], None
    while True:
        args = ["wiki", "+node-list", "--space-id", SPACE_ID,
                "--parent-node-token", parent_token]
        if page_token:
            args += ["--page-token", page_token]
        result = run_lark(args)
        if not result.get("ok"):
            break
        d = result.get("data", {})
        items += d.get("nodes", []) or d.get("items", []) or []
        page_token = d.get("page_token") or d.get("next_page_token")
        if not d.get("has_more") or not page_token:
            break
        time.sleep(0.3)
    m = {n["title"]: n for n in items}
    _children_cache[parent_token] = m
    return m


def create_node(parent_token, title, max_try=3):
    children = get_children(parent_token)
    if title in children:
        log(f"  [复用] {title}")
        n = children[title]
        return n["node_token"], n["obj_token"]
    for attempt in range(max_try):
        time.sleep(0.8)
        result = run_lark([
            "wiki", "+node-create", "--parent-node-token", parent_token,
            "--title", title, "--space-id", SPACE_ID,
        ])
        if result.get("ok"):
            d = result.get("data", {})
            log(f"  [创建] {title}")
            time.sleep(1.0)
            return d.get("node_token"), d.get("obj_token")
        log(f"  [重试{attempt + 1}] {title}: {str(result.get('error'))[:120]}")
        time.sleep((attempt + 1) * 5)
    log(f"  [失败] {title}")
    return None, None


def load_map(map_file):
    m = {}
    if map_file.exists():
        with open(map_file, encoding="utf-8") as f:
            for line in f:
                p = line.rstrip("\n").split("\t")
                if len(p) >= 3 and p[0]:
                    m[p[0]] = (p[1], p[2])
    return m


def save_map(map_file, m, title, node, obj, parent):
    m[title] = (node, obj)
    with open(map_file, "a", encoding="utf-8") as f:
        f.write(f"{title}\t{node}\t{obj}\t{parent}\n")


def collect_chapters(knowledge_dir):
    """从 NN-科目 目录下收集章目录，按序号升序返回 [(序号, 章目录名, 章目录)]。"""
    kd = Path(knowledge_dir)
    parsed = []
    for nn in sorted(d for d in kd.iterdir() if d.is_dir()):
        for ch_dir in sorted(d for d in nn.iterdir() if d.is_dir()):
            num, _rest = chapter_naming.parse_ordinal(ch_dir.name)
            parsed.append((num, ch_dir.name, ch_dir))
    with_num = sorted([(num, name, d) for num, name, d in parsed if num is not None],
                      key=lambda x: x[0])
    without = sorted([(name, d) for num, name, d in parsed if num is None], key=lambda x: x[0])
    chapters = list(with_num)
    # 无首部序数的章：按目录出现顺序在末尾补号（保持命名一致）
    next_num = (chapters[-1][0] + 1) if chapters else 1
    for j, (name, d) in enumerate(without):
        chapters.append((next_num + j, name, d))
    return chapters


def build(course_dir, course_name, course_num, root_token, map_file):
    existing = load_map(map_file)
    container_title = f"{int(course_num):02d}_{course_name}"
    # 1. 课程容器
    log(f"--- 课程容器: {container_title}（挂在 {root_token}）---")
    if container_title in existing:
        course_node = existing[container_title][0]
        log(f"  [复用容器] {container_title}")
    else:
        course_node, course_obj = create_node(root_token, container_title)
        if not course_node:
            log(f"[错误] 课程容器创建失败: {container_title}")
            return False
        save_map(map_file, existing, container_title, course_node, course_obj, root_token)

    knowledge_dir = course_dir / "知识详解"
    if not knowledge_dir.exists():
        log(f"[错误] 知识详解目录不存在: {knowledge_dir}")
        return False

    # 2. 章（直接挂课程容器下，无 NN 夹层）→ 篇
    chapters = collect_chapters(knowledge_dir)
    for num, name, ch_dir in chapters:
        title = chapter_naming.chapter_title(name, num)
        if title in existing:
            ch_node = existing[title][0]
            log(f"  [复用章] {title}")
        else:
            ch_node, _ = create_node(course_node, title)
            if not ch_node:
                log(f"  [错误] 无法建章: {title}")
                continue
            save_map(map_file, existing, title, ch_node, "", course_node)
        for md in sorted(ch_dir.glob("*.md")):
            if md.name == "README.md":
                continue
            t = md.stem
            if t in existing:
                continue
            n, obj = create_node(ch_node, t)
            if n:
                save_map(map_file, existing, t, n, obj, ch_node)
    log(f"========== 建树完成(v2): {container_title}，map 共 {len(existing)} 条 ==========")
    return True


def main():
    global SPACE_ID
    ap = argparse.ArgumentParser()
    ap.add_argument("--space-id", required=True)
    ap.add_argument("--root-token", required=True, help="课程库根节点 token")
    ap.add_argument("--course-dir", required=True, help="课程根目录（含 知识详解/）")
    ap.add_argument("--course-name", required=True, help="课程显示名（不带序号，如 审计（张恒超））")
    ap.add_argument("--course-num", required=True, help="课程序号（两位，对应 NN-科目 编号，如 06）")
    ap.add_argument("--map", required=True, help="wiki_node_map_v2.tsv 路径")
    args = ap.parse_args()

    SPACE_ID = args.space_id
    course_dir = Path(args.course_dir)
    map_file = Path(args.map)
    map_file.parent.mkdir(parents=True, exist_ok=True)
    ok = build(course_dir, args.course_name, args.course_num, args.root_token, map_file)
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
