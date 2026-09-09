---
name: sdd-explore
description: Tyou 需求、方案和语义边界对齐。用于明确要求先分析/SDD/explore、需要用户决定的实质不确定性，或尚未完成影响分析的框架/公共契约/schema/工作流高风险变更。复用已有授权，按 alignment-contract.md 决定是否询问；明确且已授权的实施不为重新确认而触发。
---

# SDD Explore

用轻量、对话式 SDD 对齐开发者意图、设计颗粒度和语义边界。保留 spec 的决策价值，不恢复 OpenSpec CLI 或 proposal/design/tasks 仪式。

## 只读边界

- 可以读取源码、AGENTS、references、`.codex/memory/` Project Knowledge，并运行不会写项目状态的诊断。
- 显式只读任务和未授权阶段不写项目状态。对齐完成且已有实施授权后，结束本 skill 的探索阶段，交给领域 skill 完成实施；加载过本 skill 不会将整个后续任务永久变为只读。

## 工作流

1. 读取目标路径尚未生效的 AGENTS 和最少相关 reference，确认现状与约束。
2. 完整读取 `references/alignment-contract.md`，据此判断模式、确认状态和是否需要重新对齐。
3. 判断不确定性来自需求、开发偏好、技术方案还是范围；只有答案会改变方案时才问问题，每轮最多 1-3 个。
4. 需要对齐时说明契约、已有授权和仍缺的信息；只在确实需要新答复时等待，常规实现选择自行处理。
5. 契约获批后交回 `tyou-dev` 和领域 skill，按获批语义边界实施；本 skill 不负责 apply/archive。

## Single rule source

Direct/Planned/Deep 门槛、Change Contract 字段、确认规则和 Re-alignment 条件只在 `references/alignment-contract.md` 维护；本文件不得复制或改写这些详细定义。

## 状态

默认在对话和宿主 plan/任务状态中维护契约。独立文件交接按 `alignment-contract.md`；Project Knowledge 只承载稳定项目知识，不承载进度或授权快照。
