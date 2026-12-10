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
 * Options accepted alongside the site configuration by the Fastify plugin.
 */
export interface FastifyHoneypotOptions extends Partial<SiteConfig> {
	/** Optional emitter for logging honeypot hits (values are sanitized before emission). */
	emitter?: HoneypotEmitter;
	/** Paths that the honeypot must never intercept. */
	exclude?: string[];
}

/**
 * Fastify plugin that serves realistic WordPress honeypot responses.
 *
 * Only intercepts known honeypot endpoints (see `ALL_ENDPOINTS`).
 * All other requests are passed through to later routes/hooks.
 *
 * Use `exclude` to prevent specific paths from being intercepted by the honeypot.
 *
 * Auto-detects domain from the `Host` header if `domain` is omitted.
 * Set `trustProxy: true` to also honor `X-Forwarded-Host`, only behind a
 * trusted reverse proxy. Client IP headers are untrusted metadata and must
 * not drive security decisions.
 *
 * Note: the plugin registers an `onRequest` hook inside its own encapsulation
 * scope, so it only sees requests routed into that scope. Register it at the
 * root (without `app.register(prefix)`) to cover all routes.
 *
 * @param fastify - Fastify instance
 * @param options - Partial site configuration (domain auto-detected if missing)
 *
 * @example
 * ```ts
 * import Fastify from "fastify";
 * import { fastifyPlugin } from "wordpress-honeypot/fastify";
 * import { HoneypotEmitter } from "wordpress-honeypot";
 *
 * const emitter = new HoneypotEmitter();
 * emitter.on("hit", (hit) => {
 *   console.log(`[HONEYPOT] ${hit.ip} hit ${hit.endpoint}`);
 * });
 *
 * const app = Fastify();
 * app.register(fastifyPlugin, {
 *   domain: "example.com",
 *   emitter,
 *   exclude: ["/"],
 * });
 * app.listen({ port: 8080 });
 * ```
 */
export function fastifyPlugin(
	fastify: any,
	options: FastifyHoneypotOptions = {},
) {
	const { emitter, exclude, ...config } = options;
	const excluded = new Set(exclude ?? []);
	const trustProxy = config.trustProxy ?? false;

	fastify.addHook("onRequest", async (req: any, reply: any) => {
		// Never coerce a non-string URL to "/": a forged req.url must not
		// be routed, emitted, or answered as the site root.
		if (typeof req.url !== "string") return;
		const endpoint = req.url.split("?")[0];

		if (excluded.has(endpoint)) return;

		if (!isEndpointLengthSafe(endpoint)) return;

		const detected = config.domain
			? undefined
			: detectDomain(req, { trustProxy });
		const cfg = resolveConfig(config, detected);

		const original = getHoneypotResponse(cfg, endpoint);
		const response = original && applyConditionalRequest(original, req.headers ?? {}, req.method);
		if (!response) return;

		if (emitter) {
			emitHit(emitter, {
				endpoint,
				ip: clientIp(req.headers ?? {}),
				userAgent: req.headers?.["user-agent"],
				referer: req.headers?.referer,
				url: req.url,
				timestamp: new Date().toISOString(),
				method: req.method || "GET",
			});
		}

		const headers = response.headers;
		for (const [key, value] of Object.entries(headers)) {
			reply.header(key, value);
		}

		if (response.status === 304) return reply.code(304).send();
		reply.code(response.status).send(response.body);
	});
}

export default fastifyPlugin;
