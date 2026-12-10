import { describe, expect, it } from "vitest";
import { createTestFixture } from "../../src/fixtures.js";
import { loadWww } from "../../src/static.js";

describe("test fixture configuration", () => {
  it("is stable and independent of request count", () => {
    const first = createTestFixture("Example.COM", "persistent-test-seed");
    expect(first).toEqual(createTestFixture("example.com", "persistent-test-seed"));
    expect(loadWww("wp-config.php", first)).toEqual(loadWww("wp-config.php", createTestFixture("example.com", "persistent-test-seed")));
  });

  it("isolates domains and supports explicit revisions", () => {
    const base = createTestFixture("alpha.example", "seed");
    expect(base.dbPassword).not.toBe(createTestFixture("beta.example", "seed").dbPassword);
    expect(base.dbPassword).not.toBe(createTestFixture("alpha.example", "other").dbPassword);
    expect(base.dbPassword).not.toBe(createTestFixture("alpha.example", "seed", 1).dbPassword);
  });

  it("uses clearly non-operational values", () => {
    const config = createTestFixture("fixture.example");
    expect(config.dbPassword).toMatch(/^NON_OPERATIONAL_TEST_ONLY_/);
    expect(config.adminEmail).toMatch(/@example\.invalid$/);
    expect(config.vpsIp).toBe("192.0.2.1");
    expect(loadWww("wp-config.php", config)).toContain(config.dbPassword);
  });

  it.each(["", "evil/path", "a..com", "-bad.example", "host:8080", "example.com,other.example"]) ("rejects invalid domain %s", (domain) => {
    expect(() => createTestFixture(domain)).toThrow(TypeError);
  });

  it("rejects invalid seeds and revisions", () => {
    expect(() => createTestFixture("test.example", "bad seed")).toThrow(TypeError);
    expect(() => createTestFixture("test.example", "valid", -1)).toThrow(TypeError);
    expect(() => createTestFixture("test.example", "valid", Number.NaN)).toThrow(TypeError);
  });
});
