import { applyConditionalRequest } from "../http.js";
import { clientIp } from "./headers.js";
import type { IncomingMessage, ServerResponse } from "node:http";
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
 * Node.js `http.createServer` handler for the honeypot.
 *
 * Only intercepts known honeypot endpoints (see `ALL_ENDPOINTS`).
 * Returns `true` if the request was handled (response sent), `false` if no honeypot route matched.
 *
 * Use `exclude` to prevent specific paths from being intercepted by the honeypot.
 *
 * @param config - Partial site configuration (domain auto-detected if missing)
 * @param options - Optional emitter for logging honeypot hits, and paths to exclude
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
	options?: { emitter?: HoneypotEmitter; exclude?: string[] },
) {
	const excluded = new Set(options?.exclude ?? []);
	return (req: IncomingMessage, res: ServerResponse): boolean => {
		const endpoint = req.url?.split("?")[0] || "/";

		if (excluded.has(endpoint)) return false;

		const detected = detectDomain({
			headers: req.headers as Record<string, string>,
		});
		const cfg = resolveConfig(config, detected);

		const original = getHoneypotResponse(cfg, endpoint);
		const response = original && applyConditionalRequest(original, req.headers as Record<string, string | string[] | undefined>);
		if (!response) return false;

		options?.emitter?.emit("hit", {
			endpoint,
			ip: clientIp(req.headers as Record<string, any>),
			userAgent: req.headers["user-agent"],
			referer: req.headers.referer,
			url: req.url || endpoint,
			timestamp: new Date().toISOString(),
			method: req.method || "GET",
		});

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
