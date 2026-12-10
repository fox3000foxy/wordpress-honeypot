import { expect, it } from "vitest";
import { createTestFixture } from "../../src/fixtures.js";

it("restores public test configuration from a serialized deployment record", () => {
  const record = { domain: "staging.example", seed: "integration-test", revision: 0 };
  const before = createTestFixture(record.domain, record.seed, record.revision);
  const restored = JSON.parse(JSON.stringify(record));
  expect(createTestFixture(restored.domain, restored.seed, restored.revision)).toEqual(before);
  expect(restored).toEqual(record);
});

it("keeps explicit test revisions reproducible", () => {
  const record = { domain: "staging.example", seed: "integration-test", revision: 1 };
  const before = createTestFixture(record.domain, record.seed, record.revision);
  const restored = JSON.parse(JSON.stringify(record));
  expect(createTestFixture(restored.domain, restored.seed, restored.revision)).toEqual(before);
  expect(before).not.toEqual(createTestFixture(record.domain, record.seed, 0));
});

it("keeps independent serialized test records isolated", () => {
  const records = [
    { domain: "alpha.example", seed: "integration-test", revision: 0 },
    { domain: "beta.example", seed: "integration-test", revision: 0 },
  ];
  const restored = JSON.parse(JSON.stringify(records)) as typeof records;
  const configs = restored.map(({ domain, seed, revision }) => createTestFixture(domain, seed, revision));
  expect(configs[0]?.domain).toBe("alpha.example");
  expect(configs[1]?.domain).toBe("beta.example");
  expect(configs[0]).not.toEqual(configs[1]);
  expect(configs.every((config) => config.dbPassword?.startsWith("NON_OPERATIONAL_TEST_ONLY_"))).toBe(true);
});
