import { createServer } from "node:http";
import { describe, expect, it } from "vitest";
import { nodeHttpHandler } from "../../src/adapters/node-http.js";

describe("node HTTP integration", () => {
  it("preserves application routes and handles HEAD without a body", async () => {
    const handler = nodeHttpHandler({ domain: "test.example" }, { exclude: ["/wp-login.php"] });
    const server = createServer((req, res) => {
      if (!handler(req, res)) { res.statusCode = 202; res.end("application"); }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Missing TCP address");
      const base = `http://127.0.0.1:${address.port}`;
      for (const path of ["/custom-app-route", "/wp-login.php?test=1"]) {
        const response = await fetch(base + path);
        expect(response.status).toBe(202);
        expect(await response.text()).toBe("application");
      }
      for (const method of ["POST", "PUT", "DELETE", "OPTIONS"]) {
        for (const path of ["/custom-app-route", "/wp-login.php?test=1"]) {
          const response = await fetch(base + path, { method });
          expect(response.status).toBe(202);
          expect(await response.text()).toBe("application");
        }
      }
      for (const path of ["/wp-login.php%2Fextra", "/wp-login.php%252Fextra", "/wp-login.php%00"]) {
        const response = await fetch(base + path);
        expect(response.status).toBe(202);
        expect(await response.text()).toBe("application");
      }
      const get = await fetch(base + "/readme.html");
      const head = await fetch(base + "/readme.html", { method: "HEAD" });
      expect(get.status).toBe(200);
      expect(head.status).toBe(get.status);
      expect(head.headers.get("content-type")).toBe(get.headers.get("content-type"));
      expect(head.headers.get("content-length")).toBe(get.headers.get("content-length"));
      expect(await get.text()).not.toBe("");
      expect(get.headers.get("etag")).toMatch(/^W\//);
      expect(get.headers.get("x-content-type-options")).toBe("nosniff");
      expect(get.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
      expect(get.headers.get("x-frame-options")).toBe("SAMEORIGIN");
      const cached = await fetch(base + "/readme.html", { headers: { "If-None-Match": get.headers.get("etag") ?? "" } });
      expect(cached.status).toBe(304);
      expect(cached.headers.get("etag")).toBe(get.headers.get("etag"));
      expect(await cached.text()).toBe("");
      expect(await head.text()).toBe("");
      const loginGet = await fetch(base + "/wp-login.php");
      const loginHead = await fetch(base + "/wp-login.php", { method: "HEAD" });
      expect(loginHead.status).toBe(loginGet.status);
      expect(await loginHead.text()).toBe("");
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
