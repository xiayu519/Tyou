# 小游戏平台适配

## 分层原则

保持两层设计：

- 通用层：首次可交互定义、资源依赖闭包、Bundle 功能边界、启动阻塞/后台预取/懒加载、引用释放、失败重试和真实产物测量。
- 平台层：包体限制、分包数量、配置字段、加载/预下载 API、远程资源限制、基础库版本、开发者工具和统计口径。

切换平台时复用通用层，重新验证平台层。脚本不内置主包、单分包或总包额度；发布任务必须记录目标平台、核验日期、官方链接、工具版本、实际采用的限制和字节口径。

## 官方入口

最后核验：2026-08-31。入口用于发布时重新查询，不代表额度快照：

- Cocos Creator 3.8 小游戏分包：<https://docs.cocos.com/creator/3.8/manual/zh/editor/publish/subpackage.html>
- Cocos Creator 3.8 Asset Bundle：<https://docs.cocos.com/creator/3.8/manual/zh/asset/bundle.html>
- 微信小游戏分包：<https://developers.weixin.qq.com/minigame/dev/tutorial/base/subpackages.html>
- 抖音小游戏代码包：<https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/guide/basic-function/subpackages/introduction>

## 适配检查表

1. 核对目标平台官方分包文档和 Cocos 对应发布文档。
2. 确认主包、总包、单分包、分包数量、开放数据域和特殊业务额度。
3. 确认配置文件、字段大小写和分包根目录；`subpackages` 与 `subPackages` 不凭经验互换。
4. 确认运行时加载、预下载、取消、进度和失败回调 API，不在通用业务层散落 `wx.*`、`tt.*` 或其他平台调用。
5. 确认代码能否位于远程 Bundle。平台或 Cocos 可能把 Bundle 脚本保留在主包，导致资源拆出后代码体积仍未下降。
6. 确认平台包体统计是否排除 source map、隐藏文件、依赖目录或压缩前文件；不一致时以平台工具和官方规则为准并解释差异。
7. 使用目标平台开发者工具执行编译、冷启动、弱网、后台下载、懒加载、退出重进和预览/真机验证。

## 错误分类

- 包体、分包数量或目录声明错误：检查本次平台限制、最终配置文件和真实产物。
- JS 语法、模块缺失、资源加载失败：检查平台转换、Bundle 脚本归属、依赖顺序和资源索引。
- `RPC_FAILED`、网关超时或平台服务不可用：先检查网络、工具版本和平台状态，不在没有包体证据时迁移资源。

新平台无法由现有脚本解析时，增加小型平台适配器或显式参数，不把平台特例写进通用资源分类规则。
