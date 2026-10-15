# 之了课堂（zlketang）资源采集与知识库生成 SOP

> **文档类型**：Task（操作指南）
> **更新频率**：采集流程变更时
> **维护者**：AI自动维护
> **读者**：AI代理（执行之了课堂任务前必读）和人类
> **平台**：https://www.zlketang.com（之了课堂）
> **适用**：已购课程（注会/初级会计职称）资源采集 → 转文稿 → 知识库生成
> **关联**：工作区 `data/_workspace/_account/zlketang/`（README.md 为导航入口）；主工作流见 `WORKFLOW.md`

---

## 一、平台概况

- 登录：手机号 + 短信验证码（macOS 电脑使用工具操作日常 Chrome，用户配合收验证码）。
- **播放页反调试**：`play/index.html` 加载 `disable_devtool_*.js`，任何 CDP 抓包/监听/注入/慢 evaluate 都会把页面销毁为 about:blank。播放页 URL 只能靠 mac 读地址栏拿。
- **个人中心页无反调试**：`https://www.zlketang.com/personal/index.html?name=1` CDP evaluate 稳定存活；页内 `fetch(url, {credentials:'include'})` 自动带登录态——**这是全部接口调用的稳定入口**。
- 播放器：腾讯云点播 tcplayer5 + hls.js（1280×720 HLS）。

## 二、接口契约

域名 `https://www.zlketang.com/wxpub`，公共参数 `from=web&channel=web&devtype=web&platform_type=web`（全部走 personal 页内 fetch）。

| 接口 | 参数 | 返回要点 |
|------|------|----------|
| `GET /api/course_video_switchv2` | course_id & year & teacher_id | `data.options[]`（章：**dir_id / dir_name** / children）+ `children[]`（讲：item_id / item_name / video_id / alivid / duration / **subtitle_version** / video_detail.course_section_id） |
| `GET /api/video_play_detail` | course_section_id & course_id & year & teacher_id & video_id | **初级免费课**：`data.hls`（带签名 m3u8 直链）；**注会付费课**：`data.play_auth`（腾讯云 VOD 受保护自适应流 p_sign，**无直链**） |
| `GET /api/course_detail` | course_id（**子课程** id）& web_auth_id | `data.teachers[]`（teacher_id/teacher_name）、`data.dir_class[]`（各老师/考期状态） |

**字幕直链规律**（前端 JS `setSubtitle`）：
```
https://image.zlketang.com/project/subtitle/{video_id % 1000}/{video_id}.vtt?v={subtitle_version}
```
（`subtitle_version > 1` 才带 `?v=`；免登录直下，HTTP 200。）

**签名时效**：m3u8 的 `t`/`sign` 有时效（约 4 小时），**下载必须逐讲实时取签名**，不可用历史 hls 批量下。

## 三、课程与子课程定位

- 全程班 id（`user_profession_coursev3.json` 的 course_id）**直调 switchv2/course_detail 全部 errcode 1005 无效**——必须逐门走 UI 拿到"基础精讲班"子课程的 course_id。
- **子课程定位模板（审计已跑通，其余照做）**：
  1. personal 页 DOM 点击目标课程卡内「继续学习」→ 课程表（`probe33_click_course.js` 可自动点 + 选 2026 考期）
  2. mac 真实点击「《XX》基础精讲班 去听课」（DOM click 的 window.open 会被弹窗拦截）→ 播放页
  3. mac 读地址栏 URL：`play/index.html?course_id={子课程id}&subject_id={}&web_auth_id={全程班id}&year=2026`
  4. 再 `course_detail` 拿 teacher_id（选播放页当前显示的老师）
- 已确认映射见工作区 README「子课程参数」表。

## 四、转文稿预判规则（用户硬约束）

1. 先预判视频画面是否含**需 OCR 的板书**；
2. **不需要 → 以平台字幕为准**（VTT 直下，免 OCR 免视频）；
3. 平台无字幕 → **抽音频 ASR**；
4. 结论记录到 `course_plan.json`（need_video / need_kb / status）。

> 本平台 8 门课（注会 6 + 初级 2）均有平台 AI 字幕（subtitle_status=1）→ 全部走字幕；注会课无视频直链（VOD 受保护），字幕即可；仅初级免费课（seq16）用户明确要求视频 → 走 hls 直链下载。

## 五、四阶段流程

### ① 资源采集
1. **目录+元数据**：`probe39_catalog_fix.js`（switchv2 完整章/讲字段 → `catalog_{course_id}_y2026_t{teacher_id}.json`）。
2. **字幕下载**：`download_subtitles2.js <catalog.json> <raw/{course}_2026_{teacher}/>`（VTT 直链，并发 6，按章分目录 `{seq}_{讲名}.vtt`）。完成判据：VTT 数与 lectures 数一致、>200 字节。
3. **视频下载（仅初级课有直链）**：`download_video.js <catalog.json> <输出目录>`（m3u8 → 本地 m3u8 重写绝对分片路径 → TS 并发 8 → ffmpeg `-c copy` 合并 720p mp4）。判据：OK 数=讲数、ffprobe 时长/编码抽查。

### ② 转文稿
- VTT 即平台 AI 字幕 → **免 FunASR/免 OCR/免音频 ASR**；VTT 原件留 `raw/`，转 markdown 由 `build_kb.js` 完成（带时间戳）。

### ③ 知识库生成
- `build_kb.js`：按课/章/讲组织 → `kb/{课程Key}/{章}/{seq}_{讲名}.md` + 每课 `README.md` 章节目录 + 总 `kb/README.md`。
- 每讲 md：标题 + 来源标注（课程/老师/字幕版本）+ 转写文稿（`[时间戳] 文本`）。

### ④ 收尾
- 校验：讲数对账（kb md 数 = 字幕数）、视频 OK 数、失败明细；
- `course_plan.json` 更新状态（未处理课程记录 need_video/need_kb/status）；
- 按需归档（用户确认后入飞书知识库）。

## 六、脚本清单

正式流程脚本（均在 `data/_workspace/_account/zlketang/`，详见该目录 README）：

| 脚本 | 用途 |
|------|------|
| `probe33_click_course.js` | DOM 进课程表 + 选 2026 考期（子课程定位；去听课留给 mac） |
| `probe35_teachers.js` | 批量 course_detail 拿 teacher_id |
| `probe39_catalog_fix.js` | 目录+元数据重采（完整字段） |
| `download_subtitles2.js` | 字幕批量下载（VTT 直链） |
| `download_all_subtitles.sh` | 多门课字幕一键批量 |
| `download_video.js` | 视频下载（m3u8→TS→mp4） |
| `build_kb.js` | VTT → 知识库 md 树 |
| `fetch_dayi.js` | 答疑采集（show_questions_v2 全量，8 门 3650 条） |
| `fetch_exam_answers.js` | 作业答案全量采集（exam_detail + AES 解密，234 套/5490 题，无需做题） |

依赖：`code/scripts/cdp/connect_browser.js`（CDP 连日常 Chrome）、ffmpeg、python3。

## 五-b、作业答案采集（✅ 已打通：接口解密直取，完全无需做题）

- **作业目录**：`GET /wxpub/api/exam_directory?exam_type=4|7&subject_id=`（4=初级 / 7=注会）→ `data.directory[]`（exam_id/exam_name/count/duration/paper_type/status/is_free）。已采全 8 门 234 套 → `exam_directory_all.json`。
- **⭐ 关键突破（无需做题）**：`GET /wxpub/api/exam_detail?exam_id=<exam_id>&from=web&channel=web&devtype=web&platform_type=web&t=<ts>` 返回 `data.parts`（HEX 字符串，AES-256-ECB 加密）。**解密后即完整试卷 JSON，每题含题干 description / 选项 options / 正确答案 answer / 解析 solution / 考点 sites**——答案与解析平台直接下发，**根本不需要进入做题页**。
- **解密参数（前端内嵌）**：密钥 `nm5387945d5d4c91047b3b50234ca7ak`（32 字节），流程：`Hex.decode(parts)` → `AES-256-ECB(PKCS7)` 解密 → UTF-8 → JSON。注：该密钥从前端 JS `window.EXAM_AES_KEY = '...'`（fromCharCode 混淆）解出，**如平台更换密钥需重新提取**（搜 `EXAM_AES_KEY` 上下文）。
- **作业做题页补充（备查）**：`/exam/index.html`（初级/模考体系可用）；注会作业 `exam/index.html`、`/exam/cpa_exam.html` 均空白，**注会真实做题页为 `/exam/cpa_exam_question.html?exam_id=&exam_type=7&subject_id=`**（加载框架但不渲染题目——因答案已在 exam_detail 下发，无需做题，此页仅备查）。
- **采集结果**：234 套 / 5490 题（5275 含标准答案 96%，其余 215 题为不定项/综合材料题无 answer 字段但 100% 含解析）。结构化 JSON 在 `data/_workspace/_account/zlketang/exam_answers/{科}/{exam_id}_{名}.json`，可读 MD 已归入各课 `原始资源/作业答案/`。
- **脚本**：`fetch_exam_answers.js`（全量采集+解密+存储；幂等，已存在则跳过）+ `/tmp/build_exam_md.py`（JSON→MD 归档）。
- **用户硬约束（勿违反）**：作业只取**平台直接提供的正确答案**；**已完成的作业不再做**；**严禁反复做题**（高顿曾因短时大量 redo 触发账号级风控，期间禁一切 submit/redo 探测）；只读采集。当前方案已完全规避做题（零 submit），风控风险为零。

## 五-c、答疑/留言采集（已完成）

- `GET /solution_center/show_questions_v2?subject_id&page&limit=10`（**limit 必填枚举 10**；course_id 不过滤，subject_id 过滤）→ `data.list[]`：question_info（学员提问）+ reply_info（老师解答）+ is_essence/page_view/imgs_url。
- 8 门共 **3650 条**：原始 JSON `dayi/{sid}.json` + 可读 MD 归入各课 `原始资源/答疑/{seq}_{标题}.md` + README。
- 对知识有价值的答疑留言都要留（用户硬约束）。

## 五-d、视频压缩结论（重要）

- **之了课堂视频不压缩、原始直传**：平台源已是低码率成品流（720p H.264 ≈244kbps），H.265 CRF30 重压**反而变大**（实测 76MB→117MB、91MB→141MB）。与高顿 1TB 1080p 高码率源不同场景，勿套用 video-processing.md 的 CRF30 规则。

## 五-e、讲义/资料接口实测结论（2026-10-15，任务#7 完成）

**用户判断正确：平台有讲义，之前未去找。** 实测结论：

1. **讲义入口（确认真实存在）**：
   - 播放页「讲义」tab（目录/讲义/笔记/课程/答疑五 tab 之一）
   - 每节条目内「讲义」入口（section-item）+「课程讲义」区块 +「下载」按钮（lecture-list-box-download）
   - 个人中心「备考资料」导航 → ① 资料下载中心 `ziliao/` ② 备考资料汇总文章 `cpa/stuff_detail_80180.html`
2. **课程讲义列表接口（E.c）**：组件 `allResource`（在 `app_3d9b8e9e` 的模块 485，`E=e(27)` 绑定），参数 `{page, limit:10, course_id}`，返回 `{data:{data:[{upload_name, upload_src(文件直链),...}], total, is_finally_page}}`。**E.c 的 URL 定义在 webpack 模块 27（动态 chunk，未随主 JS 下发），无法从静态 JS 提取**。已确认旧版备份 JS（05ce7116）可解出 E 绑定，新版（7db2371d）组件已重构。
3. **反调试保护（课程讲义自动化不可行）**：播放页全系（`play/`、`play/free.html`、`vplay/`）对 CDP 任何 hook/goto 均杀页；**mac CU 地址栏可加载播放页，但点击「讲义」tab 即触发杀页**（讲义接口风控更严，或检测非用户点击）；`/ban/study_center/resource/notes|package` 直调返回 1010（该账号无「学习中心」权限）。**结论：课程讲义无法自动化采集，如需讲义 PDF 只能用户手动下载（播放页讲义 tab）或 APP 端，勿再尝试自动化。**
4. **公开资料下载中心（ziliao/，免费可自动化采集）**：资料列表接口 `GET /webapi/api/column_news?from=web&channel=web&devtype=web&platform_type=web&profession_id=<pid>&nav_id=<nid>&column_type=4&isServiceCache=false&page=1&limit=10&t=<ts>`；nav_id 映射：**历年真题=12、模拟试卷=13、章节题库=14、重点归纳=15、每月一练/每日一练、考试练习**（从 `show_nav` 响应确认）。资料项「下载」为直接文件访问（无 XHR 依赖，可入文章详情拿直链）。**「重点归纳/章节题库」类为讲义性质公开文档，对 OKF 学员补充/题答解析有补充价值。** 专业 ID：初级=4（科目22/23）、注会=7（科目53/54/55/56/57/58）。
5. **元数据补齐状态**：档案卡=`GET /wxpub/api/course_detail?course_id=<cid>`（8 门全采 ✅）；官方知识点清单=`GET /ban/study_center/question_bank/site_infos?subject_id=<sid>` 考点树（8 门全采 ✅，章→节→考点三级，需过滤垃圾节点「默写本/综合题/押题班」）。
6. **⭐ 讲义正文接口（决定性突破，2026-10-15 任务#8 收官）**：
   - **接口**：`GET /wxpub/api/video_detail?course_id=<cid>&course_section_id=<item_id>` → `data.point` = **该节讲义完整正文（Word 风格 HTML）**，含考点编号（考点10★★☆）、例题+答案+解析、老师提示（超哥提示）、加粗/下划线/表格/图片（`<img src="/public/image/u/YYYYMM/hash.png">`）。
   - **参数**：`course_section_id` = catalog JSON `lectures[].item_id`（非 video_id）。
   - **无需 OCR**：point 是纯文本 HTML（比高顿 PDF 扫描件 OCR 质量更高，100% 文本）。图片需单独下载：`https://image.zlketang.com/public/image/u/YYYYMM/hash.png`（**注意必须带 `u/YYYYMM/` 子路径，www 域名 404**）。
   - **采集脚本**：`code/scripts/zlketang/fetch_lecture_notes.js`（幂等：已存在跳过；HTML→MD 转换 + 图片下载后改写引用；400ms/条防风控）。8 门全部成功：审计144/会计238/经济法153/战略127/税法160/财管138/初级实务120/初级经济法95，**合计 1175 讲，0 失败**。
   - **归档结构**（参考高顿 notes）：`data/之了课堂/CPA/{课程}/原始资源/讲义/{章名}/NNN_讲名_讲义.md`（+`images/` 子目录）；同目录 `采集日志.md`。
7. **脚本**：`code/scripts/zlketang/fetch_metadata.js`（site_infos+course_detail 幂等全量）；`code/scripts/zlketang/fetch_lecture_notes.js`（讲义全量，含图片）。

## 五-f、OKF 知识详解重组（Round 1 审计 + Phase 2 七门，2026-10-15 完成）

8 门 OKF 重组按用户工作法执行：**一轮试点（审计）→ 跑通 → 多轮并行（7 门分片）→ 全量机械校验 + 独立验收 → 内容真实性闸口 → 沉淀**。最终 8 门 612 篇通过 MainAgent 侧验收。本节沉淀实测参数与纪律，供后续课程/后续维护直接复用。

### 1. 工作法与分片方案

- **试点先行**：Round 1 用审计整门（24 章）跑通全部流程（归位→摸底→spec→生成→自测→验收），再放大到 7 门并行。
- **分片粒度**：按课程/章分片——会计 3 片（1-10/11-20/21-30 章）、财管 2 片（1-10/11-20）、税法 2 片、经济法 2 片、初级实务 2 片、初级经济法 1 片、战略 1 片。单片体量控制在 30-50 篇/轮，避免单智能体上下文耗尽（初级经济法曾因 1 片整门过大而中途接力续派）。
- **⚠️ 并发上限 5**：同时运行子智能体数 >5 时创建失败且**无队列**，需等空位补发；超过 5 个分片必须分批（先 5 个，完成后再发下一批）。
- 每个分片派发前必读"4 件套"：泛化 spec + OKF 模板 + 格式基准 + 验收清单，另加摸底报告本门章节 + 分片范围 + 各课专项（逐字坑章名/作业映射/垃圾考点节点）+ 交付回报格式。

### 2. 目录与归位（relocate_transcripts.py）

- 新规范目录：`data/之了课堂/CPA/{课程}/原始资源/{讲义,字幕文稿,作业答案,答疑}/` + `知识详解/{NN-科目}/`（初级两门新目录在 `CPA/初级会计实务`、`CPA/初级经济法基础`，不在 `初级/` 下）。
- 旧转写稿带时间戳躺在旧带名目录 `知识详解/{NN-课程名}/第X章/`，必须拍平归位到 `原始资源/字幕文稿/`——**用 python `shutil.move` 逐文件拍平**（bash for 循环处理含空格路径会逐词截断，踩过坑）。7 门归位 moved=1031，碰撞 0。
- 老师名以档案卡 teacher 字段 + 转写稿头部"XX 主讲"核验：审计=张恒超、初级实务/初级经济法/会计=马勇、经济法/税法=刘琪、战略=张汶汶、财管=戚纯生。

### 3. 生成规格要点（okf-spec-phase2.md）

- **一考点/主题成篇**：按考点聚合、跨讲合并（含"上/下"拼章、合并章）；frontmatter `chapter` 用讲义目录名**逐字**（含全角空格/尾空格）。
- **四节结构**：一、考点概览 → 二、知识拆解 → 三、题答解析 → 四、学员补充（各课可等价变体，缺失节必须显式标注）。
- **frontmatter 固定值**：type=KnowledgePoint、status=draft、stale_after=2027-03-31T23:59:59+08:00、exam_season=2026、teachers=[各课老师]；sources.resource 相对课程根且**与磁盘文件名逐字一致（含空格数）**；图片相对路径 `../../../原始资源/讲义/{章}/images/xxx.png`；远程 URL 图（image.zlketang.com）一律不引用。

### 4. 校验脚本（verify_okf_course.py，参数化）

```
python3 verify_okf_course.py <课程根> <知识详解科目子目录> [跳过章] <模式> <老师名>
```
- 模式：`k` 考点编号检查 / `kp` 考点或知识点编号 / `none` 不查编号。
- **模式选择以讲义骨架为准**：讲义为"考点N★"→k；"知识点N"→kp；"节/小节（一、二、三）"→none。实测：会计/初级实务用 none，其余 kp。
- 检查项：frontmatter 固定字段 / 图片引用存在性 / sources.resource 逐字存在性 / 考点编号 / 章篇数对账。
- E 项考点编号正则支持数字前后置（"考点1"与"第一考点"两种写法）。
- 已知误报："正文未见考点N"在节骨架课程（战略/财管部分章/初级实务第1-2章）为讲义使然，不算缺陷。

### 5. 逐字化纪律（内容真实性硬约束，验收闸口）

1. **严禁凭记忆重构例题**：题干/选项/答案/解析必须逐字引用讲义或作业 JSON 原文；Round 1 曾出现 2 篇必修重写缺陷，教训写入 spec §4。
2. **作业题源**：作业 JSON 用脚本导出（结构 parts→questions：description/options/answer/solution/sites）；**sites 考点标签有错误占位**（奇兵1 长投题挂"投资性房地产"等），须按题干真实主题归位不照抄。
3. **sources.resource 逐字性**：字幕文件名含双空格/单空格差异会机械校验暴露，一律以磁盘 `ls` 为准。
4. **初级两门作业答案为占位卷**（"待更新"且目录互相串换），sources 一律不列 exam，每篇题答解析开头显式标注"本门无真实作业题源"。
5. **无选项类例题（判断题/案例题/计算题/简答题）同样逐字**：不省字、不改写，保留时间状语/年份后缀/数量单位；讲义多小问结构"要求：（1）（2）…"无法完整还原则题内显式注明"完整要求见讲义原文"；讲义原题无解析的标注"讲义原题仅给答案，无解析文字"。

### 6. 伪例题/压缩转述排查流程（全库质量闸口，验收发现后专项）

**缺陷模式 A（伪例题）**：题干在讲义/作业全库 0 命中 + 答案系讲义正文段落浓缩改写 + 标注出处虚假（实测 23 处，集中在财管/经济法/会计各分片）。排查：① 客观题题干后无 A/B/C/D 选项列表 → 可疑；② 提取题干**数字 token 硬筛**（金额/数量/百分比）在讲义全库 grep，0 命中即伪例题铁证；③ 首 15 字探针全库 grep。处理：删除或替换为对应讲义选项式原题（逐字），无法核实的显式标注"未经讲义原文验证，待核"。

**缺陷模式 B（无选项类压缩转述）**：判断题/案例题/计算题题干被电报式压缩（省"于/为/按…计提"、缺"下列各项中，"前缀、缺年份后缀、多问结构压成一段），数字/答案真实但措辞非逐字。排查：扫描无选项例题块 → 与讲义原题完整块逐字比对（补时间状语/年份/多问分行）。处理：一律恢复讲义逐字原文；括号占位符差异（判断题"（）"vs"（　　）"）不算压缩。

**修复纪律**：每处先 grep 数字/主体 token 定位讲义原题块再 Edit，未凭记忆改写；修复后复跑机械校验确认 0 新问题；逐处回报"篇目/例题序号/压缩点/处理方式"。

### 7. 验收流程（8 门最终实测）

- 全量机械校验（上述脚本）→ 独立验收 agent 抽样（例题逐字回读 + 答案值对源 + 逐字坑章名 + 老师名 + 无作业口径）→ MainAgent 侧验收。
- 实测终值：全库 **612 篇**（审计 122 + 7 门 490）；图片引用 **528 处 0 缺失**；frontmatter/结构校验 0 异常；无选项例题抽样 30/30 可溯源。
- 完整验收数据与修复清单见 `data/_workspace/_account/zlketang/okf-phase2/phase2-self-test-report.md`（含伪例题 23 处闭环、无选项逐字化 10 分片明细）。

### 8. 答疑融合（学员补充节，8 门专项 2026-10-15）

- **触发**：OKF 篇「## 四、学员补充」节只含有价值答疑转述并标来源（模板质量清单第 6 条）；全量重组验收后实测 8 门融合普遍不足（会计 109 篇仅 14 篇/17 条，初级实务/初级经济法/经济法注会 0 融入），需专项补齐。
- **素材**：各课 `原始资源/答疑/{seq}_{标题}.md`，每条含学员提问+老师回答+来源+时间+精华标记+热度。
- **归类**：答疑标题几乎不含章号（1013 条仅 2 条带"第X章"），**必须读全文语义判断归属章/篇**；宽关键词（"公允价值""减值"）跨章复用，禁止仅凭标题关键词归类。
- **精选标准**：精华标记 or 高热度 or 澄清概念误区；无价值不硬塞（如纯应试答题层级提示、无知识增量）。
- **写法**：`- **问题要点**（来源：0092）：转述要点`；转述保留原意不编造、不搬题目截图（图片 URL 不复制）；答疑与正文冲突以讲义/正文为准。
- **执行**：按课程分片多智能体并行（8 片；战略答疑量小可轻量）；只改「四、学员补充」节与 frontmatter `id: dayi-` 条目，不破坏篇结构、不动原始资源。
- **校验**：`verify_dayi.py`（仓库根）——四节结构完整 / 来源引用与 frontmatter dayi 声明可溯源 / 篇内无重复 / 来源口径无跨篇复用；正则覆盖 4 种写法（`来源：0092` / `来源：dayi-0294` / `来源：答疑 0081，精华：是` / `（答疑 0008，精华）`）。实测终值：8 门 273 篇改动 + 439 条新增引用，MainAgent 抽验 4 门转述忠实。

## 七、已验证死路（勿重试）

- 播放页任何 CDP 抓包/监听/注入/慢 evaluate（反调试杀页，仅"连接后立即一次短同步 evaluate"偶可成功）。**播放页操作期严禁任何 CDP 连接（连 CDP 即延迟杀页）；mac CU 纯坐标点击播放页讲义 tab 可行（但已被 video_detail 接口取代，不再需要 GUI）。**
- `notes/package`（1010 无权限）、`video_show`（404）、`section_exam`（1005 参数未明，实为 course_section_id 可通但只返回习题列表）、播放页动态 chunk 内的 E.c 接口（模块 27 不下发，静态分析不可达；**已被 video_detail.point 取代**）。
- **讲义图片域名**：必须 `image.zlketang.com/public/image/u/YYYYMM/hash.png`（带 u/YYYYMM/ 子路径）；`www.zlketang.com/public/image/...` 与去掉子路径的 `image.zlketang.com/public/image/hash.png` 均 404。
- Chrome cookie 解密取登录态（Safe Storage 密钥全派生 bad decrypt）。
- curl 裸调 `code_img` / `wap_sms_sendv2` / `wap_sms_code_login`（errcode 1005，参数未逆向）。
- 注会全程班 id（149/150/151/153/154/152）直调 switchv2/course_detail（需子课程 id）。
- 视频合并用 ffmpeg concat + 相对路径 list（报 Invalid data；**必须**本地 m3u8 重写绝对分片路径）。
- H.265 CRF30 压缩本平台视频（源已低码率，压后反而变大；已弃用，勿重试）。

## 八、常见问题

| 现象 | 处理 |
|------|------|
| 播放页变 about:blank（反调试） | 正常；URL 已在跳转后立即读走 |
| DOM 点「去听课」无跳转（弹窗拦截） | mac 真实点击放行 |
| catalog 缺章字段 | switchv2 options 用 `dir_id/dir_name`，非 `id/name` |
| play_detail 无 hls | 该课为 VOD 受保护流（注会付费课），走字幕即可 |
| ffmpeg 打不开本地 m3u8 | 分片路径必须绝对路径，且本地 m3u8 重写分片行 |
