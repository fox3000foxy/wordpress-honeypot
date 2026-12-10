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
