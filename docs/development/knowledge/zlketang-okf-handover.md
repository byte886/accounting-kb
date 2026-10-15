# 之了课堂 OKF 知识库交接 README（8 门 · 612 篇 · 验收通过）

> **文档类型**：交接（AI Context Handover Guide）
> **日期**：2026-10-15（Round 1 + Phase 2 全部完成，MainAgent 侧最终复验通过）
> **读者**：接手"之了课堂 8 门 OKF 知识库"的任何 AI/人
> **主入口**：本文件；执行细节见 `zlketang-sop.md` §五-f、`zlketang-data-clean-pipeline.md`、`zlketang-okf-template.md`

---

## 一、知识库结构（数据根 `~/Desktop/accounting-kb/data/之了课堂/`）

```
data/之了课堂/
├── CPA/
│   ├── 审计（张恒超）/          # 旧带名目录（Round 1 完成）
│   ├── 初级会计实务/            # 新规范目录
│   ├── 初级经济法基础/
│   ├── 会计（注会）/
│   ├── 经济法（注会）/
│   ├── 战略/
│   ├── 税法/
│   ├── 财务成本管理/
│   └── （另有带老师名的旧目录：会计（马勇）、税法（刘琪）、经济法（刘琪）、财务成本管理（戚纯生）、公司战略与风险管理（张汶汶）——历史遗留，勿作新内容写入点）
├── 初级/
│   └── 初级会计实务（马勇）/ 初级经济法基础（马勇）   # 旧带名目录，勿写入
└── _workspace/_account/zlketang/
    ├── okf-phase2/              # Phase 2 全部工作产物（见 §四）
    └── okf-round1/              # Round 1 审计工作产物
```

每门新规范课程根：
```
{课程}/
├── 原始资源/
│   ├── 讲义/{章名}/NNN_讲名_讲义.md + images/
│   ├── 字幕文稿/NNN_讲名.md
│   ├── 作业答案/{exam_id}_{名}.json
│   └── 答疑/{seq}_{标题}.md
└── 知识详解/{NN-科目}/{章名}/*.md      # OKF 成品（本篇为 612 篇主体）
```

## 二、8 门 OKF 成品（612 篇，验收通过）

| 课程 | 老师 | 知识详解子目录 | 篇数 | 讲义骨架 |
|---|---|---|---|---|
| 审计 | 张恒超 | `01-审计` | 122 | 考点N★ |
| 初级会计实务 | 马勇 | `07-初级会计实务` | 38 | 小节（一、二、三），校验 none 模式 |
| 初级经济法基础 | 马勇 | `08-初级经济法基础` | 72 | 考点N |
| 会计（注会） | 马勇 | `06-会计` | 109 | 节骨架，校验 none 模式 |
| 经济法（注会） | 刘琪 | `04-经济法` | 76 | 第一考点（中文数字前置） |
| 战略 | 张汶汶 | `05-公司战略与风险管理` | 38 | 【知识点】+星级（无编号） |
| 税法 | 刘琪 | `02-税法` | 74 | 考点N（含合并章"第九、十章"） |
| 财务成本管理 | 戚纯生 | `03-财务成本管理` | 83 | 知识点N + 节骨架混用 |
| **合计** | | | **612** | |

验收实测：frontmatter/结构校验 0 异常；图片引用 528 处 0 缺失；无选项例题抽样 30/30 可溯源。全部篇目 `status: draft`（verified 转置待用户拍板，见遗留事项）。

## 三、验收状态与修复轨迹

1. **Round 1（审计）**：MainAgent 验收通过（目录 123 项、字幕归位 144 篇、两篇必修重写逐字一致、全库图片/链接 182 处 0 缺失）。
2. **Phase 2（7 门）**：独立验收"附条件通过"→ N1（FVTPL 例题2 解析措辞漂移）、N2（学员补充溯源口径）修复闭环 → 内容真实性闸口（伪例题 23 处全部闭环）→ 无选项例题逐字化专项（10 分片，残留清零）→ **MainAgent 最终复验通过**。
3. 全程修复明细：`data/_workspace/_account/zlketang/okf-phase2/phase2-self-test-report.md`（§六 内容真实性闸口、§七 无选项逐字化）。

## 四、关键文档/脚本路径

| 项 | 路径 |
|---|---|
| 采集 SOP（含 OKF 重组 §五-f） | `~/Desktop/accounting-kb/docs/development/tools/zlketang-sop.md` |
| 数据清洗方法论（含两类缺陷模式） | `~/Desktop/accounting-kb/docs/development/knowledge/zlketang-data-clean-pipeline.md` |
| OKF 模板 v1 | `~/Desktop/accounting-kb/docs/development/knowledge/zlketang-okf-template.md` |
| Phase 2 泛化 spec | `data/_workspace/_account/zlketang/okf-phase2/okf-spec-phase2.md` |
| 摸底报告（7 门章名逐字/作业映射/垃圾节点） | `data/_workspace/_account/zlketang/okf-phase2/phase2-materials-survey.md` |
| 机械校验脚本（参数化） | `data/_workspace/_account/zlketang/okf-phase2/verify_okf_course.py`（用法见其 docstring 与 SOP §五-f-4） |
| 归位脚本 | `data/_workspace/_account/zlketang/okf-phase2/relocate_transcripts.py` |
| 独立验收报告 | `data/_workspace/_account/zlketang/okf-phase2/phase2-acceptance-report.md` |
| 全量自测报告（含闸口明细） | `data/_workspace/_account/zlketang/okf-phase2/phase2-self-test-report.md` |
| 校验快照 | `data/_workspace/_account/zlketang/okf-phase2/verify-results/{7门}.txt` |
| 采集脚本（讲义/元数据/字幕/作业/答疑） | `~/Desktop/accounting-kb/code/scripts/zlketang/` |

## 五、遗留事项清单

| # | 事项 | 状态/建议 |
|---|---|---|
| 1 | `status: draft → verified` 转置 | 8 门 612 篇全 draft；Round 1 审计亦全 draft 过验收，转置时点用户未拍板——需用户决定是否统一转置/何时转置 |
| 2 | ~~会计答疑增强~~ | **✅ 已闭环（2026-10-15）**：8 门答疑融合补齐（Organizer 分片并行）——273 篇改动 + 439 条新增引用；会计 53 篇/73 条、初级实务 32/73、初级经济法 47/76、经济法注会 26/35、审计 5+1 去重、税法 55/93、财管 55/83、战略 1/1；MainAgent 全量校验 0 缺失、亲自抽验 4 门转述忠实；校验脚本 `verify_dayi.py` 已入库 |
| 3 | 初级两门作业答案为占位卷 | 平台作业答案目录为"待更新"占位且两门互相串换；sources 一律不列 exam，每篇题答解析开头显式标注。待平台更新真实作业后补引 |
| 4 | 税法篇数口径 74 vs 任务书 73 | 验收实测 74 篇（13 章全覆盖、无垃圾篇），任务书计数少 1，非缺陷；最终口径以 74 为准 |
| 5 | 知识点编号口径 | 战略【知识点】无编号、财管部分章"节"骨架、初级实务第 1-2 章"小节"骨架——校验按相应模式（kp/none）跑，误报不计缺陷 |
| 6 | 旧带名目录 | `CPA/*（老师名）` 与 `初级/*（马勇）` 为历史目录（Round 1 前产物），新内容一律写入新规范目录，勿混入 |
| 7 | 未知量 | 作业 JSON 缺 1 套（会计旧目录 68 vs 新目录 67）系摸底已记录存量差异，不需额外动作 |
| 8 | 「学员补充」4 种来源写法 | 全库现存 `（来源：0092）` / `（来源：dayi-0294）` / `（来源：答疑 0081，精华：是）` / `（答疑 0008，精华）` 四种标注（Round 1 旧格式 + 本轮规范格式并存）；机械校验已覆盖全部写法，是否统一为规范格式另跑轻量规范化——未擅自改写既有条目 |
| 9 | Round 1 遗留跨篇复用（审计） | 审计 0011/0043/0085 等 seq 复用到 2 篇（除已锁定清理的 0033 外保留）；会计 0633 为文档化跨章交叉提示（第 1 章利得概念 + 第 4 章无形资产处置，frontmatter 双声明可溯源），非重复。去留策略待用户拍板 |
| 10 | 初级经济法「个人所得税不定项综合.md」 | 既有三节变体篇（无「一、知识拆解」，学员补充节号非四），非答疑融合轮引入；是否整改待拍板 |

## 六、接手须知（防再踩坑）

1. 讲义骨架类型决定校验模式（考点N→k / 知识点N→kp / 节→none），**先摸底再生成**；
2. 章名逐字性：会计 `第16章　所有者权益`（全角空格）、经济法 `第十章 企业国有资产法律制度 `（尾空格）、财管 `第2章  财务报表分析和财务预测`（双空格+上/下拼章）、税法 `第九、十章 房地相关税种`（合并章）——frontmatter chapter 与磁盘逐字；
3. sources.resource 与磁盘文件名逐字（含空格数），字幕文件名无"_讲义"后缀；
4. 作业奇兵1 的 sites 考点标签有错误占位，按题干真实主题归位；
5. 例题/作业题逐字引用，严禁凭记忆重构（Round 1 必修重写缺陷 + Phase 2 伪例题 23 处教训）；
6. 远程图片（image.zlketang.com）一律不引用，本地图走 `../../../原始资源/讲义/{章}/images/` 相对路径；
7. 内容真实性闸口 = 伪例题排查（数字 token 硬筛）+ 无选项逐字化，见 pipeline 文档附录，新篇必过。
