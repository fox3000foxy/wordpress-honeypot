import { createServer } from "node:http";
import { describe, expect, it } from "vitest";
import express from "express";
import Fastify from "fastify";
import { Hono } from "hono";
import Koa from "koa";
import { expressMiddleware } from "../../src/adapters/express.js";
import { fastifyPlugin } from "../../src/adapters/fastify.js";
import { honoMiddleware } from "../../src/adapters/hono.js";
import { koaMiddleware } from "../../src/adapters/koa.js";

const config = { domain: "test.example" };
const options = { exclude: ["/wp-login.php"] };
async function verify(call: (path: string, method?: string, headers?: Record<string, string>) => Promise<Response>) {
  for (const path of ["/custom-app-route", "/wp-login.php?test=1"]) {
    const response = await call(path);
    expect(response.status).toBe(202);
    expect(await response.text()).toBe("application");
  }
  for (const method of ["POST", "PUT", "DELETE", "OPTIONS"]) {
    for (const path of ["/custom-app-route", "/wp-login.php?test=1"]) {
      const response = await call(path, method);
      expect(response.status).toBe(202);
      expect(await response.text()).toBe("application");
    }
  }
  const response = await call("/readme.html");
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("text/html");
  expect(await response.text()).not.toBe("");
  for (const header of ["x-content-type-options", "referrer-policy", "x-frame-options"]) {
    expect(response.headers.get(header)).toBeTruthy();
  }
  const etag = response.headers.get("etag");
  expect(etag).toMatch(/^W\//);
  const cached = await call("/readme.html", "GET", { "If-None-Match": etag ?? "" });
  expect(cached.status).toBe(304);
  expect(cached.headers.get("etag")).toBe(etag);
  expect(await cached.text()).toBe("");
  const head = await call("/readme.html", "HEAD");
  expect(head.status).toBe(response.status);
  expect(head.headers.get("content-type")).toBe(response.headers.get("content-type"));
  expect(head.headers.get("content-length")).toBe(response.headers.get("content-length"));
  expect(await head.text()).toBe("");
  const login = await call("/readme.html");
  for (const method of ["POST", "PUT", "DELETE", "OPTIONS"]) {
    const result = await call("/readme.html", method);
    expect(result.status).toBe(200);
    expect(result.headers.get("content-type")).toBe(login.headers.get("content-type"));
    expect(await result.text()).toBe(await login.clone().text());
  }
  const loginHead = await call("/readme.html", "HEAD");
  expect(loginHead.status).toBe(login.status);
  expect(loginHead.headers.get("content-length")).toBe(login.headers.get("content-length"));
  expect(await loginHead.text()).toBe("");
}
async function withServer(server: ReturnType<typeof createServer>, run: typeof verify) {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing TCP address");
    await run((path, method, headers) => fetch(`http://127.0.0.1:${address.port}${path}`, { method, headers }));
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}
describe("framework integration", () => {
  it("express", async () => {
    const app = express();
    app.use(expressMiddleware(config, options));
    app.use((_req, res) => { res.status(202).send("application"); });
    await withServer(createServer(app), verify);
  });
  it("koa", async () => {
    const app = new Koa();
    app.use(koaMiddleware(config, options));
    app.use((ctx) => { ctx.status = 202; ctx.body = "application"; });
    await withServer(createServer(app.callback()), verify);
  });
  it("hono", async () => {
    const app = new Hono();
    app.use("*", honoMiddleware(config, options));
    app.all("*", (c) => c.text("application", 202));
    await verify((path, method, headers) => app.request(path, { method, headers }));
  });
  it("fastify", async () => {
    const app = Fastify();
    fastifyPlugin(app, { ...config, ...options });
    app.all("/*", (_req, reply) => reply.code(202).send("application"));
    try {
      await verify(async (path, method, headers) => {
        const result = await app.inject({ url: path, method: (method || "GET") as any, headers });
        if (method === "HEAD") expect(result.body).toBe("");
        return new Response(method === "HEAD" || result.statusCode === 304 ? null : result.body, { status: result.statusCode, headers: result.headers as Record<string, string> });
      });
    } finally { await app.close(); }
  });
});

it("keeps registered Fastify hooks inside their plugin scope", async () => {
  const app = Fastify();
  app.get("/application", async () => "application");
  await app.register(async (scope) => {
    fastifyPlugin(scope, { domain: "test.example", exclude: ["/application"] });
    scope.get("/application", async () => "scoped application");
  }, { prefix: "/test" });
  try {
    const result = await app.inject({ url: "/application" });
    expect(result.statusCode).toBe(200);
    expect(result.body).toBe("application");
    const outside = await app.inject({ url: "/wp-login.php" });
    expect(outside.statusCode).toBe(404);
  } finally { await app.close(); }
});

it.each(["express", "koa", "hono", "fastify"] as const)("does not alias encoded paths in %s", async (framework) => {
  const paths = ["/wp-login.php%2Fextra", "/wp-login.php%252Fextra", "/wp-login.php%00"];
  if (framework === "express") {
    const app = express(); app.use(expressMiddleware(config)); app.use((_req, res) => res.status(202).send("application"));
    await withServer(createServer(app), async (call) => { for (const path of paths) { const r = await call(path); expect(r.status).toBe(202); } });
  } else if (framework === "koa") {
    const app = new Koa(); app.use(koaMiddleware(config)); app.use((ctx) => { ctx.status = 202; ctx.body = "application"; });
    await withServer(createServer(app.callback()), async (call) => { for (const path of paths) { const r = await call(path); expect(r.status).toBe(202); } });
  } else if (framework === "hono") {
    const app = new Hono(); app.use("*", honoMiddleware(config)); app.all("*", (c) => c.text("application", 202));
    for (const path of paths) { const r = await app.request(path); expect(r.status).toBe(202); }
  } else {
    const app = Fastify(); fastifyPlugin(app, config); app.all("/*", (_req, reply) => reply.code(202).send("application"));
    try { for (const path of paths) { const r = await app.inject({ url: path }); expect(r.statusCode).toBe(202); } } finally { await app.close(); }
  }
});
