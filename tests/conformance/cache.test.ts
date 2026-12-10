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
