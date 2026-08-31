const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const ts = require("typescript");

class MockAsset {
    constructor(name, refCount = 1) {
        this.name = name;
        this.refCount = refCount;
        this.isValid = true;
    }

    addRef() {
        this.refCount++;
        return this;
    }

    decRef() {
        if (this.refCount > 0) {
            this.refCount--;
        }
        return this;
    }
}

class MockNode {
    constructor(name) {
        this.name = name;
        this.active = true;
        this.isValid = true;
        this.destroyed = false;
    }

    getComponent() {
        return null;
    }

    off() {
    }

    destroy() {
        this.destroyed = true;
        this.isValid = false;
    }
}

class MockSprite {
    constructor() {
        this.isValid = true;
        this.node = new MockNode("Sprite");
        this.spriteFrame = null;
    }
}

class MockSkeleton {
    constructor() {
        this.isValid = true;
        this.node = new MockNode("Skeleton");
        this.skeletonData = null;
    }

    setCompleteListener() {
    }
}

const ccMock = {
    Asset: MockAsset,
    Button: class MockButton {},
    isValid(value) {
        return !!value && value.isValid !== false;
    },
    Node: MockNode,
    sp: {
        Skeleton: MockSkeleton,
        SkeletonData: MockAsset,
    },
    Sprite: MockSprite,
    UITransform: class MockUITransform {},
};

const originalLoad = Module._load;
const originalTsLoader = require.extensions[".ts"];

Module._load = function (request, parent, isMain) {
    if (request === "cc") {
        return ccMock;
    }
    if (request.endsWith("core/util/ViewUtil") || request.endsWith("core\\util\\ViewUtil")) {
        return {
            ViewUtil: {
                collectBindNodes() {
                    return {
                        nodes: new Map(),
                        nodesByName: new Map(),
                        nodesByPath: new Map(),
                        nodePaths: new WeakMap(),
                        duplicateNames: new Set(),
                    };
                },
            },
        };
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

const decRefCalls = new Map();
global.tyou = {
    res: {
        decRef(asset) {
            decRefCalls.set(asset, (decRefCalls.get(asset) || 0) + 1);
            asset.decRef(false);
        },
    },
    timer: {
        removeTimer() {
        },
    },
    event: {
        targetOff() {
        },
    },
};

const widgetPath = path.resolve(__dirname, "../assets/ty-framework/module/ui/UIWidget.ts");
const {UIWidget} = require(widgetPath);

Module._load = originalLoad;
if (originalTsLoader) {
    require.extensions[".ts"] = originalTsLoader;
} else {
    delete require.extensions[".ts"];
}

class TestWidget extends UIWidget {
    constructor(name, recycleOrder, throwOnRecycle = false) {
        super();
        this.name = name;
        this.recycleOrder = recycleOrder;
        this.throwOnRecycle = throwOnRecycle;
        this.widgetName = name;
    }

    attach(parent, userDatas) {
        const node = new MockNode(this.name);
        this.prepareOwner(parent, node, userDatas);
        parent?.registerChildWidget(this, true);
        return node;
    }

    track(asset) {
        return this.addAutoReleaseAsset(asset);
    }

    acceptForEpoch(asset, ownerEpoch) {
        return this.addAutoReleaseAssetForEpoch(asset, ownerEpoch);
    }

    onRecycle() {
        this.recycleOrder.push(this.name);
        if (this.throwOnRecycle) {
            throw new Error(`${this.name} recycle failure`);
        }
    }
}

function decRefCount(asset) {
    return decRefCalls.get(asset) || 0;
}

const recycleOrder = [];
const root = new TestWidget("root", recycleOrder);
const child = new TestWidget("child", recycleOrder);
const grandchild = new TestWidget("grandchild", recycleOrder);
const failingChild = new TestWidget("failingChild", recycleOrder, true);
const sibling = new TestWidget("sibling", recycleOrder);

root.attach(null, [{id: "root-old"}]);
const childNode = child.attach(root, [{id: "child-old"}]);
grandchild.attach(child, [{id: "grandchild-old"}]);
failingChild.attach(root, [{id: "failing-old"}]);
sibling.attach(root, [{id: "sibling-old"}]);
child.setDestroyNodeOnRelease(true);

const sharedAsset = new MockAsset("shared", 2);
const grandchildAsset = new MockAsset("grandchild");
const failingAsset = new MockAsset("failing");
const siblingAsset = new MockAsset("sibling");
assert.equal(root.track(sharedAsset), true);
assert.equal(child.track(sharedAsset), true);
assert.equal(grandchild.track(grandchildAsset), true);
assert.equal(failingChild.track(failingAsset), true);
assert.equal(sibling.track(siblingAsset), true);

const oldEpochs = new Map([
    [root, root.ownerEpoch],
    [child, child.ownerEpoch],
    [grandchild, grandchild.ownerEpoch],
    [failingChild, failingChild.ownerEpoch],
    [sibling, sibling.ownerEpoch],
]);

const lifecycleErrors = [];
const originalConsoleError = console.error;
console.error = (...args) => lifecycleErrors.push(args);
try {
    root.recycle("root-old");
} finally {
    console.error = originalConsoleError;
}

assert.deepEqual(recycleOrder, ["grandchild", "child", "failingChild", "sibling", "root"]);
assert.equal(lifecycleErrors.length, 1);
assert.match(String(lifecycleErrors[0][0]), /failingChild onRecycle failed/);

for (const widget of [root, child, grandchild, failingChild, sibling]) {
    assert.equal(widget.isPrepare, false);
    assert.equal(widget.isDestroyed, false);
    assert.equal(widget.userDatas.length, 0);
    assert.equal(widget.isOwnerEpochValid(oldEpochs.get(widget)), false);
}

assert.equal(decRefCount(sharedAsset), 2);
assert.equal(sharedAsset.refCount, 0);
assert.equal(decRefCount(grandchildAsset), 1);
assert.equal(decRefCount(failingAsset), 1);
assert.equal(decRefCount(siblingAsset), 1);
assert.equal(childNode.destroyed, false);

const recycleCountAfterFirstPass = recycleOrder.length;
root.recycle("duplicate");
assert.equal(recycleOrder.length, recycleCountAfterFirstPass);
assert.equal(decRefCount(sharedAsset), 2);

const lateAsset = new MockAsset("late");
assert.equal(child.acceptForEpoch(lateAsset, oldEpochs.get(child)), false);
assert.equal(decRefCount(lateAsset), 1);
assert.equal(lateAsset.refCount, 0);

const recycledOwnerAsset = new MockAsset("recycled-owner");
assert.equal(root.track(recycledOwnerAsset), false);
assert.equal(decRefCount(recycledOwnerAsset), 1);
assert.equal(recycledOwnerAsset.refCount, 0);

root.refresh("root-new");
child.refresh("child-new");
grandchild.refresh("grandchild-new");
failingChild.refresh("failing-new");
sibling.refresh("sibling-new");

const nextLeaseSharedAsset = new MockAsset("next-lease-shared", 2);
assert.equal(root.track(nextLeaseSharedAsset), true);
assert.equal(child.track(nextLeaseSharedAsset), true);

root.release();

for (const widget of [root, child, grandchild, failingChild, sibling]) {
    assert.equal(widget.isDestroyed, true);
    assert.equal(widget.isPrepare, false);
    assert.equal(widget.userDatas.length, 0);
}
assert.equal(decRefCount(nextLeaseSharedAsset), 2);
assert.equal(nextLeaseSharedAsset.refCount, 0);
assert.equal(childNode.destroyed, true);
assert.equal(decRefCount(sharedAsset), 2);

delete global.tyou;
console.log("UIWidget nested lifecycle verification passed");
