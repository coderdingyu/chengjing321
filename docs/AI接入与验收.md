# StepFun Step 5 Preview 接入与质量验收

## 已实现的能力

- `ModelGateway`：服务端HTTP请求、JSON响应、90秒超时、并发上限、认证/限流/截断/格式错误处理。密钥不传前端、不写日志、不进入提示词。
- `CoachAiPort`：经历地图、情境出题、语义评价、分级提示、素材提纲五类独立任务。
- 上下文：当前岗位/JD、经历原文节点、最近回答、过去同节点练习的精简记录、重练原题与回答。
- 确定性校验：维度唯一、分值范围、每个有分数的维度必须引用本次回答的连续原话；没有依据显示未覆盖；缺证据或离线不能算掌握。
- 学习记录：提示级别在提交时固化；同题重练继承提示标记；换题验证重新记录独立性；不同题不比较总分。
- 原面试流程通过 `ProviderLlmAdapter` 接入同一真实服务。历史 Mock 适配器仅用于旧流程的无密钥演示与回归测试，新成长流程离线时不评分。
- 已移除根据图像亮度推断注视/参与度的行为评分；视觉服务仅做曝光提示，旧报告不再生成未经验证的表达总分。

## 本地启动

前端：在 `frontend` 目录执行 `npm run dev`。

后端：在项目根目录执行 `./scripts/start-backend.ps1`。需要重新构建时加 `-Build`。

启用真实模型：先停止旧后端，再执行 `./scripts/start-backend.ps1 -ConfigureModel`。脚本隐藏输入API Key，通过Windows DPAPI按当前用户加密保存到 `%LOCALAPPDATA%/InterviewOS/secrets/stepfun-key.xml`，不写入仓库。此文件不能直接复制给另一用户或机器使用。之后普通启动会自动解密到后端进程环境；只在服务商与地址均为官方StepFun配置时自动加载，不把保存的密钥发给其他地址。也可在自己的启动环境设置下列变量（环境变量密钥优先）：

| 变量 | 默认/用途 |
| --- | --- |
| LLM_PROVIDER | stepfun；mock表示显式离线 |
| LLM_BASE_URL | https://api.stepfun.com/v1 |
| LLM_MODEL | step-5-preview |
| LLM_API_KEY | 必填才会开启真实AI；不要放进前端变量 |
| LLM_TIMEOUT_SECONDS | 90；前端请求上限110秒 |
| LLM_REASONING_EFFORT | medium；可选low、medium、high |

重启后进入「教练设置 → 检测模型连接」。已配置与实际连通分别显示。检测只发送无个人数据的简短请求。

2026-09-20按用户指定切换至 `step-5-preview`，使用官方 `/v1/chat/completions`、`reasoning_effort=medium`、最多8000输出tokens、严格JSON Schema。StepFun请求不携带DeepSeek专用的thinking字段；不会自动切换模型。依据：[官方接口与模型名](https://platform.stepfun.com/docs/zh/api-reference/chat/chat-completion-create)、[JSON输出与校验](https://platform.stepfun.com/docs/zh/guides/developer/json-mode)。

实测普通JSON Mode曾出现根节点缺失、重复字段的问题，因此各AI任务使用单独的Schema限制对象/数组/字段类型，再做独立的业务与原文校验。解析器拒绝重复字段、尾随JSON和被截断的输出，不自动吞掉这些错误。

## 存储

本机开发默认H2文件数据库，成长记录、提示、素材、重练比较都持久保存，不是浏览器模拟数据。

生产配置沿用MySQL + Redis + MongoDB；正式编排见 `deploy/compose.production.yml`。以下为原本机开发服务连接示例，不应用于公网部署：

```text
MYSQL_URL=jdbc:mysql://127.0.0.1:3306/interviewos?useUnicode=true&characterEncoding=utf8&serverTimezone=Asia/Shanghai
MYSQL_DRIVER=com.mysql.cj.jdbc.Driver
MYSQL_USER=interviewos
MYSQL_PASSWORD=<your password>
STORE_MODE=external
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
REDIS_PASSWORD=<if required>
MONGO_URI=mongodb://127.0.0.1:27017/interviewos
MONGO_DATABASE=interviewos
```

成长记录在关系库；旧实时房间热状态写Redis，并同时保存Mongo恢复副本；字幕/指标快照写Mongo。外部存储故障会报错，不悄悄改存本机文件。开发文件模式与生产外部模式有明确区分。

## 验收

1. 后端：`cd backend`，`./mvnw.cmd -s .mvn/settings.xml test`。
2. 前端：`cd frontend`，`npm run build`。
3. 浏览器：登录 → 示例经历建图 → 提示 → 提交回答 → 复盘 → 同题重练 → 对比 → 换题验证 → 保存素材 → 确认事实 → 表达提纲；另走完三阶段现场案例。
4. 模型配置后：在项目根目录执行 `python eval/coach_quality.py --live --repeat 2`。会产生真实模型费用，使用单独的合成测试账号，不提交用户简历。

语义评测涵盖具体回答、关键词堆砌、无关回答、提示注入；检查原文引用、强弱答案区分、重复评分波动。结果写到被Git忽略的 `eval/out/coach-quality.json`。

结构校验只能证明引用来自原文，不能证明模型对原文的解释一定正确。真实模型效果需要人工抽查与持续扩充金标；小规模通过不代表已证明所有岗位上的评分有效性。语音已在2026-09-21接入阶跃流式ASR/TTS，见下方补齐验证。

## 初版验证记录（2026-09-20，切换StepFun之前）

- 后端26项测试全部通过，覆盖评分证据、真实HTTP协议、鉴权隔离、重复提交、模型失败回滚、提示继承、换题验证、素材确认与存储适配器。
- 前端生产构建通过；原面试流程冒烟检查与敏感行为扫描通过。
- 浏览器实际走通：登录、示例经历建图、提示、提交、复盘、同题重练对比、三阶段现场案例、换情境验证、素材保存与确认、表达提纲。检查了手机尺寸和桌面布局，并验证后端重启后的记录恢复。
- 页面验证使用本地演示账号与明确标注的虚构回答，体验数据保留在本地开发数据库中。
- 本机尚无 `LLM_API_KEY`，真实DeepSeek连接与语义质量评测尚未执行；当前页面明确显示离线练习，不生成能力分数。
- Docker服务当前未运行，MySQL、Redis、MongoDB的完整环境联调尚未执行；已通过的外部存储测试使用模拟客户端。

## StepFun切换验证（2026-09-20）

- 官方接口真实返回 `step-5-preview`；后端通过项目外的Windows加密文件加载密钥后，页面连接检测成功。
- 后端28项测试全部通过，新增供应商参数隔离、严格Schema请求、重复字段与尾随JSON拒绝检查；前端生产构建通过。
- 浏览器使用明确标注的虚构回答完成真实评分，四维反馈与引用定位正常展示；仓库密钥扫描未发现明文密钥。
- 真实模型验收：五类AI任务（地图、出题、评价、提示、提纲）全部跑通；4类回答各重复2次，共8次评价，10项检查全部通过。包括原文引用、强弱答案区分、无关回答/提示注入不判掌握、重复结果差距不超过25分。具体回答的测试折算均值93.75，空泛回答9.375，无关与注入均0（这里将未覆盖维度折算为0，仅用于测试统计，不改变页面的未覆盖显示）。报告见本地 `eval/out/coach-quality.json`。这是小规模回归验收，不是模型普遍可靠性的证明。
- 人工抽查仍发现语义边界问题：模型曾将“不能直接认定数据库整体过载”概括为“排除数据库整体过载”。原话引用正确不等于解释正确；此类假设、否定、确定性措辞需要继续扩充人工金标进行校准。当前训练分不能作为客观能力认证。


## 2026-09-21 补齐验证

新版评价使用 `coach-content-v3.0`，增加级别标准、否定/假设边界约束和第二次模型复核，保留初评。`eval/calibration_live.py --live` 使用持久任务接口验证4类合成回答；最新结果全部通过证据与未误判通过检查。具体回答75分、空泛及注入回答总分为空且未通过、保留不确定性的回答50分。不能将这一小样本结果称为人工标定或总体准确率。

语音通过 `VoicePort` 接入官方流式识别和流式合成。`python eval/voice_roundtrip.py` 使用独立合成测试账号，不读取或打印供应商密钥、不调用麦克风、不写原始音频文件。实际收到35段朗读音频并成功回传识别。仅 `eval/out/voice-roundtrip.json` 保存检查结果及合成问题文本。

参考官方协议：[流式语音识别](https://platform.stepfun.com/docs/zh/api-reference/audio/asr-stream)、[流式语音合成](https://platform.stepfun.com/docs/zh/api-reference/audio/ws-audio)。当前使用文档明确支持的 `stepaudio-2.5-asr-stream` 与 `stepaudio-3-tts`；面试内容推理保持 `step-5-preview`。

当前自动化回归累计47项全部通过（45项全量发布检查，加上语音同意撤销与重复连接两项回归）；前端构建通过。
