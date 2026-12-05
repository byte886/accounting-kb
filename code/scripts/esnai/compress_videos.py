#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
compress_videos.py — esnai 资产评估课程批量 H.265 重压（幂等 / 断点续跑 / 全局单实例）

背景：12 门课程由 merge_course.js 用 -c copy 原样封装为 H.264 1080P 成品 mp4（未重压）。
本脚本把仍是 H.264 的成品用与高顿 compress_ep3_videos.py 一致的参数重压为 H.265
（libx265 / CRF30 / preset fast / AAC 96k / hvc1 / faststart），目标"课件文字清晰、体积下降"。

设计要点：
  - 扫描根 data/上海国家会计学院/资产评估/，只收每个课程目录根部的成品 mp4（排除 raw/ 与临时文件）。
  - 幂等：压前 ffprobe 读 v:0 编码，已是 hevc 直接 skip；可任意重跑。
  - 安全替换：先压到同目录 .compress_tmp__<名>.mp4，验证（可解析/hevc/分辨率不变/时长容差）
    通过后才 os.replace 同名覆盖；验证失败删临时文件、保留原文件、记 failed，不中断后续。
  - 全局单实例：fcntl.flock 占用 workspace/compress/compress.lock。
  - 断点续跑：每个文件结果追加 workspace/compress/compress_state.jsonl。

用法：
  python3 scripts/esnai/compress_videos.py --dry-run          # 只扫描列出待压/已压
  python3 scripts/esnai/compress_videos.py --limit 1          # 只压 1 个（试跑）
  python3 scripts/esnai/compress_videos.py                    # 全量（应配 nohup 后台）
  python3 scripts/esnai/compress_videos.py --report           # 只看进度报告
"""
import argparse, fcntl, json, os, shutil, subprocess, sys, time
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
MEDIA_ROOT = Path(os.environ.get("ESNAI_LOCAL_ROOT") or REPO_ROOT / "data" / "上海国家会计学院" / "资产评估")
WORKSPACE = Path(os.environ.get("ESNAI_WORKSPACE") or REPO_ROOT / "data" / "_workspace" / "esnai")
STATE_DIR = WORKSPACE / "compress"
LOG_DIR = STATE_DIR / "logs"
LOCK = STATE_DIR / "compress.lock"
STATE_JSONL = STATE_DIR / "compress_state.jsonl"
LOG = LOG_DIR / "compress.log"
TMP_PREFIX = ".compress_tmp__"


def log(msg: str):
    line = f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {msg}"
    print(line, flush=True)
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    with open(LOG, "a", encoding="utf-8") as f:
        f.write(line + "\n")


def run(cmd, **kw):
    return subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, **kw)


def probe(path: Path):
    """返回 (vcodec,width,height,duration_sec)。"""
    r = run(["ffprobe", "-v", "error", "-select_streams", "v:0",
             "-show_entries", "stream=codec_name,width,height",
             "-show_entries", "format=duration",
             "-of", "default=noprint_wrappers=1", str(path)])
    codec = w = h = None
    dur = 0.0
    for ln in r.stdout.splitlines():
        if ln.startswith("codec_name="):
            codec = ln.split("=", 1)[1]
        elif ln.startswith("width="):
            w = int(ln.split("=", 1)[1])
        elif ln.startswith("height="):
            h = int(ln.split("=", 1)[1])
        elif ln.startswith("duration="):
            try:
                dur = float(ln.split("=", 1)[1])
            except ValueError:
                pass
    return codec, w, h, dur


def collect():
    """返回排序后的成品 mp4 列表：课程目录根部、非 raw、非临时。"""
    out = []
    for p in MEDIA_ROOT.rglob("*.mp4"):
        if p.name.startswith(TMP_PREFIX):
            continue
        rel = p.relative_to(MEDIA_ROOT)
        if "raw" in rel.parts:
            continue
        parts = rel.parts
        # 成品在课程目录根部，或落在「原始资源/videos/」下
        if p.parent.parent == MEDIA_ROOT or ("原始资源" in parts and "videos" in parts):
            out.append(p)
    return sorted(out, key=lambda x: x.stat().st_size)


def encode_one(src: Path, crf: int, preset: str, cores: int):
    tmp = src.with_name(TMP_PREFIX + src.name)
    if tmp.exists():
        tmp.unlink()
    cmd = ["ffmpeg", "-y", "-i", str(src),
           "-map", "0:v:0", "-map", "0:a:0?",
           "-c:v", "libx265", "-crf", str(crf), "-preset", preset,
           "-x265-params", f"pools={cores}:frame-threads=4:wpp=1",
           "-c:a", "aac", "-b:a", "96k",
           "-tag:v", "hvc1", "-movflags", "+faststart", str(tmp)]
    env = dict(os.environ, COMPRESS_NONINTERACTIVE="1")
    r = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                       text=True, env=env)
    if r.returncode != 0:
        if tmp.exists():
            tmp.unlink()
        return False, "ffmpeg失败: " + r.stderr[-400:]
    ic, iw, ih, idur = probe(src)
    oc, ow, oh, odur = probe(tmp)
    if oc != "hevc":
        tmp.unlink()
        return False, f"输出非hevc({oc})"
    if (iw, ih) != (ow, oh):
        tmp.unlink()
        return False, f"分辨率变化 {iw}x{ih}->{ow}x{oh}"
    tol = max(3.0, idur * 0.001)
    if abs(idur - odur) > tol:
        tmp.unlink()
        return False, f"时长偏差 {idur:.1f}->{odur:.1f} (tol {tol:.1f})"
    if not tmp.exists() or tmp.stat().st_size < 100_000:
        tmp.unlink()
        return False, "输出过小/缺失"
    # 省空间保护：重压没有变小就不替换，保留原片（避免低码率源 CRF 重压反增）
    if tmp.stat().st_size >= src.stat().st_size:
        tmp.unlink()
        return "noshrink", {"in_codec": ic, "dur": round(idur, 1), "wh": f"{iw}x{ih}"}
    os.replace(tmp, src)
    return True, {"in_codec": ic, "dur": round(idur, 1),
                  "out_dur": round(odur, 1), "wh": f"{ow}x{oh}"}


def append_state(rec: dict):
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    with open(STATE_JSONL, "a", encoding="utf-8") as f:
        f.write(json.dumps(rec, ensure_ascii=False) + "\n")


def load_done_set() -> set:
    """已成功判定（done / noshrink）的文件相对路径集合；fail 不纳入，允许重试。"""
    done = set()
    if STATE_JSONL.exists():
        for ln in STATE_JSONL.read_text(encoding="utf-8").splitlines():
            if not ln.strip():
                continue
            try:
                rec = json.loads(ln)
                if rec.get("status") in ("done", "noshrink"):
                    done.add(rec.get("file"))
            except Exception:
                pass
    return done


def report(files):
    n_hevc = n_h264 = n_other = 0
    sum_in = 0
    for p in files:
        c, _, _, _ = probe(p)
        sz = p.stat().st_size
        if c == "hevc":
            n_hevc += 1
        elif c == "h264":
            n_h264 += 1
            sum_in += sz
        else:
            n_other += 1
    log(f"扫描 {len(files)}：已压hevc {n_hevc}，待压h264 {n_h264}（{sum_in/1e9:.2f}GB），其它 {n_other}")
    return n_h264


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--crf", type=int, default=30)
    ap.add_argument("--preset", default="fast")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--report", action="store_true")
    ap.add_argument("--min-free-gb", type=float, default=50)
    ap.add_argument("--jobs", type=int, default=0, help="x265 pools 线程数，0=全部逻辑核")
    args = ap.parse_args()

    files = collect()
    done_set = load_done_set()
    log(f"扫描到成品 mp4 共 {len(files)}（按体量从小到大），已判定 {len(done_set)} 门跳过")

    if args.report or args.dry_run:
        report(files)
        return

    STATE_DIR.mkdir(parents=True, exist_ok=True)
    lf = open(LOCK, "w")
    try:
        fcntl.flock(lf, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        log("❌ 已有一个压缩实例在跑（compress.lock 被占），退出。")
        sys.exit(2)

    cores = args.jobs if args.jobs and args.jobs > 0 else (os.cpu_count() or 8)
    log(f"x265 pools={cores}（逻辑核 {os.cpu_count()}）")
    done = fail = skip = noshrink = 0
    t0 = time.time()
    for p in files:
        c, w, h, dur = probe(p)
        if c == "hevc":
            skip += 1
            continue
        if str(p.relative_to(MEDIA_ROOT)) in done_set:
            skip += 1
            continue
        free_gb = shutil.disk_usage(str(p)).free / 1e9
        if free_gb < args.min_free_gb:
            log(f"⛔ 剩余磁盘 {free_gb:.0f}GB < {args.min_free_gb}GB，暂停（已处理{done+fail}）")
            break
        in_sz = p.stat().st_size
        log(f"▶ 压缩 {p.parent.name}/{p.name} {c} {w}x{h} {in_sz/1e6:.0f}MB {dur/60:.1f}min")
        ts = time.time()
        ok, info = encode_one(p, args.crf, args.preset, cores)
        cost = time.time() - ts
        if ok == "noshrink":
            noshrink += 1
            log(f"⏭️ 重压未缩小，保留原片 {in_sz/1e6:.0f}MB 用时{cost/60:.1f}min")
            append_state({"t": time.strftime("%Y-%m-%d %H:%M:%S"),
                          "file": str(p.relative_to(MEDIA_ROOT)), "status": "noshrink",
                          "in_mb": round(in_sz / 1e6, 1)})
        elif ok is True:
            out_sz = p.stat().st_size
            ratio = out_sz / in_sz if in_sz else 0
            done += 1
            log(f"✅ 完成 {out_sz/1e6:.0f}MB (原{in_sz/1e6:.0f}MB, {ratio*100:.0f}%) 用时{cost/60:.1f}min")
            append_state({"t": time.strftime("%Y-%m-%d %H:%M:%S"),
                          "file": str(p.relative_to(MEDIA_ROOT)), "status": "done",
                          "in_mb": round(in_sz / 1e6, 1), "out_mb": round(out_sz / 1e6, 1),
                          "ratio": round(ratio, 3), "sec": round(cost, 1),
                          **(info if isinstance(info, dict) else {})})
        else:
            fail += 1
            log(f"❌ 失败 {p}: {info}")
            append_state({"t": time.strftime("%Y-%m-%d %H:%M:%S"),
                          "file": str(p.relative_to(MEDIA_ROOT)), "status": "fail", "err": str(info)})
        if args.limit and (done + fail + noshrink) >= args.limit:
            log(f"达到 --limit {args.limit}，停止试跑。")
            break

    log(f"=== 本轮结束：新压{done} 重压未缩小{noshrink} 跳过(已hevc){skip} 失败{fail} 总用时{(time.time()-t0)/60:.1f}min ===")
    if fail:
        log(f"⚠️ 有 {fail} 个失败，见 {STATE_JSONL} status=fail；重跑本脚本会自动重试。")
        sys.exit(1)


if __name__ == "__main__":
    main()
