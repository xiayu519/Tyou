import {
    SdkOperationResult,
    SdkRewardedPlacement,
    SdkRewardedResult,
} from "./SdkTypes";

export interface VendorRewardedVideoAd {
    load?: () => Promise<unknown>;
    show: () => Promise<unknown>;
    onClose: (callback: (result?: {isEnded?: boolean}) => void) => void;
    offClose?: (callback: (result?: {isEnded?: boolean}) => void) => void;
    onError: (callback: (error: unknown) => void) => void;
    offError?: (callback: (error: unknown) => void) => void;
    destroy?: () => void;
}

export type RewardedVideoAdFactory = (adUnitId: string) => VendorRewardedVideoAd;

interface RewardedVideoRecord {
    readonly placement: SdkRewardedPlacement;
    readonly adUnitId: string;
    readonly ad: VendorRewardedVideoAd;
    readonly token: symbol;
    readonly onClose: (result?: {isEnded?: boolean}) => void;
    readonly onError: (error: unknown) => void;
}

interface PendingRewardedShow {
    readonly placement: SdkRewardedPlacement;
    readonly token: symbol;
    readonly resolve: (result: SdkRewardedResult) => void;
}

/**
 * 管理平台激励视频实例和回调生命周期。
 *
 * 平台通常只暴露一个激励视频实例，因此控制器只保留当前广告位实例，
 * 并在所有广告位之间实行全局串行。
 */
export class RewardedVideoController {
    private _adUnitIds: Readonly<Record<SdkRewardedPlacement, string>> = {};
    private _record: RewardedVideoRecord | null = null;
    private _pendingShow: PendingRewardedShow | null = null;

    constructor(private readonly _createAd: RewardedVideoAdFactory) {
    }

    configure(adUnitIds: Readonly<Record<SdkRewardedPlacement, string>>): void {
        this._adUnitIds = {...adUnitIds};
        const record = this._record;
        if (!record || record.adUnitId === this._adUnitIds[record.placement]) {
            return;
        }
        if (this._pendingShow?.token === record.token) {
            this.resolvePending(record.token, {
                status: "error",
                placement: record.placement,
                errorMessage: "Rewarded video configuration changed while showing",
            });
        }
        this.destroyRecord();
    }

    async preload(placement: SdkRewardedPlacement): Promise<SdkOperationResult> {
        try {
            const record = this.getOrCreateRecord(placement);
            if (!record) {
                return {success: false, errorMessage: `Missing rewarded video ad unit id: ${placement}`};
            }
            await record.ad.load?.();
            return {success: true};
        } catch (error) {
            return {success: false, errorMessage: this.getErrorMessage(error)};
        }
    }

    async show(placement: SdkRewardedPlacement): Promise<SdkRewardedResult> {
        if (this._pendingShow) {
            return {
                status: "error",
                placement,
                errorMessage: `Rewarded video is already showing: ${this._pendingShow.placement}`,
            };
        }

        let record: RewardedVideoRecord | null;
        try {
            record = this.getOrCreateRecord(placement);
        } catch (error) {
            return {status: "error", placement, errorMessage: this.getErrorMessage(error)};
        }
        if (!record) {
            return {status: "unavailable", placement, errorMessage: `Missing rewarded video ad unit id: ${placement}`};
        }

        return new Promise<SdkRewardedResult>((resolve) => {
            this._pendingShow = {placement, token: record.token, resolve};
            void this.showAd(record.ad).catch((error) => {
                this.resolvePending(record.token, {
                    status: "error",
                    placement,
                    errorMessage: this.getErrorMessage(error),
                });
            });
        });
    }

    destroy(): void {
        if (this._pendingShow) {
            this.resolvePending(this._pendingShow.token, {
                status: "error",
                placement: this._pendingShow.placement,
                errorMessage: "SDK destroyed while rewarded video was showing",
            });
        }
        this.destroyRecord();
        this._adUnitIds = {};
    }

    private async showAd(ad: VendorRewardedVideoAd): Promise<void> {
        try {
            await ad.show();
        } catch (firstError) {
            if (!ad.load) {
                throw firstError;
            }
            await ad.load();
            await ad.show();
        }
    }

    private getOrCreateRecord(placement: SdkRewardedPlacement): RewardedVideoRecord | null {
        const adUnitId = this._adUnitIds[placement];
        if (!adUnitId) {
            return null;
        }
        const existing = this._record;
        if (existing?.placement === placement && existing.adUnitId === adUnitId) {
            return existing;
        }
        if (existing) {
            if (this._pendingShow?.token === existing.token) {
                throw new Error(`Rewarded video is already showing: ${existing.placement}`);
            }
            this.destroyRecord();
        }

        const ad = this._createAd(adUnitId);
        if (!ad || typeof ad.show !== "function" || typeof ad.onClose !== "function" || typeof ad.onError !== "function") {
            throw new Error("Platform returned an invalid rewarded video instance");
        }

        const token = Symbol(placement);
        const onClose = (result?: {isEnded?: boolean}) => {
            this.resolvePending(token, {
                status: result?.isEnded === false ? "skipped" : "completed",
                placement,
            });
        };
        const onError = (error: unknown) => {
            this.resolvePending(token, {
                status: "error",
                placement,
                errorMessage: this.getErrorMessage(error),
            });
        };

        try {
            ad.onClose(onClose);
            ad.onError(onError);
        } catch (error) {
            callSafely(() => ad.offClose?.(onClose));
            callSafely(() => ad.offError?.(onError));
            callSafely(() => ad.destroy?.());
            throw error;
        }

        const record = {placement, adUnitId, ad, token, onClose, onError};
        this._record = record;
        return record;
    }

    private resolvePending(token: symbol, result: SdkRewardedResult): void {
        const pending = this._pendingShow;
        if (!pending || pending.token !== token || pending.placement !== result.placement) {
            return;
        }
        this._pendingShow = null;
        pending.resolve(result);
    }

    private destroyRecord(): void {
        const record = this._record;
        if (!record) {
            return;
        }
        this._record = null;
        callSafely(() => record.ad.offClose?.(record.onClose));
        callSafely(() => record.ad.offError?.(record.onError));
        callSafely(() => record.ad.destroy?.());
    }

    private getErrorMessage(error: unknown): string {
        if (typeof error === "string") {
            return error;
        }
        const message = (error as {errMsg?: string; message?: string} | null)?.errMsg
            || (error as {message?: string} | null)?.message;
        return message || "Unknown rewarded video error";
    }
}

function callSafely(callback: () => void): void {
    try {
        callback();
    } catch {
        // 平台对象销毁阶段只做尽力清理，不能阻断其他实例或框架的销毁流程。
    }
}
