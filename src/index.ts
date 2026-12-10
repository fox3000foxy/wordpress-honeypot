/**
 * wordpress-honeypot — Realistic WordPress honeypot for trapping scanners, bots, and AI agents.
 *
 * @example
 * \`\`\`ts
 * import { getResponse, detectDomain } from "wordpress-honeypot";
 *
 * // Generate a response for a specific endpoint
 * const res = getResponse({ domain: "example.com" }, "/.env.production");
 *
 * // Auto-detect domain from request
 * const domain = detectDomain({ headers: { host: "example.com" } });
 * \`\`\`
 *
 * @packageDocumentation
 */

// Types
export type {
	/** Site configuration for the honeypot. */
	SiteConfig,
	/** HTTP response from the honeypot. */
	HoneypotResponse,
} from "./types.js";

// Core API
export {
	/**
	 * Generate raw honeypot content for an endpoint.
	 *
	 * @param config - Site configuration
	 * @param endpoint - Request path (e.g. `"/.env.production"`)
	 * @returns Content string, or `null` if no route matches
	 */
	generateMockup,
	/**
	 * Generate a full HTTP response (status, headers, body) for an endpoint.
	 *
	 * Always returns a response — falls back to a 404 catchall for unmatched paths.
	 * Use `getHoneypotResponse` if you need `null` for non-honeypot endpoints.
	 *
	 * @param config - Site configuration
	 * @param endpoint - Request path
	 * @returns Complete response with realistic PHP headers
	 */
	getResponse,
	/**
	 * Generate a honeypot response only for known honeypot endpoints.
	 *
	 * Returns `null` for non-honeypot paths, allowing middleware to fall through.
	 * Use this in middleware to avoid shadowing other routes.
	 *
	 * @param config - Site configuration
	 * @param endpoint - Request path
	 * @returns Complete response for honeypot paths, `null` otherwise
	 */
	getHoneypotResponse,
	/**
	 * Get realistic PHP/Apache headers for manual response construction.
	 *
	 * @param config - Site configuration
	 * @returns Headers object with `X-Powered-By`, `Server`, `X-Backend-Server`
	 */
	getPhpHeaders,
	/**
	 * Auto-detect domain from HTTP request headers.
	 *
	 * @param req - Request object with `headers` property
	 * @param options - Set `trustProxy: true` to honor `X-Forwarded-Host`
	 * @returns Detected domain, or `undefined` if not found
	 */
	detectDomain,
	/**
	 * Check whether a request path is short enough to process safely.
	 */
	isEndpointLengthSafe,
	/**
	 * Maximum request-path length (in characters) processed by the honeypot.
	 */
	MAX_ENDPOINT_LENGTH,
	/**
	 * List of all supported honeypot endpoints.
	 * Use for coverage verification or monitoring.
	 */
	ALL_ENDPOINTS,
} from "./core.js";

// Injection
export {
	/**
	 * Inject honeypot Disallow rules into robots.txt content.
	 */
	injectRobotsTxt,
	/**
	 * Inject decoy URLs into sitemap-0.xml content.
	 */
	injectSitemap,
} from "./inject.js";

// File paths
export { MockupPaths } from "./files.generated.js";
export type { MockupPath } from "./files.generated.js";

// Emitter
export { HoneypotEmitter, sanitizeHit, emitHit } from "./emitter.js";
export type { HoneypotEvents, HoneypotHit } from "./emitter.js";
export {
	MAX_HIT_ENDPOINT_LENGTH,
	MAX_HIT_HEADER_LENGTH,
	MAX_HIT_IP_LENGTH,
	MAX_HIT_METHOD_LENGTH,
} from "./emitter.js";

// Explicitly non-operational fixtures for integration tests.
export { createTestFixture } from "./fixtures.js";
