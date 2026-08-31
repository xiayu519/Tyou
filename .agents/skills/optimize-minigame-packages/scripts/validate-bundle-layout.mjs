#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";

function usage() {
    console.log(`Usage: node validate-bundle-layout.mjs <build-dir> [options]

Options:
  --config <relative-path>     Package config, default: game.json
  --asset-index <path>         Cocos asset-index.json to validate
  --main-bundle <name>         Bundle intentionally kept outside subpackages; repeatable
  --help                       Show help`);
}

function die(message) {
    console.error(`ERROR: ${message}`);
    process.exit(2);
}

function normalizeRelative(value) {
    return value.replaceAll("\\", "/").replace(/^\.\//, "").replace(/\/+$/, "");
}

function parseArgs(argv) {
    const options = {config: "game.json", mainBundles: new Set(["main", "internal", "resources"])};
    const positional = [];
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index];
        if (arg === "--help") options.help = true;
        else if (arg.startsWith("--")) {
            const value = argv[index + 1];
            if (value === undefined || value.startsWith("--")) die(`Missing value for ${arg}`);
            index += 1;
            if (arg === "--config") options.config = value;
            else if (arg === "--asset-index") options.assetIndex = path.resolve(value);
            else if (arg === "--main-bundle") options.mainBundles.add(value);
            else die(`Unknown option: ${arg}`);
        } else positional.push(arg);
    }
    if (options.help) return options;
    if (positional.length !== 1) die("Exactly one build directory is required");
    options.buildDir = path.resolve(positional[0]);
    return options;
}

function countFiles(directory) {
    let total = 0;
    for (const entry of fs.readdirSync(directory, {withFileTypes: true})) {
        const target = path.join(directory, entry.name);
        if (entry.isDirectory()) total += countFiles(target);
        else if (entry.isFile()) total += 1;
    }
    return total;
}

const options = parseArgs(process.argv.slice(2));
if (options.help) {
    usage();
    process.exit(0);
}
if (!fs.existsSync(options.buildDir) || !fs.statSync(options.buildDir).isDirectory()) die(`Build directory not found: ${options.buildDir}`);

const configPath = path.resolve(options.buildDir, options.config);
const relativeConfig = path.relative(options.buildDir, configPath);
if (relativeConfig.startsWith("..") || path.isAbsolute(relativeConfig)) die("Package config must stay within the build directory");
if (!fs.existsSync(configPath)) die(`Package config not found: ${configPath}`);
const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
const declarations = config.subpackages ?? config.subPackages ?? [];
if (!Array.isArray(declarations)) die("subpackages/subPackages must be an array");

const issues = [];
const names = new Set();
const roots = new Set();
for (const [index, entry] of declarations.entries()) {
    const name = typeof entry?.name === "string" ? entry.name.trim() : "";
    const root = typeof entry?.root === "string" ? normalizeRelative(entry.root.trim()) : "";
    if (!name) issues.push(`subpackage at index ${index} has no name`);
    else if (names.has(name)) issues.push(`duplicate subpackage name: ${name}`);
    else names.add(name);
    if (!root) {
        issues.push(`subpackage ${name || index} has no root`);
        continue;
    }
    if (path.isAbsolute(root) || root.split("/").includes("..")) issues.push(`unsafe subpackage root: ${root}`);
    if (roots.has(root)) issues.push(`duplicate subpackage root: ${root}`);
    roots.add(root);
    const absoluteRoot = path.resolve(options.buildDir, root);
    const relativeBack = path.relative(options.buildDir, absoluteRoot);
    if (relativeBack.startsWith("..") || path.isAbsolute(relativeBack)) {
        issues.push(`subpackage root escapes build directory: ${root}`);
    } else if (!fs.existsSync(absoluteRoot) || !fs.statSync(absoluteRoot).isDirectory()) {
        issues.push(`declared subpackage directory missing: ${root}`);
    } else if (countFiles(absoluteRoot) === 0) issues.push(`declared subpackage is empty: ${root}`);
}

const conventionalRoot = path.join(options.buildDir, "subpackages");
if (fs.existsSync(conventionalRoot) && fs.statSync(conventionalRoot).isDirectory()) {
    for (const entry of fs.readdirSync(conventionalRoot, {withFileTypes: true})) {
        if (!entry.isDirectory()) continue;
        const actualRoot = normalizeRelative(path.relative(options.buildDir, path.join(conventionalRoot, entry.name)));
        const declared = Array.from(roots).some((root) => root === actualRoot || root.startsWith(`${actualRoot}/`) || actualRoot.startsWith(`${root}/`));
        if (!declared) issues.push(`undeclared directory under subpackages/: ${actualRoot}`);
    }
}

let bundleCount = 0;
let assetCount = 0;
if (options.assetIndex) {
    if (!fs.existsSync(options.assetIndex)) die(`Asset index not found: ${options.assetIndex}`);
    const index = JSON.parse(fs.readFileSync(options.assetIndex, "utf8"));
    if (!Array.isArray(index.bundles)) issues.push("asset-index bundles must be an array");
    if (!Array.isArray(index.assets)) issues.push("asset-index assets must be an array");
    const bundles = new Set();
    for (const bundle of index.bundles ?? []) {
        if (typeof bundle !== "string" || bundle.length === 0) issues.push("asset-index contains an invalid bundle name");
        else if (bundles.has(bundle)) issues.push(`asset-index duplicate bundle: ${bundle}`);
        else bundles.add(bundle);
    }
    bundleCount = bundles.size;
    const packageAliases = new Set([...names, ...Array.from(roots, (root) => path.posix.basename(root))]);
    for (const bundle of bundles) {
        if (!packageAliases.has(bundle) && !options.mainBundles.has(bundle)) issues.push(`asset-index bundle is neither a subpackage nor an allowed main bundle: ${bundle}`);
    }
    const logicalNames = new Map();
    for (const [assetIndex, asset] of (index.assets ?? []).entries()) {
        assetCount += 1;
        if (!asset || typeof asset.name !== "string" || asset.name.length === 0) {
            issues.push(`asset at index ${assetIndex} has no logical name`);
            continue;
        }
        if (typeof asset.bundle !== "string" || !bundles.has(asset.bundle)) issues.push(`asset ${asset.name} references unknown bundle: ${asset.bundle}`);
        const previous = logicalNames.get(asset.name);
        if (previous) issues.push(`duplicate logical asset name: ${asset.name} (${previous} and ${asset.bundle ?? "unknown"})`);
        else logicalNames.set(asset.name, asset.bundle ?? "unknown");
    }
}

console.log(`Build: ${options.buildDir}`);
console.log(`Subpackages: ${declarations.length}`);
if (options.assetIndex) {
    console.log(`Asset-index bundles: ${bundleCount}`);
    console.log(`Asset-index assets: ${assetCount}`);
}
if (issues.length === 0) console.log("OK: bundle layout is consistent");
else for (const issue of issues) console.error(`ERROR: ${issue}`);

process.exitCode = issues.length === 0 ? 0 : 1;
