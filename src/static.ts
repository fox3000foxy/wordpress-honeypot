import { FILES } from "./files.generated.js";
import type { SiteConfig } from "./types.js";

const rawCache = new Map<string, string>();
const filledCache = new Map<string, string>();

/**
 * Maximum embedded-file path length accepted by {@link loadWww}.
 * Longer paths are rejected before any cache lookup or key generation.
 */
export const MAX_WWW_PATH_LENGTH = 2048;

function loadRaw(rel: string): string | null {
	if (rawCache.has(rel)) return rawCache.get(rel)!;
	const content = Object.hasOwn(FILES, rel) ? FILES[rel] : undefined;
	if (content === undefined) return null;
	if (rawCache.size >= 2_000) rawCache.clear();
	rawCache.set(rel, content);
	return content;
}

function cacheKey(rel: string, c: SiteConfig): string {
	return JSON.stringify([rel, c.domain, c.siteName, c.dbName, c.dbUser, c.dbPassword, c.adminEmail, c.vpsIp, c.sshPort, c.webroot, c.themeName]);
}

function fill(tpl: string, c: SiteConfig): string {
	const domain = c.domain ?? "localhost";
	const siteName = c.siteName ?? domain;
	const dbName = c.dbName ?? "wordpress";
	const dbUser = c.dbUser ?? "wp_user";
	const dbPassword = c.dbPassword ?? "change_me";
	const adminEmail = c.adminEmail ?? `admin@${domain}`;
	const vpsIp = c.vpsIp ?? "0.0.0.0";
	const sshPort = c.sshPort ?? 22;
	const webroot = c.webroot ?? `/var/www/${domain}`;
	const themeName = c.themeName ?? "theme";

	const replacements: [string, string][] = [
		// Longest / most specific first to prevent partial matches
		["127.0.0.1:8899/wordpress", domain],
		["127.0.0.1:8899", domain],
		["/var/www/fox3000foxy.com", webroot],
		["fox@fox3000foxy.com", adminEmail],
		["fox3000foxy.conf", `${domain}.conf`],
		["fox3000foxy.com", domain],
		["Fox3000foxy", siteName],
		["FOX3K_DOMAIN", domain],
		["SSH port: 2222", `SSH port: ${sshPort}`],
		["example.conf", `${domain}.conf`],
		["example.com", domain],
		// DB credentials
		["mK7xP9vQ2rT4nW8cF3bZ0sL5", dbPassword],
		["wp_s3cur3_2026", dbPassword],
		["fox3k_dbadmin", dbUser],
		["fox3k_prod", dbName],
		["fox3k_wp", dbName],
		// Paths
		["51.91.123.45", vpsIp],
		// Theme last — short pattern, highest collision risk
		["fox3k", themeName],
	];

	const values = new Map(replacements);
	const pattern = new RegExp(replacements.map(([search]) => search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g");
	return tpl.replace(pattern, (match) => values.get(match)!);
}

function normalize(rel: string): string {
	return rel.startsWith("/") ? rel : `/${rel}`;
}

/**
 * Load a file from www/ and apply SiteConfig replacements.
 * Results are cached by path + config key.
 *
 * @param rel - Relative path within www/ (e.g. `MockupPaths._wp_login_php` or `"/wp-login.php"`)
 * @param config - Site configuration used for value substitution
 * @returns Rendered content string, or `null` if the file doesn't exist
 */
export function loadWww(rel: string, config: SiteConfig): string | null {
	const normalized = normalize(rel);
	if (normalized.length > MAX_WWW_PATH_LENGTH) return null;
	const key = cacheKey(normalized, config);

	const cached = filledCache.get(key);
	if (cached !== undefined) return cached;

	const raw = loadRaw(normalized);
	if (raw === null) return null;

	const filled = fill(raw, config);
	if (filledCache.size >= 500) filledCache.clear();
	filledCache.set(key, filled);
	return filled;
}

/**
 * Check if a file exists in the embedded www/ bundle.
 *
 * @param rel - Relative path within www/ (e.g. `MockupPaths._wp_login_php` or `"/wp-login.php"`)
 * @returns `true` if the file exists, `false` otherwise
 */
export function wwwExists(rel: string): boolean {
	return loadRaw(normalize(rel)) !== null;
}
