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
