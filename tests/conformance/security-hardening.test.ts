import { describe, expect, it, vi } from "vitest";
import {
	detectDomain,
	getHoneypotResponse,
	getResponse,
	MAX_ENDPOINT_LENGTH,
} from "../../src/core.js";
import {
	emitHit,
	HoneypotEmitter,
	sanitizeHit,
} from "../../src/emitter.js";
import { clientIp } from "../../src/adapters/headers.js";
import { expressMiddleware } from "../../src/adapters/express.js";
import { loadWww, wwwExists } from "../../src/static.js";

const config = { domain: "example.test" };

describe("trusted domain configuration", () => {
	it("Host is authoritative by default; forwarded host is ignored", () => {
		const detected = detectDomain({
			headers: { host: "internal:80", "x-forwarded-host": "evil.example" },
		});
		expect(detected).toBe("internal");
	});

	it("forwarded host requires an explicit trustProxy opt-in", () => {
		const untrusted = detectDomain({
			headers: { host: "internal:80", "x-forwarded-host": "proxy.example" },
		});
		const trusted = detectDomain(
			{ headers: { host: "internal:80", "x-forwarded-host": "proxy.example" } },
			{ trustProxy: true },
		);
		expect(untrusted).toBe("internal");
		expect(trusted).toBe("proxy.example");
	});

	it("explicit config domain wins even when proxy trust is enabled", () => {
		const next = vi.fn();
		const res = {
			setHeader: vi.fn(),
			status: vi.fn().mockReturnThis(),
			send: vi.fn(),
		};
		expressMiddleware({ domain: "configured.example" }, { trustProxy: true })(
			{
				path: "/.env",
				headers: { host: "internal:80", "x-forwarded-host": "proxy.example" },
			},
			res,
			next,
		);
		expect(res.send.mock.calls[0][0]).toContain("configured.example");
		expect(res.send.mock.calls[0][0]).not.toContain("proxy.example");
	});
});

describe("client IP headers are untrusted metadata", () => {
	it("still extracts a best-effort hint without implying trust", () => {
		expect(
			clientIp({ "x-forwarded-for": ["192.0.2.1, 192.0.2.2"] }),
		).toBe("192.0.2.1");
	});
});

describe("hit event sanitization", () => {
	it("strips CRLF/control characters to prevent log injection", () => {
		const hit = sanitizeHit({
			endpoint: "/wp-login.php",
			ip: "192.0.2.1",
			userAgent: "scanner\r\nX-Injected: yes\x00",
			referer: "https://evil.example/\nmalicious",
			url: "/wp-login.php",
			timestamp: "2026-01-01T00:00:00.000Z",
			method: "GET",
		});
		expect(hit.userAgent).toBe("scannerX-Injected: yes");
		expect(hit.referer).toBe("https://evil.example/malicious");
		expect(hit.userAgent).not.toMatch(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/);
		expect(hit.referer).not.toMatch(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/);
	});

	it("strips DEL, C1 controls, and U+2028/U+2029 separators", () => {
		const hit = sanitizeHit({
			endpoint: "/x\u007F\u0085\u2028\u2029y",
			ip: undefined,
			userAgent: "a\u007Fb\u0085c\u2028d\u2029e",
			referer: undefined,
			url: "/x?next=1",
			timestamp: "2026-01-01T00:00:00.000Z",
			method: "GET",
		});
		expect(hit.userAgent).toBe("abcde");
		expect(hit.endpoint).toBe("/xy");
		expect(hit.userAgent).not.toMatch(/[\u007F-\u009F\u2028\u2029]/);
		expect(hit.endpoint).not.toMatch(/[\u007F-\u009F\u2028\u2029]/);
	});

	it("redacts query strings (sensitive values) from url and endpoint", () => {
		const hit = sanitizeHit({
			endpoint: "/wp-login.php?password=s3cret&token=abc",
			ip: undefined,
			userAgent: undefined,
			referer: "https://example.invalid/path?token=TEST_ONLY#fragment",
			url: "/wp-login.php?password=s3cret&token=abc#frag",
			timestamp: "2026-01-01T00:00:00.000Z",
			method: "GET",
		});
		expect(hit.endpoint).toBe("/wp-login.php");
		expect(hit.url).toBe("/wp-login.php");
		expect(hit.url).not.toContain("s3cret");
		expect(hit.referer).toBe("https://example.invalid/path");
	});

	it("truncates every attacker-controlled field to a conservative bound", () => {
		const hit = sanitizeHit({
			endpoint: `/${"a".repeat(5000)}?x=${"b".repeat(5000)}`,
			ip: "9".repeat(500),
			userAgent: "u".repeat(5000),
			referer: "r".repeat(5000),
			url: `/${"a".repeat(5000)}?x=${"b".repeat(5000)}`,
			timestamp: "2026-01-01T00:00:00.000Z",
			method: `GET${"X".repeat(500)}`,
		});
		expect(hit.endpoint.length).toBeLessThanOrEqual(2048);
		expect(hit.url.length).toBeLessThanOrEqual(2048);
		expect(hit.ip!.length).toBeLessThanOrEqual(64);
		expect(hit.userAgent!.length).toBeLessThanOrEqual(512);
		expect(hit.referer!.length).toBeLessThanOrEqual(512);
		expect(hit.method.length).toBeLessThanOrEqual(16);
	});

	it("emitHit emits sanitized values to listeners", () => {
		const emitter = new HoneypotEmitter();
		const seen: string[] = [];
		emitter.on("hit", (hit) => seen.push(hit.userAgent ?? ""));
		emitHit(emitter, {
			endpoint: "/x",
			ip: undefined,
			userAgent: "bad\r\nheader",
			referer: undefined,
			url: "/x?secret=1",
			timestamp: "2026-01-01T00:00:00.000Z",
			method: "GET",
		});
		expect(seen).toEqual(["badheader"]);
	});
});

describe("adapter hit emission is sanitized", () => {
	it("express middleware emits without query strings or CRLF", () => {
		const emitter = new HoneypotEmitter();
		const hits: Array<ReturnType<typeof sanitizeHit>> = [];
		emitter.on("hit", (h) => hits.push(h));
		const next = vi.fn();
		const res = {
			setHeader: vi.fn(),
			status: vi.fn().mockReturnThis(),
			send: vi.fn(),
			end: vi.fn(),
		};
		expressMiddleware(config, { emitter })(
			{
				path: "/wp-login.php",
				url: "/wp-login.php",
				originalUrl: "/wp-login.php?password=s3cret",
				headers: {
					host: "example.test",
					"user-agent": "evil\r\nagent",
				},
				method: "GET",
			},
			res,
			next,
		);
		expect(hits).toHaveLength(1);
		expect(hits[0]!.url).toBe("/wp-login.php");
		expect(hits[0]!.url).not.toContain("s3cret");
		expect(hits[0]!.userAgent).not.toMatch(/[\r\n]/);
	});
});

describe("request path length limits", () => {
	it(`rejects paths longer than ${MAX_ENDPOINT_LENGTH} chars before processing`, () => {
		const long = `/${"a".repeat(MAX_ENDPOINT_LENGTH + 1)}`;
		expect(getHoneypotResponse(config, long)).toBeNull();
		expect(getResponse(config, "/x".padEnd(MAX_ENDPOINT_LENGTH + 2, "y")).status).toBe(404);
	});

	it("express passes overlong paths through to the application", () => {
		const next = vi.fn();
		const res = { setHeader: vi.fn(), status: vi.fn(), send: vi.fn() };
		expressMiddleware(config)(
			{ path: `/${"a".repeat(MAX_ENDPOINT_LENGTH + 1)}`, headers: {}, method: "GET" },
			res,
			next,
		);
		expect(next).toHaveBeenCalledTimes(1);
		expect(res.send).not.toHaveBeenCalled();
	});

	it("loadWww rejects overlong paths before cache-key generation", () => {
		expect(loadWww(`/${"a".repeat(3000)}`, config)).toBeNull();
		expect(wwwExists(`/${"a".repeat(3000)}`)).toBe(false);
	});
});
