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
  const fixture = JSON.stringify({ domain: "fixture.example", dbName: "fixture_database", dbUser: "fixture_user", dbPassword: "PUBLIC_TEST_FIXTURE" });
  const render = (esm) => execFileSync(process.execPath, esm ? ["--input-type=module", "-e", `import { getResponse } from "wordpress-honeypot"; process.stdout.write(getResponse(${fixture}, "/wp-config.php").body);`] : ["-e", `const { getResponse } = require("wordpress-honeypot"); process.stdout.write(getResponse(${fixture}, "/wp-config.php").body);`], { cwd: dir, encoding: "utf8" });
  const first = render(true);
  if (!first.includes("PUBLIC_TEST_FIXTURE") || first !== render(true) || first !== render(false)) {
    throw new Error("Public fixture differs between independent processes or module formats");
  }
  console.log("Public fixture stable across independent processes and module formats");
  const generate = (esm) => execFileSync(process.execPath, esm ? ["--input-type=module", "-e", 'import { createTestFixture } from "wordpress-honeypot"; console.log(JSON.stringify(createTestFixture("staging.example", "test-seed")));'] : ["-e", 'const { createTestFixture } = require("wordpress-honeypot"); console.log(JSON.stringify(createTestFixture("staging.example", "test-seed")));'], { cwd: dir, encoding: "utf8" });
  const generated = generate(true);
  if (generated !== generate(true) || generated !== generate(false) || !JSON.parse(generated).dbPassword.startsWith("NON_OPERATIONAL_TEST_ONLY_")) {
    throw new Error("Generated test fixture differs between processes or module formats");
  }
  console.log("Generated test fixture stable across processes and module formats");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
