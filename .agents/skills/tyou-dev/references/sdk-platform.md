# 小游戏 SDK

`tyou.sdk` 是微信、抖音小游戏能力的通用框架入口。它只封装平台差异和异步生命周期，不定义广告位枚举，不处理奖励发放、排行、分享、支付、活动或存档业务。

## 生命周期与平台

`Tyou.onCreate()` 创建平台适配器，`Tyou.onDestroy()` 解除广告回调并销毁平台对象。当前平台值为：

- `wechat`：Cocos `WECHAT` 环境且存在 `globalThis.wx`。
- `douyin`：Cocos `BYTEDANCE` 环境且存在 `globalThis.tt`。
- `unsupported`：其他环境或平台对象不可用；不会模拟登录成功或广告完成。

业务可通过 `tyou.sdk.platform` 和 `tyou.sdk.capabilities` 判断能力，但仍应处理每次调用返回的失败结果。

## 配置

广告单元 ID 由业务启动层注入，key 是业务自定义字符串：

```ts
tyou.sdk.configure({
    rewardedVideoAdUnitIds: {
        revive: "platform-ad-unit-id",
    },
});
```

框架会去除 ID 两端空白并忽略空 ID。重新配置已创建的广告位会销毁旧平台对象；若该广告正在展示，对应 Promise 会以 `error` 结束。

## 登录

```ts
const result = await tyou.sdk.login();
if (result.success) {
    // 把 code 交给业务自己的服务端流程。
}
```

框架只返回平台 `code`、抖音可能提供的 `anonymousCode` 和错误文本，不请求业务服务端，也不保存登录态。

## 激励视频

```ts
await tyou.sdk.preloadRewardedVideo("revive");
const result = await tyou.sdk.showRewardedVideo("revive");

if (result.status === "completed") {
    // 奖励发放由业务层决定，并自行保证幂等。
}
```

`status` 语义：

- `completed`：平台关闭回调表示完整观看；部分平台未提供 `isEnded` 时按完整观看处理。
- `skipped`：平台明确返回 `isEnded === false`。
- `unavailable`：平台 API 或广告单元 ID 不可用。
- `error`：平台报错、加载/展示失败、并发冲突、配置切换或框架销毁。

所有广告位共享一个平台广告实例和展示锁；切换广告位会安全销毁并替换当前实例，同一时刻只允许一个 `showRewardedVideo()`。首次 `show()` 失败时，控制器会尝试 `load()` 后再展示一次。平台回调、配置变化和销毁只能结算同一个 Promise 一次；旧实例的迟到回调不能结算替换后的展示。

## 扩展边界

新增平台时实现 `ISdkPlatformAdapter` 并接入 `createDefaultSdkAdapter()`。通用能力先进入 `SdkTypes.ts` 契约；游戏特有广告位、奖励规则、次数限制和埋点留在业务层。测试通过注入 `SdkAdapterFactory` 或假的平台 API 完成，不在运行时代码中加入开发环境成功桩。
