import { EventEmitter } from "node:events";

/**
 * Details of a honeypot endpoint hit.
 *
 * String fields are untrusted attacker-controlled input. Use {@link emitHit}
 * to sanitize values before emitting, and redact them again before any
 * persistent logging. The `ip` field is derived from forwarded headers and
 * must not be used for security decisions unless a trusted reverse proxy
 * strips incoming values and sets its own.
 */
export interface HoneypotHit {
	/** The endpoint that was requested (e.g. `"/.env.production"`). */
	endpoint: string;
	/** Reported client IP from forwarded headers; untrusted unless verified by a trusted proxy. */
	ip: string | undefined;
	/** Request User-Agent header. */
	userAgent: string | undefined;
	/** Request Referer header. */
	referer: string | undefined;
	/** Full request URL. */
	url: string;
	/** Timestamp of the hit. */
	timestamp: string;
	/** Request method (GET, POST, etc.). */
	method: string;
}

/**
 * Events emitted by the honeypot middleware.
 */
export interface HoneypotEvents {
	/** Emitted when any honeypot endpoint is hit. */
	hit: [HoneypotHit];
}

/**
 * Emitter for honeypot hit events.
 *
 * Listen for `"hit"` events to log or monitor scanner activity.
 *
 * @example
 * ```ts
 * import { HoneypotEmitter } from "wordpress-honeypot";
 *
 * const emitter = new HoneypotEmitter();
 * emitter.on("hit", (hit) => {
 *   console.log(`Scanner hit ${hit.endpoint} from ${hit.ip}`);
 * });
 *
 * app.use(expressMiddleware({ domain: "example.com" }, { emitter }));
 * ```
 */
export class HoneypotEmitter extends EventEmitter<HoneypotEvents> {
	/** Map of endpoint → hit count. */
	readonly hits = new Map<string, number>();

	constructor() {
		super();
		this.on("hit", (hit) => {
			if (!this.hits.has(hit.endpoint) && this.hits.size >= 10_000) this.hits.clear();
			this.hits.set(hit.endpoint, (this.hits.get(hit.endpoint) ?? 0) + 1);
		});
	}

	/**
	 * Get hit count for a specific endpoint.
	 */
	getCount(endpoint: string): number {
		return this.hits.get(endpoint) ?? 0;
	}

	/**
	 * Get total hits across all endpoints.
	 */
	getTotal(): number {
		let total = 0;
		for (const count of this.hits.values()) {
			total += count;
		}
		return total;
	}
}

// ─── Hit sanitization ─────────────────────────────────────────────────────────
// Hit events carry attacker-controlled strings (URL, User-Agent, Referer).
// Sanitize them before emission so downstream log sinks cannot be injected
// with carriage returns, control characters, or unbounded payloads, and so
// query strings (which may contain sensitive values) are never retained.
// Stripped characters: C0 controls (U+0000–U+001F, incl. CR/LF), DEL
// (U+007F), C1 controls (U+0080–U+009F), and the Unicode line/paragraph
// separators U+2028/U+2029 (which break line-oriented log parsers).

/** Maximum length for endpoint and URL fields. */
export const MAX_HIT_ENDPOINT_LENGTH = 2048;
/** Maximum length for User-Agent and Referer fields. */
export const MAX_HIT_HEADER_LENGTH = 512;
/** Maximum length for the reported client IP field. */
export const MAX_HIT_IP_LENGTH = 64;
/** Maximum length for the request method field. */
export const MAX_HIT_METHOD_LENGTH = 16;

function cleanField(value: string, max: number): string {
	// Strip C0 controls (U+0000-U+001F, incl. CR/LF log injection), DEL
	// (U+007F), C1 controls (U+0080-U+009F), and U+2028/U+2029 line and
	// paragraph separators.
	// biome-ignore lint/suspicious/noControlCharactersInRegex: stripping attacker-controlled C0/C1 control characters is the entire purpose of this sanitizer.
	const stripped = value.replace(/[\x00-\x1F\x7F\x80-\x9F\u2028\u2029]+/g, "");
	return stripped.length > max ? stripped.slice(0, max) : stripped;
}

function cleanUrl(value: string): string {
	// Drop query strings and fragments: they may carry sensitive values and
	// are not needed to identify which honeypot endpoint was hit.
	const withoutQuery = value.split(/[?#]/, 1)[0] ?? "";
	return cleanField(withoutQuery, MAX_HIT_ENDPOINT_LENGTH);
}

/**
 * Sanitize a raw honeypot hit before emission or logging.
 *
 * Removes C0/DEL/C1 control characters, U+2028/U+2029 separators
 * (CR/LF log injection), truncates every field to
 * a conservative bound, and strips query strings/fragments from `url` and
 * `endpoint` and `referer`. Server-generated fields (`timestamp`) pass through unchanged.
 */
export function sanitizeHit(hit: HoneypotHit): HoneypotHit {
	return {
		endpoint: cleanUrl(hit.endpoint),
		ip: hit.ip === undefined ? undefined : cleanField(hit.ip, MAX_HIT_IP_LENGTH),
		userAgent:
			hit.userAgent === undefined
				? undefined
				: cleanField(hit.userAgent, MAX_HIT_HEADER_LENGTH),
		referer:
			hit.referer === undefined
				? undefined
				: cleanField(hit.referer.split(/[?#]/, 1)[0] ?? "", MAX_HIT_HEADER_LENGTH),
		url: cleanUrl(hit.url),
		timestamp: hit.timestamp,
		method: cleanField(hit.method, MAX_HIT_METHOD_LENGTH),
	};
}

/**
 * Emit a `"hit"` event with sanitized values (see {@link sanitizeHit}).
 */
export function emitHit(emitter: HoneypotEmitter, hit: HoneypotHit): void {
	emitter.emit("hit", sanitizeHit(hit));
}
