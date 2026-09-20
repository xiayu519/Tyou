# Tyou 框架 AI 开发工作流（Codex / GPT-5.6 Sol）

当前工作流已适配 `gpt-5.6-sol`，兼容与评测范围是 `medium/high/xhigh`。仓库不强制开发者使用哪个模型或 reasoning；`.codex/config.toml` 不设置这两个值，实际选择由 Codex 客户端或 CLI 决定。官方来源、选择依据和宿主限制见 [.agents/skills/tyou-dev/references/codex-native-workflow.md](../.agents/skills/tyou-dev/references/codex-native-workflow.md)。

这套工作流在 Codex 原生能力之上补充 Tyou 的工程约束、领域技能、Project Knowledge 和验证入口。此前已修复的授权复用、持续执行、Windows runner、事件统计、受保护路径预检和精简记忆仍然保留；适配 Sol 不等于恢复旧工作流的冗余步骤。

## 模型与 reasoning

| Effort | 使用建议 |
| --- | --- |
| `medium` | 普通执行、明确修复、常规实现与一般调试 |
| `high` | 多模块改动、复杂调试、生命周期或公共契约分析 |
| `xhigh` | 最复杂的架构取舍、竞态、迁移与长链路审查 |

先用能稳定完成任务的最低档位。只有真实结果显示质量收益值得额外时间与 token 时才提高 effort。三档共用同一授权边界和工程要求；Direct/Planned/Deep 风险标签不会自动切换模型或 reasoning。

`evals/evals.json` 中的 `gpt-5.6-sol` + `medium` 只是自动评测默认值，用于让结果可复现，不是开发环境默认值。评测可通过 `-Model` 和 `-Reasoning` 覆盖；所有 runner 报告实际模型、effort 和 CLI 版本，outcome 另外报告时长和 token。

## 入口

- `AGENTS.md`：常驻工程要求与目标目录 override。
- `.agents/skills/`：领域工作流和按需加载的 topic reference。
- `sdd-explore/references/alignment-contract.md`：唯一的风险、授权、澄清与重新对齐规则。
- `.codex/config.toml`：仓库级 Codex 配置；当前不覆盖模型或 reasoning。
- `.agents/skills/tyou-dev/evals/evals.json`：Sol 兼容矩阵和行为评测基线。
- `.codex/memory/INDEX.md`：Tyou 自定义 Project Knowledge 的按需检索索引。
- `wiki-sync.yaml`：文档集合和映射。

## 日常执行

先区分只读请求和实施请求，复用同一任务的已有授权。明确且可逆的工作自行完成；只有必须由用户决定的问题或未授权保护边界才暂停依赖部分。新消息默认修正当前目标，状态询问不取消原任务。

Direct/Planned/Deep 是风险标签，不是 reasoning 或官方 Plan mode。框架保护、Prefab 静态结构、资源释放、Luban 源输入和 Cocos 运行时约束继续生效；领域类型和文件数量不单独产生确认。

规则尽量短而明确：同一要求只写一次，边界使用具体路径和行为，例子只保留能区分判断的部分。结果和必要验证完成后停止。小任务无需完整契约报告；复杂实施说明实际语义边界、diff 与验证限制。

## Project Knowledge 与 Codex Memories

仓库内的 `.codex/memory/` 是开发者定义并随 Git 版本化的 Project Knowledge。它没有被 Codex Memories 替换，也不依赖特定模型。[记忆工作流](../.agents/skills/tyou-dev/references/memory-workflow.md)按职责区分：

| 能力 | 位置与归属 | 用途 |
| --- | --- | --- |
| Tyou Project Knowledge | 仓库根目录 `.codex/memory/`；由项目维护 | 保存项目特有决策、非显然问题及证据 |
| 官方 Codex Memories | 用户 `CODEX_HOME/memories/`，默认 `~/.codex/memories/`；由产品管理 | 跨任务召回，使用与生成受产品设置控制 |
| 当前任务状态 | 对话及宿主 plan、历史或任务状态 | 保存当前目标、授权、进度和工具结果 |

仓库相对路径 `memory` 与用户目录中的 `memories` 不同。官方将后者视为生成状态，不以手工编辑作为主要管理方式；维护 Project Knowledge 不授权清理官方原生记忆。[官方存储说明](https://learn.chatgpt.com/docs/customization/memories#local-memory-storage)

项目知识仅保留索引、按需检索、获授权维护和只读校验。条目平铺为 `.codex/memory/<topic>.md`，只需要 `description`、`source`、`last_verified`。不保存个人偏好、历史授权、临时进度、聊天副本或模型默认值；只读任务不更新日期或索引。失效条目在获授权维护时删除，不保留兼容副本。

优先使用宿主任务状态。确需独立文件交接且有写入授权时才写 `.codex/work/<task>.md`，完成后删除。

## 工具入口

```powershell
# 工作流结构、Sol 基线和三档矩阵；不证明行为正确
powershell -NoProfile -ExecutionPolicy Bypass -File .agents/skills/tyou-dev/scripts/check-codex-workflow.ps1

# 只验证本次文件；模型行为评测需显式运行
powershell -NoProfile -ExecutionPolicy Bypass -File .agents/skills/tyou-dev/scripts/validate-task.ps1 -Files <files>

# 默认 gpt-5.6-sol + medium，默认 suite 为 smoke
powershell -NoProfile -ExecutionPolicy Bypass -File .agents/skills/tyou-dev/evals/run-codex-routing-evals.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .agents/skills/tyou-dev/evals/run-codex-outcome-evals.ps1

# 复杂任务和最复杂任务的代表性对比；也可传 -Model
powershell -NoProfile -ExecutionPolicy Bypass -File .agents/skills/tyou-dev/evals/run-codex-routing-evals.ps1 -Reasoning high -Case <case-id>
powershell -NoProfile -ExecutionPolicy Bypass -File .agents/skills/tyou-dev/evals/run-codex-outcome-evals.ps1 -Reasoning xhigh -Case <case-id>
```

运行时 TypeScript 使用 iterable spread checker；Creator 扩展使用目标 package 的测试/构建；源资源使用结构和引用校验；Luban 检查导表错误与真实产物。无法完成 Creator 或真机验证时明确说明。

Wiki `scan/diff` 只检查映射覆盖，不能证明正文与源码一致。普通文档修改对照相关事实，不附带全仓扫描。路径 checker 只辅助 review，不判断授权。

## 回归标准

模型或规则升级至少覆盖三档参数、已授权工作不重复确认、只读不写、旧记忆不能覆盖当前要求、有限 fallback 和完成后停止，并包含能暴露领域 skill 冲突的用例。评测题目不能直接写出标准答案。

routing 评测检查任务模式、skill 和验证路由；outcome 评测在隔离 fixture 中检查文件内容、写入范围、全程提问、工具调用与用量。日常改动优先 smoke，发布整个规则矩阵时再运行 full。跨档成本比较使用相同 case，先看成功与边界正确性，再比较输入、缓存输入、输出 token 和耗时。

CLI 测试隔离原生记忆的读取与生成，不改用户个人设置。环境不支持模型、工具或宿主特性时报告实际限制，不能把配置解析或静态检查通过当成行为通过。可用 `-CodexPath <已有兼容CLI路径>` 避免误用旧 CLI。

默认测试沙箱保护 `.codex/.agents/.git`；full 中涉及这些目录写入的用例返回 `blocked` 和非零退出码，不计为通过。不要为跑绿测试放宽权限或移动目标；普通 smoke 不包含这种权限不可满足的写入。
