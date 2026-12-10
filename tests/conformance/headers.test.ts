import { expect, it } from "vitest";
import { clientIp } from "../../src/adapters/headers.js";

it("handles array-valued forwarded headers", () => {
  expect(clientIp({ "x-forwarded-for": ["192.0.2.1, 192.0.2.2"] })).toBe("192.0.2.1");
});

it("ignores malformed and empty header values", () => {
  expect(clientIp({ "cf-connecting-ip": [], "x-forwarded-for": 42, "x-real-ip": "192.0.2.3" })).toBe("192.0.2.3");
});

import { detectDomain } from "../../src/core.js";

it.each([42, true, {}, [42], [], null])("rejects malformed runtime host header %j", (host) => {
  expect(detectDomain({ headers: { host } } as Parameters<typeof detectDomain>[0])).toBeUndefined();
});

it.each(["example.com/path", "example.com,other.example", "a..example", "example.com\r\nX-Test: value", "a".repeat(64) + ".example"])("rejects invalid host %s", (host) => {
  expect(detectDomain({ headers: { host } })).toBeUndefined();
});
