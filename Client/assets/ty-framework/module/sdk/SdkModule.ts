import {BYTEDANCE, WECHAT} from "cc/env";
import {Module} from "../Module";
import {
    DouyinSdkAdapter,
    MiniGameVendorApi,
    UnsupportedSdkAdapter,
    WeChatSdkAdapter,
} from "./SdkPlatformAdapters";
import {
    ISdkPlatformAdapter,
    SdkAdapterFactory,
    SdkCapabilities,
    SdkConfig,
    SdkLoginResult,
    SdkOperationResult,
    SdkPlatform,
    SdkRewardedPlacement,
    SdkRewardedResult,
} from "./SdkTypes";

export class SdkModule extends Module {
    private _adapter: ISdkPlatformAdapter = new UnsupportedSdkAdapter();
    private _config: SdkConfig = {};
    private _created = false;

    constructor(private readonly adapterFactory: SdkAdapterFactory = createDefaultSdkAdapter) {
        super();
    }

    get platform(): SdkPlatform {
        return this._adapter.platform;
    }

    get capabilities(): SdkCapabilities {
        return this._adapter.capabilities;
    }

    configure(config: SdkConfig): void {
        this._config = normalizeSdkConfig(config);
        this._adapter.configure(this._config);
    }

    override onCreate(): void {
        if (this._created) {
            return;
        }
        this._created = true;
        this._adapter.destroy();

        let nextAdapter: ISdkPlatformAdapter | null = null;
        try {
            nextAdapter = this.adapterFactory();
            nextAdapter.configure(this._config);
            this._adapter = nextAdapter;
        } catch (error) {
            nextAdapter?.destroy();
            this._adapter = new UnsupportedSdkAdapter();
            console.error("[SdkModule] Platform adapter creation failed", error);
        }
    }

    login(): Promise<SdkLoginResult> {
        return this._adapter.login();
    }

    preloadRewardedVideo(placement: SdkRewardedPlacement): Promise<SdkOperationResult> {
        return this._adapter.preloadRewardedVideo(placement);
    }

    showRewardedVideo(placement: SdkRewardedPlacement): Promise<SdkRewardedResult> {
        return this._adapter.showRewardedVideo(placement);
    }

    override onDestroy(): void {
        try {
            this._adapter.destroy();
        } finally {
            this._adapter = new UnsupportedSdkAdapter();
            this._created = false;
        }
    }
}

export function createDefaultSdkAdapter(): ISdkPlatformAdapter {
    const platformGlobal = globalThis as typeof globalThis & {
        tt?: MiniGameVendorApi;
        wx?: MiniGameVendorApi;
    };
    if (BYTEDANCE && platformGlobal.tt) {
        return new DouyinSdkAdapter(platformGlobal.tt);
    }
    if (WECHAT && platformGlobal.wx) {
        return new WeChatSdkAdapter(platformGlobal.wx);
    }
    return new UnsupportedSdkAdapter();
}

function normalizeSdkConfig(config: SdkConfig): SdkConfig {
    const normalizedIds: Record<string, string> = {};
    const sourceIds = config.rewardedVideoAdUnitIds || {};
    for (const placement of Object.keys(sourceIds)) {
        const adUnitId = sourceIds[placement];
        if (typeof adUnitId !== "string" || !adUnitId.trim()) {
            continue;
        }
        normalizedIds[placement] = adUnitId.trim();
    }
    return {rewardedVideoAdUnitIds: normalizedIds};
}

export * from "./SdkTypes";
