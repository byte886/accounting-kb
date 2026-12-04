---
okf_version: "0.2"
---
# gaodun 工程记忆 bundle（project-memory）

> 这是项目的**跨会话工程记忆入口**：把散落在 ADR / standards / guides 里、跨会话仍有效的稳定结论"编译"成少量高密度 concept。
> 新会话恢复顺序：根 `AGENTS.md`（schema/规则）→ 本页 index（有什么、在哪）→ 本目录 `log.md`（记忆层自身最近结构变更）/ 仓库根 `CHANGELOG.md`（业务变更时间线）→ 按需沿每篇的「来源与下钻」深读原始文档，不要整库灌入。
> 本 bundle 只做"结论 + 指针"，**不复制、不替代** ADR / standards 原文；权威细节以被链接的源文档为准。易变状态（进度、计数、当天日期、SHA）不进本 bundle，需要时实时读台账。

# 架构（Architecture）

* [四地存储分工与仓库版图](concepts/architecture-storage-layout.md) - Git/本地 data 实体目录/网盘/飞书各放什么、data 实体与 gitignore 边界、什么才入库
* [统一运行时工作区与 profile 分区](concepts/architecture-runtime-workspace.md) - 唯一 data/_workspace、账号级与课程级正交、收口函数取路径、分级清退
* [课程数据三层解耦与按知识点聚合](concepts/architecture-knowledge-paradigm.md) - 原始资源/知识详解/_workspace 三层、一篇四节、官方组/知识点现算、跨讲聚合；成品章号取官方 code 不重编号、讲目录与 frontmatter 著录口径（ADR-019）
* [静态/动态分离与知识库元数据边界](concepts/architecture-metadata-boundary.md) - docs 静态 vs project-management 动态、学员名/点赞数不进成品、不追求刷满分

# 链路（Workflow）

* [浏览器自动化连接通道](concepts/workflow-browser-cdp.md) - 真实 Chrome 调试端口 + puppeteer-core、接口为主 UI 兜底、禁用内置浏览器
* [做题/试卷采集接口链路](concepts/workflow-exam-paper-pipeline.md) - syllabus→record/redo→submit→AI 批改→回查、JWT、题型与只读/交卷边界
* [视频压缩与音频转写链路（正课 glive）](concepts/workflow-video-transcription.md) - H.265 CRF30 压缩、FunASR 本地转写、原始资源分桶
* [名师课 ep3 视频取流解密与平台字幕](concepts/workflow-ep3-vod-decryption.md) - saasType13 平台路由、讲次枚举/getVideoInfo、CDP Worker 截 key（前16 ASCII）、FHD-1080P、平台 VTT 字幕免转写
* [名师课 H.265 重压的双机并行分工与常驻保活](concepts/workflow-video-hevc-compression.md) - 六科 h264 双机科目零重叠重压、rsync 同构迁移、--jobs 按忙闲调档/--reverse、本机 launchd 总管 vs 目标机 caffeinate 看门、.compress_tmp 原子替换、压完回传闭环
* [名师课网盘 hevc 按科滚动门控覆盖同步与终态核验](concepts/workflow-netdisk-hevc-sync.md) - 某科全 hevc 且没在压该科即按科传（可与他科压缩并行、整机一次一科）、清视频 done（保 notes）+rtype=3 覆盖 h264、双机各并发1限速1100k（实测上行34.6Mbps满载延迟1.5s、留半给豆包）、verify_netdisk_final 大小核验为准不信 done
* [飞书同步与单窗口导航](concepts/workflow-feishu-sync.md) - 本地是唯一源头、cite 结构化链接、跨文档必新开是平台事实、左侧目录树单窗口；新空间 8 课模型（课程库→全称容器=首页→章/全局→点）配置驱动 build_tree/resync/双验收、转发代理按进程限流换新进程
* [多平台统一流水线与新平台接入](concepts/workflow-multi-platform-pipeline.md) - 四阶段流水线平台无关、平台差异只发生在接入层、7 步入坑清单、素材形态矩阵（高顿/之了/esnai 实证）、平台专属坑勿跨平台套用

# 治理（Standard）

* [命名规范与变更分级控制](concepts/standard-naming-change-control.md) - L0/L1/L2 先方案后动、ADR 只增不改、类型词与 snake_case、精简原则、质量门
* [故障排查先验顺序](concepts/standard-debugging-first-principles.md) - 九成失败是自身问题、凭证最后怀疑、token 失效须有只读回包硬证据、交用户登录是最后手段
* [动态交互取证优先于静态逆向](concepts/standard-dynamic-observation.md) - 静态/离线复现卡死时让真实系统在真实界面跑起来、交互触发、在对象边界截获；人机分工、先证明真运行再取证

# 对照索引（Reference）

* [课程 profile 与多课程 ID 对照](concepts/reference-course-profiles.md) - 一门课一张档案卡、glivepro 正课 vs epiphany 名师课、税法/会计各 ID
