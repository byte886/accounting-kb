#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
baidu_refresh.py — 用 refresh_token 刷新百度网盘 access_token，并回写加密凭证密文（通用工具）。

凭证密文格式：openssl AES-256-CBC / pbkdf2 / base64，JSON 含 app_key、secret_key、
access_token、refresh_token、expires_in、obtained_at 等。

用法：
  BAIDU_ENC_PASS=<主密码> python3 code/scripts/netdisk/baidu_refresh.py
  # 可选：BAIDU_CRED_FILE=<源密文> 覆盖默认读取位置；BAIDU_CRED_OUT=<回写路径>（默认回写源文件）

说明：
  - 源密文解析顺序：BAIDU_CRED_FILE > 仓根 .secrets/baidu_credentials.enc。
  - 回写目标：BAIDU_CRED_OUT，未设置则回写源文件。
  - refresh_token 每次刷新可能轮换；旧 rt 一旦轮换即作废，必须回写新值。
"""
import json
import os
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_CRED = REPO_ROOT / ".secrets" / "baidu_credentials.enc"
TOKEN_URL = "https://openapi.baidu.com/oauth/2.0/token"


def decrypt(enc_path: Path, password: str) -> dict:
    r = subprocess.run(
        ["openssl", "enc", "-aes-256-cbc", "-d", "-pbkdf2",
         "-pass", f"pass:{password}", "-base64", "-in", str(enc_path)],
        capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit(f"解密失败（密码错误或密文损坏）: {r.stderr.strip()}")
    return json.loads(r.stdout)


def encrypt(creds: dict, out_path: Path, password: str):
    out_path.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(creds, ensure_ascii=False).encode("utf-8")
    r = subprocess.run(
        ["openssl", "enc", "-aes-256-cbc", "-pbkdf2",
         "-pass", f"pass:{password}", "-base64", "-out", str(out_path)],
        input=payload, capture_output=True)
    if r.returncode != 0:
        sys.exit(f"加密写回失败: {r.stderr.decode().strip()}")


def main():
    password = os.environ.get("BAIDU_ENC_PASS", "")
    if not password:
        sys.exit("缺少环境变量 BAIDU_ENC_PASS")

    src = Path(os.environ["BAIDU_CRED_FILE"]) if os.environ.get("BAIDU_CRED_FILE") else DEFAULT_CRED
    out = Path(os.environ.get("BAIDU_CRED_OUT") or src)
    if not src.exists():
        sys.exit(f"未找到凭证密文: {src}")

    creds = decrypt(src, password)
    print(f"读取凭证: {src.name}  账号={creds.get('baidu_name')} 沙箱={creds.get('sandbox_path')}")

    data = urllib.parse.urlencode({
        "grant_type": "refresh_token",
        "refresh_token": creds["refresh_token"],
        "client_id": creds["app_key"],
        "client_secret": creds["secret_key"],
    }).encode()
    req = urllib.request.Request(TOKEN_URL, data=data)
    try:
        resp = urllib.request.urlopen(req, timeout=20)
        out_json = json.loads(resp.read().decode())
    except Exception as e:
        sys.exit(f"刷新请求异常: {e}")

    if "access_token" not in out_json:
        sys.exit(f"刷新失败: {out_json}")

    creds["access_token"] = out_json["access_token"]
    creds["refresh_token"] = out_json.get("refresh_token", creds["refresh_token"])
    creds["expires_in"] = out_json.get("expires_in", 2592000)
    creds["obtained_at"] = time.time()

    encrypt(creds, out, password)

    # 回读校验
    check = decrypt(out, password)
    if not check.get("access_token"):
        sys.exit("回写后校验失败：无 access_token")
    rotated = out_json.get("refresh_token") is not None
    print(f"✅ 刷新成功，已写回 {out}")
    print(f"   新 token 长度={len(check['access_token'])} 有效期={check['expires_in']//3600}h "
          f"refresh_token={'已轮换' if rotated else '未变'}")


if __name__ == "__main__":
    main()
