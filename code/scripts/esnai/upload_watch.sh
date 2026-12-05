#!/bin/bash
# 定稿即传后台流水线：等当前上传实例退出后，周期扫描压缩已定稿课程并补传；
# 已传且大小一致的自动跳过；成功+跳过达到 TOTAL 门即退出。上传失败下一轮先刷新 token。
#
# 环境变量（与仓内其它 esnai 脚本一致，缺省走仓内默认路径）：
#   ESNAI_WORKSPACE   工作区根（默认 REPO_ROOT/data/_workspace/esnai）
#   ESNAI_LOCAL_ROOT  成品媒体根（默认 REPO_ROOT/data/上海国家会计学院/资产评估）
#   BAIDU_ENC_PASS   网盘凭证主密码（不写死）
set -u

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ESNAI_DIR="$SCRIPT_DIR"
NETDISK_DIR="$(cd "$SCRIPT_DIR/../netdisk" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
WORKSPACE="${ESNAI_WORKSPACE:-$REPO_ROOT/data/_workspace/esnai}"
LOG="$WORKSPACE/upload_watch.log"
TOTAL="${TOTAL:-20}"
export BAIDU_ENC_PASS="${BAIDU_ENC_PASS:-}"

mkdir -p "$WORKSPACE"

count_archived() {
  WORKSPACE="$WORKSPACE" python3 -c "
import json,os,sys
f=os.environ['WORKSPACE']+'/upload_state.jsonl'
if not os.path.exists(f):
    print(0); raise SystemExit
cw=set()
for l in open(f):
    if l.strip():
        r=json.loads(l)
        if r.get('status') in ('done','skip'):
            cw.add(r.get('cw'))
print(len(cw))
" 2>/dev/null
}

# 等待已有上传实例退出，避免并发上传
while pgrep -f "upload_esnai.py" >/dev/null; do sleep 30; done

i=1
while [ "$i" -le 72 ]; do
  echo "[$(date '+%F %T')] 轮询补传定稿（第 $i 轮）" >> "$LOG"
  python3 "$ESNAI_DIR/upload_esnai.py" --finalized-only >> "$LOG" 2>&1
  rc=$?
  ok=$(count_archived)
  ok=${ok:-0}
  echo "[$(date '+%F %T')] 已归档 ${ok}/${TOTAL}（本轮退出码 $rc）" >> "$LOG"
  if [ "$ok" -ge "$TOTAL" ]; then
    echo "[$(date '+%F %T')] 全部上传完成" >> "$LOG"
    break
  fi
  if [ "$rc" -ne 0 ]; then
    echo "[$(date '+%F %T')] 本轮上传异常，刷新 token 后下一轮重试" >> "$LOG"
    python3 "$NETDISK_DIR/baidu_refresh.py" >> "$LOG" 2>&1
  fi
  sleep 600
  i=$((i+1))
done
echo "[$(date '+%F %T')] 补传轮询结束" >> "$LOG"
