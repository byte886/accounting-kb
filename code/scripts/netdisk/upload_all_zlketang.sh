#!/bin/bash
# 之了课堂 8 门课 → 百度网盘上传（参照高顿结构 /apps/CPA课程归档/会计知识库/之了课堂/）
# 用法: bash upload_all.sh [--rate=2000k]
# 说明: 串行逐课上传；初级 2 门视频量大，可加 --rate 限速；断点续传（MD5 秒传+同名覆盖）
set -euo pipefail

ROOT="/Users/wenjiechen/Desktop/accounting-kb"
S="$ROOT/code/scripts/netdisk"
export BAIDU_ENC_PASS="$(tr -d '\r\n' < ~/.doubao/secrets/master.pass)"

RATE=""
for a in "$@"; do
  case "$a" in
    --rate=*) RATE="${a#--rate=}" ;;
  esac
done
[ -n "$RATE" ] && export BAIDU_UPLOAD_RATE="$RATE"

LOCAL_BASE="$ROOT/data/之了课堂"
REMOTE_BASE="/apps/CPA课程归档/会计知识库/之了课堂"

COURSES=(
  "CPA/审计（张恒超）"
  "CPA/税法（刘琪）"
  "CPA/财务成本管理（戚纯生）"
  "CPA/经济法（刘琪）"
  "CPA/公司战略与风险管理（张汶汶）"
  "CPA/会计（马勇）"
)

# 初级 2 门：只传文稿（原始资源/字幕 + 知识详解），视频等 H.265 重压完成后单独传（upload_zlketang_videos.sh）
PRIM_NAMES=("初级会计实务（马勇）" "初级经济法基础（马勇）")
for pn in "${PRIM_NAMES[@]}"; do
  if [ ! -d "$LOCAL_BASE/初级/$pn" ]; then continue; fi
  echo "================================================"
  echo ">>> 上传(初级文稿): $pn"
  echo "================================================"
  bash "$S/upload_course.sh" "$LOCAL_BASE/初级/$pn/原始资源/字幕" "$REMOTE_BASE/初级/$pn/原始资源/字幕" || echo "[WARN] $pn 字幕有失败项"
  bash "$S/upload_course.sh" "$LOCAL_BASE/初级/$pn/知识详解" "$REMOTE_BASE/初级/$pn/知识详解" || echo "[WARN] $pn 知识详解有失败项"
done

for c in "${COURSES[@]}"; do
  if [ ! -d "$LOCAL_BASE/$c" ]; then echo "跳过(目录不存在): $c"; continue; fi
  echo "================================================"
  echo ">>> 上传: $c"
  echo "================================================"
  bash "$S/upload_course.sh" "$LOCAL_BASE/$c" "$REMOTE_BASE/$c" || echo "[WARN] $c 有失败项"
done

echo ""
echo "=== 全部课程上传批次结束 ==="
