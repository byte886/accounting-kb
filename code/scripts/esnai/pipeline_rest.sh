#!/bin/bash
# 后台衔接流水线：等当前压缩实例退出 → 第二次幂等压缩（跳过已判定）→ 全量解码扫描
# 串行执行，避免编码与解码体检抢核；日志落工作区 pipeline_rest.log
#
# 环境变量（与仓内其它 esnai 脚本一致，缺省走仓内默认路径）：
#   ESNAI_WORKSPACE   工作区根（默认 REPO_ROOT/data/_workspace/esnai）
#   ESNAI_LOCAL_ROOT  成品媒体根（默认 REPO_ROOT/data/上海国家会计学院/资产评估）
set -u

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ESNAI_DIR="$SCRIPT_DIR"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
WORKSPACE="${ESNAI_WORKSPACE:-$REPO_ROOT/data/_workspace/esnai}"
mkdir -p "$WORKSPACE"
LOG="$WORKSPACE/pipeline_rest.log"

echo "[$(date '+%F %T')] 等待当前压缩实例退出..." >> "$LOG"
while pgrep -f compress_videos.py >/dev/null; do sleep 60; done
echo "[$(date '+%F %T')] 原实例已退出，启动第二次压缩（幂等跳过已判定）" >> "$LOG"
python3 "$ESNAI_DIR/compress_videos.py" >> "$LOG" 2>&1
echo "[$(date '+%F %T')] 第二次压缩结束，启动全量解码扫描" >> "$LOG"
python3 "$ESNAI_DIR/decode_check.py" >> "$LOG" 2>&1
echo "[$(date '+%F %T')] 全流程结束" >> "$LOG"
