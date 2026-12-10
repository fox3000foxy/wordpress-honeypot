import { expect, it } from "vitest";
import { HoneypotEmitter } from "../../src/emitter.js";

it("bounds hit counters without clearing on repeated endpoints at capacity", () => {
  const emitter = new HoneypotEmitter();
  const hit = { endpoint: "/test", ip: undefined, userAgent: undefined, referer: undefined, url: "/test", timestamp: "2026-01-01T00:00:00Z", method: "GET" };
  for (let i = 0; i < 10000; i++) emitter.emit("hit", { ...hit, endpoint: `/test/${i}` });
  emitter.emit("hit", { ...hit, endpoint: "/test/0" });
  expect(emitter.hits.size).toBe(10000);
  expect(emitter.getCount("/test/0")).toBe(2);
  emitter.emit("hit", hit);
  expect(emitter.hits.size).toBe(1);
  expect(emitter.getTotal()).toBe(1);
});
