#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
verify_uploads.py — 核对已上传网盘的 esnai 成品 mp4 与本地是否一致。

校验层级：
  1. 存在性：远端讲师目录下是否有同名文件。
  2. 字节大小：远端 size == 本地 size（排除缺片/截断/重传成旧版）。
  3. --pull-md5：回拉云端副本到临时文件，与本地整体 MD5 逐字节比对（强校验，
     耗下行带宽与临时磁盘；远端 list 的 md5 字段是百度私有编码，不能直接与本地
     标准 MD5 对齐，故强校验需真实下载比对）。

注意：百度 list/filemetas 返回的 md5 为私有编码，非标准 hexdigest，本脚本不做
该字段与本地 MD5 的直接比对。

本地目录 / 清单来自 env：ESNAI_WORKSPACE（selected.json、cap/）、ESNAI_LOCAL_ROOT（成品 mp4 根），
口径与 upload_esnai.py 一致。

用法:
  BAIDU_ENC_PASS=<密码> python3 scripts/esnai/verify_uploads.py
  BAIDU_ENC_PASS=<密码> python3 scripts/esnai/verify_uploads.py --pull-md5
  BAIDU_ENC_PASS=<密码> python3 scripts/esnai/verify_uploads.py --only 10525
"""
import argparse
import hashlib
import json
import pathlib
import sys
import tempfile
import subprocess

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "netdisk"))
import baidu_upload as bu  # noqa: E402
import upload_esnai as ue  # noqa: E402

DEFAULT_ROOT = ue.DEFAULT_ROOT


def md5_file(p: pathlib.Path) -> str:
    h = hashlib.md5()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def remote_index(teacher: str, token: str, cache: dict) -> dict:
    if teacher not in cache:
        d = f"{DEFAULT_ROOT}/{teacher}"
        try:
            entries = bu.list_raw(d, token)
        except Exception as e:
            print(f"  ⚠️ 列目录失败 {d}: {e}")
            entries = []
        cache[teacher] = {it["server_filename"]: it for it in entries}
    return cache[teacher]


def pull_remote_md5(fs_id: int, token: str) -> str | None:
    """经 dlink 回拉云端文件到临时文件，返回整体 MD5；失败返回 None。"""
    try:
        meta = bu.curl_api(
            "https://pan.baidu.com/rest/2.0/xpan/multimedia",
            {"method": "filemetas", "access_token": token},
            {"fsids": json.dumps([int(fs_id)]), "dlink": "1"},
        )
        lst = meta.get("list") or []
        if not lst or not lst[0].get("dlink"):
            return None
        dlink = lst[0]["dlink"]
        tmp = tempfile.NamedTemporaryFile(suffix=".mp4", delete=False)
        tmp.close()
        url = f"{dlink}&access_token={token}"
        subprocess.run(["curl", "-s", "-L", "-o", tmp.name, url],
                       capture_output=True, timeout=3600)
        digest = md5_file(pathlib.Path(tmp.name))
        pathlib.Path(tmp.name).unlink(missing_ok=True)
        return digest
    except Exception:
        return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="只核对指定 courseWareId")
    ap.add_argument("--pull-md5", action="store_true",
                    help="回拉云端副本做整体 MD5 强校验（慢，占下行带宽）")
    args = ap.parse_args()

    items = ue.build_items()
    if args.only:
        items = [x for x in items if x["cw"] == args.only]

    token = bu.get_token()
    cache: dict = {}
    missing = size_bad = md5_bad = ok = 0

    print(f"目标根: {DEFAULT_ROOT}\n")
    for x in items:
        local = x["mp4"]
        local_size = local.stat().st_size
        remote_dir = f"{DEFAULT_ROOT}/{x['teacher']}"
        remote_path = f"{remote_dir}/{x['remote_name']}"
        idx = remote_index(x["teacher"], token, cache)
        entry = idx.get(x["remote_name"])

        if entry is None:
            print(f"❌ [缺] {x['cw']} {x['teacher']} 本地{local_size/1048576:.0f}MB 远端无: {x['remote_name']}")
            missing += 1
            continue

        remote_size = int(entry.get("size", 0))
        if remote_size != local_size:
            print(f"⚠️  [大小不符] {x['cw']} {x['teacher']} 本地{local_size} 远端{remote_size} {x['remote_name']}")
            size_bad += 1
            continue

        line = f"✅ [大小一致] {x['cw']} {x['teacher']} {local_size/1048576:.0f}MB"
        if args.pull_md5:
            local_md5 = md5_file(local)
            remote_md5 = pull_remote_md5(entry["fs_id"], token)
            if remote_md5 is None:
                line += " （回拉失败，未做MD5比对）"
            elif remote_md5 == local_md5:
                line += " MD5一致"
            else:
                line += f" MD5不符! 本地{local_md5} 远端{remote_md5}"
                md5_bad += 1
        print(line)
        ok += 1

    print(f"\n=== 核对结束：一致 {ok}，缺失 {missing}，大小不符 {size_bad}"
          + (f"，MD5不符 {md5_bad}" if args.pull_md5 else "") + " ===")
    if missing or size_bad or md5_bad:
        sys.exit(1)


if __name__ == "__main__":
    main()
