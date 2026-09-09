# Tyou Project Knowledge 与原生记忆

核验日期：2026-09-09。官方资料：[Codex Memories](https://learn.chatgpt.com/docs/customization/memories)、[Astra 上下文管理](https://learn.chatgpt.com/docs/models#experimental-context-management)。

## 系统归属与路径

仓库根目录下的 `.codex/memory/` 是 Tyou 开发者自定义的项目记忆系统，本文称为 Project Knowledge。它由项目规则按需检索和维护，随 Git 版本化；放在 `.codex` 下不意味着它就是官方原生记忆，也不会因升级 GPT-6 自动变成官方存储。

官方 Codex Memories 位于用户的 `CODEX_HOME/memories/`，默认是 `~/.codex/memories/`，属于产品生成状态。注意仓库相对路径的 `memory` 与用户目录中的 `memories` 不同；维护、精简或删除项目知识条目不授权修改官方记忆内容。[官方存储说明](https://learn.chatgpt.com/docs/customization/memories#local-memory-storage)

本地项目记忆系统继续保留：索引、按需读取、获授权写入和校验入口均在。精简的是重复模板、空分类占位、`type/status` 状态生命周期和无实质核验的读取写回；不是停用整个自定义系统，也不是将其迁移到官方 Memories。

## 职责

| 信息 | 所在位置 | 维护方式 |
| --- | --- | --- |
| 必须稳定执行的项目规则 | AGENTS / skills / topic reference | 版本化，随授权变更同步 |
| 当前任务的目标、授权、进度、工具结果 | 对话及宿主 plan/历史/任务笔记 | 优先使用当前宿主提供的能力 |
| 跨任务自动召回 | 用户 `CODEX_HOME/memories/` 下的官方 Codex Memories | 由产品生成与控制，不手工镜像 |
| 值得版本化的项目特有决策、非显然问题 | 仓库 `.codex/memory/` 下的自定义 Project Knowledge | 仅有实质价值且写入获授权时维护 |

Astra 实验性上下文管理支持同一任务跨上下文窗口记笔记、检索早先消息和工具结果；不等同跨任务 Memories。官方当前说明该实验默认关闭，受客户端、账号及登录方式限制，不能因模型名是 GPT-6 就假定已开启。官方 Memories 也默认关闭，使用与生成可独立控制，通过产品设置或 `/memories` 管理。该目录不依赖任何实验开关，不替用户自动启用它们。

## 读取与冲突

仅在项目历史取舍可能影响本次判断时检索索引和相关条目，不常驻全文加载，不要求每次任务读记忆，也不以固定篇数限制必要证据。

当前任务的用户要求、授权边界及适用规则决定可做什么；源码、工具输出及对应官方文档决定当前事实。项目记忆、原生记忆和任务摘要仅作线索，不能覆盖当前要求、恢复旧授权或把历史错误变成现行规范。

发现过期或冲突时：

- 只读任务：忽略错误结论，报告证据；不刷新日期、状态或索引。
- 已授权的知识维护/相关实施：修正仍有价值的条目，或删除失效、重复、被替代的条目并移除索引链接。不保留 stale/superseded 正文供以后反复召回，不做旧格式兼容。
- 只是再次读到仍适用的内容，不写回 `last_verified`；该字段记录最近一次实质核验/维护，不是访问时间。

## 写入

只有用户明确要求记录，或当前实施产生已经核验、值得随仓库保存的项目决策/非显然问题时写入。先确认源码或现有 topic reference 不能直接替代它；一般项目 API、路径和官方链接进入对应 reference，不重复建条目。

不保存个人聊天偏好、旧授权、模型默认值、prompt 模板镜像、临时计划、任务完成报告、工具日志、猜测或敏感信息。普通任务完成不自动生成记忆，也不需要声明“本次没有记忆”。

用户的内容授权不替代宿主文件系统权限。官方 `workspace-write` 默认递归保护 `.codex`：有记录/删除授权但宿主不允许写入时，只报告受阻内容，不换路径、改变沙箱或反复重试来绕过保护。使用产品批准机制获得必要权限后再维护；知识维护受阻不应阻断无依赖的业务工作。参见[受保护路径](https://learn.chatgpt.com/docs/agent-approvals-security#protected-paths-in-writable-roots)。

这个限制按路径生效，也会保护仓库里自定义的 `.codex/memory/`；不能据此把项目记忆误认成官方记忆。

## 最小格式

条目直接放在 `.codex/memory/<topic>.md`，索引中每条一行相对链接；没有条目时保留空索引即可，不预建分类目录。

```yaml
---
description: 何时需要这条项目知识
source: 仓库相对证据路径、官方链接或 user-confirmed:YYYY-MM-DD
last_verified: YYYY-MM-DD
---
```

正文简述已核验结论、项目特有原因和证据。无需重复标题模板、状态生命周期或“如何应用”指令。参考 `../templates/project-knowledge.md`。

仅在条目、索引、checker 或其格式变更时运行 `scripts/check-project-knowledge.ps1`；该检查只证明格式、索引和路径有效，不证明内容真实或授权有效。

## 独立交接

先使用原生任务恢复与历史检索。确需独立交接且有写入授权时使用 `.codex/work/<task>.md`，记录未完成工作、证据和需用户决定的事项；恢复时仍以当前要求为准。完成后删除。不要因普通暂停、询问或上下文压缩就额外创建文件。
