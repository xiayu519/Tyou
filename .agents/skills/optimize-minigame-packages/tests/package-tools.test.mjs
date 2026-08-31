#!/usr/bin/env node

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const skillDirectory = path.resolve(testDirectory, "..");
const analyzeScript = path.join(skillDirectory, "scripts/analyze-package-size.mjs");
const validateScript = path.join(skillDirectory, "scripts/validate-bundle-layout.mjs");
const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "tyou-package-tools-"));

function run(script, args) {
    return spawnSync(process.execPath, [script, ...args], {encoding: "utf8"});
}

try {
    const battleRoot = path.join(fixture, "subpackages/battle");
    fs.mkdirSync(battleRoot, {recursive: true});
    fs.writeFileSync(path.join(fixture, "main.js"), "m".repeat(1024));
    fs.writeFileSync(path.join(battleRoot, "battle.bin"), "b".repeat(2048));
    fs.writeFileSync(path.join(fixture, "game.json"), JSON.stringify({
        subpackages: [{name: "battle", root: "subpackages/battle"}],
    }));
    const assetIndexPath = path.join(fixture, "asset-index.json");
    fs.writeFileSync(assetIndexPath, JSON.stringify({
        bundles: ["resources", "battle"],
        assets: [
            {name: "LoadingUI", bundle: "resources"},
            {name: "BattleMap", bundle: "battle"},
        ],
    }));

    const analyze = run(analyzeScript, [fixture, "--main-limit-mib", "1", "--subpackage-limit-mib", "1", "--total-limit-mib", "2", "--json"]);
    assert.equal(analyze.status, 0, analyze.stderr);
    const packageResult = JSON.parse(analyze.stdout);
    assert.equal(packageResult.subpackages.length, 1);
    assert.equal(packageResult.subpackages[0].bytes, 2048);
    assert.equal(packageResult.issues.length, 0);

    const valid = run(validateScript, [fixture, "--asset-index", assetIndexPath]);
    assert.equal(valid.status, 0, valid.stderr);
    assert.match(valid.stdout, /OK: bundle layout is consistent/);

    fs.writeFileSync(assetIndexPath, JSON.stringify({
        bundles: ["resources", "battle"],
        assets: [
            {name: "Duplicate", bundle: "resources"},
            {name: "Duplicate", bundle: "battle"},
        ],
    }));
    const invalid = run(validateScript, [fixture, "--asset-index", assetIndexPath]);
    assert.equal(invalid.status, 1);
    assert.match(invalid.stderr, /duplicate logical asset name/);

    const unsafeConfig = run(analyzeScript, [fixture, "--config", "../outside.json"]);
    assert.equal(unsafeConfig.status, 2);
    assert.match(unsafeConfig.stderr, /must stay within the build directory/);

    console.log("minigame package tool tests passed");
} finally {
    fs.rmSync(fixture, {recursive: true, force: true});
}
