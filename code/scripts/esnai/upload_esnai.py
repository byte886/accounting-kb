#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
upload_esnai.py — 把 12 门 esnai 资产评估成品 mp4 按「讲师」分组上传百度网盘。

归档路径（默认，可 --root 覆盖）：
  /apps/CPA课程归档/会计知识库/上海国家会计学院/资产评估/<讲师>/<课程>.mp4

特性：
  - 映射来自 workspace/selected.json（teacher/title/courseWareId），本地目录按标题关键词匹配。
  - 断点续传：远端已存在且大小一致则跳过；分片 MD5 秒传由 upload_file 处理。
  - 状态追加 workspace/upload_state.jsonl；支持 --dry-run 只列目标路径、--only <cw> 单门。
  - 凭证：环境变量 BAIDU_ENC_PASS 解密 .secrets/baidu_credentials.enc。

用法：
  BAIDU_ENC_PASS=<密码> python3 scripts/esnai/upload_esnai.py --dry-run
  BAIDU_ENC_PASS=<密码> python3 scripts/esnai/upload_esnai.py
  BAIDU_ENC_PASS=<密码> python3 scripts/esnai/upload_esnai.py --only 10525
"""
import argparse
import json
import os
import pathlib
import re
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "netdisk"))
import baidu_upload as bu  # noqa: E402

REPO_ROOT = pathlib.Path(__file__).resolve().parents[3]
WORKSPACE = pathlib.Path(os.environ.get("ESNAI_WORKSPACE") or REPO_ROOT / "data" / "_workspace" / "esnai")
SELECTED = WORKSPACE / "selected.json"
MEDIA = pathlib.Path(os.environ.get("ESNAI_LOCAL_ROOT") or REPO_ROOT / "data" / "上海国家会计学院" / "资产评估")
STATE = WORKSPACE / "upload_state.jsonl"
COMPRESS_STATE = WORKSPACE / "compress" / "compress_state.jsonl"
DEFAULT_ROOT = "/apps/CPA课程归档/会计知识库/上海国家会计学院/资产评估"
TEACHERS = ["赵强", "鲁杰钢", "季璐璐", "唐章奇", "周越", "石玮",
            "陈少瑜", "丘开浪", "肖毅", "鲁杰刚"]


def norm(s: str) -> str:
    return re.sub(r"[《》（）()—\-·、\s]", "", s)


def find_mp4(d: pathlib.Path) -> list:
    """顶层优先，未命中再递归（兼容「原始资源/videos/」层级）。"""
    top = [p for p in d.glob("*.mp4") if not p.name.startswith(".compress_tmp")]
    if top:
        return top
    return [p for p in d.glob("**/*.mp4") if not p.name.startswith(".compress_tmp")]


def build_items():
    sel = json.loads(SELECTED.read_text(encoding="utf-8"))
    local_dirs = {norm(d.name): d for d in MEDIA.iterdir() if d.is_dir()}
    items = []
    for it in sel:
        cw = str(it["courseWareId"])
        hit = None
        # 优先：采集 meta 的 courseName 权威定位（避免同前缀准则解读互相错配）
        meta_path = WORKSPACE / "cap" / cw / "meta.json"
        if meta_path.exists():
            try:
                name = json.loads(meta_path.read_text(encoding="utf-8")).get("courseName")
                d = MEDIA / name
                if d.is_dir() and find_mp4(d):
                    hit = d
            except Exception:
                hit = None
        # 回退：标题关键词模糊匹配
        if hit is None:
            core = re.sub("|".join(TEACHERS) + r"|\d\.?\d*学时", "", it["title"])
            core = norm(core)
            for k, d in local_dirs.items():
                if core[:6] in k or k[:6] in core:
                    hit = d
                    break
        if hit is None:
            raise SystemExit(f"未匹配本地目录: {it['title']}")
        mp4 = find_mp4(hit)
        if not mp4:
            raise SystemExit(f"缺成品 mp4: {hit}")
        items.append({
            "cw": str(it["courseWareId"]),
            "teacher": it["teacher"],
            "local_dir": hit,
            "mp4": mp4[0],
            "remote_name": mp4[0].name,
        })
    return items


def already_uploaded(remote_dir: str, remote_name: str, size: int, token: str) -> bool:
    try:
        siblings = bu.list_raw(remote_dir, token)
    except Exception:
        return False
    for it in siblings:
        if it["server_filename"] == remote_name:
            return int(it.get("size", 0)) == size
    return False


def append_state(rec: dict):
    STATE.parent.mkdir(parents=True, exist_ok=True)
    with open(STATE, "a", encoding="utf-8") as f:
        f.write(json.dumps(rec, ensure_ascii=False) + "\n")


def load_finalized() -> set:
    """压缩已成功判定（done/noshrink）、文件已锁定不再变的成品相对路径集合。"""
    finalized = set()
    if COMPRESS_STATE.exists():
        for ln in COMPRESS_STATE.read_text(encoding="utf-8").splitlines():
            if not ln.strip():
                continue
            try:
                rec = json.loads(ln)
                if rec.get("status") in ("done", "noshrink"):
                    finalized.add(rec.get("file"))
            except Exception:
                pass
    return finalized


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default=DEFAULT_ROOT)
    ap.add_argument("--only", help="只传指定 courseWareId")
    ap.add_argument("--finalized-only", action="store_true",
                    help="只传压缩已判定定稿（done/noshrink）的课，未压完的跳过")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    items = build_items()
    if args.only:
        items = [x for x in items if x["cw"] == args.only]
    if args.finalized_only:
        finalized = load_finalized()
        items = [x for x in items
                 if str(x["mp4"].relative_to(MEDIA)) in finalized]
    if not items:
        sys.exit("无待传课程")

    print(f"目标根: {args.root}")
    for x in items:
        remote_dir = f"{args.root}/{x['teacher']}"
        remote_file = f"{remote_dir}/{x['remote_name']}"
        size = x["mp4"].stat().st_size
        print(f"  [{x['cw']}] {x['teacher']}  {size/1048576:.0f}MB  →  {remote_file}")

    if args.dry_run:
        print("\n[dry-run] 未实际上传。")
        return

    token = bu.get_token()
    done = skip = fail = 0
    t0 = time.time()
    for x in items:
        remote_dir = f"{args.root}/{x['teacher']}"
        remote_file = f"{remote_dir}/{x['remote_name']}"
        size = x["mp4"].stat().st_size
        try:
            if already_uploaded(remote_dir, x["remote_name"], size, token):
                skip += 1
                print(f"⏭️ 已存在且大小一致，跳过 {remote_file}")
                append_state({"t": time.strftime("%Y-%m-%d %H:%M:%S"), "cw": x["cw"],
                              "teacher": x["teacher"], "status": "skip", "size": size})
                continue
            bu.mkdir_p(remote_dir, token)
            bu.upload_file(str(x["mp4"]), remote_file, token)
            done += 1
            append_state({"t": time.strftime("%Y-%m-%d %H:%M:%S"), "cw": x["cw"],
                          "teacher": x["teacher"], "status": "done", "size": size})
        except Exception as e:
            fail += 1
            print(f"❌ 失败 {remote_file}: {e}")
            append_state({"t": time.strftime("%Y-%m-%d %H:%M:%S"), "cw": x["cw"],
                          "teacher": x["teacher"], "status": "fail", "err": str(e)})

    print(f"\n=== 上传结束：完成{done} 跳过{skip} 失败{fail} 用时{(time.time()-t0)/60:.1f}min ===")
    if fail:
        sys.exit(1)


if __name__ == "__main__":
    main()
