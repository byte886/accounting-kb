# esnai（上海国家会计学院远程教育网）采集脚本

> **文档类型**：Reference（参考资料 — 脚本说明）
> **更新频率**：脚本新增/参数变更时
> **维护者**：AI自动维护

> 平台：`ce.esnai.net`（上海国家会计学院远程教育网）。本目录为该站点专用脚本；播放器走 polyv `.pdx` 加密清单，专用解密库在 `polyv/`。浏览器连接复用通用件 `../cdp/connect_browser.js`，网盘上传复用通用库 `../netdisk/baidu_upload.py`，不重复拷贝。

## 路径与凭证（不写死绝对路径）

- 成品目录：`ESNAI_LOCAL_ROOT`（默认仓内 `data/上海国家会计学院/资产评估`）；成品 mp4 落在 `<课程>/原始资源/videos/` 子层级
- 采集/状态工作区：`ESNAI_WORKSPACE`（默认仓内 `data/_workspace/esnai`）
- 登录证件号/身份证：`ESNAI_CERT` / `ESNAI_IDCARD`；网盘凭证：`BAIDU_ENC_PASS`。均走环境变量，不落盘。

## 脚本清单

| 脚本 | 用途 | 用法 |
|------|------|------|
| `login_esnai.js` | 登录辅助：prepare 开弹窗填证件号/身份证、拉验证码图；submit 填验证码并轮询跳转 | `ESNAI_CERT=… ESNAI_IDCARD=… node scripts/esnai/login_esnai.js prepare`；`… login_esnai.js submit <验证码>` |
| `list_courses.js` | 抓 study.do 课程清单，结构化落工作区 `courses.json` | `node scripts/esnai/list_courses.js` |
| `capture_course.js` | 浏览器一次播放几秒，采集 pdx/playsafe/meta 到工作区 `cap/<cw>/`；已存在且完整默认跳过，`--force` 重采 | `node scripts/esnai/capture_course.js --cw <cw> --oi <oi>` |
| `download_course.js` | 纯 Node 下载解密全部 ts（匿名拉 secure 派生密钥 → 解 pdx 得 m3u8 → 并发下载解密落 `raw/ts/`），不依赖浏览器播放 | `node scripts/esnai/download_course.js --cw <cw> [--concurrency 12] [--limit N]` |
| `merge_course.js` | concat demuxer 流复制合并分片为成品 mp4（不重编码），ffprobe 时长/流校验 | `node scripts/esnai/merge_course.js --cw <cw> [--force]` |
| `run_batch.js` | 批量编排：每门依次 capture → download → merge，单门失败不中断，状态落工作区 | `node scripts/esnai/run_batch.js [--only 5,6,7]` |
| `compress_videos.py` | 批量 H.265 重压（libx265/CRF30/AAC 96k/faststart）；幂等、断点续跑、全局单实例；重压后未严格缩小则保留原片（noshrink） | `python3 scripts/esnai/compress_videos.py [--dry-run|--report|--limit N|--crf|--jobs]` |
| `decode_check.py` | 成品整段解码错误帧扫描（只读不重编码）：`ffmpeg -v error` 全片解码统计 error 行，结果追加工作区 `decode_check.jsonl` | `python3 scripts/esnai/decode_check.py [--only <cw>] [--report]` |
| `upload_esnai.py` | 按「讲师」分组上传成品 mp4 到网盘；优先按采集 meta 的 `courseName` 定位本地目录（关键词匹配仅回退）；远端已存在且大小一致则跳过；`--finalized-only` 只传压缩已判定定稿（done/noshrink）的课，未压完的跳过；状态追加工作区 | `BAIDU_ENC_PASS=… python3 scripts/esnai/upload_esnai.py [--dry-run] [--only <cw>] [--finalized-only] [--root <路径>]` |
| `verify_uploads.py` | 上传完整性核对：存在性 + 远端 size==本地 size；`--pull-md5` 回拉云端副本做整体 MD5 逐字节强校验（慢，占下行带宽）。远端 list/filemetas 的 md5 为百度私有编码，不可与本地标准 MD5 直接比对 | `BAIDU_ENC_PASS=… python3 scripts/esnai/verify_uploads.py [--only <cw>] [--pull-md5]` |
| `pipeline_rest.sh` | 后台衔接编排：等当前压缩实例退出 → 第二次幂等压缩（跳过已判定）→ 全量解码扫描；串行不抢核，日志落工作区 | `bash scripts/esnai/pipeline_rest.sh`（可配 `ESNAI_WORKSPACE` / `ESNAI_LOCAL_ROOT`） |
| `upload_watch.sh` | 定稿即传后台轮询：等已有上传实例退出后周期补传定稿课程，归档满 `TOTAL`（默认 20）门自动退出；本轮失败先刷新 token 下一轮重试 | `BAIDU_ENC_PASS=… bash scripts/esnai/upload_watch.sh`（可配 `ESNAI_WORKSPACE` / `ESNAI_LOCAL_ROOT` / `TOTAL`） |

**复用的通用工具**：`../netdisk/baidu_refresh.py`（refresh_token 刷新并回写加密密文，源/目标密文走 `BAIDU_CRED_FILE` / `BAIDU_CRED_OUT`）。

## 专用解密库 `polyv/`

当前仅 esnai 使用；日后其他站点复用 polyv 再抽出到通用层。

- `polyv.js`：`decryptSecure`（匿名 secure 响应解密取 seed_const）。
- `polyv_pdx.js`：`decryptPdx`（pdx 清单解密得 m3u8，含 `PDX_IV` / `PDX_SALT`）。
- `polyv_key.js`：`deriveStage1` / `decryptTs` / `parseM3u8`（stage1 派生、ts AES-128-CBC 解密、m3u8 解析）。

## 数据流

```
study.do 清单 → courses.json / selected.json
  → capture_course.js 采 pdx/playsafe/meta（cap/<cw>/）
  → download_course.js 解密 ts（raw/ts/）
  → merge_course.js 成品 mp4
  → compress_videos.py 重压（可选，noshrink 保护；定稿一门即可并行上传一门）
  → decode_check.py 整段解码体检（只读）
  → upload_esnai.py --finalized-only 按讲师分组补传定稿课程网盘
  → verify_uploads.py 核对存在性/字节大小（--pull-md5 可选回拉整体 MD5 强校验）
```

## 链路要点（平台专属，勿写进通用流程）

- 播放器清单是 `.pdx`（非 m3u8）；secure 匿名接口 `https://player.polyv.net/secure/<vid>.json`，playsafe 为一次性返回（浏览器请求后重放 403）。
- 密钥派生与 pdx 解密常量（盐、IV、stage1 派生、相邻字节交换）固化在 `polyv/` 三个模块内，复用直接调用，勿重新推导。
- 课程信息：POST `/cpvcas/studyView/studyViewCourseInfo.do`；视频 token：POST `/common/getVideoToken.do`（无 `/cpvcas` 前缀）。
- 已排除死路：`crypto.subtle` hook 无调用；静态 key URI 直连 400/CORS；旧 `/f/` 路径失效；yt-dlp 无 polyv 提取器；裸 WebSocket 写 CDP 无响应；Node 脱离浏览器时序自造 token 一律 403。
