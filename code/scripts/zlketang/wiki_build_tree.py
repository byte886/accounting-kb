#!/usr/bin/env python3
"""之了课堂飞书知识库建树脚本（新空间「之了课堂CPA备考知识库」）。

树结构：课程库根 → 课程容器 → NN-科目 → 章 → 篇（知识点）
比高顿线多一层 NN-科目（如 06-会计）。只建结构，不写正文。

用法:
  python3 scripts/zlketang/wiki_build_tree.py --space-id <id> --root-token <课程库token> \
      --course-dir "data/之了课堂/CPA/会计（注会）" --course-name "会计（注会）" \
      --map data/_workspace/zlketang-wiki/<course-key>/logs/wiki_node_map.tsv

幂等：map 里已有标题则复用节点（不重复建）；可重跑。
映射格式与高顿一致：title<TAB>node_token<TAB>obj_token<TAB>parent_node_token
"""
import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path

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


def build(course_dir, course_name, root_token, map_file):
    """课程容器 → NN-科目 → 章 → 篇。"""
    existing = load_map(map_file)
    # 1. 课程容器
    log(f"--- 课程容器: {course_name}（挂在 {root_token}）---")
    if course_name in existing:
        course_node, course_obj = existing[course_name]
        log(f"  [复用容器] {course_name}")
    else:
        course_node, course_obj = create_node(root_token, course_name)
        if not course_node:
            log(f"[错误] 课程容器创建失败: {course_name}")
            return False
        save_map(map_file, existing, course_name, course_node, course_obj, root_token)

    knowledge_dir = course_dir / "知识详解"
    if not knowledge_dir.exists():
        log(f"[错误] 知识详解目录不存在: {knowledge_dir}")
        return False

    # 2. NN-科目 层（如 06-会计）
    subjects = sorted(d for d in knowledge_dir.iterdir() if d.is_dir())
    for subj_dir in subjects:
        subj = subj_dir.name
        if subj in existing:
            subj_node = existing[subj][0]
            log(f"  [复用科目] {subj}")
        else:
            subj_node, _ = create_node(course_node, subj)
            if not subj_node:
                log(f"  [错误] 无法建科目: {subj}")
                continue
            save_map(map_file, existing, subj, subj_node, "", course_node)
        # 3. 章 → 篇
        for ch_dir in sorted(subj_dir.iterdir()):
            if not ch_dir.is_dir():
                continue
            ch = ch_dir.name
            if ch in existing:
                ch_node = existing[ch][0]
                log(f"  [复用章] {ch}")
            else:
                ch_node, _ = create_node(subj_node, ch)
                if not ch_node:
                    log(f"  [错误] 无法建章: {ch}")
                    continue
                save_map(map_file, existing, ch, ch_node, "", subj_node)
            for md in sorted(ch_dir.glob("*.md")):
                if md.name == "README.md":
                    continue
                t = md.stem
                if t in existing:
                    continue
                n, obj = create_node(ch_node, t)
                if n:
                    save_map(map_file, existing, t, n, obj, ch_node)
    log(f"========== 建树完成: {course_name}，map 共 {len(existing)} 条 ==========")
    return True


def main():
    global SPACE_ID
    ap = argparse.ArgumentParser()
    ap.add_argument("--space-id", required=True)
    ap.add_argument("--root-token", required=True, help="课程库根节点 token")
    ap.add_argument("--course-dir", required=True, help="课程根目录（含 知识详解/）")
    ap.add_argument("--course-name", required=True, help="课程容器标题")
    ap.add_argument("--map", required=True, help="wiki_node_map.tsv 路径")
    args = ap.parse_args()

    SPACE_ID = args.space_id
    course_dir = Path(args.course_dir)
    map_file = Path(args.map)
    map_file.parent.mkdir(parents=True, exist_ok=True)
    ok = build(course_dir, args.course_name, args.root_token, map_file)
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
