import { describe, expect, it } from "vitest";
import { getResponse, getHoneypotResponse, getPhpHeaders, generateMockup } from "../../src/index.js";

const config = { domain: "example.test", dbUser: "test_user" };

describe("core response contracts", () => {
  it("returns 404 for unknown endpoints", () => {
    expect(getResponse(config, "/unknown-test-route").status).toBe(404);
  });

  it.each(["constructor", "toString", "__proto__", "hasOwnProperty"])("rejects inherited route names: %s", (endpoint) => {
    expect(getHoneypotResponse(config, endpoint)).toBeNull();
    expect(getResponse(config, endpoint).status).toBe(404);
    expect(typeof generateMockup(config, endpoint)).toBe("string");
  });

  it("preserves unrelated routes", () => {
    expect(getHoneypotResponse(config, "/custom-app-route")).toBeNull();
  });

  it("returns parseable JSON for the users API", () => {
    const response = getResponse(config, "/api/users/");
    expect(response.headers["Content-Type"]).toContain("application/json");
    expect(() => JSON.parse(response.body)).not.toThrow();
  });

  it("isolates configuration between sites", () => {
    const first = getResponse(config, "/api/users/");
    const second = getResponse({ ...config, dbUser: "another_user" }, "/api/users/");
    expect(first.body).toContain("test_user");
    expect(second.body).toContain("another_user");
    expect(second.body).not.toContain("test_user");
  });

  it("supports configurable PHP versions", () => {
    expect(getPhpHeaders({ ...config, phpVersion: "8.3.0" })["X-Powered-By"]).toBe("PHP/8.3.0");
  });
});

it("serves the embedded home page", () => {
  expect(getHoneypotResponse({ domain: "example.test" }, "/")?.status).toBe(200);
});

it("serves the sitemap as XML", () => {
  const response = getHoneypotResponse({ domain: "example.test" }, "/sitemap-0.xml");
  expect(response?.status).toBe(200);
  expect(response?.headers["Content-Type"]).toContain("application/xml");
});

it.each(["bad<script>.example", "example.test/path", "a.test,b.test", "bad host", "-bad.test", "a..test"])("rejects invalid request host: %s", async (host) => {
  const { detectDomain } = await import("../../src/index.js");
  expect(detectDomain({ headers: { host } })).toBeUndefined();
});

it("normalizes DNS host casing", async () => {
  const { detectDomain } = await import("../../src/index.js");
  expect(detectDomain({ headers: { host: "WWW.Example.TEST:443" } })).toBe("example.test");
});
