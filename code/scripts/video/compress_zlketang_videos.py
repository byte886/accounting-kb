#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
compress_zlketang_videos.py — 之了课堂初级课视频批量 H.265 重压（参照知识库工作流参数）

背景：之了课堂初级课视频由 download_video.js 用 ffmpeg -c copy 原样合并为 H.264 720p
（未重压，215 讲约 14.3GB）。本脚本按与高顿工作流完全一致的参数重压为 H.265：
  libx265 / CRF30 / preset fast / AAC 96k / hvc1 / faststart
目标"课件文字清晰、体积大幅下降"（预计降到 5-6GB）。

设计（与 compress_ep3_videos.py 同构）：
  - 幂等：压前 ffprobe 读 v:0 编码，已是 hevc 直接 skip；只有 h264（及其它非 hevc）才压。可任意重跑。
  - 安全替换：先压到同目录 .compress_tmp__<名>.mp4，验证（可解析/hevc/分辨率不变/时长容差 max(3s,0.1%)）
    通过后 os.replace 同名覆盖；验证失败删临时文件、保留原片、记 failed 不中断。
  - 断点续跑：结果追加 compress_state.jsonl，重跑 hevc 即跳过，天然续跑。
  - 全局单实例：fcntl.flock 锁，防误开第二个抢核。
  - 单实例吃满逻辑核（x265 内部多线程），不开第二个 ffmpeg。

用法：
  python3 compress_zlketang_videos.py --dry-run          # 只扫描列出待压/已压
  python3 compress_zlketang_videos.py --limit 3          # 只压前 3 个（试跑）
  python3 compress_zlketang_videos.py --crf 30           # 指定质量（默认 30）
  python3 compress_zlketang_videos.py --report           # 只看进度报告
  python3 compress_zlketang_videos.py                    # 全量（配 nohup 后台）
"""
import argparse, fcntl, json, os, subprocess, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]          # <repo>（code/scripts/video → 上3级）
PRIM = ROOT / "data" / "之了课堂" / "初级"
STATE_DIR = ROOT / "data" / "_workspace" / "_account" / "zlketang"
LOCK = STATE_DIR / "compress.lock"
STATE_JSONL = STATE_DIR / "compress_state.jsonl"
LOG = STATE_DIR / "compress_video.log"

TMP_PREFIX = ".compress_tmp__"
CRF = 30
PRESET = "fast"
AUDIO_BITRATE = "96k"
DUR_TOL_S = 3
DUR_TOL_PCT = 0.001


def log(msg: str):
    line = f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {msg}"
    print(line, flush=True)
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    with open(LOG, "a", encoding="utf-8") as f:
        f.write(line + "\n")


def probe(path: str):
    """返回 {codec, width, height, duration} 或 None"""
    try:
        r = subprocess.run(["ffprobe", "-v", "error",
                            "-select_streams", "v:0",
                            "-show_entries", "stream=codec_name,width,height:format=duration",
                            "-of", "json", path], capture_output=True, text=True, timeout=60)
        d = json.loads(r.stdout)
        st = d.get("streams", [{}])[0]
        dur = float(d.get("format", {}).get("duration", 0) or 0)
        return {"codec": st.get("codec_name"), "width": st.get("width"), "height": st.get("height"), "duration": dur}
    except Exception:
        return None


def load_state():
    st = {}
    if STATE_JSONL.exists():
        for line in open(STATE_JSONL, encoding="utf-8"):
            try:
                r = json.loads(line)
                st[r["path"]] = r
            except Exception:
                pass
    return st


def collect_videos():
    """扫描初级 2 门课视频目录下所有 *.mp4（排除 .compress_tmp__*）"""
    vids = []
    for sub in sorted(PRIM.iterdir()) if PRIM.exists() else []:
        vdir = sub / "原始资源" / "视频"
        if not vdir.is_dir():
            continue
        for f in sorted(vdir.rglob("*.mp4")):
            if f.name.startswith(TMP_PREFIX):
                continue
            vids.append(f)
    return vids


def compress_one(path: Path, crf: int, state: dict):
    rel = str(path)
    if rel in state and state[rel].get("status") == "ok":
        log(f"SKIP(已压) {rel}")
        return
    info = probe(str(path))
    if not info:
        with open(STATE_JSONL, "a", encoding="utf-8") as f:
            f.write(json.dumps({"path": rel, "status": "failed", "reason": "probe_error", "ts": time.time()}) + "\n")
        log(f"FAIL(无法解析) {rel}")
        return
    if info["codec"] == "hevc":
        with open(STATE_JSONL, "a", encoding="utf-8") as f:
            f.write(json.dumps({"path": rel, "status": "ok", "codec": "hevc", "skip": "already_hevc", "ts": time.time()}) + "\n")
        log(f"SKIP(已hevc) {rel}")
        return

    tmp = path.with_name(TMP_PREFIX + path.name)
    cmd = ["ffmpeg", "-y", "-i", str(path),
           "-c:v", "libx265", "-preset", PRESET, "-crf", str(crf),
           "-tag:v", "hvc1", "-c:a", "aac", "-b:a", AUDIO_BITRATE,
           "-movflags", "+faststart", str(tmp)]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=3600)
    if r.returncode != 0 or not tmp.exists():
        if tmp.exists():
            tmp.unlink()
        with open(STATE_JSONL, "a", encoding="utf-8") as f:
            f.write(json.dumps({"path": rel, "status": "failed", "reason": "ffmpeg_err", "ts": time.time()}) + "\n")
        log(f"FAIL(压缩失败) {rel}")
        return

    # 验证
    ni = probe(str(tmp))
    ok = ni and ni["codec"] == "hevc" and ni["width"] == info["width"] and ni["height"] == info["height"] \
        and abs(ni["duration"] - info["duration"]) <= max(DUR_TOL_S, info["duration"] * DUR_TOL_PCT)
    if not ok:
        tmp.unlink()
        with open(STATE_JSONL, "a", encoding="utf-8") as f:
            f.write(json.dumps({"path": rel, "status": "failed", "reason": f"verify({ni})", "ts": time.time()}) + "\n")
        log(f"FAIL(验证不过) {rel}")
        return

    old_size = path.stat().st_size
    tmp.replace(path)  # 同名替换，保留原文件名
    new_size = path.stat().st_size
    with open(STATE_JSONL, "a", encoding="utf-8") as f:
        f.write(json.dumps({"path": rel, "status": "ok", "codec": "hevc",
                            "size_before": old_size, "size_after": new_size, "ts": time.time()}) + "\n")
    log(f"OK {rel} {old_size/1024/1024:.0f}MB -> {new_size/1024/1024:.0f}MB")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--report", action="store_true")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--crf", type=int, default=CRF)
    args = ap.parse_args()

    if not PRIM.exists():
        log(f"[FAIL] 初级目录不存在: {PRIM}")
        sys.exit(1)

    vids = collect_videos()
    state = load_state()
    todo = [v for v in vids if str(v) not in state or state[str(v)].get("status") != "ok"]
    done = len(vids) - len(todo)
    log(f"扫描: 共 {len(vids)} 视频, 已压 {done}, 待压 {len(todo)}")

    if args.dry_run or args.report:
        for v in todo[:10]:
            log(f"  待压: {v.relative_to(ROOT)}")
        return

    # 全局单实例锁
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    lock_f = open(LOCK, "w")
    try:
        fcntl.flock(lock_f, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        log("[FAIL] 已有压缩实例在跑，退出")
        sys.exit(1)

    n = 0
    for v in todo:
        compress_one(v, args.crf, state)
        n += 1
        if args.limit and n >= args.limit:
            log(f"达到 --limit {args.limit}，停止")
            break
    log("压缩批次结束")


if __name__ == "__main__":
    main()
