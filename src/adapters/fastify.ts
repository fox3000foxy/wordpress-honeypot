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
 * Fastify plugin that serves realistic WordPress honeypot responses.
 *
 * Only intercepts known honeypot endpoints (see `ALL_ENDPOINTS`).
 * All other requests are passed through to later routes/hooks.
 *
 * Use `exclude` to prevent specific paths from being intercepted by the honeypot.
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
	options: Partial<SiteConfig> & { emitter?: HoneypotEmitter; exclude?: string[] } = {},
) {
	const { emitter, exclude, ...config } = options;
	const excluded = new Set(exclude ?? []);

	fastify.addHook("onRequest", async (req: any, reply: any) => {
		const endpoint = req.url.split("?")[0];

		if (excluded.has(endpoint)) return;

		const detected = detectDomain(req);
		const cfg = resolveConfig(config, detected);

		const original = getHoneypotResponse(cfg, endpoint);
		const response = original && applyConditionalRequest(original, req.headers ?? {});
		if (!response) return;

		emitter?.emit("hit", {
			endpoint,
			ip: clientIp(req.headers ?? {}),
			userAgent: req.headers?.["user-agent"],
			referer: req.headers?.referer,
			url: req.url,
			timestamp: new Date().toISOString(),
			method: req.method || "GET",
		});

		const headers = response.headers;
		for (const [key, value] of Object.entries(headers)) {
			reply.header(key, value);
		}

		if (response.status === 304) return reply.code(304).send();
		reply.code(response.status).send(response.body);
	});
}

export default fastifyPlugin;
