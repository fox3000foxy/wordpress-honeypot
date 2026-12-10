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
 * Options accepted alongside the site configuration by the Express adapter.
 */
export interface ExpressHoneypotOptions {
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
 * Express middleware that serves realistic WordPress honeypot responses.
 *
 * Only intercepts known honeypot endpoints (see `ALL_ENDPOINTS`).
 * All other requests are passed to the next middleware/handler via `next()`,
 * so routes defined after `app.use(honeypot)` are never shadowed.
 *
 * Use `exclude` to prevent specific paths from being intercepted by the honeypot.
 *
 * Auto-detects domain from the `Host` header if `config.domain` is omitted.
 * Set `trustProxy: true` (config or options) to also honor `X-Forwarded-Host`,
 * only behind a trusted reverse proxy. Client IP headers are untrusted
 * metadata and must not drive security decisions.
 *
 * @param config - Partial site configuration (domain auto-detected if missing)
 * @param options - Optional emitter for logging honeypot hits, paths to exclude, and proxy trust
 * @returns Express middleware function
 *
 * @example
 * ```ts
 * import express from "express";
 * import { expressMiddleware } from "wordpress-honeypot/express";
 * import { HoneypotEmitter } from "wordpress-honeypot";
 *
 * const emitter = new HoneypotEmitter();
 * emitter.on("hit", (hit) => {
 *   console.log(`[HONEYPOT] ${hit.ip} hit ${hit.endpoint}`);
 * });
 *
 * const app = express();
 * app.use(expressMiddleware({ domain: "example.com" }, { emitter, exclude: ["/"] }));
 * app.listen(8080);
 * ```
 */
export function expressMiddleware(
	config?: Partial<SiteConfig>,
	options?: ExpressHoneypotOptions,
) {
	const excluded = new Set(options?.exclude ?? []);
	const trustProxy = options?.trustProxy ?? config?.trustProxy ?? false;
	return (req: any, res: any, next: any) => {
		const endpoint = req.path || req.url;

		if (excluded.has(endpoint)) {
			return next();
		}

		if (typeof endpoint !== "string" || !isEndpointLengthSafe(endpoint)) {
			return next();
		}

		const detected = config?.domain
			? undefined
			: detectDomain(req, { trustProxy });
		const cfg = resolveConfig(config, detected);

		const original = getHoneypotResponse(cfg, endpoint);
		const response = original && applyConditionalRequest(original, req.headers ?? {}, req.method);
		if (!response) {
			return next();
		}

		if (options?.emitter) {
			emitHit(options.emitter, {
				endpoint,
				ip: clientIp(req.headers ?? {}),
				userAgent: req.headers?.["user-agent"],
				referer: req.headers?.referer,
				url: req.originalUrl || req.url,
				timestamp: new Date().toISOString(),
				method: req.method || "GET",
			});
		}

		const headers = response.headers;
		for (const [key, value] of Object.entries(headers)) {
			res.setHeader(key, value);
		}

		if (response.status === 304) return res.status(304).end();
		res.status(response.status).send(response.body);
	};
}
