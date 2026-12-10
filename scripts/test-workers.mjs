import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
const dir = mkdtempSync(join(tmpdir(), "honeypot-workers-"));
const run = (cmd, args, cwd = dir) => execFileSync(cmd, args, { cwd, stdio: "inherit" });
try {
  run("npm", ["pack", "--ignore-scripts", "--pack-destination", dir], process.cwd());
  const version = JSON.parse((await import("node:fs")).readFileSync("package.json", "utf8")).version;
  run("npm", ["init", "-y"]);
  run("npm", ["install", "--no-audit", "--no-fund", "miniflare@4.20260730.0", "hono@5.0.1", "esbuild@0.28.2", `./wordpress-honeypot-${version}.tgz`]);
  writeFileSync(join(dir, "worker.mjs"), `import { Hono } from 'hono';
import { createTestFixture } from 'wordpress-honeypot';
import { honoMiddleware } from 'wordpress-honeypot/hono';
const app = new Hono();
app.get('/fixture-test', c => c.json(createTestFixture('staging.example', 'test-seed')));
app.use('*', honoMiddleware({domain:'test.example'}, {exclude:['/wp-login.php']}));
app.all('*', c => c.text('application', 202));
export default app;`);
  run("npm", ["exec", "--", "esbuild", "worker.mjs", "--bundle", "--format=esm", "--platform=browser", "--external:node:events", "--outfile=bundle.mjs"]);
  writeFileSync(join(dir, "test.mjs"), `import { Miniflare } from 'miniflare';
import assert from 'node:assert/strict';
const mf = new Miniflare({modules:true,scriptPath:'bundle.mjs',compatibilityDate:'2024-01-01',compatibilityFlags:['nodejs_compat']});
try {
 for(const path of ['/custom-app-route','/wp-login.php']) {const r=await mf.dispatchFetch('http://test.example'+path);assert.equal(r.status,202);assert.equal(await r.text(),'application');}
 const r=await mf.dispatchFetch('http://test.example/sitemap-0.xml');assert.equal(r.status,200);assert.ok(r.headers.get('content-type').includes('application/xml'));assert.ok(await r.text());const fixture=await mf.dispatchFetch('http://test.example/fixture-test');assert.equal(fixture.status,200);const data=await fixture.json();assert.ok(data.dbPassword.startsWith('NON_OPERATIONAL_TEST_ONLY_'));assert.deepEqual(data,await (await mf.dispatchFetch('http://test.example/fixture-test')).json());console.log('Workers integration and test fixture OK');
} finally {await mf.dispose();}`);
  run(process.execPath, ["test.mjs"]);
} finally { rmSync(dir, { recursive: true, force: true }); }
