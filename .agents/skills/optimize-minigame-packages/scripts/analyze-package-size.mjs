#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";

function usage() {
    console.log(`Usage: node analyze-package-size.mjs <build-dir> [options]

Options:
  --config <relative-path>          Package config, default: game.json
  --main-limit-mb <number>          Main package limit in decimal MB
  --subpackage-limit-mb <number>    Per-subpackage limit in decimal MB
  --total-limit-mb <number>         Whole package limit in decimal MB
  --main-limit-mib <number>         Main package limit in binary MiB
  --subpackage-limit-mib <number>   Per-subpackage limit in binary MiB
  --total-limit-mib <number>        Whole package limit in binary MiB
  --warn-ratio <number>             Warning ratio for limits, default: 0.8
  --top <number>                    Largest main-package files, default: 10
  --json                            Emit JSON
  --help                            Show help`);
}

function fail(message) {
    console.error(`ERROR: ${message}`);
    process.exit(2);
}

function parseArgs(argv) {
    const options = {config: "game.json", warnRatio: 0.8, top: 10, json: false};
    const positional = [];
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index];
        if (arg === "--help") options.help = true;
        else if (arg === "--json") options.json = true;
        else if (arg.startsWith("--")) {
            const value = argv[index + 1];
            if (value === undefined || value.startsWith("--")) fail(`Missing value for ${arg}`);
            index += 1;
            if (arg === "--config") options.config = value;
            else if (arg === "--main-limit-mb") options.mainLimitBytes = Number(value) * 1_000_000;
            else if (arg === "--subpackage-limit-mb") options.subpackageLimitBytes = Number(value) * 1_000_000;
            else if (arg === "--total-limit-mb") options.totalLimitBytes = Number(value) * 1_000_000;
            else if (arg === "--main-limit-mib") options.mainLimitBytes = Number(value) * 1024 * 1024;
            else if (arg === "--subpackage-limit-mib") options.subpackageLimitBytes = Number(value) * 1024 * 1024;
            else if (arg === "--total-limit-mib") options.totalLimitBytes = Number(value) * 1024 * 1024;
            else if (arg === "--warn-ratio") options.warnRatio = Number(value);
            else if (arg === "--top") options.top = Number(value);
            else fail(`Unknown option: ${arg}`);
        } else positional.push(arg);
    }
    if (options.help) return options;
    if (positional.length !== 1) fail("Exactly one build directory is required");
    for (const [name, value] of Object.entries(options)) {
        if (name.endsWith("LimitBytes") && (!Number.isFinite(value) || value <= 0)) fail(`${name} must be positive`);
    }
    if (!Number.isFinite(options.warnRatio) || options.warnRatio <= 0 || options.warnRatio > 1) fail("warn-ratio must be in (0, 1]");
    if (!Number.isInteger(options.top) || options.top < 0) fail("top must be a non-negative integer");
    options.buildDir = path.resolve(positional[0]);
    return options;
}

function normalizeRelative(value) {
    return value.replaceAll("\\", "/").replace(/^\.\//, "").replace(/\/+$/, "");
}

function listFiles(root, current = root, output = []) {
    for (const entry of fs.readdirSync(current, {withFileTypes: true})) {
        const absolute = path.join(current, entry.name);
        if (entry.isDirectory()) listFiles(root, absolute, output);
        else if (entry.isFile()) output.push({
            path: normalizeRelative(path.relative(root, absolute)),
            bytes: fs.statSync(absolute).size,
        });
    }
    return output;
}

function mib(bytes) {
    return bytes / (1024 * 1024);
}

function format(bytes) {
    return `${mib(bytes).toFixed(3)} MiB`;
}

const options = parseArgs(process.argv.slice(2));
if (options.help) {
    usage();
    process.exit(0);
}
if (!fs.existsSync(options.buildDir) || !fs.statSync(options.buildDir).isDirectory()) fail(`Build directory not found: ${options.buildDir}`);

const configPath = path.resolve(options.buildDir, options.config);
const relativeConfig = path.relative(options.buildDir, configPath);
if (relativeConfig.startsWith("..") || path.isAbsolute(relativeConfig)) fail("Package config must stay within the build directory");
if (!fs.existsSync(configPath)) fail(`Package config not found: ${configPath}`);
const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
const declarations = config.subpackages ?? config.subPackages ?? [];
if (!Array.isArray(declarations)) fail("subpackages/subPackages must be an array");

const packages = declarations.map((entry, index) => {
    if (!entry || typeof entry.root !== "string" || entry.root.trim() === "") fail(`Invalid subpackage root at index ${index}`);
    return {
        name: typeof entry.name === "string" && entry.name ? entry.name : `subpackage-${index}`,
        root: normalizeRelative(entry.root),
        bytes: 0,
        files: 0,
    };
}).sort((left, right) => right.root.length - left.root.length);

const allFiles = listFiles(options.buildDir);
const mainFiles = [];
for (const file of allFiles) {
    const owner = packages.find((item) => file.path === item.root || file.path.startsWith(`${item.root}/`));
    if (owner) {
        owner.bytes += file.bytes;
        owner.files += 1;
    } else mainFiles.push(file);
}

const mainBytes = mainFiles.reduce((sum, file) => sum + file.bytes, 0);
const totalBytes = allFiles.reduce((sum, file) => sum + file.bytes, 0);
const issues = [];
const warnings = [];

function checkLimit(label, bytes, limitBytes) {
    if (limitBytes === undefined) return;
    if (bytes > limitBytes) issues.push(`${label} ${format(bytes)} exceeds ${limitBytes.toLocaleString("en-US")} bytes`);
    else if (bytes >= limitBytes * options.warnRatio) warnings.push(`${label} ${format(bytes)} reached ${(options.warnRatio * 100).toFixed(0)}% warning threshold`);
}

checkLimit("main", mainBytes, options.mainLimitBytes);
checkLimit("total", totalBytes, options.totalLimitBytes);
for (const item of packages) checkLimit(`subpackage:${item.name}`, item.bytes, options.subpackageLimitBytes);

const result = {
    buildDir: options.buildDir,
    config: normalizeRelative(relativeConfig),
    total: {bytes: totalBytes, mib: Number(mib(totalBytes).toFixed(3)), files: allFiles.length},
    main: {bytes: mainBytes, mib: Number(mib(mainBytes).toFixed(3)), files: mainFiles.length},
    subpackages: packages.map((item) => ({...item, mib: Number(mib(item.bytes).toFixed(3))})),
    largestMainFiles: mainFiles.sort((left, right) => right.bytes - left.bytes).slice(0, options.top),
    warnings,
    issues,
};

if (options.json) console.log(JSON.stringify(result, null, 2));
else {
    console.log(`Build: ${result.buildDir}`);
    console.log(`Total: ${format(totalBytes)} (${allFiles.length} files)`);
    console.log(`Main:  ${format(mainBytes)} (${mainFiles.length} files)`);
    console.log("Subpackages:");
    for (const item of result.subpackages.sort((left, right) => right.bytes - left.bytes)) {
        console.log(`  ${item.name.padEnd(32)} ${format(item.bytes).padStart(12)}  ${item.files} files  ${item.root}`);
    }
    if (result.largestMainFiles.length > 0) {
        console.log("Largest main files:");
        for (const file of result.largestMainFiles) console.log(`  ${format(file.bytes).padStart(12)}  ${file.path}`);
    }
    for (const warning of warnings) console.warn(`WARN: ${warning}`);
    for (const issue of issues) console.error(`ERROR: ${issue}`);
}

process.exitCode = issues.length === 0 ? 0 : 1;
