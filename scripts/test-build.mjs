#!/usr/bin/env node
// Build verification from a clean generated-artifact state.
//
// 1. Removes src/files.generated.ts and dist/ (no reliance on a stale
//    pre-existing generated file — this is what a fresh checkout looks like).
// 2. Runs `npm run build:files` then `npm run build` in that order.
// 3. Imports every generated ESM entry point and requires every generated
//    CJS entry point, rendering one fixture response through each format.
//
// Usage: `npm run test:build` (CI runs this in the package job).
import { execFileSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { createRequire } from "node:module";

const root = new URL("..", import.meta.url);
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const run = (args) => execFileSync(npm, args, { cwd: root, stdio: "inherit" });
const path = (rel) => new URL(rel, root);

const ENTRIES = [
  "index.js",
  "adapters/express.js",
  "adapters/fastify.js",
  "adapters/hono.js",
  "adapters/koa.js",
  "adapters/node-http.js",
];

// Start from a clean generated-artifact state so a stale checked-in or
// previously generated bundle can never mask a broken build.
rmSync(path("src/files.generated.ts"), { force: true });
rmSync(path("dist/"), { recursive: true, force: true });

run(["run", "build:files"]);
if (!existsSync(path("src/files.generated.ts"))) {
  throw new Error("build:files did not generate src/files.generated.ts");
}
run(["run", "build"]);

const fixture = { domain: "build-verify.example" };

// ESM entry points.
for (const entry of ENTRIES) {
  await import(pathToFileUrl(`dist/esm/${entry}`));
  console.log(`ESM import OK: dist/esm/${entry}`);
}
const esm = await import(pathToFileUrl("dist/esm/index.js"));
const esmBody = esm.getResponse(fixture, "/.env").body;
if (!esmBody.includes("build-verify.example")) {
  throw new Error("ESM bundle did not render the fixture domain");
}

// CJS entry points.
const require = createRequire(path("package.json"));
for (const entry of ENTRIES) {
  require(`./dist/cjs/${entry}`);
  console.log(`CJS require OK: dist/cjs/${entry}`);
}
const cjsBody = require("./dist/cjs/index.js").getResponse(fixture, "/.env").body;
if (!cjsBody.includes("build-verify.example")) {
  throw new Error("CJS bundle did not render the fixture domain");
}

console.log("Build verification OK: build:files + build + ESM/CJS imports");

function pathToFileUrl(rel) {
  return new URL(rel, root).href;
}
