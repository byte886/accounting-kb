#!/usr/bin/env python3
"""之了课堂飞书知识库迁移验收脚本（只读，绝不写飞书）。

1) 树验收：本地 知识详解/{NN-科目}/{章}/{篇}.md 集合 vs map 键集
   - 本地有 map 无 → 漏建（MISSING）
   - map 有本地无 → 多余（EXTRA，可能旧建/错建）
2) 内容回读：逐篇用全新 lark-cli 进程 docs +fetch 拉正文
   - 判级：去空白 <100=EMPTY，<300=THIN，本地长度的 60% 以下=SHORT，其余 OK

用法:
  python3 scripts/zlketang/verify_wiki_migration.py --map <map.tsv> --knowledge-dir <知识详解目录>
  python3 scripts/zlketang/verify_wiki_migration.py --map ... --knowledge-dir ... --skip-content
"""
import argparse
import json
import subprocess
import sys
import time
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]


def log(msg):
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


def load_map(map_file):
    m = {}
    if Path(map_file).exists():
        with open(map_file, encoding="utf-8") as f:
            for line in f:
                c = line.rstrip("\n").split("\t")
                if len(c) >= 3 and c[0]:
                    m[c[0]] = c[2]
    return m


def collect_local(knowledge_dir):
    items = {}
    for md in sorted(Path(knowledge_dir).rglob("*.md")):
        if md.name == "README.md":
            continue
        items[md.stem] = md
    return items


def fetch(obj, retries=4):
    content, err = "", ""
    for attempt in range(retries):
        p = subprocess.run(
            ["lark-cli", "docs", "+fetch", "--doc", obj, "--doc-format", "markdown",
             "--scope", "full", "--detail", "simple", "--as", "user", "--format", "json"],
            capture_output=True, text=True, timeout=90, cwd=str(REPO),
        )
        raw = p.stdout + p.stderr
        try:
            d = json.loads(p.stdout)
            if d.get("ok"):
                doc = d["data"]["document"]
                return doc.get("content", "") or "", ""
            err = str(d)[:200]
        except Exception:  # noqa: BLE001
            err = raw[:200]
        time.sleep(30 if ("invalid_response" in raw or "temporary token" in raw) else 8)
    return "", err


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--map", required=True)
    ap.add_argument("--knowledge-dir", required=True)
    ap.add_argument("--skip-content", action="store_true")
    ap.add_argument("--only", default="", help="只回读标题包含该片段的篇")
    args = ap.parse_args()

    title2obj = load_map(args.map)
    local = collect_local(args.knowledge_dir)
    log(f"map {len(title2obj)} 键，本地 {len(local)} 篇")

    # 1) 树验收
    missing = sorted(set(local) - set(title2obj))
    extra = sorted(set(title2obj) - set(local))
    log(f"树验收: 漏建 {len(missing)}，多余 {len(extra)}")
    for t in missing:
        print(f"  [MISSING] {t}")
    for t in extra:
        print(f"  [EXTRA] {t}")

    if args.skip_content:
        sys.exit(1 if missing else 0)

    # 2) 内容回读
    out = Path(args.map).parent / "content_readback.tsv"
    with open(out, "w", encoding="utf-8") as f:
        f.write("title\tobj\tlocal_len\tremote_len\tstatus\n")
        ok = 0
        for title in sorted(local):
            if args.only and args.only not in title:
                continue
            obj = title2obj.get(title)
            if not obj:
                continue
            local_len = len("".join(local[title].read_text(encoding="utf-8").split()))
            remote, err = fetch(obj)
            remote_len = len("".join(remote.split()))
            if err:
                status = "FETCH_FAIL"
            elif remote_len < 100:
                status = "EMPTY"
            elif remote_len < 300:
                status = "THIN"
            elif local_len > 0 and remote_len < 0.6 * local_len:
                status = "SHORT"
            else:
                status = "OK"
                ok += 1
            f.write(f"{title}\t{obj}\t{local_len}\t{remote_len}\t{status}\n")
            print(f"  {status} {title} 本地{local_len} 远端{remote_len}")
            time.sleep(0.5)

    log(f"内容回读完成: OK={ok}，明细见 {out}")
    # 判定：树缺漏 或 EMPTY/FETCH_FAIL → 非零
    bad = missing
    rows = [ln.strip().split("\t") for ln in out.read_text(encoding="utf-8").splitlines()[1:] if ln.strip()]
    bad += [r[0] for r in rows if r[4] in ("EMPTY", "FETCH_FAIL")]
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
