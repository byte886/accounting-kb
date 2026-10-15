# 之了课堂 OKF 知识库：数据清洗 → 数据可用状态流水线（Data Clean Pipeline）

> **文档类型**：Reference（参考资料 — 方法论）
> **更新频率**：OKF 流水线规则变化或新增缺陷模式时
> **维护者**：AI自动维护

> 文档定位：把通用数据准备/数据质量理论映射到"之了课堂原料 → OKF 知识详解"的流水线，
> 作为 8 门 OKF 重组的质量框架与验收标准。
> 参考理论：Data Preparation（Domo 4C）、Data Quality Dimensions（Accuracy/Completeness/Consistency/
> Timeliness/Uniqueness/Validity/Relevance）、数据清洗五步法（探查→缺失→去重→异常→标准化）、
> Tidy Data（Wickham 2014）、北大《数据预处理》讲义。
> 日期：2026-10-15

---

## 一、核心结论

"数据是否可用"是**上下文相关的**（clean enough is contextual）：对我们而言，OKF 知识库的
"可用状态" = 每个知识点达到 **可追溯、元数据不丢、考点粒度、多源融合、经验收** 五条标准。
清洗不是一次性动作，而是 **探查 → 清洗 → 重组 → 增强 → 验证** 的闭环，且必须**保留原始数据**、
**在副本上工作**、**记录每次清洗决策**（可复现、可审计）。

## 二、通用理论框架（摘要）

| 理论 | 要点 |
|---|---|
| Data Preparation 阶段 | Discovery（盘点源）→ Objective（定目标）→ Ingestion（采集）→ Profiling（探查）→ Cleaning（清洗）→ Transformation/Enrichment（变换/增强）→ Validation（验证） |
| 4C 数据质量 | Consistency（全库统一规则/格式）、Conformity（符合预期模式与业务规则）、Completeness（关键字段不缺失）、Currency（时效性，知识有考季有效期） |
| 数据质量维度 | Accuracy / Completeness / Consistency / Timeliness / Uniqueness / Validity / Relevance |
| 清洗五步法 | 探查诊断 → 缺失处理 → 去重 → 异常修正 → 标准化与逻辑校验 |
| 清洗三原则 | 最小改动原则（不随意删有效数据）、业务优先原则（结合业务判断）、可追溯原则（记录规则与修改明细） |
| 处理缺失/异常 | 关键字段缺失优先补全/增强而非删除；异常先判"录入错误 vs 真实极值"再处理；文本噪声：去 HTML/符号/停用词/统一全半角 |
| 验证阶段 | Rule-based 校验（范围/允许值/跨字段规则）、行数/条数对账、抽样人工核对、清洗日志留痕 |

## 三、之了课堂流水线映射（每门课通用）

| 阶段 | 输入 | 具体操作（之了课堂） | 输出/产物 | 完成度 |
|---|---|---|---|---|
| 1. Discovery 盘点 | 8 门 × 5 类源 | 讲义(1175篇)/字幕转文稿(约1183讲)/作业答案(234套)/答疑(3658条)/官方考点树(site_infos)+档案卡 | 源清单（course_plan + README） | ✅ |
| 2. Ingestion 采集 | 平台接口 | video_detail.point 讲义 HTML、字幕 VTT、exam_detail 作业、show_questions_v2 答疑、site_infos 考点 | 原始资源/ 落盘（讲义+images、字幕、作业答案、答疑） | ✅ |
| 3. Profiling 探查 | 原始资源 | 质量审计：字幕口语噪声比例、讲义 HTML 结构、答疑重复率、考点树垃圾节点（默写本/综合题/押题班）、作业结构字段 | 探查结论（见下方"已知脏数据清单"） | ✅（部分） |
| 4. Cleaning 清洗 | 原始资源 | 字幕：去时间戳、去口头语（"同学们好""我们来看"）、去重复；讲义：HTML→MD 规范化、图片 CDN 下载、全半角统一；答疑：标题去噪、URL 清洗；作业：AES 解密后结构化 | 干净原料（原始资源/ 规范化版） | 🔄（讲义已做，字幕/答疑部分做） |
| 5. Transformation 重组 | 干净原料 | 章→主题篇聚合（按考点聚类）、一篇四节结构、OKF frontmatter、考点粒度拆细 | 知识详解/ 初稿（status: draft） | 🔄（审计第一章 5 篇试点完成） |
| 6. Enrichment 增强 | 多源 | 讲义骨架 + 字幕讲解细节 + 作业例题答案解析 + 答疑精华，四类素材按考点合并；sources 字段逐条标注出处 | 增强版 OKF（多源融合） | 🔄 |
| 7. Validation 验收 | 增强版 OKF | 与讲义/作业/答疑原文比对（例题答案核对）、frontmatter schema 校验、元数据不丢校验（考点编号/老师提示/例题解析逐项存在）、抽样回读、条数对账 | 验收报告 + status: verified | 🔄（第一章试点已验） |
| 8. 发布/可用状态 | verified OKF | 同步云盘（知识详解/）、飞书知识库（按高顿协作智能体模式）、SOP 沉淀 | 可查询可追溯知识库 | ⬜ |

## 四、已知脏数据清单（Profiling 结论，清洗时对表）

1. **字幕转文稿**：口语噪声（开场白/语气词/重复）、时间戳残留、无章节语义——OKF 重组时以讲义为骨架吸收要点，不做逐句搬运。
2. **讲义 HTML**：`<span>/<b>/<u>` 标签噪声、全半角混用、图片相对路径（必须 `image.zlketang.com/public/image/u/YYYYMM/xxx`，带 u 子路径）、部分节无讲义（point 空）。
3. **考点树**：垃圾节点（"默写本/综合题/押题班"）必须过滤；同名考点跨节重复需合并保留最大覆盖。
4. **答疑**：提问含 HTML 标签、重复提问、标题截断——清洗为规范化问题+老师回答；精华标记保留。
5. **作业答案**：需 AES 解密；同一题多来源（讲义例题 vs 作业）需比对去重，答案不一致时以作业官方答案为准并在解析注明。

## 五、OKF 验收清单（Validation Gates，每篇必过）

- [ ] **frontmatter 完整**：type/title/description/tags/sources/generated/status/chapter/exam_season（按模板）
- [ ] **元数据不丢**：考点编号（考点N ★★☆）、例题题干原文、答案、解析、老师提示（超哥提示）全部保留，缺失项必须显式标注（如"该考点讲义无例题"）而非静默删除
- [ ] **可追溯**：sources 字段逐条列明（讲义哪篇/作业哪套/答疑哪条/字幕哪讲）
- [ ] **内容真实性**：一切事实以原始资源为准，禁止编造；AI 摘要仅允许压缩表述，不得新增事实
- [ ] **结构合规**：章→主题篇→节 层级正确；一篇四节结构（按模板）
- [ ] **答案正确性**：例题答案与作业/讲义原文比对一致（抽样 100% 覆盖试点章）
- [ ] **时效标记**：exam_season 正确、stale_after 填写
- [ ] **条数对账**：每章输出篇数 vs 考点数/讲义篇数有据可查（不凭空多出/缺失）

## 六、高顿平台做法的查缺补漏（对照表）

| 维度 | 高顿做法 | 之了课堂改进 |
|---|---|---|
| sources | 仅 transcript + handout OCR | 纳入 作业答案 + 答疑（四类源） |
| 粒度 | 一讲一篇（讲=篇） | 按主题/考点聚合章节（试点验证） |
| 状态 | status: draft（无验收流） | draft → verified 两态 + 验收报告 |
| description | AI 摘要（可能引入偏差） | 摘要限定来自考点原文/讲义，可追溯 |
| 时效 | stale_after 有 ✅ | 保留 |
| 素材 | 视频字幕 + PPT OCR | 讲义 HTML 直取（文本级，优于 OCR）+ 作业官方答案 |

## 七、引用来源

- Domo: Data Preparation (4 C's: Consistency/Conformity/Completeness/Currency)
  https://www.domo.com/it/glossary/data-preparation
- GC AIT: Data Quality Pipeline — Raw → Profile → Validate → Clean → Enrich → Monitor
  https://gc-ait.eu/blog/data-quality-ai-foundation.html
- CDA: 数据清洗完整基本流程（探查诊断→缺失→去重→异常→标准化）
  https://www.cda.cn/bigdata/207704.html
- DataCamp: 数据清洗工作流（探索→清洗→验证→报告） + 数据质量标准
  https://www.datacamp.com/zh/tutorial/tutorial-data-cleaning-tutorial
- 观远数据: 数据审计→数据处理→数据验证 三阶流程
  https://guandata.com/gy/post/jDmxSstu.html
- SegmentFault: 一文讲清8大数据清洗方法
  https://segmentfault.com/a/1190000047663885
- OvalEdge: Data Cleaning Techniques (profile → remove irrelevant → fix structure → missing → outliers → validate)
  https://www.ovaledge.com/blog/data-cleaning-techniques
- 北大《数据预处理》讲义（数据清理/集成/变换/归约）
  http://www.tup.tsinghua.edu.cn/upload/books/yz/105324-01.pdf

## 附、验收发现的两类内容真实性缺陷模式与排查方法（2026-10-15 全库实测）

MainAgent 侧验收（8 门 612 篇）发现并修复了两类缺陷，均已全库清零。后续任何 OKF 重组/维护都必须按此排查，缺一不可。

### 缺陷模式 A：伪例题（编造 + 虚假出处）

**特征**：① 例题题干在讲义/作业全库 **0 命中**；② "答案/解析"实为讲义正文段落的浓缩改写；③ 标注出处虚假（如标"讲义 091/092·例"实为无此题）。全库实测 **23 处**（财管 19、经济法 4、会计 9 处按条目计，其中会计 2 片截断题/错答题 9 处同属此类）。

**排查方法（三连击）**：
1. **选项检测**：客观题题干后无 A/B/C/D 选项列表 → 标可疑；
2. **数字 token 硬筛**（最有力）：提取题干金额/数量/百分比等最长数字 token，讲义全库 grep，**0 命中即伪例题铁证**（无数字的判断题/概念题用"首 15 字探针"全库 grep）；
3. **出处反查**：标注的"讲义 NNN·例"在该讲义文件中 grep 题号/题干，确认真实例题存在。

**处理**：删除，或替换为对应讲义选项式原题（题干/选项/答案/解析逐字引用）；讲义确无同主题原题则删除并在篇内显式说明；无法核实的显式标注"未经讲义原文验证，待核"，**不得静默保留**。

### 缺陷模式 B：无选项类例题压缩转述

**特征**：判断题/案例题/计算题/简答题题干被电报式压缩——省字（"于/为/按…计提"、"下列各项中，"前缀）、缺年份后缀、多小问结构压成一段、表格数据省略。数字/答案真实（可命中源），但措辞非逐字，违反"例题逐字引用"硬约束。全库实测：财管 13 条、会计 61 条、经济法 3 条、税法 3 条、战略 1 条、初级经济法 37 处判断题、初级实务 117 道判断题。

**排查方法**：扫描全部"### 例题"块筛出无选项条目 → 提取题干关键数字/主体 token 定位讲义原题完整块 → **逐字比对**（时间状语/数量单位/年份后缀/多问分行）。

**处理**：一律恢复讲义逐字原文，不省字不改写；讲义多小问结构无法完整还原则题内显式注明"完整要求见讲义原文"；讲义原题本身无解析的标注"讲义原题仅给答案，无解析文字"（不编造解析）。括号占位符差异（"（）" vs "（　　）"）属排版差异，不算压缩。

### 修复纪律（两类通用）

1. 每处修复先 grep 数字/主体 token 定位讲义原题块再替换，**禁止凭记忆改写数字/答案/解析**；
2. 修复后复跑机械校验（verify_okf_course.py）确认 0 新问题；
3. 逐处回报"篇目/例题序号/压缩点或判定/处理方式"，统计排查条目总数与待核数（应为 0）；
4. 压缩转述题与伪例题的分界：数字/事实可溯源 = 模式 B 恢复逐字；数字/事实 0 命中 = 模式 A 删除/替换。
