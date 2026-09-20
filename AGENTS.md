# AGENTS.md

请使用中文写提案和回答；代码标识、命令、路径、API 名称和日志原文保持原样。

本项目是 Cocos Creator 3.8.7 + TypeScript 的 Tyou 客户端框架，面向单人开发。当前 Codex 工作流以 `gpt-5.6-sol` 的 `medium/high/xhigh` 为兼容与评测基线，但仓库不强制模型或 reasoning；开发者在客户端或 CLI 自主选择。三档共享授权边界和工程要求，选择依据见 `tyou-dev/references/codex-native-workflow.md`。项目风险标签不会自动切换模型或 reasoning。

## Codex 原生入口

- Codex 会在会话启动时按当前工作目录构建一次 `AGENTS.md` 指令链。修改目标文件前，主动检查从仓库根到目标目录沿途尚未在当前会话生效的 `AGENTS.md` / `AGENTS.override.md`。
- 用 skill description 做任务路由；触发后只读取该 skill 的 `SKILL.md` 和当前任务所需的最少 reference。不要预加载全部项目文档。
- 主题参考位于 `.agents/skills/tyou-dev/references/`。实现事实按源码、当前工具输出和对应官方文档核验；这些证据不授予修改权限。当前用户要求和已批准边界优先于 skill 建议、旧任务摘要及记忆，仍须遵守宿主权限。
- `.codex/memory/` 只保存不能由源码或 topic reference 替代的项目知识，不镜像官方 Codex Memories、宿主任务状态或聊天记录。仅相关时检索；只读任务不更新记忆或文档。记忆不能恢复已撤销授权或覆盖当前要求。
- Codex 工作流、AGENTS 或 skill 触发规则发生变化时，先用 `openai-docs` 核验官方 Codex 特性，再修改项目规则。

## SDD Alignment Gate

- Direct、Planned、Deep 是 Tyou 风险标签，不是官方 Codex Plan mode。详细门槛、Change Contract 格式和重新对齐条件唯一以 `.agents/skills/sdd-explore/references/alignment-contract.md` 为准。
- 先判断任务是分析还是实施、已有授权是否覆盖目标、缺失信息是否必须由用户决定，再按唯一契约源判断风险与验证。领域、文件数量和选用 skill 本身不产生额外确认。
- 已授权的必要工作持续完成；合理且可逆的实现选择自行处理。只有需要用户决定的实质不确定性、未授权保护边界或明显扩大的风险才暂停依赖工作。已确认同一语义边界不重复问；先完成不依赖该答复的授权工作。
- Change Contract 和进度优先由对话及宿主 plan/任务状态承载；仅确需独立交接且已有写入授权时使用 `.codex/work/<task>.md`，完成后删除。不为普通暂停或上下文压缩重复写状态文件。
- 新消息默认用于修正当前任务；除非用户明确取消或替换目标，回答中途问题后继续原工作。因规则停下时指出具体来源、要求和缺少的授权或信息。

## 代码优先与技能路由

1. 优先用 `rg` 定位源码；不可用时用 VS Code `grep_search` 或 PowerShell `Select-String`。
2. 需求澄清、方案对比、颗粒度或改动范围对齐使用 `sdd-explore`；创建或修改 `SKILL.md` / `agents/openai.yaml` 使用 `skill-creator`；Tyou/Cocos 客户端任务使用 `tyou-dev`；小游戏首包、分包与 Bundle 优化使用 `optimize-minigame-packages`；Creator 扩展使用 `creator-extension-dev`；Prefab/Scene/meta/asset-index 使用 `cocos-asset-json`；Luban 与本地化使用对应专用 skill；Wiki 查询和同步分别使用 `wiki-query`、`wiki-sync`。
3. 修改生成链路前先找到源文件、生成器和确定性验证入口；不要直接修补生成产物来掩盖源问题。
4. 只有用户要求记录，或实施中产生值得版本化且已核验的项目决策/非显然问题时，才按 `memory-workflow.md` 保存项目知识。个人偏好、历史授权、临时进度和重复规则不保存；不为满足收尾格式而创建记忆。官方记忆和实验性上下文管理由产品设置控制。

## 高风险红线

### Tyou 框架

`Client/assets/ty-framework/` 默认只读。确需修改时，先说明为什么不能在业务层解决、影响模块与调用链、`Tyou.ts` 生命周期注册和回滚成本，并获得开发者明确确认。

### UI Prefab 与组件

1. UI Prefab 固有节点、布局、渲染和交互组件必须在源 Prefab 中声明；禁止用运行时代码中的 `new Node()`、`addComponent()` 或等价方式补建本应静态存在的 UI。
2. 可动态实例化已经独立制作并校验的其他 Prefab，但不得加载后再补其必需 UI 组件。
3. 普通 UI 默认禁止使用 `Graphics`。背景、边框、色块、图标、进度、遮罩和静态装饰优先使用 `Sprite`、`Label`、`Mask`、`Layout`、`UITransform` 等常用组件。
4. 只有确需程序化动态几何且常用组件无法实现时才允许 `Graphics` 或运行时程序化 UI；实施前说明用途、范围、重绘触发与最大频率、生命周期/释放点和目标平台验证。

### Cocos TypeScript

1. `Client/assets/` 下运行时代码禁止对非明确数组或 tuple 的 iterable 使用数组展开，包括 `[...set]`、`[...map.keys()]`、`[...map.values()]`、`[...iterable]`；使用 `Array.from(...)` 或显式循环。明确为数组、readonly 数组或 tuple 时允许展开。
2. 修改运行时 TypeScript 后，对本次改动文件运行 `node .agents/skills/tyou-dev/scripts/check-cocos-iterable-spread.mjs <file...>`；不要用 `--changed` 混入无关脏文件。
3. Web 构建差异是风险依据之一，不是规则生效条件；仅在任务涉及 Web 构建、发布回归或转换链路时验证最终 Web 包。

## 验证与收尾

完成表示：请求结果已经交付，必要验证通过或无法验证项已明确说明，且当前批准范围内没有剩余必做工作。满足后停止，不扩展到可选重构。

1. 验证必须对应实际风险：优先运行目标包测试/构建、静态检查、资源解析或生成器验证，不用 Markdown 结构完整代替行为正确。必要检查通过后，只有新修改、失败或未解决疑点才扩大或重复验证；小改动不新增复述实现的测试。
2. 验证只覆盖本次明确文件和受影响模块，保留用户既有脏工作区；最后至少运行 `git diff --check`。
3. 工作流改动运行 `.agents/skills/tyou-dev/scripts/check-codex-workflow.ps1`；需要统一路由时运行 `.agents/skills/tyou-dev/scripts/validate-task.ps1 -Files <file...>`。
4. Planned/Deep 实施完成后按 `alignment-contract.md` 复核实际语义边界，并检查 `git diff --stat`。需要机器检查路径边界时使用 `.agents/skills/tyou-dev/scripts/check-change-boundary.ps1`；该脚本不判断语义授权。
5. 本次实现直接改变文档事实时，同步受影响的 reference/README/Books；仅涉及映射变化才检查 `wiki-sync.yaml`。只读审查发现差异只报告。
6. 若创建过 `.codex/work/<task>.md`，完成后删除；最终回答按实际复杂度说明结果、验证与限制。Planned/Deep 实施另说明授权边界和实际 diff；不填写空项或重复模板。
