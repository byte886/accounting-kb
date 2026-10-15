#!/bin/bash
# download_all_subtitles.sh — 批量下载 7 门课字幕（10572 已下过）
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$DIR"

CATALOGS=(
  "catalog_10495_y2026_t518.json"
  "catalog_10511_y2026_t29.json"
  "catalog_10509_y2026_t2.json"
  "catalog_10513_y2026_t29.json"
  "catalog_10515_y2026_t578.json"
  "catalog_10493_y2026_t1.json"
  "catalog_10573_y2026_t1.json"
)
OUTS=(
  "raw/10495_2026_518"
  "raw/10511_2026_29"
  "raw/10509_2026_2"
  "raw/10513_2026_29"
  "raw/10515_2026_578"
  "raw/10493_2026_1"
  "raw/10573_2026_1"
)

for i in "${!CATALOGS[@]}"; do
  echo ">>> 字幕下载: ${CATALOGS[$i]} -> ${OUTS[$i]}"
  node download_subtitles2.js "${CATALOGS[$i]}" "${OUTS[$i]}" 2>&1 || true
done
echo "=== 全部完成 ==="
