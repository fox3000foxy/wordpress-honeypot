import { expect, it } from "vitest";
import { loadWww } from "../../src/static.js";

it("isolates cache entries containing separator characters", () => {
  const first = loadWww("wp-config.php", { domain: "cache.example", dbName: "alpha|beta", dbUser: "gamma" });
  const second = loadWww("wp-config.php", { domain: "cache.example", dbName: "alpha", dbUser: "beta|gamma" });
  expect(first).not.toBe(second);
  expect(first).toContain("alpha|beta");
  expect(second).toContain("beta|gamma");
});

it("does not reinterpret configured values as template placeholders", () => {
  const body = loadWww("wp-config.php", { domain: "literal.example", dbName: "fox3k_literal", themeName: "other" });
  expect(body).toContain("fox3k_literal");
  expect(body).not.toContain("other_literal");
});

it("keeps explicit public fixture configuration stable after cache eviction", () => {
  const config = { domain: "fixture.example", dbName: "fixture_database", dbUser: "fixture_user", dbPassword: "PUBLIC_TEST_FIXTURE" };
  const before = loadWww("wp-config.php", config);
  expect(before).toContain("PUBLIC_TEST_FIXTURE");
  for (let i = 0; i < 510; i++) {
    loadWww("wp-config.php", { domain: `fixture-${i}.example` });
  }
  expect(loadWww("wp-config.php", { ...config })).toBe(before);
});
