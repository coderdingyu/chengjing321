# 澄镜 InterviewOS — Agent 实现契约

权威规格：`docs/项目计划书.md`、`docs/需求分析书.md`。需求编号必须出现在对应实现的类/方法注释或测试名中。

## 产品硬约束

- 练习与评估分册隔离。`hiringScore` 只能聚合 CONTENT / JOB_FIT，禁止视觉特征。见 `NFR-ETH-02`、`FR-SC-04`。
- 原视频帧默认不落盘，只存量化指标。`FR-VS-03`、`NFR-ETH-03`。
- 未同意的采集项不得发生。`FR-CN-01`、`FR-CN-02`。
- 无 `EvidenceRef` 的已评分条目不得入库；未覆盖必须 `status=UNCOVERED` 且 score 为空。
- 所有 LLM / ASR / TTS / RTC / Vision 必须走 `com.interviewos.ai` 或对应 Port，禁止业务代码直呼供应商 SDK。
- 热状态在 Redis，快照在 Mongo，禁止只靠 JVM 内存恢复会话。`FR-INT-08`、`NFR-AV-01`。
- 界面默认简体中文。不要做 RAG、日历、作弊 Copilot、自研 SFU。
- 按用户 2026-09-21 的明确要求，允许可切换的 3D 面试官形象；只用于交流呈现，不做视觉评分或摄像头追踪。

## 技术栈

- 后端：Spring Boot 3.4、Java 17（可在 JDK 25 运行）、`/api/v1`
- 前端：React 18 + TypeScript + Vite + Tailwind
- 视觉：`services/vision` FastAPI
- 存储：MySQL + Redis + MongoDB（`deploy/docker-compose.yml`）

## 代码规范

- 包名 `com.interviewos`
- 统一 `ApiResponse<T>`，领域与 DTO 分离
- 评估路径必须有单元测试锁住 hiring 与 visual 隔离
- 新增功能先对需求编号，再写代码
