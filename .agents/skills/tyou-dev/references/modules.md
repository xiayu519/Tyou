# 模块 API 速查

所有模块通过全局 `tyou` 访问。

## 模块表

| 模块 | 用途 | 入口 |
| --- | --- | --- |
| 资源 | 资源加载、bundle、引用计数 | `tyou.res` |
| UI | 窗口栈、层级、模糊背景、Tip | `tyou.ui` |
| 事件 | 优先级事件、once、waitFor、批量绑定、嵌套 emit 安全 | `tyou.event` |
| 计时器 | 绝对时间 + 最小堆定时任务、暂停/恢复/诊断 | `tyou.timer` |
| 音频 | BGM/音效 | `tyou.audio` |
| 场景 | 场景注册和切换 | `tyou.scene` |
| 对象池 | Node/Class 池、等待队列诊断 | `tyou.pool` |
| FSM | 状态机 | `tyou.fsm` |
| ECS | ECS 根系统 | `tyou.ecs` |
| HTTP | HTTP 请求、query 参数编码 | `tyou.http` |
| 存储 | 本地持久化、安全解析、时间作用域数据 | `tyou.storage` |
| 小游戏 SDK | 微信/抖音平台识别、登录、激励视频 | `tyou.sdk` |
| 屏幕环境 | 可视区、安全区、方向、宽度档位和变化通知 | `tyou.viewport` |
| 配表 | Luban 二进制表 | `tyou.table` |
| 多语言 | Luban 文本表、切语言、格式化文本 | `tyou.i18n` |
| Update | 快照式 Update 回调管理 | `tyou.update` |
| 世界 | 服务器时间、跨天检测、时间缩放 | `tyou.game` |

## 生命周期

模块通常实现：

```ts
onCreate(): void | Promise<void>
onUpdate(dt: number): void
onDestroy(): void
```

新增模块时保持与 `Module` 基类风格一致，并在 `Tyou.ts` 的 `onCreate/onUpdate/onDestroy` 中接入。依赖 Luban 表的模块不要把解析逻辑塞进 `TableModule`；启动阶段由 `Tyou` 编排 `tyou.loadTablesAsync()`，成功后再刷新依赖表的模块。

启动场景约定：

- `GameRoot` 用于挂载 `GameWorld`。
- `UICanvas` 是 UI 根节点。
- `UICanvas/UICamera` 必须带 `Camera` 组件。

## 常见模式

```ts
await tyou.res.loadAssetAsync("AssetName");
await tyou.ui.showUIAsync(UIName.TestUI);
tyou.event.emit("EventName", arg0, arg1);
tyou.event.emitArray("EventName", [arg0, arg1]);
const args = await tyou.event.waitFor("EventName", 5000);
await tyou.scene.loadSceneAsync(SceneEnum.Login);
tyou.audio.playBGM("BGM_Main");
tyou.i18n.get("common_ok");
```

对象池的 Node 池租借/归还、`poolName || assetPath` key 语义和 Prefab 释放契约见 `pool-api.md`。

AudioSource 池、AudioClip 引用、BGM 切换和销毁顺序见 `audio-lifecycle.md`。

HTTP 请求、小游戏平台 request/WebSocket 适配、错误事件、abort 和网络节点生命周期见 `network-http.md`。
小游戏平台识别、登录、激励视频配置、并发和销毁契约见 `sdk-platform.md`。
可视区、安全区、响应式档位和 UI 变化通知见 `viewport-layout.md`。
Scene / Table / Localization 启动顺序与依赖方向见 `startup-chain.md`。
FSM 异步切换串行化、reset/destroy 生命周期和快照 update 契约见 `fsm-lifecycle.md`。

基础运行时服务补充约定：

- `tyou.timer.addTimer` 的回调参数保持数组语义：`callback(args)`，不要改成展开参数。
- `tyou.event.emit` 保持最多 5 个显式参数；动态参数数组使用 `emitArray`。
- `tyou.update.onUpdate` 使用当前帧快照，更新中新增回调从后续帧开始执行。
- `tyou.storage.get(key)` 未传默认值时保留缺失 key 返回 `null` 的旧语义；解析失败返回 `undefined`。
- `tyou.game.setServerTime` 可接收 Unix 秒或毫秒，`getServerTime()` 返回 Unix 秒。

## 框架模块变更

不要默认新增或修改 `ty-framework/module`。确需扩展时说明业务层替代方案与 `Tyou.ts` 生命周期影响，并按根保护规则和唯一契约源检查授权；同一明确授权不重复确认。
