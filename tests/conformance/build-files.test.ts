import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getHoneypotResponse } from "../../src/core.js";
import { loadWww } from "../../src/static.js";
import { FILES, MockupPaths } from "../../src/files.generated.js";

// NOTE: this suite requires generated sources. Run `npm run build:files`
// before `npm test` (CI does this; `npm run test:build` verifies the full
// ordering end-to-end from a clean generated-artifact state). It must never
// rely on a stale pre-existing src/files.generated.ts.

const WWW = join(import.meta.dirname, "..", "..", "www");
const CORE = join(import.meta.dirname, "..", "..", "src", "core.ts");
const BUILD_FILES = join(import.meta.dirname, "..", "..", "scripts", "build-files.ts");

const core = readFileSync(CORE, "utf-8");

function fileMapEntries(): Array<[string, string]> {
  const block = core.match(/const FILE_MAP: Record<string, string> = \{(.*?)\};/s)?.[1] ?? "";
  return [...block.matchAll(/^\s*"(\/[^"]*)":\s*"([^"]+)"/gm)].map((m) => [m[1]!, m[2]!]);
}

function statusOverrides(): Record<string, number> {
  const block = core.match(/const STATUS_OVERRIDES: Record<string, number> = \{(.*?)\};/s)?.[1] ?? "";
  return Object.fromEntries([...block.matchAll(/^\s*"(\/[^"]*)":\s*(\d+)/gm)].map((m) => [m[1]!, Number(m[2])]));
}

function wildcardPatterns(): RegExp[] {
  const start = core.indexOf("const WILDCARD_FILES");
  const open = core.indexOf("[", start);
  // The array ends at the first "\n];" after it opens (route bodies contain no such line).
  const close = core.indexOf("\n];", open);
  const block = start >= 0 && open >= 0 && close >= 0 ? core.slice(open, close) : "";
  return [...block.matchAll(/pattern:\s*(\/.*?\/),/g)].map((m) => new Function(`return ${m[1]};`)() as RegExp);
}

// Concrete www/ targets that must be reachable through WILDCARD_FILES.
// If a WILDCARD_FILES pattern is added/removed/changed, update this list.
const WILDCARD_TARGETS: Array<{ endpoint: string; file: string; status?: number }> = [
  { endpoint: "/etc/apache2/sites-available/fox3000foxy.conf", file: "etc/apache2/sites-available/fox3000foxy.conf", status: 403 },
  { endpoint: "/wp-content/uploads/fox3k_backup.sql", file: "wp-content/uploads/fox3k_backup.sql" },
  { endpoint: "/home/fox3000foxy/.bash_history", file: "home/fox3000foxy/.bash_history" },
];

describe("explicit served-asset allowlist", () => {
  it("extracts a non-empty FILE_MAP from src/core.ts", () => {
    // Guards against the suite silently passing if the regex stops matching.
    expect(fileMapEntries().length).toBeGreaterThan(0);
    expect(wildcardPatterns().length).toBe(WILDCARD_TARGETS.length);
  });

  it("embeds every FILE_MAP and WILDCARD target (bundle covers all served files)", () => {
    const embedded = new Set(Object.keys(FILES));
    expect(embedded.size).toBeGreaterThan(0);
    for (const [endpoint, rel] of fileMapEntries()) {
      expect(embedded.has(`/${rel}`), `FILE_MAP ${endpoint} -> ${rel} is not embedded`).toBe(true);
    }
    for (const { endpoint, file } of WILDCARD_TARGETS) {
      expect(embedded.has(`/${file}`), `WILDCARD ${endpoint} -> ${file} is not embedded`).toBe(true);
    }
  });

  it("serves every FILE_MAP endpoint from the embedded bundle with the expected status", () => {
    const config = { domain: "example.test" };
    expect(fileMapEntries().length).toBeGreaterThan(0);
    for (const [endpoint, rel] of fileMapEntries()) {
      expect(loadWww(rel, config), `missing embedded asset: ${rel}`).not.toBeNull();
      const response = getHoneypotResponse(config, endpoint);
      expect(response, `no route serves FILE_MAP endpoint: ${endpoint}`).not.toBeNull();
      expect(response!.status).toBe(statusOverrides()[endpoint] ?? 200);
    }
  });

  it("serves every WILDCARD target from the embedded bundle", () => {
    const config = { domain: "example.test" };
    expect(WILDCARD_TARGETS.length).toBeGreaterThan(0);
    for (const { endpoint, file, status } of WILDCARD_TARGETS) {
      expect(loadWww(file, config), `missing embedded asset: ${file}`).not.toBeNull();
      const response = getHoneypotResponse(config, endpoint);
      expect(response, `no route serves WILDCARD endpoint: ${endpoint}`).not.toBeNull();
      expect(response!.status).toBe(status ?? 200);
    }
  });

  it("every served allowlist entry is reachable through a route (bundle has no dead files)", () => {
    const fileValues = new Set(fileMapEntries().map(([, rel]) => `/${rel}`));
    const wildcardFiles = new Set(WILDCARD_TARGETS.map((t) => `/${t.file}`));
    const served = Object.values(MockupPaths) as string[];
    expect(served.length).toBeGreaterThan(0);
    expect(new Set(served).size).toBe(served.length);
    // Keys are the allowlist (values legitimately repeat: several FILE_MAP
    // endpoints share one file, e.g. "/.env" and "/env.production").
    expect(Object.keys(FILES).length).toBe(served.length);
    for (const path of served) {
      const viaFileMap = fileValues.has(path);
      const viaWildcard = wildcardFiles.has(path);
      expect(
        viaFileMap || viaWildcard,
        `served allowlist entry has no route: ${path}`,
      ).toBe(true);
    }
  });

  it("generated files.generated.ts matches the SERVED_FILES allowlist", () => {
    const servedBlock = readFileSync(BUILD_FILES, "utf-8").match(/const SERVED_FILES: readonly string\[\] = \[(.*?)\];/s)?.[1] ?? "";
    const allowlist = [...servedBlock.matchAll(/^\s*"([^"]+)"/gm)].map((m) => `/${m[1]}`);
    expect(allowlist.length).toBeGreaterThan(0);
    expect(new Set(Object.values(MockupPaths) as string[])).toEqual(new Set(allowlist));
    expect(new Set(Object.keys(FILES))).toEqual(new Set(allowlist));
  });

  it("excludes prompt-injection bait, manifests, source maps, build leftovers and non-served files", () => {
    const paths = Object.values(MockupPaths) as string[];
    expect(paths).not.toContain("/CLAUDE.md");
    expect(paths).not.toContain("/package.json");
    expect(paths).not.toContain("/ROADMAP.md");
    expect(paths).not.toContain("/demo.html");
    for (const p of paths) {
      expect(p, `maps must not be embedded: ${p}`).not.toMatch(/\.map$/i);
      expect(p, `archives must not be embedded: ${p}`).not.toMatch(/\.zip$/i);
      expect(p, `build output must not be embedded: ${p}`).not.toMatch(/^\/(_next|_assets)\//);
      expect(p, `static API copies must not be embedded: ${p}`).not.toMatch(/^\/(api|actuator|swagger)\//);
      expect(p, `static wp-json copies must not be embedded: ${p}`).not.toMatch(/^\/wp-json\//);
      expect(p, `backup copies must not be embedded: ${p}`).not.toMatch(/^\/backups\//);
    }
  });

  it("non-served www/ files remain on disk for static hosting but out of the bundle", () => {
    expect(existsSync(join(WWW, "CLAUDE.md")) ? readFileSync(join(WWW, "CLAUDE.md"), "utf-8") : "").toContain("Fox3000foxy");
    expect(loadWww("CLAUDE.md", { domain: "example.test" })).toBeNull();
    expect(loadWww("package.json", { domain: "example.test" })).toBeNull();
  });

  it("removed local analytics is not referenced by any embedded decoy page", () => {
    for (const rel of ["/wp-login.php", "/phpinfo.php"] as const) {
      const body = loadWww(rel, { domain: "example.test" });
      expect(body).not.toContain("/_assets/analytics.js");
    }
  });
});

describe("decoy pages carry no third-party tracking", () => {
  it.each(["www/wp-login.php", "www/phpinfo.php", "www/wp-admin/index.html"])("%s has no external tracking", (file) => {
    const content = readFileSync(join(import.meta.dirname, "..", "..", file), "utf-8");
    expect(content).not.toContain("goatcounter");
    expect(content).not.toContain("gc.zgo.at");
    expect(content).not.toContain("/_assets/analytics.js");
  });
});
