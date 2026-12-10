function firstHeader(value: unknown): string | undefined {
	const first = Array.isArray(value) ? value[0] : value;
	return typeof first === "string" ? first.trim() || undefined : undefined;
}

export function clientIp(headers: Record<string, unknown>): string | undefined {
	return firstHeader(headers["cf-connecting-ip"]) ||
		firstHeader(headers["x-forwarded-for"])?.split(",")[0]?.trim() ||
		firstHeader(headers["x-real-ip"]);
}
