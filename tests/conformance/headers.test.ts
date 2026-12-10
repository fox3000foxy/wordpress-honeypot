import { expect, it } from "vitest";
import { clientIp } from "../../src/adapters/headers.js";

it("handles array-valued forwarded headers", () => {
  expect(clientIp({ "x-forwarded-for": ["192.0.2.1, 192.0.2.2"] })).toBe("192.0.2.1");
});

it("ignores malformed and empty header values", () => {
  expect(clientIp({ "cf-connecting-ip": [], "x-forwarded-for": 42, "x-real-ip": "192.0.2.3" })).toBe("192.0.2.3");
});
