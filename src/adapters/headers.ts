function firstHeader(value: unknown): string | undefined {
	const first = Array.isArray(value) ? value[0] : value;
	return typeof first === "string" ? first.trim() || undefined : undefined;
}

/**
 * Best-effort client IP from forwarded headers (`cf-connecting-ip`,
 * `x-forwarded-for`, `x-real-ip`).
 *
 * These headers are untrusted metadata: any client can forge them. Treat the
 * result as an informational hint only. Do not use it for authentication,
 * authorization, or automatic blocking unless a trusted reverse proxy strips
 * incoming values and sets its own.
 */
export function clientIp(headers: Record<string, unknown>): string | undefined {
	return firstHeader(headers["cf-connecting-ip"]) ||
		firstHeader(headers["x-forwarded-for"])?.split(",")[0]?.trim() ||
		firstHeader(headers["x-real-ip"]);
}
