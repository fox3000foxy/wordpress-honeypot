import { applyConditionalRequest } from "../http.js";
import { clientIp } from "./headers.js";
import { detectDomain, getHoneypotResponse } from "../core.js";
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
 * Express middleware that serves realistic WordPress honeypot responses.
 *
 * Only intercepts known honeypot endpoints (see `ALL_ENDPOINTS`).
 * All other requests are passed to the next middleware/handler via `next()`,
 * so routes defined after `app.use(honeypot)` are never shadowed.
 *
 * Use `exclude` to prevent specific paths from being intercepted by the honeypot.
 *
 * Auto-detects domain from `Host` / `X-Forwarded-Host` headers if `config.domain` is omitted.
 *
 * @param config - Partial site configuration (domain auto-detected if missing)
 * @param options - Optional emitter for logging honeypot hits, and paths to exclude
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
	options?: { emitter?: HoneypotEmitter; exclude?: string[] },
) {
	const excluded = new Set(options?.exclude ?? []);
	return (req: any, res: any, next: any) => {
		const endpoint = req.path || req.url;

		if (excluded.has(endpoint)) {
			return next();
		}

		const detected = detectDomain(req);
		const cfg = resolveConfig(config, detected);

		const original = getHoneypotResponse(cfg, endpoint);
		const response = original && applyConditionalRequest(original, req.headers ?? {});
		if (!response) {
			return next();
		}

		options?.emitter?.emit("hit", {
			endpoint,
			ip: clientIp(req.headers ?? {}),
			userAgent: req.headers?.["user-agent"],
			referer: req.headers?.referer,
			url: req.originalUrl || req.url,
			timestamp: new Date().toISOString(),
			method: req.method || "GET",
		});

		const headers = response.headers;
		for (const [key, value] of Object.entries(headers)) {
			res.setHeader(key, value);
		}

		if (response.status === 304) return res.status(304).end();
		res.status(response.status).send(response.body);
	};
}
