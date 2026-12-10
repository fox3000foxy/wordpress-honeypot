import { applyConditionalRequest } from "../http.js";
import { clientIp } from "./headers.js";
import {
	detectDomain,
	getHoneypotResponse,
	isEndpointLengthSafe,
} from "../core.js";
import { emitHit } from "../emitter.js";
import type { HoneypotEmitter } from "../emitter.js";
import type { SiteConfig } from "../types.js";

function resolveConfig(
	config: Partial<SiteConfig> | undefined,
	reqHost?: string,
): SiteConfig {
	return {
		...config,
		domain: config?.domain || reqHost || "localhost",
	};
}

/**
 * Options accepted alongside the site configuration by the Hono adapter.
 */
export interface HonoHoneypotOptions {
	/** Optional emitter for logging honeypot hits (values are sanitized before emission). */
	emitter?: HoneypotEmitter;
	/** Paths that the honeypot must never intercept. */
	exclude?: string[];
	/**
	 * Trust the `X-Forwarded-Host` header for domain auto-detection.
	 * Default `false`. Enable only behind a trusted reverse proxy that
	 * strips incoming forwarded headers and sets its own.
	 */
	trustProxy?: boolean;
}

/**
 * Hono middleware that serves realistic WordPress honeypot responses.
 *
 * Only intercepts known honeypot endpoints (see `ALL_ENDPOINTS`).
 * All other requests are passed through to later routes/middleware.
 *
 * Use `exclude` to prevent specific paths from being intercepted by the honeypot.
 *
 * Auto-detects domain from the `Host` header if `config.domain` is omitted.
 * Set `trustProxy: true` (config or options) to also honor `X-Forwarded-Host`,
 * only behind a trusted reverse proxy. Client IP headers are untrusted
 * metadata and must not drive security decisions.
 *
 * @param config - Partial site configuration (domain auto-detected if missing)
 * @param options - Emitter, paths to exclude, and proxy trust (`trustProxy`)
 * @returns Hono middleware function
 *
 * @example
 * ```ts
 * import { Hono } from "hono";
 * import { honoMiddleware } from "wordpress-honeypot/hono";
 * import { HoneypotEmitter } from "wordpress-honeypot";
 *
 * const emitter = new HoneypotEmitter();
 * emitter.on("hit", (hit) => {
 *   console.log(`[HONEYPOT] ${hit.ip} hit ${hit.endpoint}`);
 * });
 *
 * const app = new Hono();
 * app.use("*", honoMiddleware({ domain: "example.com" }, { emitter, exclude: ["/"] }));
 * ```
 */
export function honoMiddleware(
	config?: Partial<SiteConfig>,
	options?: HonoHoneypotOptions,
) {
	const excluded = new Set(options?.exclude ?? []);
	const trustProxy = options?.trustProxy ?? config?.trustProxy ?? false;
	return async (c: any, next: any) => {
		const endpoint = c.req.path;

		if (excluded.has(endpoint)) {
			return next();
		}

		if (typeof endpoint !== "string" || !isEndpointLengthSafe(endpoint)) {
			return next();
		}

		const rawHeaders: Record<string, string> = {};
		c.req.raw.headers.forEach((v: string, k: string) => {
			rawHeaders[k.toLowerCase()] = v;
		});
		const detected = config?.domain
			? undefined
			: detectDomain({ headers: rawHeaders }, { trustProxy });
		const cfg = resolveConfig(config, detected);

		const original = getHoneypotResponse(cfg, endpoint);
		const response = original && applyConditionalRequest(original, rawHeaders, c.req.method);
		if (!response) {
			return next();
		}

		if (options?.emitter) {
			emitHit(options.emitter, {
				endpoint,
				ip: clientIp(rawHeaders),
				userAgent: rawHeaders["user-agent"],
				referer: rawHeaders.referer,
				url: c.req.url,
				timestamp: new Date().toISOString(),
				method: c.req.method,
			});
		}

		const headers = response.headers;
		for (const [key, value] of Object.entries(headers)) {
			c.header(key, value);
		}

		return c.body(response.status === 304 ? null : response.body, response.status as any);
	};
}
