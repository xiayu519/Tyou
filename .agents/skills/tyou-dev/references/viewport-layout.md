# 屏幕环境与响应式 UI

`tyou.viewport` 统一提供设计分辨率坐标系中的可视区、安全区和变化通知。它不识别具体设备型号，也不替业务决定节点布局。

## 快照

```ts
const snapshot = tyou.viewport.snapshot;
snapshot.visibleRect;
snapshot.safeRect;
snapshot.safeInsets;
snapshot.orientation;
snapshot.sizeClass;
snapshot.aspectRatio;
snapshot.revision;
```

- `visibleRect` 来自 `view.getVisibleOrigin()` 与 `view.getVisibleSize()`。
- `safeRect` 来自 `sys.getSafeAreaRect()`，并裁剪到可视区内。
- `safeInsets` 是安全区相对可视区的 `left/right/top/bottom` 内缩。
- `orientation` 为 `portrait`、`landscape` 或近似正方形时的 `square`。
- `sizeClass` 按安全区设计宽度划分：小于 600 为 `compact`，600–959.99 为 `regular`，960 及以上为 `expanded`。
- `revision` 仅在有效快照发生变化或强制刷新时递增。

`getConstrainedRect(maxWidth, maxHeight, useSafeArea)` 可在安全区或可视区内生成居中的最大内容矩形，适合平板和 PC 窗口限制交互内容宽度；背景铺满、节点锚点和实际布局仍在 Scene/Prefab 中声明。

## 变化通知

模块监听 Cocos `screen` 的窗口/方向事件及 `view` 的设计分辨率变化：

```ts
tyou.viewport.onChanged(this.onViewportChanged, this);
tyou.viewport.offChanged(this.onViewportChanged, this);
```

相同 callback 与 target 不会重复注册；模块销毁会解除平台监听并清空订阅。单个订阅回调抛错不会阻断其他订阅。

`UIWindow` 子类可覆盖框架钩子：

```ts
protected override onViewportChanged(snapshot: IViewportSnapshot): void {
    // 只处理本窗口的响应式状态，不在这里重复刷新业务数据。
}
```

只有已准备、未销毁且节点有效的窗口会收到通知。首次创建时如需立即布局，直接读取 `tyou.viewport.snapshot`；变化钩子不会复用 `onRefresh()`，避免触发业务刷新副作用。

## 启动节点契约

启动 Scene 必须静态声明：

- `UICanvas`
- `UICanvas/UICamera`，并挂载 `Camera`
- `UICanvas/UIContent`，并挂载 `UITransform` 与四边贴合的 `Widget`

`UIModule` 不会在运行时补建 `UIContent`。具体窗口、SafeArea、Widget、响应式容器和交互节点继续在源 Prefab 中声明。
