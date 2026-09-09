# Codex 原生工作流

官方核验：2026-09-09。项目默认值以 `.codex/config.toml` 为准，eval 默认读取同一配置；不要从 AGENTS 文案推断实际会话模型。

## 官方来源与能力边界

- [GPT-6 Astra 模型](https://developers.openai.com/api/docs/models/gpt-6-astra)
- [GPT-6 提示与迁移](https://developers.openai.com/api/docs/guides/latest-model?model=gpt-6-astra#prompting-best-practices)
- [Codex 模型与上下文管理](https://learn.chatgpt.com/docs/models)
- [配置优先级](https://learn.chatgpt.com/docs/config-file/config-basic#configuration-precedence)
- [AGENTS 加载](https://learn.chatgpt.com/docs/agent-configuration/agents-md)
- [Skills](https://learn.chatgpt.com/docs/build-skills)
- [Codex Memories](https://learn.chatgpt.com/docs/customization/memories)

CLI 参数、会话选择、受信任项目配置、用户配置和宿主默认值可能不同；评测报告模型、effort、CLI 版本及运行能力。配置解析成功不证明模型请求或特定工具兼容。

Codex 在启动时按根到 CWD 加载 AGENTS，每层优先 override；修改目标前检查尚未加载的路径规则。Skill metadata 用于发现，正文按需加载；审查触发准确性时还要检查正文是否引入额外门禁。

## Reasoning

GPT-6 Astra 支持 `low/medium/high/xhigh/max`，不支持 `none/minimal`。五档共享结果、授权与工程不变量；低档不减少必要验证，高档不扩大任务范围。项目暂以 `high` 为普通与 Plan 起点，保留原普通任务的迁移比较基线；这不是实测最优档位。

| Effort | 初始选择建议 |
| --- | --- |
| low | 明确查询、精确局部修改、确定性执行 |
| medium | 常规业务实现、一般调试、明确的 UI/配表联动 |
| high | 多模块问题、复杂调试、生命周期分析 |
| xhigh | 架构取舍、竞态、复杂迁移与较长审查 |
| max | 最难问题，质量收益足以承担额外时间/用量 |

用客户端模型控制或 CLI `-c model_reasoning_effort='"low"'` 选择实际 effort。Plan 是交互方式，Direct/Planned/Deep 是项目风险标签，均不等同计算档位。提示词中的“升级思考”不改变请求参数。

Ultra 是使用子代理的宿主模式，不是第六个 API effort。单人开发不等同多个人审批；是否使用子代理以用户和宿主授权为准，不因模型升级全局开启。并行只读工具可按依赖关系批量执行。

API 的 async tools、steering、`configuration_update`、prompt caching 与 compaction 由宿主实现。特别是 configuration_update 仅支持特定单代理模式，不能与自动 compaction/truncation 混用；不将这些 API 参数直接加入仓库配置。使用前查对应官方能力和当前客户端支持。

## 授权与持续执行

详细定义只在 `sdd-explore/references/alignment-contract.md`。识别本任务已有授权、常规可逆选择和真正缺少的用户决定。已授权的必要工作持续完成；只读请求不写文件。补充内部实现细节不触发重复确认。

GPT-6 对 skills/AGENTS 更敏感，维护规则时优先清理冲突、重复确认和强制仪式。不得把历史记忆视为权限。避免将整份宿主提示或官方示例复制进项目；项目只保存 Tyou 特有约束。

## 记忆与任务状态

仓库内 `.codex/memory/` 是开发者自定义、随 Git 版本化的 Project Knowledge，升级后继续保留；官方 Codex Memories 使用用户的 `CODEX_HOME/memories/`（默认 `~/.codex/memories/`），由产品管理跨任务召回。Astra 任务笔记/历史检索服务于同一任务跨上下文窗口恢复，不是前两者的仓库镜像。路径归属、维护范围和权限边界唯一见 `memory-workflow.md`。

不因普通暂停写 `.codex/work/<task>.md`，不把个人偏好、历史授权、任务流水或原生记忆镜像为项目条目。当前没有知识时保持空索引即可。

## 验证

- 业务：按实际修改运行目标测试、构建或资源/生成校验，保留 Cocos iterable spread 检查。
- Skills：修改后用官方 quick_validate 加静态检查；格式通过不能证明路由正确。
- 工作流：routing 检查选择，outcome 检查真实读写、结果与提问；默认 smoke，发布模型/规则矩阵或明确要求时 full。
- 知识：条目/索引变更运行只读 checker；格式变更运行对应正反例测试。
- Wiki scan/diff 仅检查映射覆盖，不校验正文语义；普通文档修改不重复跑全仓扫描。

评测支持指定 `-Model` 作基线对比，默认跟随项目配置，`-Reasoning` 可选五档；`-CodexPath` 可指定机器上已有的兼容 CLI，不修改全局安装。路由允许读取相关规则，检查必要/禁止技能；非必要技能不按精确集合硬判失败。Outcome 记录全程消息和问题工具，不仅匹配最终回答；提问识别仍是启发式，需要结合记录复核。

隔离 CLI 评测默认关闭原生 Memories 的注入和生成，避免污染个人记忆；这是测试隔离，不是仓库的日常记忆策略。它也不证明桌面应用或实验性上下文功能已通过验证。

GPT-6 所用 CLI 必须兼容该模型，并保留 `code_mode_host`；旧 runner 关闭此能力会使工具不可执行。默认 `workspace-write` 会递归保护 `.codex/.agents/.git`，因此写入这些目录的 outcome 在预检中标为 `blocked`，不调用模型、不计为通过、不自动提升权限。此类覆盖保留在 full 中，需独立获授权的兼容宿主验证；默认 smoke 只含该沙箱可执行的场景。依据：[官方受保护路径](https://learn.chatgpt.com/docs/agent-approvals-security#protected-paths-in-writable-roots)。

必要检查通过后，仅新修改、失败或未解决疑点触发重复/扩展验证。简单任务报告结果和关键证据即可。
