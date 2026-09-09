# Tyou 框架 AI 开发工作流（Codex / GPT-6）

当前面向 GPT-6 Astra。模型与 reasoning 默认值在 `.codex/config.toml`；五档使用建议、官方来源和宿主能力限制见 [.agents/skills/tyou-dev/references/codex-native-workflow.md](../.agents/skills/tyou-dev/references/codex-native-workflow.md)。

这套工作流是在 Codex 原生能力之上补充 Tyou 的工程约束、领域技能、自定义项目记忆和验证入口，不另建一套对话或任务恢复系统。GPT-6 升级保留这些项目能力，主要清理重复确认、互相冲突的规则和无实际价值的强制步骤。

项目当前普通任务与 Plan 默认均为 `high`，可按任务选择 `low / medium / high / xhigh / max`。这些档位共用相同授权边界和必要验证，`high` 只是迁移起点，不是已证明的最优档位；实际会话选择可能覆盖项目默认值。

## 入口

- `AGENTS.md`：常驻工程要求与目标目录 override。
- `.agents/skills/`：领域工作流和按需加载的 topic reference。
- `sdd-explore/references/alignment-contract.md`：唯一的风险、授权、澄清与重新对齐规则。
- `.codex/config.toml`：默认模型与 effort；会话/CLI 选择可以覆盖。
- `.codex/memory/INDEX.md`：Tyou 自定义项目记忆（Project Knowledge）的按需检索索引。
- `wiki-sync.yaml`：文档集合和映射。

## 日常执行

先区分只读请求和实施请求，复用同一任务的已有授权。明确且可逆的工作自行完成；只有必须由用户决定的问题或未授权保护边界才暂停依赖部分。新消息默认修正当前目标，状态询问不取消原任务。

Direct/Planned/Deep 是风险标签，不是 reasoning 或官方 Plan mode。框架保护、Prefab 静态结构、资源释放、Luban 源输入和 Cocos 运行时约束继续生效；领域类型和文件数量不单独产生确认。

结果和必要验证完成后停止。小任务无需完整契约报告；复杂实施说明实际语义边界、diff 与验证限制。

## 自定义项目记忆与 Codex 原生记忆

仓库内的 `.codex/memory/` 是开发者自己定义的项目记忆系统，升级后继续使用；并没有被 Codex 原生记忆替换或整体删除。[记忆工作流](../.agents/skills/tyou-dev/references/memory-workflow.md)按职责区分：

| 能力 | 位置与归属 | 用途 |
| --- | --- | --- |
| Tyou 自定义项目记忆 / Project Knowledge | 仓库根目录下的 `.codex/memory/`；由项目维护并随 Git 版本化 | 保存项目特有决策、非显然问题及其证据 |
| 官方 Codex Memories | 用户的 `CODEX_HOME/memories/`，默认 `~/.codex/memories/`；由产品管理 | 跨任务自动召回，使用与生成受产品设置控制 |
| Astra 任务笔记与历史检索 | 当前任务的宿主状态；不是本仓库的记忆目录 | 帮助同一任务跨上下文窗口继续 |

注意仓库相对路径 `memory` 与用户目录中的 `memories` 不同。官方将后者视为生成状态，不以手工编辑作为主要管理方式；维护 Tyou 项目记忆不意味着清理官方原生记忆。[官方存储说明](https://learn.chatgpt.com/docs/customization/memories#local-memory-storage)

### 自定义系统保留什么、精简什么

- 保留 `.codex/memory/INDEX.md`、按需检索、获授权的知识维护及只读格式检查器；知识条目平铺为 `.codex/memory/<topic>.md`。
- 用单一 `project-knowledge.md` 模板替代旧的 decision/feedback/problem/reference 四套模板，不再预建四类空目录。条目只需 `description`、`source`、`last_verified`，不维护 `type/status` 生命周期。
- 取消每次读取后更新日期、普通收尾强制记录和重复保存聊天/任务状态。精简这些功能不等于删除自定义系统，也不要求启用官方 Memories 才能使用它。

官方记忆不能代替必须稳定生效的 AGENTS。项目知识也不镜像原生记忆、个人偏好、历史授权或临时进度。只读任务不更新日期、状态或索引。失效/冲突条目在获授权维护时删除，不保存旧版兼容层；无条目时保持空索引。

优先使用宿主任务恢复；确需独立文件交接且有写入授权时才写 `.codex/work/<task>.md`，完成后删除。不为普通暂停创建额外状态。

## 工具入口

```powershell
# 工作流结构与模型配置；不证明语义正确
powershell -NoProfile -ExecutionPolicy Bypass -File .agents/skills/tyou-dev/scripts/check-codex-workflow.ps1

# 只验证本次文件；模型评测另外显式运行
powershell -NoProfile -ExecutionPolicy Bypass -File .agents/skills/tyou-dev/scripts/validate-task.ps1 -Files <files>

# 默认 smoke；按任务选择模型/effort/case；发布时可选 full
powershell -NoProfile -ExecutionPolicy Bypass -File .agents/skills/tyou-dev/evals/run-codex-routing-evals.ps1 -Reasoning high
powershell -NoProfile -ExecutionPolicy Bypass -File .agents/skills/tyou-dev/evals/run-codex-outcome-evals.ps1 -Reasoning high

# 项目知识 checker 的有效/无效格式、索引、路径和只读性回归
powershell -NoProfile -ExecutionPolicy Bypass -File .agents/skills/tyou-dev/tests/check-project-knowledge.test.ps1
```

运行时 TS 使用 iterable spread checker；Creator 扩展使用目标 package 实际的测试/构建；源资源使用结构和引用校验；Luban 检查导表错误与真实产物。无法完成 Creator/真机验证时明确说明。

Wiki `scan/diff` 只检查映射覆盖，不能证明正文与源码一致。普通文档修改对照相关事实，不附带全仓扫描。路径 checker 仅辅助 review，不判断授权。

## 回归标准

模型/规则升级覆盖五档参数、已授权工作不重复确认、只读不写、旧记忆不能覆盖当前要求、合理 fallback、任务完成后停止，并包含能暴露领域 skill 冲突的用例。评测不要把题目直接写成标准答案。

隔离 outcome fixture 检查文件内容和写入范围，记录全程提问、调用与用量。CLI 测试隔离原生记忆的读取与生成；不改用户的个人记忆设置。环境不支持模型、工具或实验特性时报告实际限制，不能把配置解析或静态检查通过当作行为通过。

可用 `-CodexPath <已有兼容CLI路径>` 避免误用 PATH 中的旧 CLI。默认测试沙箱保护 `.codex/.agents/.git`；full 中涉及这些目录写入的用例返回 `blocked` 和非零退出码，不计通过。不要为跑绿测试放宽权限或移动目标；普通 smoke 不包含这种权限不可满足的写入。

例如 `memory-delete-obsolete` 的目标是临时测试仓库中的自定义 `.codex/memory/`，不是用户的官方 `memories/`。它受阻是因为所在父目录 `.codex` 被沙箱保护，与这套记忆由谁定义无关；不代表项目记忆系统被删除或停用。
