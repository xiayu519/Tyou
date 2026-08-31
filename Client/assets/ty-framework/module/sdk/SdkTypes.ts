export type SdkPlatform = "wechat" | "douyin" | "unsupported";

/**
 * 业务层自定义的激励视频广告位标识。框架不声明具体游戏的广告位枚举。
 */
export type SdkRewardedPlacement = string;

export type SdkRewardedStatus = "completed" | "skipped" | "unavailable" | "error";

export interface SdkCapabilities {
    readonly login: boolean;
    readonly rewardedVideo: boolean;
}

export interface SdkConfig {
    readonly rewardedVideoAdUnitIds?: Readonly<Record<SdkRewardedPlacement, string>>;
}

export interface SdkLoginResult {
    readonly success: boolean;
    readonly platform: SdkPlatform;
    readonly code?: string;
    readonly anonymousCode?: string;
    readonly errorMessage?: string;
}

export interface SdkOperationResult {
    readonly success: boolean;
    readonly errorMessage?: string;
}

export interface SdkRewardedResult {
    readonly status: SdkRewardedStatus;
    readonly placement: SdkRewardedPlacement;
    readonly errorMessage?: string;
}

export interface ISdkPlatformAdapter {
    readonly platform: SdkPlatform;
    readonly capabilities: SdkCapabilities;
    configure(config: SdkConfig): void;
    login(): Promise<SdkLoginResult>;
    preloadRewardedVideo(placement: SdkRewardedPlacement): Promise<SdkOperationResult>;
    showRewardedVideo(placement: SdkRewardedPlacement): Promise<SdkRewardedResult>;
    destroy(): void;
}

export type SdkAdapterFactory = () => ISdkPlatformAdapter;
