import { describe, expect, it, vi } from "vitest";
import { expressMiddleware } from "../../src/adapters/express.js";
import { getHoneypotResponse, getResponse } from "../../src/index.js";

const config = { domain: "example.test" };

function request(path: string, exclude: string[] = []) {
  const next = vi.fn();
  const res = {
    setHeader: vi.fn(),
    status: vi.fn().mockReturnThis(),
    send: vi.fn(),
  };
  expressMiddleware(config, { exclude })(
    { path, headers: {}, method: "GET" }, res, next,
  );
  return { next, res };
}

describe("route isolation", () => {
  it("passes unrelated routes to the application", () => {
    const { next, res } = request("/custom-app-route");
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.send).not.toHaveBeenCalled();
    expect(res.setHeader).not.toHaveBeenCalled();
  });

  it("respects explicitly excluded routes", () => {
    const { next, res } = request("/wp-login.php", ["/wp-login.php"]);
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.send).not.toHaveBeenCalled();
  });

  it("keeps the standalone fallback separate from middleware", () => {
    expect(getHoneypotResponse(config, "/custom-app-route")).toBeNull();
    expect(getResponse(config, "/custom-app-route").status).toBe(404);
  });
});
