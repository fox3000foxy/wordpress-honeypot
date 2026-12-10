import { expect, it } from "vitest";
import { loadWww } from "../../src/static.js";

it("isolates cache entries containing separator characters", () => {
  const first = loadWww("wp-config.php", { domain: "cache.example", dbName: "alpha|beta", dbUser: "gamma" });
  const second = loadWww("wp-config.php", { domain: "cache.example", dbName: "alpha", dbUser: "beta|gamma" });
  expect(first).not.toBe(second);
  expect(first).toContain("alpha|beta");
  expect(second).toContain("beta|gamma");
});
