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
 * Options accepted alongside the site configuration by the Koa adapter.
 */
export interface KoaHoneypotOptions {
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
 * Koa middleware that serves realistic WordPress honeypot responses.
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
 * @returns Koa middleware function
 *
 * @example
 * ```ts
 * import Koa from "koa";
 * import { koaMiddleware } from "wordpress-honeypot/koa";
 * import { HoneypotEmitter } from "wordpress-honeypot";
 *
 * const emitter = new HoneypotEmitter();
 * emitter.on("hit", (hit) => {
 *   console.log(`[HONEYPOT] ${hit.ip} hit ${hit.endpoint}`);
 * });
 *
 * const app = new Koa();
 * app.use(koaMiddleware({ domain: "example.com" }, { emitter, exclude: ["/"] }));
 * app.listen(8080);
 * ```
 */
export function koaMiddleware(
	config?: Partial<SiteConfig>,
	options?: KoaHoneypotOptions,
) {
	const excluded = new Set(options?.exclude ?? []);
	const trustProxy = options?.trustProxy ?? config?.trustProxy ?? false;
	return async (ctx: any, next: any) => {
		const endpoint = ctx.path;

		if (excluded.has(endpoint)) {
			return next();
		}

		if (typeof endpoint !== "string" || !isEndpointLengthSafe(endpoint)) {
			return next();
		}

		const detected = config?.domain
			? undefined
			: detectDomain({ headers: ctx.request.headers }, { trustProxy });
		const cfg = resolveConfig(config, detected);

		const original = getHoneypotResponse(cfg, endpoint);
		const response = original && applyConditionalRequest(original, ctx.request.headers ?? {}, ctx.method);
		if (!response) {
			return next();
		}

		if (options?.emitter) {
			emitHit(options.emitter, {
				endpoint,
				ip: clientIp(ctx.request.headers),
				userAgent: ctx.request.headers["user-agent"],
				referer: ctx.request.headers.referer,
				url: ctx.request.url,
				timestamp: new Date().toISOString(),
				method: ctx.method || "GET",
			});
		}

		const headers = response.headers;
		for (const [key, value] of Object.entries(headers)) {
			ctx.set(key, value);
		}

		ctx.status = response.status;
		ctx.body = response.status === 304 ? null : response.body;
	};
}
