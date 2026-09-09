# 架构与启动



## 目录

- `Client/`：Cocos Creator 3.8.7 项目。
- `Client/assets/ty-framework/`：框架运行时代码。
- `Client/assets/scripts/`：业务逻辑入口与示例 UI。
- `Client/assets/asset-raw/`：运行时 bundle 资源。
- `Client/assets/asset-art/`：美术和 PSD/图集资源。
- `Client/assets/editor/`：编辑器扩展配置。
- `Client/extensions/`：Cocos Creator 编辑器扩展。
- `Design/`：Luban 配表工程。

## 运行时入口

`Client/assets/scripts/Main.ts`

1. `onLoad()` 调用 `tyou.onLoad()`。
2. `start()` 调用 `await tyou.onCreate()`。
3. 设置 `UICanvas` 和根节点为常驻节点。
4. 后台加载 bundle 和预加载资源。
5. `appStart()` 播放 BGM、加载配置表、切场景、打开 UI。
6. `update()` 调用 `tyou.onUpdate(deltaTime)`。
7. `onDestroy()` 调用 `tyou.onDestroy()`。

## 框架入口

`Client/assets/ty-framework/Tyou.ts`

- 初始化全局 `globalThis.tyou = new Tyou()`。
- 基础模块先实例化：`res/event/timer/fsm/storage/sdk/http/i18n/ecs/update/viewport`。
- 依赖其他模块的后加载模块在 `onLoad()` 创建：`pool/audio/scene/ui/table/game`。
- 启动阶段通过 `tyou.loadTablesAsync()` 加载 Luban 配表；成功后由 `Tyou` 编排刷新 `tyou.i18n`，`TableModule` 不直接依赖多语言或 Loading UI。
- `onLoad()` 要求场景中存在 `GameRoot`，缺失时抛出明确错误。
- `ViewportModule.onCreate()` 先建立可视区/安全区快照，再由 `UIModule` 订阅变化。
- `UIModule.onCreate()` 要求存在 `UICanvas`、`UICanvas/UICamera` 和 `UICanvas/UIContent`；`UICamera` 必须带 `Camera`，`UIContent` 必须由 Scene 静态声明。

## 依赖方向

业务代码依赖 `ty-framework`，不要让框架核心反向依赖业务目录。

新增模块不要默认放入 `Client/assets/ty-framework/module/<name>/`，也不要默认修改 `Tyou.ts`。框架修改遵守根 `AGENTS.md` 的保护规则及 `sdd-explore/references/alignment-contract.md` 的授权判断。

## 框架保护

任何涉及 `Client/assets/ty-framework/` 的新增、删除、修改，都按框架变更分析必要性、调用链和生命周期影响。已有明确授权覆盖这些边界时继续实施；未获授权时先提出证据与业务层替代方案，不将普通业务需求解释为框架写权限。
