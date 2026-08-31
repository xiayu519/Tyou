import {RewardedVideoController, VendorRewardedVideoAd} from "./RewardedVideoController";
import {
    ISdkPlatformAdapter,
    SdkCapabilities,
    SdkConfig,
    SdkLoginResult,
    SdkOperationResult,
    SdkPlatform,
    SdkRewardedPlacement,
    SdkRewardedResult,
} from "./SdkTypes";

interface MiniGameLoginOptions {
    readonly success: (result: {code?: string; anonymousCode?: string}) => void;
    readonly fail: (error: unknown) => void;
}

export interface MiniGameVendorApi {
    login?: (options: MiniGameLoginOptions) => void;
    createRewardedVideoAd?: (options: {adUnitId: string}) => VendorRewardedVideoAd;
}

abstract class MiniGameSdkAdapter implements ISdkPlatformAdapter {
    abstract readonly platform: SdkPlatform;
    readonly capabilities: SdkCapabilities;

    protected readonly rewarded: RewardedVideoController;

    protected constructor(protected readonly api: MiniGameVendorApi) {
        const createRewardedVideoAd = api.createRewardedVideoAd;
        this.capabilities = Object.freeze({
            login: typeof api.login === "function",
            rewardedVideo: typeof createRewardedVideoAd === "function",
        });
        this.rewarded = new RewardedVideoController((adUnitId) => {
            if (!createRewardedVideoAd) {
                throw new Error("Rewarded video API unavailable");
            }
            return createRewardedVideoAd.call(this.api, {adUnitId});
        });
    }

    configure(config: SdkConfig): void {
        this.rewarded.configure(config.rewardedVideoAdUnitIds || {});
    }

    login(): Promise<SdkLoginResult> {
        return new Promise((resolve) => {
            const login = this.api.login;
            if (typeof login !== "function") {
                resolve({success: false, platform: this.platform, errorMessage: "Login API unavailable"});
                return;
            }

            let settled = false;
            const finish = (result: SdkLoginResult) => {
                if (settled) {
                    return;
                }
                settled = true;
                resolve(result);
            };
            try {
                login.call(this.api, {
                    success: (result: {code?: string; anonymousCode?: string}) => finish({
                        success: true,
                        platform: this.platform,
                        code: result?.code,
                        anonymousCode: result?.anonymousCode,
                    }),
                    fail: (error: unknown) => finish({
                        success: false,
                        platform: this.platform,
                        errorMessage: getVendorErrorMessage(error),
                    }),
                });
            } catch (error) {
                finish({
                    success: false,
                    platform: this.platform,
                    errorMessage: getVendorErrorMessage(error),
                });
            }
        });
    }

    preloadRewardedVideo(placement: SdkRewardedPlacement): Promise<SdkOperationResult> {
        if (!this.capabilities.rewardedVideo) {
            return Promise.resolve({success: false, errorMessage: "Rewarded video API unavailable"});
        }
        return this.rewarded.preload(placement);
    }

    showRewardedVideo(placement: SdkRewardedPlacement): Promise<SdkRewardedResult> {
        if (!this.capabilities.rewardedVideo) {
            return Promise.resolve({status: "unavailable", placement, errorMessage: "Rewarded video API unavailable"});
        }
        return this.rewarded.show(placement);
    }

    destroy(): void {
        this.rewarded.destroy();
    }
}

export class WeChatSdkAdapter extends MiniGameSdkAdapter {
    readonly platform = "wechat" as const;

    constructor(api: MiniGameVendorApi) {
        super(api);
    }
}

export class DouyinSdkAdapter extends MiniGameSdkAdapter {
    readonly platform = "douyin" as const;

    constructor(api: MiniGameVendorApi) {
        super(api);
    }
}

export class UnsupportedSdkAdapter implements ISdkPlatformAdapter {
    readonly platform = "unsupported" as const;
    readonly capabilities: SdkCapabilities = Object.freeze({
        login: false,
        rewardedVideo: false,
    });

    configure(_config: SdkConfig): void {
    }

    login(): Promise<SdkLoginResult> {
        return Promise.resolve({
            success: false,
            platform: this.platform,
            errorMessage: "Mini-game platform unavailable",
        });
    }

    preloadRewardedVideo(_placement: SdkRewardedPlacement): Promise<SdkOperationResult> {
        return Promise.resolve({success: false, errorMessage: "Rewarded video unavailable"});
    }

    showRewardedVideo(placement: SdkRewardedPlacement): Promise<SdkRewardedResult> {
        return Promise.resolve({status: "unavailable", placement, errorMessage: "Rewarded video unavailable"});
    }

    destroy(): void {
    }
}

function getVendorErrorMessage(error: unknown): string {
    if (typeof error === "string") {
        return error;
    }
    const message = (error as {errMsg?: string; message?: string} | null)?.errMsg
        || (error as {message?: string} | null)?.message;
    return message || "Unknown platform SDK error";
}
