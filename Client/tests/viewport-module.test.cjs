const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const ts = require("typescript");

class MockEventTarget {
    constructor() {
        this.listeners = new Map();
    }

    on(type, callback, target) {
        const listeners = this.listeners.get(type) || [];
        listeners.push({callback, target});
        this.listeners.set(type, listeners);
    }

    off(type, callback, target) {
        const listeners = this.listeners.get(type) || [];
        this.listeners.set(type, listeners.filter(listener => {
            return listener.callback !== callback || listener.target !== target;
        }));
    }

    emit(type, ...args) {
        for (const listener of Array.from(this.listeners.get(type) || [])) {
            listener.callback.call(listener.target, ...args);
        }
    }
}

const screenMock = new MockEventTarget();
const viewMock = new MockEventTarget();
let visibleOrigin = {x: 10, y: 20};
let visibleSize = {width: 1000, height: 500};
let safeRect = {x: 20, y: 30, width: 950, height: 450};
viewMock.getVisibleOrigin = () => ({...visibleOrigin});
viewMock.getVisibleSize = () => ({...visibleSize});

class MockUIBase {
    constructor() {
        this.isPrepare = true;
        this.node = {isValid: true, active: true};
    }
}

const originalLoad = Module._load;
const originalTsLoader = require.extensions[".ts"];

Module._load = function (request, parent, isMain) {
    if (request === "cc") {
        return {
            screen: screenMock,
            sys: {getSafeAreaRect: () => ({...safeRect})},
            view: viewMock,
            Node: class MockNode {},
        };
    }
    if (request === "./UIBase" && parent?.filename.endsWith("UIWindow.ts")) {
        return {UIBase: MockUIBase};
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

function testViewportModule(ViewportModule, ViewportOrientation, ViewportSizeClass) {
    const viewport = new ViewportModule();
    viewport.onCreate();
    assert.deepEqual(viewport.snapshot.visibleRect, {x: 10, y: 20, width: 1000, height: 500});
    assert.deepEqual(viewport.snapshot.safeRect, {x: 20, y: 30, width: 950, height: 450});
    assert.deepEqual(viewport.snapshot.safeInsets, {left: 10, right: 40, top: 40, bottom: 10});
    assert.equal(viewport.snapshot.orientation, ViewportOrientation.Landscape);
    assert.equal(viewport.snapshot.sizeClass, ViewportSizeClass.Regular);
    assert.equal(viewport.snapshot.aspectRatio, 2);
    assert.equal(viewport.snapshot.revision, 1);

    const target = {calls: 0};
    const listener = function (snapshot) {
        this.calls++;
        this.snapshot = snapshot;
    };
    viewport.onChanged(listener, target);
    viewport.onChanged(listener, target);
    screenMock.emit("window-resize");
    assert.equal(target.calls, 0, "unchanged snapshots must not notify listeners");
    assert.equal(viewport.snapshot.revision, 1);

    visibleOrigin = {x: 0, y: 0};
    visibleSize = {width: 500, height: 1000};
    safeRect = {x: 0, y: 10, width: 500, height: 970};
    screenMock.emit("window-resize");
    assert.equal(target.calls, 1);
    assert.equal(target.snapshot.orientation, ViewportOrientation.Portrait);
    assert.equal(target.snapshot.sizeClass, ViewportSizeClass.Compact);
    assert.equal(target.snapshot.revision, 2);
    assert.deepEqual(viewport.getConstrainedRect(300, 400), {x: 100, y: 295, width: 300, height: 400});

    viewport.offChanged(listener, target);
    visibleSize = {width: 1000, height: 1000};
    safeRect = {x: 0, y: 0, width: 1000, height: 1000};
    viewMock.emit("design-resolution-changed");
    assert.equal(target.calls, 1);
    assert.equal(viewport.snapshot.orientation, ViewportOrientation.Square);
    assert.equal(viewport.snapshot.sizeClass, ViewportSizeClass.Expanded);

    viewport.onDestroy();
    visibleSize = {width: 800, height: 600};
    screenMock.emit("orientation-change");
    assert.equal(viewport.snapshot.revision, 3, "destroy must detach platform listeners");
}

function testWindowViewportHook(UIWindow) {
    class WindowUnderTest extends UIWindow {
        constructor() {
            super();
            this.received = [];
        }

        onViewportChanged(snapshot) {
            this.received.push(snapshot);
        }
    }

    const window = new WindowUnderTest();
    const snapshot = {revision: 1};
    window.baseViewportChanged(snapshot);
    assert.deepEqual(window.received, [snapshot]);

    window.isPrepare = false;
    window.baseViewportChanged({revision: 2});
    window.isPrepare = true;
    window.isDestroyed = true;
    window.baseViewportChanged({revision: 3});
    assert.equal(window.received.length, 1, "inactive windows must not receive viewport callbacks");
}

function main() {
    const frameworkRoot = path.resolve(__dirname, "../assets/ty-framework");
    const viewportExports = require(path.join(frameworkRoot, "module/viewport/ViewportModule.ts"));
    const {UIWindow} = require(path.join(frameworkRoot, "module/ui/UIWindow.ts"));
    testViewportModule(viewportExports.ViewportModule, viewportExports.ViewportOrientation, viewportExports.ViewportSizeClass);
    testWindowViewportHook(UIWindow);
    console.log("viewport-module tests passed");
}

try {
    main();
} finally {
    Module._load = originalLoad;
    require.extensions[".ts"] = originalTsLoader;
}
