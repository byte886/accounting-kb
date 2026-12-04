---
type: Workflow
title: 多平台统一流水线与新平台接入（platform-agnostic pipeline）
description: 项目会持续接入新的课程平台（已实证三例：高顿 gaodun、之了课堂 zlketang、上海国家会计学院 esnai），核心结论是"流水线平台无关、平台接入层隔离"——四阶段（采集→转码→生成库→沉淀）对所有平台同一套骨架，平台差异只发生在接入层（接口契约+采集脚本+素材形态），素材统一落"原始资源/"结构、OKF 重组/验收/沉淀完全复用。新平台一律走 7 步入坑清单，不得从头摸索或复制平台专属逻辑进通用流程。
tags: [multi-platform, pipeline, onboarding, platform-agnostic, collection, okf, 4-stage, zlketang, gaodun, esnai]
sources:
  - id: esnai-readme
    resource: ../../../code/scripts/esnai/README.md
    title: 上海国家会计学院 esnai 采集脚本说明（polyv pdx 采集/下载解密/合并/重压/上传、专用解密库、链路要点）
  - id: zlketang-sop
    resource: ../../../development/tools/zlketang-sop.md
    title: 之了课堂采集 SOP（平台接入层范例：接口契约/讲义 point 直取/死路清单/OKF 重组 §五-f）
  - id: data-clean-pipeline
    resource: ../../../development/knowledge/zlketang-data-clean-pipeline.md
    title: 数据清洗→可用状态流水线（验收清单 8 项/缺陷模式 A 伪例题/B 压缩转述）
  - id: gaodun-exam-api
    resource: ../../../development/api/gaodun-exam-api.md
    title: 高顿做题接口档案（syllabus/redo-paper/submit-paper/exam-report）
  - id: okf-template
    resource: ../../../development/knowledge/zlketang-okf-template.md
    title: OKF 知识详解模板（v1 定稿，平台无关）
  - id: okf-handover
    resource: ../../../development/knowledge/zlketang-okf-handover.md
    title: 之了课堂 8 门 OKF 交接 README（成品/验收/遗留范式）
---

# 多平台统一流水线与新平台接入

## 一、核心结论

1. **流水线平台无关**：四阶段（①采集 → ②转码/转文稿 → ③生成库 → ④沉淀）对任何课程平台同一套骨架；知识库成品层（OKF 模板/验收清单/缺陷模式）与平台零耦合。
2. **平台差异只发生在接入层**：接口契约、采集脚本、素材形态（视频/讲义/字幕/作业/答疑 各平台有无、格式、受保护程度）是平台专属；素材一旦落地为统一"原始资源/"结构，下游全部复用。
3. **新平台走 7 步入坑清单**（见下），禁止：从头摸索、把平台专属逻辑混入通用流程、复制他平台细节猜测。
4. **平台知识分层归档**：采集契约+脚本 → `code/scripts/{platform}/` + 该平台 SOP 章节；状态 → TASK_STATUS；稳定跨会话结论 → 本 concept；交接 → okf-handover 范式。

## 二、统一四阶段（所有平台）

| 阶段 | 统一动作 | 平台无关复用件 |
|---|---|---|
| ① 采集 | 平台接入层：登录态 → 课程清单枚举 → 素材类型盘点 → 接口/解密/反调试打通 | 素材统一落 `data/{平台}/CPA/{课程}/原始资源/{讲义,字幕文稿,作业答案,答疑,videos,考点树,档案卡}/` |
| ② 转码/转文稿 | 视频压缩（源已低码率则原始直传不压缩）；字幕优先（VTT 免转写），无字幕抽取音频转写 | video-processing.md / transcription.md |
| ③ 生成库 | 章→主题篇 OKF 重组（考点粒度、一篇四节、四类源融合、元数据不丢）→ 三重验收（生成自测→独立验收→MainAgent 抽验）→ 缺陷模式排查 | okf-template.md、data-clean-pipeline.md（验收清单 8 项 + 缺陷模式 A/B） |
| ④ 沉淀 | SOP 追加该平台章节、脚本入库、状态入 TASK_STATUS、稳定结论入 concept、交接 README、文档地图登记 | DOCUMENTATION_MAP / CHANGELOG / TASK_STATUS 惯例 |

## 三、新平台接入 7 步清单（playbook）

1. **平台勘查**：登录态通道、课程清单接口、"我的课程"全量枚举（含子课程/考期/老师），产出课程清单表（seq/课程/老师/need_video/need_kb 字段化，避免口径歧义）。
2. **素材类型盘点**：对照素材矩阵逐项确认 视频/讲义/字幕/作业/答疑/档案卡/考点树 在该平台 有无、格式、受保护程度——**先盘点再动手，不默认与旧平台相同**。
3. **采集链路打通**：接口契约实测（含解密/鉴权/反调试规避）；**风控红线先行**（零 submit/零反复做题等账号级约束，写进 SOP 环境红线）。
4. **素材落地**：按统一"原始资源/"结构落盘，图片等附属资源按平台 CDN 规则处理，记录采集日志与死路清单。
5. **OKF 重组**：先一门试点（三重验收）当样板 → 按课程分片多智能体并行 → 全量机械校验。
6. **验收**：复用验收清单 8 项 + 两类内容真实性缺陷排查（A 伪例题=编造+虚假出处、B 无选项类压缩转述）；**MainAgent 必须亲自抽验**，不听自报。
7. **沉淀**：SOP 补该平台章节（接口契约/参数/死路/坑）、脚本入 `code/scripts/{platform}/`、TASK_STATUS 更新、稳定结论编译入本 concept、交接 README、DOCUMENTATION_MAP/CHANGELOG 同步、git 提交。

## 四、平台差异登记（素材形态矩阵，随新平台扩充）

| 素材 | 高顿 gaodun | 之了课堂 zlketang | 上海国家会计学院 esnai |
|---|---|---|---|
| 视频 | ✅（H.265 重压上云） | 初级 ✅（215 讲 14GB，源低码率原始直传）；注会 6 门受保护/清单不需要 | ✅ polyv `.pdx` 加密清单，12 门 1080P；源低码率，重压多数不缩小→保留原片 |
| 讲义 | PDF + OCR（有识别误差） | `video_detail.point` HTML 文本级直取（免 OCR，优于高顿） | —（本次纯视频归档，不采集讲义） |
| 字幕 | VTT | VTT | — |
| 作业答案 | redo-paper 接口直取（进卷即含标准答案，0 做题） | exam_detail AES 解密直取（0 做题） | —（零做题只读采集） |
| 答疑 | ✅ | ✅（show_questions_v2，3658 条） | — |
| 档案卡/考点树 | 官方大纲 | site_infos 考点树（章→节→考点，需过滤垃圾节点） | — |

**登记规则**：新增平台时在矩阵加一列；差异只描述事实，不写"与 X 平台不同"的冗余说明。

## 五、已实证的平台专属坑（勿跨平台套用）

- 之了播放页反调试：操作/访问期间严禁 CDP 连接（连即杀页）；mac CU 坐标点击是唯一真实操作通道（已被接口取代）。
- 之了讲义图片必须 `image.zlketang.com/public/image/u/YYYYMM/`（带 u 子路径）。
- 高顿做题接口最小作答墙钟时长风控（约 1s 交卷被拒）；之了作业零 submit（账号级红线）。
- esnai 播放器清单是 polyv `.pdx`（非 m3u8）；playsafe 密钥一次性返回，浏览器请求后重放 403；脱离浏览器时序在 Node 自造 token 一律 403（解密常量/端点见 `code/scripts/esnai/polyv/`）。
- 通用纪律：**视频压缩结论按源实测**（之了源已低码率，H.265 重压反而变大→原始直传）；**转文稿字幕优先**（无字幕才抽音频转写）。
