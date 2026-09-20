# Codex 原生工作流

官方核验：2026-09-20。当前工作流以 `gpt-5.6-sol` 的 `medium/high/xhigh` 为兼容与评测基线。`.codex/config.toml` 不设置模型或 reasoning；开发者在 Codex 客户端或 CLI 自主选择，AGENTS 文案和评测基线都不代表当前会话实际参数。

## 官方来源与能力边界

- [GPT-5.6 Sol 模型](https://developers.openai.com/api/docs/models/gpt-5.6-sol)
- [最新模型迁移与 reasoning 建议](https://developers.openai.com/api/docs/guides/latest-model?model=gpt-5.6)
- [Codex 模型选择](https://learn.chatgpt.com/docs/models)
- [配置优先级](https://learn.chatgpt.com/docs/config-file/config-basic#configuration-precedence)
- [AGENTS 加载](https://learn.chatgpt.com/docs/agent-configuration/agents-md)
- [Skills](https://learn.chatgpt.com/docs/build-skills)
- [Codex Memories](https://learn.chatgpt.com/docs/customization/memories)

项目配置会覆盖用户配置，CLI 参数又可覆盖项目配置，因此仓库不写入 model 或 reasoning 默认值。评测单独在 `evals/evals.json` 声明可复现的基线；所有 runner 报告模型、effort 和 CLI 版本，outcome 另外报告时长与实际用量。配置解析成功不证明模型请求、工具或宿主功能兼容。

Codex 在会话启动时按根目录到当前工作目录加载 AGENTS，每层优先采用 override。修改目标前检查尚未进入当前指令链的路径规则。Skill metadata 用于发现，正文按需加载；维护路由时同时检查正文是否引入多余门禁。

## Sol reasoning 基线

Sol 官方支持更多 reasoning 档位；Tyou 当前只承诺并评测以下三档。三个档位共享结果要求、授权边界和必要验证，提升 effort 不扩大任务范围，降低 effort 也不减少验收。

| Effort | 建议用途 |
| --- | --- |
| `medium` | 普通执行、明确修复、常规业务实现和一般调试；默认评测档 |
| `high` | 多模块问题、复杂调试、生命周期与公共契约分析 |
| `xhigh` | 最复杂的架构取舍、竞态、迁移和长链路审查 |

默认先用能稳定完成任务的最低档位；只有行为评测或实际任务表明质量收益值得额外延迟与 token 时再提高。`low`、`max` 等 Sol 可用档位不被项目禁止，但不在当前兼容矩阵内，也不宣称经过这套工作流验证。

用客户端模型控制或 CLI `-c model_reasoning_effort='"medium"'` 选择实际 effort。官方 Plan mode 是交互方式，Direct/Planned/Deep 是 Tyou 风险标签，两者都不自动切换计算档位。提示词中的“深入思考”不能代替实际请求参数。

## 提示与执行

Sol 适配采用精炼指令：同一要求只陈述一次，边界写具体，例子只保留能区分行为的部分。持续执行、授权复用、真实验证、完成后停止等当前通用修复继续保留；不为了恢复旧 Sol 名称而回滚这些行为。

详细授权与重新对齐规则只在 `sdd-explore/references/alignment-contract.md`。识别当前任务已有授权、合理可逆选择和真正缺少的用户决定。已授权的必要工作持续完成；只读请求不写文件；历史记忆不构成权限。

并行只读工具按依赖关系批量执行。是否使用子代理由用户、宿主和适用规则决定，不由模型或 effort 自动开启。API 的 async tools、steering、prompt caching、compaction 等能力由宿主实现，不把 API 参数直接写入仓库配置；使用前核对当前客户端支持。

## 记忆与任务状态

仓库内 `.codex/memory/` 是开发者自定义、随 Git 版本化的 Project Knowledge。官方 Codex Memories 位于用户的 `CODEX_HOME/memories/`（默认 `~/.codex/memories/`），由产品管理跨任务召回。当前任务的目标、进度和工具结果优先由对话及宿主任务状态承载。路径归属、维护范围和权限边界唯一见 `memory-workflow.md`。

不因普通暂停写 `.codex/work/<task>.md`，不把个人偏好、历史授权、任务流水或原生记忆镜像为项目条目。当前没有知识时保持空索引即可。

## 验证

- 业务：按实际修改运行目标测试、构建或资源/生成校验，保留 Cocos iterable spread 检查。
- Skills：修改后用官方 quick_validate 加静态检查；格式通过不能证明路由正确。
- 工作流：routing 检查选择，outcome 检查真实读写、结果与提问；默认 smoke，发布模型/规则矩阵或明确要求时 full。
- 知识：条目/索引变更运行只读 checker；格式变更运行对应正反例测试。
- Wiki scan/diff 只检查映射覆盖，不校验正文语义；普通文档修改不重复跑全仓扫描。

评测默认使用 `evals/evals.json` 中的 `gpt-5.6-sol` + `medium` 基线，`-Model` 和 `-Reasoning` 可显式覆盖；`-Reasoning` 限于当前三档矩阵。`-CodexPath` 可指定机器上已有的兼容 CLI，不修改全局安装。跨档比较优先使用同一代表性 case，并比较通过率、提问、时长及 token，用数据决定是否升级 effort。

路由评测允许读取相关规则并检查必要/禁止技能；非必要技能不按精确集合硬判失败。Outcome 记录全程消息、问题工具和用量，不只匹配最终回答；提问识别仍是启发式，需要结合记录复核。隔离 CLI 关闭原生 Memories 的注入和生成，避免污染个人记忆；这不代表桌面宿主的全部能力已验证。

Runner 保留 `code_mode_host`，并正确处理 Windows 进程退出码与事件集合。默认 `workspace-write` 会递归保护 `.codex/.agents/.git`，相应写入 outcome 在预检中标为 `blocked`，不调用模型、不计为通过、也不自动提升权限。此类覆盖保留在 full 中，需在获得授权的兼容宿主中独立验证。依据：[官方受保护路径](https://learn.chatgpt.com/docs/agent-approvals-security#protected-paths-in-writable-roots)。

必要检查通过后，只有新修改、失败或未解决疑点才扩展验证。简单任务报告结果和关键证据即可。
