# zlketang（之了课堂）采集脚本

> **文档类型**：Reference（参考资料 — 脚本说明）
> **更新频率**：脚本新增/参数变更时
> **维护者**：AI自动维护

> 之了课堂平台资源采集与知识库生成脚本（正式版；工作区过程版在 `data/_workspace/_account/zlketang/`）
> SOP：`docs/development/tools/zlketang-sop.md`

## 脚本清单

| 脚本 | 用途 | 用法 |
|------|------|------|
| `probe33_click_course.js` | DOM 进课程表 + 选考期（子课程定位第一步） | `SKIP_GOTO=1 node probe33_click_course.js "课程名" "精讲班名"`（去听课留给 mac 真实点击） |
| `probe35_teachers.js` | 批量 course_detail 拿 teacher_id | `node probe35_teachers.js` |
| `probe39_catalog_fix.js` | 目录+元数据重采（switchv2，完整章/讲字段） | `node probe39_catalog_fix.js` |
| `download_subtitles2.js` | 字幕批量下载（VTT 直链，并发 6，按章分目录） | `node download_subtitles2.js <catalog.json> <输出目录>` |
| `download_all_subtitles.sh` | 多门课字幕一键批量 | `bash download_all_subtitles.sh`（编辑顶部 CATALOGS/OUTS） |
| `download_video.js` | 视频下载（m3u8→TS→ffmpeg 合并 720p；仅初级免费课有直链） | `node download_video.js <catalog.json> <输出目录> [--limit=N][--seq=1,2]` |
| `build_kb.js` | VTT → 知识库（按课/章/讲组织 + README 索引） | `node build_kb.js`（编辑顶部 COURSES） |

## 依赖

- `../cdp/connect_browser.js`（CDP 连日常 Chrome，personal 页 evaluate 取接口）
- ffmpeg（download_video.js 合并）、python3（catalog 校验）

## 数据流

```
switchv2 目录 → catalog_{course_id}_y2026_t{teacher}.json
    ├─ download_subtitles2.js → raw/{course}_2026_{teacher}/{章}/{seq}_{讲}.vtt
    ├─ download_video.js（初级课） → raw/{course}_2026_{teacher}_video/{章}/{seq}_{讲}.mp4
    └─ build_kb.js → kb/{课程Key}/{章}/{seq}_{讲}.md + README
```

## 关键约束（详见 SOP）

- 接口只经 personal 页内 fetch（`personal/index.html?name=1` 无反调试）；播放页有反调试，禁止 CDP 抓包
- switchv2 章字段是 `dir_id/dir_name`（不是 id/name）
- 字幕直链：`image.zlketang.com/project/subtitle/{video_id%1000}/{video_id}.vtt?v={subtitle_version}`
- 注会付费课 play_detail 返回 VOD play_auth（无 hls 直链）→ 字幕即可；初级课有 hls 直链 → 可下视频
