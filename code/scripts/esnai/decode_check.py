#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
decode_check.py — esnai 成品 mp4 整段解码错误帧扫描（只读，不重编码）。

对每门成品跑 `ffmpeg -v error -i <file> -f null -`，全片解码并统计 error 级
报错行；结果追加 WORKSPACE/decode_check.jsonl。仅做可用性体检，不改动原片。

环境变量（与仓内其它 esnai 脚本一致）：
  ESNAI_LOCAL_ROOT  成品媒体根（默认 REPO_ROOT/data/上海国家会计学院/资产评估）
  ESNAI_WORKSPACE   工作区根（默认 REPO_ROOT/data/_workspace/esnai）

用法:
  python3 code/scripts/esnai/decode_check.py                # 全部成品
  python3 code/scripts/esnai/decode_check.py --only 10525  # 单门 cw
  python3 code/scripts/esnai/decode_check.py --report       # 只汇总既有结果
"""
import argparse
import json
import os
import pathlib
import re
import subprocess
import time

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
MEDIA = pathlib.Path(os.environ.get("ESNAI_LOCAL_ROOT") or REPO_ROOT / "data" / "上海国家会计学院" / "资产评估")
WORKSPACE = pathlib.Path(os.environ.get("ESNAI_WORKSPACE") or REPO_ROOT / "data" / "_workspace" / "esnai")
CAP = WORKSPACE / "cap"
STATE = WORKSPACE / "decode_check.jsonl"

ERR_RE = re.compile(r"error|invalid|corrupt|missing|broken|invalid nal", re.I)


def list_mp4():
    out = []
    for p in MEDIA.rglob("*.mp4"):
        if "raw" in p.relative_to(MEDIA).parts or p.name.startswith(".compress_tmp"):
            continue
        out.append(p)
    return sorted(out)


def cw_of(p: pathlib.Path) -> str:
    if not CAP.is_dir():
        return ""
    for mp in CAP.iterdir():
        meta = mp / "meta.json"
        if meta.exists():
            try:
                name = json.loads(meta.read_text(encoding="utf-8")).get("courseName")
                if name and p.parent.name == name:
                    return mp.name
            except Exception:
                pass
    return ""


def decode_one(p: pathlib.Path):
    t0 = time.time()
    proc = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(p), "-f", "null", "-"],
        capture_output=True, text=True, timeout=3600,
    )
    err_lines = [ln.strip() for ln in proc.stderr.splitlines() if ERR_RE.search(ln)]
    return {
        "sec": round(time.time() - t0, 1),
        "returncode": proc.returncode,
        "err_count": len(err_lines),
        "sample": err_lines[:3],
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="只扫指定 courseWareId")
    ap.add_argument("--report", action="store_true")
    args = ap.parse_args()

    items = list_mp4()
    if args.only:
        items = [p for p in items if cw_of(p) == args.only]

    if args.report:
        if STATE.exists():
            for ln in STATE.read_text().splitlines():
                if ln.strip():
                    r = json.loads(ln)
                    print(f"  {r['cw'] or '-':8} err={r['err_count']:3} rc={r['returncode']} {r['file'].split('/')[-1][:30]}")
        return

    STATE.parent.mkdir(parents=True, exist_ok=True)
    for p in items:
        cw = cw_of(p)
        print(f"▶ 扫描 {cw or '-'} {p.parent.name[:30]}")
        try:
            res = decode_one(p)
        except subprocess.TimeoutExpired:
            res = {"sec": -1, "returncode": -1, "err_count": -1, "sample": ["timeout"]}
        rec = {"t": time.strftime("%Y-%m-%d %H:%M:%S"), "cw": cw,
               "file": str(p.relative_to(MEDIA)), "size": p.stat().st_size, **res}
        with open(STATE, "a", encoding="utf-8") as f:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")
        print(f"  ✅ err={res['err_count']} rc={res['returncode']} {res['sec']}s")

    print("=== 解码扫描结束 ===")


if __name__ == "__main__":
    main()
