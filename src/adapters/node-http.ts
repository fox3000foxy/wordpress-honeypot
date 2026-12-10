import { applyConditionalRequest } from "../http.js";
import { clientIp } from "./headers.js";
import type { IncomingMessage, ServerResponse } from "node:http";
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
 * Options accepted alongside the site configuration by the Node http adapter.
 */
export interface NodeHttpHoneypotOptions {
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
 * Node.js `http.createServer` handler for the honeypot.
 *
 * Only intercepts known honeypot endpoints (see `ALL_ENDPOINTS`).
 * Returns `true` if the request was handled (response sent), `false` if no honeypot route matched.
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
 * @returns Handler function that returns whether the request was handled
 *
 * @example
 * ```ts
 * import { createServer } from "http";
 * import { nodeHttpHandler } from "wordpress-honeypot/node";
 * import { HoneypotEmitter } from "wordpress-honeypot";
 *
 * const emitter = new HoneypotEmitter();
 * emitter.on("hit", (hit) => {
 *   console.log(`[HONEYPOT] ${hit.ip} hit ${hit.endpoint}`);
 * });
 *
 * const handler = nodeHttpHandler({ domain: "example.com" }, { emitter, exclude: ["/"] });
 *
 * createServer((req, res) => {
 *   if (!handler(req, res)) {
 *     res.writeHead(404);
 *     res.end("Not Found");
 *   }
 * }).listen(8080);
 * ```
 */
export function nodeHttpHandler(
	config?: Partial<SiteConfig>,
	options?: NodeHttpHoneypotOptions,
) {
	const excluded = new Set(options?.exclude ?? []);
	const trustProxy = options?.trustProxy ?? config?.trustProxy ?? false;
	return (req: IncomingMessage, res: ServerResponse): boolean => {
		const endpoint = req.url?.split("?")[0] || "/";

		if (excluded.has(endpoint)) return false;

		if (!isEndpointLengthSafe(endpoint)) return false;

		const detected = config?.domain
			? undefined
			: detectDomain(
					{
						headers: req.headers as Record<string, string>,
					},
					{ trustProxy },
				);
		const cfg = resolveConfig(config, detected);

		const original = getHoneypotResponse(cfg, endpoint);
		const response = original && applyConditionalRequest(original, req.headers as Record<string, string | string[] | undefined>, req.method);
		if (!response) return false;

		if (options?.emitter) {
			emitHit(options.emitter, {
				endpoint,
				ip: clientIp(req.headers as Record<string, any>),
				userAgent: req.headers["user-agent"],
				referer: req.headers.referer,
				url: req.url || endpoint,
				timestamp: new Date().toISOString(),
				method: req.method || "GET",
			});
		}

		const headers = response.headers;
		for (const [key, value] of Object.entries(headers)) {
			res.setHeader(key, value);
		}

		if (response.status !== 304) res.setHeader("Content-Length", Buffer.byteLength(response.body));
		res.writeHead(response.status);
		res.end(response.status === 304 ? undefined : response.body);
		return true;
	};
}
