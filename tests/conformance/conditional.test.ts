import { describe, expect, it } from "vitest";
import { applyConditionalRequest } from "../../src/http.js";
import type { HoneypotResponse } from "../../src/types.js";

const response: HoneypotResponse = { status: 200, headers: { "Content-Type": "text/plain" }, body: "stable representation" };

describe("conditional HTTP responses", () => {
  it("generates a stable weak ETag for identical bodies", () => {
    const a = applyConditionalRequest(response, {});
    const b = applyConditionalRequest(response, {});
    expect(a.headers.ETag).toBe(b.headers.ETag);
    expect(a.headers.ETag.startsWith('W/')).toBe(true);
  });
  it("returns 304 for an exact If-None-Match", () => {
    const first = applyConditionalRequest(response, {});
    const cached = applyConditionalRequest(response, { "if-none-match": first.headers.ETag });
    expect(cached.status).toBe(304);
    expect(cached.body).toBe("");
    expect(cached.headers.ETag).toBe(first.headers.ETag);
  });
  it("supports weak comparison, lists and wildcard validators", () => {
    const tag = applyConditionalRequest(response, {}).headers.ETag;
    for (const value of [`"${tag.slice(3, -1)}"`, `"other", ${tag}`, "*"]) {
      expect(applyConditionalRequest(response, { "if-none-match": value }).status).toBe(304);
    }
  });
  it("does not return 304 for a different representation or non-200 response", () => {
    const tag = applyConditionalRequest(response, {}).headers.ETag;
    expect(applyConditionalRequest({ ...response, body: "changed" }, { "if-none-match": tag }).status).toBe(200);
    expect(applyConditionalRequest({ ...response, status: 404 }, { "if-none-match": tag }).status).toBe(404);
  });
});
