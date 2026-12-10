import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "honeypot-package-"));
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: "inherit" });
try {
  run(npm, ["pack", "--ignore-scripts", "--pack-destination", dir], process.cwd());
  const archive = readdirSync(dir).find((name) => name.endsWith(".tgz"));
  if (!archive) throw new Error("Missing package archive");
  run(npm, ["init", "-y"], dir);
  run(npm, ["install", "--ignore-scripts", "--no-audit", "--no-fund", join(dir, archive)], dir);
  const entries = ["", "/express", "/fastify", "/hono", "/koa", "/node"];
  for (const entry of entries) {
    const name = JSON.stringify("wordpress-honeypot" + entry);
    run(process.execPath, ["--input-type=module", "-e", `await import(${name})`], dir);
    run(process.execPath, ["-e", `require(${name})`], dir);
    console.log(`Package imports OK: ${entry || "core"}`);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
