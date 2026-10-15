#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""根据 verify_netdisk_final.py 的核验日志，只补传网盘缺失的文件（高效批量版）。
用法: BAIDU_ENC_PASS=<主密码> python3 upload_missing.py <课程根> <网盘根> <vf日志目录>
  - 课程根: data/之了课堂/CPA（本地规范课程根）
  - 网盘根: /apps/CPA课程归档/会计知识库/之了课堂/CPA（网盘规范课程根）
  - vf日志目录: 存放 vf_<课名>.log 的目录（如 /tmp）
每门先 mkdir_p 缺失的目录，再 upload_file 缺失的文件；全部复用单进程 token。
"""
import glob
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import baidu_upload as bu


def parse_log(log_path, local_root, remote_root):
    """解析 vf log -> (mkdir_paths, upload_pairs)。"""
    text = open(log_path, encoding="utf-8").read()
    mkdirs, uploads = [], []

    # 目录缺失: [目录缺失-网盘] <dir>: 本地有但网盘无: ['sub1', ...]
    for m in re.finditer(r"\[目录缺失-网盘\] ([^:]+): 本地有但网盘无: \[(.*?)\]", text, re.S):
        parent, subs = m.group(1), m.group(2)
        for s in re.findall(r"'([^']+)'", subs):
            rel = f"{parent}/{s}"
            mkdirs.append(rel)
            # 该子目录下的文件会在文件缺失条目中单独列出；目录本身也需创建

    # 文件缺失: [文件缺失-网盘] <dir>: 本地有但网盘无: ['f1', ...]
    for m in re.finditer(r"\[文件缺失-网盘\] ([^:]+): 本地有但网盘无: \[(.*?)\]", text, re.S):
        parent, files = m.group(1), m.group(2)
        for fn in re.findall(r"'([^']+)'", files):
            rel = f"{parent}/{fn}"
            lp = os.path.join(local_root, rel)
            if not os.path.isfile(lp):
                print(f"  [警告] 本地文件不存在: {lp}", file=sys.stderr)
                continue
            uploads.append((rel, lp))
    return mkdirs, uploads


def main():
    local_root = sys.argv[1]
    remote_root = sys.argv[2]
    log_path = sys.argv[3]
    token = bu.get_token()

    course = os.path.basename(log_path)[3:-4]  # vf_<课名>.log -> <课名>
    mkdirs, uploads = parse_log(log_path, local_root, remote_root)
    if not mkdirs and not uploads:
        print(f"[{course}] 无缺失，跳过")
        return
    print(f"[{course}] 目录缺失 {len(mkdirs)}、文件缺失 {len(uploads)}，开始补传")
    t0 = time.time()
    for rel in mkdirs:
        try:
            bu.mkdir_p(f"{remote_root}/{rel}", token)
        except BaseException as e:
            print(f"  [mkdir失败] {rel}: {e}", file=sys.stderr)
    failed = []
    for rel, lp in uploads:
        try:
            bu.upload_file(lp, f"{remote_root}/{rel}", token)
            print(f"  [上传成功] {rel}")
        except BaseException as e:  # 含 SystemExit：分片失败 sys.exit(1) 不得中断整批
            print(f"  [上传失败] {rel}: {e}", file=sys.stderr)
            failed.append(rel)
    if failed:
        with open("/tmp/upload_failed.txt", "a", encoding="utf-8") as f:
            for rel in failed:
                f.write(f"{remote_root}/{rel}\n")
        print(f"[{course}] 失败 {len(failed)} 个，已记录 /tmp/upload_failed.txt")
    print(f"[{course}] 补传完成: mkdir {len(mkdirs)}、upload {len(uploads)-len(failed)} 成功/{len(failed)} 失败，耗时 {time.time()-t0:.0f}s")


if __name__ == "__main__":
    main()
