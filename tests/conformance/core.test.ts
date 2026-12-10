import { describe, expect, it } from "vitest";
import { getResponse, getHoneypotResponse, getPhpHeaders } from "../../src/index.js";

const config = { domain: "example.test", dbUser: "test_user" };

describe("core response contracts", () => {
  it("returns 404 for unknown endpoints", () => {
    expect(getResponse(config, "/unknown-test-route").status).toBe(404);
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
