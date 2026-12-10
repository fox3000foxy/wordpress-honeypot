import { describe, expect, it, vi } from "vitest";
import { fastifyPlugin } from "../../src/adapters/fastify.js";
import { honoMiddleware } from "../../src/adapters/hono.js";
import { koaMiddleware } from "../../src/adapters/koa.js";
import { nodeHttpHandler } from "../../src/adapters/node-http.js";

async function invoke(adapter: string, path: string, exclude: string[] = []) {
  const headers = { host: "fallback.example" };
  const config = { domain: undefined };
  const next = vi.fn();
  const send = vi.fn();
  const setHeader = vi.fn();
  const status = vi.fn().mockReturnThis();
  if (adapter === "fastify") {
    const addHook = vi.fn();
    fastifyPlugin({ addHook }, { ...config, exclude });
    await addHook.mock.calls[0][1]({ url: path, headers }, { header: setHeader, code: status, send });
  } else if (adapter === "hono") {
    await honoMiddleware(config, { exclude })({ req: { path, raw: { headers: new Headers(headers) } }, header: setHeader, body: send }, next);
  } else if (adapter === "koa") {
    const ctx: any = { path, request: { headers }, set: setHeader };
    await koaMiddleware(config, { exclude })(ctx, next);
    if (ctx.body !== undefined) send(ctx.body);
  } else {
    nodeHttpHandler(config, { exclude })({ url: path, headers } as any, { setHeader, writeHead: status, end: send } as any);
  }
  return { send, setHeader, next };
}

describe.each(["fastify", "hono", "koa", "node"])("%s adapter", (adapter) => {
  it("leaves unrelated routes untouched", async () => {
    const result = await invoke(adapter, "/custom-app-route");
    expect(result.send).not.toHaveBeenCalled();
    expect(result.setHeader).not.toHaveBeenCalled();
  });
  it("leaves excluded routes untouched", async () => {
    const result = await invoke(adapter, "/wp-login.php", ["/wp-login.php"]);
    expect(result.send).not.toHaveBeenCalled();
    expect(result.setHeader).not.toHaveBeenCalled();
  });
  it("preserves the fallback domain", async () => {
    const result = await invoke(adapter, "/home/help");
    expect(result.send.mock.calls[0][0]).toContain("fallback.example");
  });
});

it("fastify ignores non-string req.url instead of coercing it to /", async () => {
  const { HoneypotEmitter } = await import("../../src/emitter.js");
  const emitter = new HoneypotEmitter();
  const addHook = vi.fn();
  fastifyPlugin({ addHook }, { emitter });
  const hook = addHook.mock.calls[0][1];
  const reply = {
    header: vi.fn(),
    code: vi.fn().mockReturnThis(),
    send: vi.fn(),
  };
  for (const url of [undefined, null, 42, {}]) {
    await hook({ url, headers: { host: "example.test" }, method: "GET" }, reply);
  }
  expect(reply.send).not.toHaveBeenCalled();
  expect(reply.header).not.toHaveBeenCalled();
  expect(emitter.getTotal()).toBe(0);
});

async function trustedBody(adapter: string, config: any, options: any): Promise<string> {
  const headers = { host: "internal:80", "x-forwarded-host": "public.example.com" };
  const next = vi.fn();
  if (adapter === "fastify") {
    const addHook = vi.fn();
    fastifyPlugin({ addHook }, { ...config, ...options });
    let body = "";
    const reply = {
      header: vi.fn(),
      code: vi.fn().mockReturnThis(),
      send: (b: string) => { body = b; },
    };
    await addHook.mock.calls[0][1]({ url: "/.env", headers, method: "GET" }, reply);
    return body;
  }
  if (adapter === "hono") {
    let body = "";
    await honoMiddleware(config, options)(
      {
        req: {
          path: "/.env",
          url: "http://internal/.env",
          method: "GET",
          raw: { headers: new Headers(headers) },
        },
        header: vi.fn(),
        body: (b: string) => { body = b; },
      },
      next,
    );
    return body;
  }
  if (adapter === "koa") {
    const ctx: any = { path: "/.env", request: { headers }, method: "GET", set: vi.fn() };
    await koaMiddleware(config, options)(ctx, next);
    return ctx.body ?? "";
  }
  let body = "";
  nodeHttpHandler(config, options)(
    { url: "/.env", headers, method: "GET" } as any,
    { setHeader: vi.fn(), writeHead: vi.fn(), end: (b: string) => { body = b; } } as any,
  );
  return body;
}

describe.each(["fastify", "hono", "koa", "node"])("%s trustProxy config fallback", (adapter) => {
  it("honors the forwarded host via config.trustProxy: true", async () => {
    expect(await trustedBody(adapter, { trustProxy: true }, undefined)).toContain("public.example.com");
  });
  it("ignores the forwarded host via config.trustProxy: false", async () => {
    const body = await trustedBody(adapter, { trustProxy: false }, undefined);
    expect(body).toContain("internal");
    expect(body).not.toContain("public.example.com");
  });
  it("ignores the forwarded host by default", async () => {
    const body = await trustedBody(adapter, {}, undefined);
    expect(body).toContain("internal");
    expect(body).not.toContain("public.example.com");
  });
});

describe.each(["hono", "koa", "node"])("%s trustProxy options precedence", (adapter) => {
  it("options trustProxy:false overrides config trustProxy:true", async () => {
    const body = await trustedBody(adapter, { trustProxy: true }, { trustProxy: false });
    expect(body).toContain("internal");
    expect(body).not.toContain("public.example.com");
  });
  it("options trustProxy:true overrides config trustProxy:false", async () => {
    expect(await trustedBody(adapter, { trustProxy: false }, { trustProxy: true })).toContain("public.example.com");
  });
});
