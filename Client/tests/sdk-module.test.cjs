const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const ts = require("typescript");

const originalLoad = Module._load;
const originalTsLoader = require.extensions[".ts"];
const originalWx = global.wx;
const originalTt = global.tt;

Module._load = function (request, parent, isMain) {
    if (request === "cc/env") {
        return {BYTEDANCE: false, WECHAT: true};
    }
    return originalLoad.call(this, request, parent, isMain);
};

require.extensions[".ts"] = function (module, filename) {
    const source = fs.readFileSync(filename, "utf8");
    const output = ts.transpileModule(source, {
        compilerOptions: {
            target: ts.ScriptTarget.ES2020,
            module: ts.ModuleKind.CommonJS,
        },
        fileName: filename,
        reportDiagnostics: true,
    });
    const errors = (output.diagnostics || []).filter(diagnostic => diagnostic.category === ts.DiagnosticCategory.Error);
    assert.equal(errors.length, 0, errors.map(diagnostic => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")).join("\n"));
    module._compile(output.outputText, filename);
};

function createMockAd(adUnitId, behavior = {}) {
    const closeCallbacks = new Set();
    const errorCallbacks = new Set();
    const ad = {
        adUnitId,
        loadCount: 0,
        showCount: 0,
        destroyCount: 0,
        closeCallbacks,
        errorCallbacks,
        async load() {
            this.loadCount++;
            if (behavior.load) {
                return behavior.load(this);
            }
        },
        async show() {
            this.showCount++;
            if (behavior.show) {
                return behavior.show(this);
            }
        },
        onClose(callback) {
            closeCallbacks.add(callback);
        },
        offClose(callback) {
            closeCallbacks.delete(callback);
        },
        onError(callback) {
            errorCallbacks.add(callback);
        },
        offError(callback) {
            errorCallbacks.delete(callback);
        },
        destroy() {
            this.destroyCount++;
        },
        close(isEnded) {
            for (const callback of Array.from(closeCallbacks)) {
                callback({isEnded});
            }
        },
        fail(error) {
            for (const callback of Array.from(errorCallbacks)) {
                callback(error);
            }
        },
    };
    return ad;
}

function flushMicrotasks() {
    return new Promise(resolve => setImmediate(resolve));
}

async function testRewardedVideoLifecycle(RewardedVideoController) {
    const ads = [];
    const controller = new RewardedVideoController((adUnitId) => {
        const ad = createMockAd(adUnitId);
        ads.push(ad);
        return ad;
    });

    controller.configure({main: "unit-main", extra: "unit-extra"});
    assert.deepEqual(await controller.preload("missing"), {
        success: false,
        errorMessage: "Missing rewarded video ad unit id: missing",
    });
    assert.deepEqual(await controller.preload("main"), {success: true});
    assert.equal(ads[0].loadCount, 1);

    const completedPromise = controller.show("main");
    ads[0].close(true);
    assert.deepEqual(await completedPromise, {status: "completed", placement: "main"});

    const skippedPromise = controller.show("main");
    ads[0].close(false);
    assert.deepEqual(await skippedPromise, {status: "skipped", placement: "main"});

    const pendingMain = controller.show("main");
    assert.deepEqual(await controller.show("extra"), {
        status: "error",
        placement: "extra",
        errorMessage: "Rewarded video is already showing: main",
    });
    ads[0].close(true);
    await pendingMain;

    const staleClose = Array.from(ads[0].closeCallbacks)[0];
    const changedPromise = controller.show("main");
    controller.configure({main: "unit-main-v2"});
    assert.deepEqual(await changedPromise, {
        status: "error",
        placement: "main",
        errorMessage: "Rewarded video configuration changed while showing",
    });
    assert.equal(ads[0].destroyCount, 1);

    const freshPromise = controller.show("main");
    let freshSettled = false;
    void freshPromise.then(() => {
        freshSettled = true;
    });
    staleClose({isEnded: true});
    await flushMicrotasks();
    assert.equal(freshSettled, false, "stale callbacks must not settle a replacement ad instance");
    ads[1].close(true);
    assert.equal((await freshPromise).status, "completed");

    const destroyedPromise = controller.show("main");
    controller.destroy();
    assert.equal((await destroyedPromise).errorMessage, "SDK destroyed while rewarded video was showing");
    assert.equal(ads[1].destroyCount, 1);
}

async function testShowRetry(RewardedVideoController) {
    const ad = createMockAd("retry", {
        show(instance) {
            if (instance.showCount === 1) {
                return Promise.reject(new Error("not loaded"));
            }
            return Promise.resolve();
        },
    });
    const controller = new RewardedVideoController(() => ad);
    controller.configure({retry: "retry"});
    const resultPromise = controller.show("retry");
    await flushMicrotasks();
    assert.equal(ad.showCount, 2);
    assert.equal(ad.loadCount, 1);
    ad.close(true);
    assert.equal((await resultPromise).status, "completed");
}

async function testSinglePlatformInstance(RewardedVideoController) {
    const ads = [];
    const controller = new RewardedVideoController((adUnitId) => {
        const ad = createMockAd(adUnitId);
        ads.push(ad);
        return ad;
    });
    controller.configure({first: "unit-first", second: "unit-second"});
    assert.equal((await controller.preload("first")).success, true);
    assert.equal((await controller.preload("second")).success, true);
    assert.equal(ads.length, 2);
    assert.equal(ads[0].destroyCount, 1, "switching placements must replace the global platform instance");
    controller.destroy();
    assert.equal(ads[1].destroyCount, 1);
}

async function testPlatformAdapters(WeChatSdkAdapter, UnsupportedSdkAdapter) {
    let loginOptions;
    const adapter = new WeChatSdkAdapter({
        login(options) {
            loginOptions = options;
        },
        createRewardedVideoAd({adUnitId}) {
            return createMockAd(adUnitId);
        },
    });
    adapter.configure({rewardedVideoAdUnitIds: {main: "unit-main"}});
    const loginPromise = adapter.login();
    loginOptions.success({code: "login-code"});
    loginOptions.fail({errMsg: "late failure"});
    assert.deepEqual(await loginPromise, {
        success: true,
        platform: "wechat",
        code: "login-code",
        anonymousCode: undefined,
    });

    const throwingAdapter = new WeChatSdkAdapter({
        login() {
            throw new Error("login exploded");
        },
    });
    assert.deepEqual(await throwingAdapter.login(), {
        success: false,
        platform: "wechat",
        errorMessage: "login exploded",
    });

    const unsupported = new UnsupportedSdkAdapter();
    assert.equal(unsupported.capabilities.login, false);
    assert.equal((await unsupported.showRewardedVideo("main")).status, "unavailable");
}

async function testSdkModule(SdkModule, createDefaultSdkAdapter) {
    const calls = {configure: [], create: 0, destroy: 0};
    const adapter = {
        platform: "wechat",
        capabilities: {login: true, rewardedVideo: true},
        configure(config) {
            calls.configure.push(config);
        },
        login() {
            return Promise.resolve({success: true, platform: "wechat", code: "ok"});
        },
        preloadRewardedVideo() {
            return Promise.resolve({success: true});
        },
        showRewardedVideo(placement) {
            return Promise.resolve({status: "completed", placement});
        },
        destroy() {
            calls.destroy++;
        },
    };
    const sdk = new SdkModule(() => {
        calls.create++;
        return adapter;
    });
    sdk.configure({rewardedVideoAdUnitIds: {main: "  unit-main  ", empty: " "}});
    sdk.onCreate();
    sdk.onCreate();
    assert.equal(calls.create, 1);
    assert.deepEqual(calls.configure[0], {rewardedVideoAdUnitIds: {main: "unit-main"}});
    assert.equal((await sdk.showRewardedVideo("main")).status, "completed");
    sdk.onDestroy();
    assert.equal(calls.destroy, 1);
    assert.equal(sdk.platform, "unsupported");

    global.wx = {
        login() {
        },
        createRewardedVideoAd({adUnitId}) {
            return createMockAd(adUnitId);
        },
    };
    const defaultAdapter = createDefaultSdkAdapter();
    assert.equal(defaultAdapter.platform, "wechat");
    assert.deepEqual(defaultAdapter.capabilities, {login: true, rewardedVideo: true});
    defaultAdapter.destroy();
}

async function main() {
    const sdkRoot = path.resolve(__dirname, "../assets/ty-framework/module/sdk");
    const {RewardedVideoController} = require(path.join(sdkRoot, "RewardedVideoController.ts"));
    const {WeChatSdkAdapter, UnsupportedSdkAdapter} = require(path.join(sdkRoot, "SdkPlatformAdapters.ts"));
    const {SdkModule, createDefaultSdkAdapter} = require(path.join(sdkRoot, "SdkModule.ts"));

    await testRewardedVideoLifecycle(RewardedVideoController);
    await testShowRetry(RewardedVideoController);
    await testSinglePlatformInstance(RewardedVideoController);
    await testPlatformAdapters(WeChatSdkAdapter, UnsupportedSdkAdapter);
    await testSdkModule(SdkModule, createDefaultSdkAdapter);
    console.log("sdk-module tests passed");
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
}).finally(() => {
    Module._load = originalLoad;
    require.extensions[".ts"] = originalTsLoader;
    if (originalWx === undefined) {
        delete global.wx;
    } else {
        global.wx = originalWx;
    }
    if (originalTt === undefined) {
        delete global.tt;
    } else {
        global.tt = originalTt;
    }
});
