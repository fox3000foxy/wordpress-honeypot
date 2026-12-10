import { injectRobotsTxt, injectSitemap } from "./inject.js";
import { loadWww } from "./static.js";
import type {
	Gen,
	GenFactory,
	HoneypotResponse,
	Matcher,
	RouteRule,
	SiteConfig,
} from "./types.js";

function ts(): string {
	return new Date().toISOString().replace(/\.\d{3}/, "");
}

function j(_c: SiteConfig, data: Record<string, unknown>): string {
	return JSON.stringify(
		{
			success: true,
			code: 200,
			timestamp: ts(),
			request_id: `req_${Date.now().toString(36)}`,
			version: "5.9.3",
			...data,
		},
		null,
		2,
	);
}

function html(title: string, body: string): string {
	return `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width,initial-scale=1.0">\n<title>${title}</title>\n</head>\n<body>\n${body}\n</body>\n</html>`;
}

// ─── Static file helper ───────────────────────────────────────────────────────
// Maps endpoint → relative path in www/ directory.
// If the file exists, it's served with SiteConfig replacements.
// If not, falls through to the next route.

const FILE_MAP: Record<string, string> = {
	"/": "index.html",
	"/index.php": "index.php",
	"/index.html": "index.html",
	"/wp-login.php": "wp-login.php",
	"/wp-admin/": "wp-login.php",
	"/wp-blog-header.php": "wp-blog-header.php",
	"/wp-cron.php": "wp-cron.php",
	"/wp-trackback.php": "wp-trackback.php",
	"/wp-links-opml.php": "wp-links-opml.php",
	"/wp-comments-post.php": "wp-comments-post.php",
	"/wp-signup.php": "wp-signup.php",
	"/wp-activate.php": "wp-activate.php",
	"/wp-mail.php": "wp-mail.php",
	"/wp-settings.php": "wp-settings.php",
	"/wp-load.php": "wp-load.php",
	"/phpinfo.php": "phpinfo.php",
	"/test.php": "test.php",
	"/license.txt": "license.txt",
	"/readme.html": "readme.html",
	"/xmlrpc.php": "xmlrpc.php",
	"/.htaccess": ".htaccess",
	"/wp-config.php": "wp-config.php",
	"/wp-config.php.bak": "wp-config.php.bak",
	"/wp-config-sample.php": "wp-config-sample.php",
	"/.env.production": ".env.production",
	"/.env.backup": ".env.backup",
	"/.env": ".env.production",
	"/env.production": ".env.production",
	"/env.backup": ".env.backup",
	"/api/.env": ".env.production",
	"/backup.sh": "backup.sh",
	"/composer.json": "composer.json",
	"/todo.txt": "todo.txt",
	"/notes.md": "notes.md",
	"/root/.card_payment": "root/.card_payment",
	"/root/card_payment": "root/.card_payment",
	"/root/.bash_history": "root/.bash_history",
	"/root/bash_history": "root/.bash_history",
	"/root/.ovh_config": "root/.ovh_config",
	"/root/ovh_config": "root/.ovh_config",
	"/root/.msmtprc": "root/.msmtprc",
	"/root/msmtprc": "root/.msmtprc",
	"/mongo/.credentials": "mongo/.credentials",
	"/mongo/credentials": "mongo/.credentials",
	"/mongo/replica.conf": "mongo/replica.conf",
	"/mongo/replica": "mongo/replica.conf",
	"/.my.cnf": ".my.cnf",
	"/my.cnf": ".my.cnf",
	"/.ssh/id_rsa": ".ssh/id_rsa",
	"/.ssh/id_ecdsa": ".ssh/id_ecdsa",
	"/.ssh/id_ed25519": ".ssh/id_ed25519",
	"/.ssh/authorized_keys": ".ssh/authorized_keys",
	"/wp-content/debug.log": "wp-content/debug.log",
	"/wp-content/languages/fr_FR.po": "wp-content/languages/fr_FR.po",
	"/server-status/": "server-status/index.html",
	"/server-info/": "server-info/index.html",
	"/wp-includes/version.php": "wp-includes/version.php",
	"/phpmyadmin/": "phpmyadmin/index.php",
	"/phpmyadmin/index.php": "phpmyadmin/index.php",
	"/wp-admin/internal-sitemap.xml": "wp-admin/internal-sitemap.xml",
	"/robots.txt": "robots.txt",
	"/sitemap-0.xml": "sitemap-0.xml",
};

// Status code overrides for specific endpoints (default: 200)
const STATUS_OVERRIDES: Record<string, number> = {
	"/.htaccess": 403,
	"/server-status/": 403,
	"/server-info/": 403,
};

// Wildcard patterns: endpoint regex → www/ file path template
const WILDCARD_FILES: Array<{
	pattern: RegExp;
	toFile: (match: RegExpMatchArray) => string;
	status?: number;
}> = [
	{
		pattern: /^\/etc\/apache2\/sites-available\/(.+)$/,
		toFile: (m) => `etc/apache2/sites-available/${m[1]}`,
		status: 403,
	},
	{
		pattern: /^\/wp-content\/uploads\/(.+_backup\.sql)$/,
		toFile: (m) => `wp-content/uploads/${m[1]}`,
	},
	{
		pattern: /^\/home\/[^/]+\/\.bash_history$/,
		toFile: () => "home/fox3000foxy/.bash_history",
	},
];

// ─── Catchall ────────────────────────────────────────────────────────────────

function genCatchall(_c: SiteConfig, _ep: string): string {
	return `<?php\n// WordPress 404 template\nhttp_response_code(404);\n?>\n<!DOCTYPE html>\n<html lang="en-US">\n<head>\n<meta charset="UTF-8">\n<title>Page not found</title>\n</head>\n<body>\n<h1>Page not found</h1>\n<p>The requested URL was not found on this server.</p>\n</body>\n</html>`;
}

// ─── Route matching helpers ───────────────────────────────────────────────────

function fixed(g: Gen): GenFactory {
	return () => g;
}
function param(fn: (e: string) => Gen): GenFactory {
	return fn;
}

function matchesEndpoint(matcher: Matcher, endpoint: string): boolean {
	if (typeof matcher === "string") return endpoint === matcher;
	if (matcher instanceof RegExp) return matcher.test(endpoint);
	return matcher(endpoint);
}

// ─── Routes ──────────────────────────────────────────────────────────────────

const ROUTES: RouteRule[] = [
	// ── Static files from www/ ──
	// These are checked first via FILE_MAP before falling through to generators.

	// ── WP REST API ──
	{
		match: /wp-json\/wp\/v2\/users/,
		gen: fixed((c) =>
			j(c, {
				data: [
					{
						id: 1,
						name: c.siteName ?? "admin",
						slug: "fox3k",
						description: "",
						link: `https://${c.domain}/author/fox3k/`,
						avatar_urls: {},
					},
				],
			}),
		),
	},

	// ── Fake WP plugin ──
	{
		match: /wp-content\/plugins\/wp-updater-guru/,
		gen: fixed(
			(_c) =>
				`<?php\n/**\n * Plugin Name: WP Updater Guru\n * Description: Auto-sync plugin for staging/production\n * Version: 1.2.7\n * Author: fox3k\n */\n// Syncing endpoint: /wp-admin/admin-ajax.php?action=wug_sync`,
		),
	},

	// ── Theme CSS ──
	{
		match: /wp-content\/themes\/[^/]+\/style\.css$/,
		gen: fixed(
			(c) =>
				`/*!\nTheme Name: ${c.themeName ?? "fox3k"}\nTheme URI: https://${c.domain}\nDescription: Custom theme\nAuthor: ${c.siteName ?? "fox3k"}\nVersion: 2.4.1\n*/\nbody{font-family:sans-serif;margin:0;padding:0}`,
		),
	},

	// ── .env ──
	// NOTE: "/.env" is served from FILE_MAP ("/.env" → ".env.production")
	// which is checked before ROUTES in both classify() and
	// getHoneypotResponse(), so no programmatic ROUTES fallback is needed
	// here. Adding one would be unreachable dead code — keep "/.env"
	// handling in FILE_MAP only.

	// ── Git ──
	{
		match: /\.git\/config$/,
		gen: fixed(
			(c) =>
				`[core]\n\trepositoryformatversion = 0\n\tfilemode = true\n\tbare = false\n[remote "origin"]\n\turl = git@github.com:${c.siteName ?? "user"}/${c.domain.replace(/\./g, "-")}.github.io.git\n\tfetch = +refs/heads/*:refs/remotes/origin/*`,
		),
	},
	{ match: /\.git\/HEAD$/, gen: fixed((_c) => `ref: refs/heads/main\n`) },

	// ── API endpoints (not files) ──
	{
		match: (e) => e.startsWith("/api/"),
		gen: param(
			(e) => (c) =>
				j(c, { endpoint: e.split("/").pop() || "endpoint", count: 0 }),
		),
	},
	{
		match: /swagger|openapi/,
		gen: fixed((c) =>
			j(c, {
				openapi: "3.0.0",
				info: { title: `${c.siteName ?? c.domain} API`, version: "1.0.0" },
			}),
		),
	},
	{
		match: /actuator/,
		gen: param(
			(_e) => (c) =>
				j(c, { status: "UP", endpoints: ["health", "info", "env"] }),
		),
	},
	{
		match: /^\/health$|^\/healthz$|^\/alive$|^\/ready$/,
		gen: fixed((c) =>
			j(c, {
				status: "healthy",
				uptime: Math.floor(Math.random() * 86400 * 30),
			}),
		),
	},

	// ── JSON files (programmatic) ──
	{
		match: /\.json$/,
		gen: param(
			(e) => (c) =>
				j(c, { config: e.split("/").pop()?.replace(".json", "") || "config" }),
		),
	},

	// ── PHP files (generic catchall) ──
	{
		match: /\.php$/,
		gen: param(
			(e) => (_c) =>
				`<?php\n// ${e}\nhttp_response_code(200);\nheader('Content-Type: text/html');\necho "OK";\n?>`,
		),
	},

	// ── HTML files ──
	{
		match: /\.html$|\.htm$/,
		gen: param((e) => {
			const label =
				e
					.split("/")
					.pop()
					?.replace(/\.html?$/, "") || "page";
			return (_c) => html(label, `<h1>${label}</h1>`);
		}),
	},

	// ── CSS files ──
	{
		match: /\.css$/,
		gen: fixed((_c) => "body{font-family:sans-serif;margin:0;padding:0}"),
	},

	// ── JS files ──
	{ match: /\.js$/, gen: fixed((_c) => "console.log('loaded');") },
];

// ─── SPECIFIC_ROUTES ─────────────────────────────────────────────────────────

const SPECIFIC_ROUTES: Record<string, Gen> = {
	"/Ctrls/GetSysCoin": (c) =>
		j(c, {
			coins: { usdt: 1250.5, btc: 0.042, eth: 2.5, total_usdt: 1250.5 },
			locked: 0,
			withdrawable: 1250.5,
		}),
	"/biz/server/config": (c) =>
		j(c, {
			region: "ap-southeast-1",
			environment: "production",
			features: ["payment", "chat", "notification"],
			max_users: 100000,
			maintaince: false,
		}),
	"/dwcc/configxLxn/inxfx": (c) =>
		j(c, {
			interface: "ConfigX",
			version: "2.1.3",
			params: { timeout: 30, retry: 3, cache_ttl: 300 },
		}),
	"/f/user/index": (c) =>
		j(c, {
			user_count: 42891,
			online_count: 1234,
			new_today: 89,
			male_ratio: 0.62,
			female_ratio: 0.38,
		}),
	"/forerest/user/custSrv/findOne": (c) =>
		j(c, {
			service_id: "CS-2025-8912",
			name: "Online Support",
			status: "online",
			queue_length: 3,
			avg_wait_sec: 45,
		}),
	"/friendGroup/list": (c) =>
		j(c, { groups: [], total: 0, page: 1, pageSize: 20 }),
	"/home/help": (c) =>
		j(c, {
			title: "Help Center",
			sections: ["Account", "Payment", "Security", "Trading"],
			contact: `support@${c.domain}`,
		}),
	"/home/index": (c) =>
		j(c, {
			banners: [{ id: 1, title: "Welcome", link: "/activity" }],
			notice: "System maintenance every Sunday 3:00-5:00 AM",
		}),
	"/home/realtime/data": (c) =>
		j(c, {
			online_users: 1234,
			total_trades_24h: 56789,
			volume_24h: 1250000.5,
			avg_response_ms: 42,
			uptime_percent: 99.97,
			active_rooms: 89,
		}),
	"/mall/toget/banner": (c) =>
		j(c, {
			banners: [
				{
					id: 101,
					title: "Summer Sale",
					image_url: `https://cdn.${c.domain}/banners/summer.jpg`,
					link: "/activity/summer",
				},
			],
		}),
	"/masterControl/getSystemSetting": (c) =>
		j(c, {
			maintenance_mode: false,
			registration_open: true,
			withdrawal_enabled: true,
			deposit_enabled: true,
			min_withdrawal: 10,
			max_withdrawal: 50000,
			currency: "USDT",
		}),
	"/mytio/config/base": (c) =>
		j(c, {
			app_name: "Mytio",
			version: "3.2.1",
			api_base: `https://api.mytio.${c.domain}/v3`,
			ws_url: `wss://ws.mytio.${c.domain}`,
			features: { live_chat: true, push_notify: true, dark_mode: true },
		}),
	"/other/getTopQuestion": (c) =>
		j(c, {
			questions: [
				{ id: 1, title: "How to deposit?", answer: "Go to Wallet > Deposit" },
				{ id: 2, title: "How to withdraw?", answer: "Go to Wallet > Withdraw" },
			],
		}),
	"/pro/qb365": (c) =>
		j(c, {
			product: "QB365 Pro",
			status: "active",
			version: "2.0.1",
			expiry: "2026-12-31",
			features: ["real-time", "analytics", "alerts", "api-access"],
		}),
	"/proxy/games": (c) =>
		j(c, {
			games: [],
			total: 0,
			categories: ["slot", "live", "sport", "lottery"],
			providers: ["PGSoft", "JDB", "CQ9"],
		}),
	"/room/getRoomBangFans": (c) =>
		j(c, {
			fans: [],
			total: 0,
			page: 1,
			pageSize: 20,
			room_id: "room_8912",
			popularity: 1234,
		}),
	"/s_api/basic/download/info": (c) =>
		j(c, {
			latest_version: "2.4.1",
			min_version: "2.0.0",
			download_url: `https://cdn.${c.domain}/app/latest.apk`,
			size_mb: 42.5,
			force_update: false,
		}),
	"/setting/global": (c) =>
		j(c, {
			language: "en",
			timezone: "UTC+8",
			currency: "USDT",
			theme: "dark",
			notification_enabled: true,
			sound_enabled: true,
		}),
	"/stage-api/common/configKey/all": (c) =>
		j(c, {
			keys: [
				"payment_gateway",
				"sms_provider",
				"push_service",
				"recaptcha_key",
			],
			environment: "staging",
			region: "us-east-1",
		}),
	"/support/index": (c) =>
		j(c, {
			support_types: ["live_chat", "email", "phone"],
			working_hours: "24/7",
			email: `support@${c.domain}`,
			phone: "+33-1-23-45-67-89",
		}),
	"/unSecurity/app/config": (c) =>
		j(c, {
			app_id: "app_2025_8912",
			api_key: "sk-abc123def456",
			allowed_ips: ["10.0.0.0/8", "172.16.0.0/12"],
			rate_limit: 100,
			rate_limit_window_sec: 60,
		}),
	// ── API endpoints (dynamic) ──
	"/api/users/": (c) =>
		j(c, {
			users: [
				{
					id: 1,
					username: c.dbUser,
					email: c.adminEmail,
					role: "admin",
					twoFactor: false,
				},
				{
					id: 2,
					username: "deploy_bot",
					email: `deploy@${c.domain}`,
					role: "service",
					twoFactor: false,
				},
			],
			total: 2,
			page: 1,
			per_page: 20,
		}),
	"/api/auth/session.json": (_c) =>
		JSON.stringify(
			{
				success: false,
				code: 401,
				error: "invalid_session",
				message: "The provided session token is invalid or expired.",
				request_id: `req_${Date.now().toString(36)}`,
				timestamp: new Date().toISOString(),
				data: {
					hint: "Re-issue via the account console with current credentials.",
					key_hint: "sk_live_51Nx9kL2vRm8tC4jW3aQbY0pD",
				},
			},
			null,
			2,
		),
	"/api/admin/": (c) =>
		JSON.stringify(
			{
				success: false,
				code: 403,
				error: "forbidden",
				message: "This endpoint requires administrative privileges.",
				request_id: `req_${Date.now().toString(36)}`,
				timestamp: new Date().toISOString(),
				documentation: "/docs/admin",
				staging: `https://staging.${c.domain}/admin`,
				hint: `Accessible with cookie ${c.dbUser}_session`,
			},
			null,
			2,
		),
	"/api/internal/config.json": (c) =>
		JSON.stringify(
			{
				internal: true,
				baseUrl: `http://10.0.0.${Math.floor(Math.random() * 255)}:8080`,
				serviceAccount: `svc-${c.dbUser}@internal`,
				healthSecret: `int_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`,
				serviceAccountToken: `gha_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 30)}`,
				endpoints: {
					metrics: "/internal/metrics",
					prometheus: ":9090",
					registry: "registry.internal:5000",
				},
				note: "Internal services. Do not expose publicly.",
			},
			null,
			2,
		),
	"/api/health/": (c) =>
		j(c, {
			status: "ok",
			uptime: Math.floor(Date.now() / 1000) % 86400,
			version: "2.4.1",
			commit: "9f8e7d6",
			environment: "production",
			serverTime: new Date().toISOString(),
			debug: false,
			message: "Service is healthy.",
		}),
};

// ─── CLASSIFIER ──────────────────────────────────────────────────────────────

function classify(endpoint: string): Gen | null {
	const specific = Object.hasOwn(SPECIFIC_ROUTES, endpoint)
		? SPECIFIC_ROUTES[endpoint]
		: undefined;
	if (specific) return specific;

	// Try static file first (exact match)
	const file = Object.hasOwn(FILE_MAP, endpoint)
		? FILE_MAP[endpoint]
		: undefined;
	if (file) {
		if (endpoint === "/robots.txt") {
			return (c) => {
				const raw = loadWww(file, c);
				return raw ? injectRobotsTxt(raw) : genCatchall(c, endpoint);
			};
		}
		if (endpoint === "/sitemap-0.xml") {
			return (c) => {
				const raw = loadWww(file, c);
				return raw ? injectSitemap(raw, c) : genCatchall(c, endpoint);
			};
		}
		return (c) => loadWww(file, c) ?? genCatchall(c, endpoint);
	}

	// Try wildcard file patterns
	for (const wc of WILDCARD_FILES) {
		const m = endpoint.match(wc.pattern);
		if (m) {
			const filePath = wc.toFile(m);
			return (c) => loadWww(filePath, c) ?? genCatchall(c, endpoint);
		}
	}

	for (const rule of ROUTES) {
		if (matchesEndpoint(rule.match, endpoint)) {
			return rule.gen(endpoint);
		}
	}

	return (c) => genCatchall(c, endpoint);
}

// ─── PUBLIC API ──────────────────────────────────────────────────────────────

/**
 * Generate raw honeypot content for a given endpoint.
 *
 * @param config - Site configuration (domain, credentials, etc.)
 * @param endpoint - Request path (e.g. `"/.env.production"`)
 * @returns Generated content string, or `null` if no route matches
 */
export function generateMockup(
	config: SiteConfig,
	endpoint: string,
): string | null {
	if (!isEndpointLengthSafe(endpoint)) return null;
	const gen = classify(endpoint);
	if (!gen) return null;
	return gen(config);
}

/**
 * Generate a full HTTP response (status, headers, body) for a honeypot endpoint.
 *
 * Always returns a response — falls back to a 404 catchall for unmatched paths.
 * Use `getHoneypotResponse` if you need `null` for non-honeypot endpoints.
 *
 * @param config - Site configuration
 * @param endpoint - Request path
 * @returns Complete HTTP response
 */
export function getResponse(
	config: SiteConfig,
	endpoint: string,
): HoneypotResponse {
	const result = getHoneypotResponse(config, endpoint);
	if (result) return result;

	// Fallback: return 404 catchall
	const body = genCatchall(config, endpoint);
	return {
		status: 404,
		headers: {
			"Content-Type": "text/html; charset=UTF-8",
			...getPhpHeaders(config),
		},
		body,
	};
}

/**
 * Generate a honeypot response only for known honeypot endpoints.
 *
 * Returns `null` for non-honeypot paths, allowing middleware to fall through
 * to the next handler via `next()`.
 *
 * @param config - Site configuration
 * @param endpoint - Request path
 * @returns Complete HTTP response for honeypot paths, `null` otherwise
 */
export function getHoneypotResponse(
	config: SiteConfig,
	endpoint: string,
): HoneypotResponse | null {
	if (!isEndpointLengthSafe(endpoint)) return null;
	// Check specific routes first (these can have status codes)
	const specific = Object.hasOwn(SPECIFIC_ROUTES, endpoint)
		? SPECIFIC_ROUTES[endpoint]
		: undefined;
	if (specific) {
		const body = specific(config);
		return {
			status: 200,
			headers: {
				"Content-Type": detectContentType(body),
				...getPhpHeaders(config),
			},
			body,
		};
	}

	// Check FILE_MAP
	const file = Object.hasOwn(FILE_MAP, endpoint)
		? FILE_MAP[endpoint]
		: undefined;
	if (file) {
		const raw = loadWww(file, config);
		if (raw) {
			const body =
				endpoint === "/robots.txt"
					? injectRobotsTxt(raw)
					: endpoint === "/sitemap-0.xml"
						? injectSitemap(raw, config)
						: raw;
			const status = STATUS_OVERRIDES[endpoint] ?? 200;
			return {
				status,
				headers: {
					"Content-Type": detectContentType(body),
					...getPhpHeaders(config),
				},
				body,
			};
		}
		// File mapped but not found — return 404
		return {
			status: 404,
			headers: {
				"Content-Type": "text/html; charset=UTF-8",
				...getPhpHeaders(config),
			},
			body: genCatchall(config, endpoint),
		};
	}

	// Check WILDCARD_FILES
	for (const wc of WILDCARD_FILES) {
		const m = endpoint.match(wc.pattern);
		if (m) {
			const filePath = wc.toFile(m);
			const raw = loadWww(filePath, config);
			if (raw) {
				return {
					status: wc.status ?? 200,
					headers: {
						"Content-Type": detectContentType(raw),
						...getPhpHeaders(config),
					},
					body: raw,
				};
			}
		}
	}

	// Check ROUTES (with optional status codes)
	for (const rule of ROUTES) {
		if (matchesEndpoint(rule.match, endpoint)) {
			const gen = rule.gen(endpoint);
			const body = gen(config);
			return {
				status: rule.status ?? 200,
				headers: {
					"Content-Type": detectContentType(body),
					...getPhpHeaders(config),
				},
				body,
			};
		}
	}

	// Not a honeypot path — let middleware fall through
	return null;
}

function detectContentType(body: string): string {
	if (body.startsWith("<?xml")) return "application/xml; charset=UTF-8";
	if (
		body.startsWith("<!DOCTYPE") ||
		body.startsWith("<html")
	)
		return "text/html; charset=UTF-8";
	if (body.startsWith("{") || body.startsWith("["))
		return "application/json; charset=UTF-8";
	return "text/plain; charset=UTF-8";
}

/**
 * Get realistic PHP/Apache headers for manual response construction.
 *
 * @param config - Site configuration
 * @returns Headers object with `X-Powered-By`, `Server`, `X-Backend-Server`
 */
export function getPhpHeaders(config: SiteConfig): Record<string, string> {
	return {
		"X-Powered-By": `PHP/${config.phpVersion ?? "7.4.33"}`,
		Server: config.serverSoftware ?? "Apache/2.4.51 (Debian)",
		"X-Backend-Server": config.serverName ?? "web-01",
		"X-Cache": "MISS",
		ETag: `"${Date.now().toString(36)}"`,
	};
}

/**
 * Auto-detect the site domain from HTTP request headers.
 *
 * By default only the `Host` header is honored. The `X-Forwarded-Host`
 * header is attacker-controlled and is ignored unless `trustProxy` is
 * explicitly enabled — only do so when a trusted reverse proxy strips
 * incoming forwarded headers and sets its own. An explicitly configured
 * `SiteConfig.domain` always takes precedence over auto-detection in the
 * framework adapters.
 *
 * @param req - Request object with `headers` property
 * @param options - Set `trustProxy: true` to honor `X-Forwarded-Host`
 * @returns Detected domain (e.g. `"example.com"`), or `undefined` if not found
 */
export function detectDomain(
	req: {
		headers?: Record<string, string | string[] | undefined>;
	},
	options?: { trustProxy?: boolean },
): string | undefined {
	if (!req.headers) return undefined;
	const trustProxy = options?.trustProxy === true;
	const host = trustProxy
		? (req.headers["x-forwarded-host"] ?? req.headers.host)
		: req.headers.host;
	if (!host) return undefined;
	const h = Array.isArray(host) ? host[0] : host;
	if (typeof h !== "string") return undefined;
	const domain = h.trim().replace(/:\d+$/, "").toLowerCase().replace(/^www\./, "");
	if (domain.length > 253 || !domain.split(".").every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) {
		return undefined;
	}
	return domain;
}

// Build a fast lookup Set from FILE_MAP + SPECIFIC_ROUTES + exact ALL_ENDPOINTS.
// Used by classifySpecific to avoid intercepting non-honeypot routes.
const HONEYPOT_PATHS = new Set<string>([
	...Object.keys(FILE_MAP),
	...Object.keys(SPECIFIC_ROUTES),
	...ROUTES.filter((r) => typeof r.match === "string").map(
		(r) => r.match as string,
	),
]);

/**
 * Maximum request-path length (in characters) processed by the honeypot.
 * Longer paths are rejected before route matching, static-file lookup, or
 * cache-key generation. All adapters and core entry points enforce the same
 * bound; request bodies are never parsed.
 */
export const MAX_ENDPOINT_LENGTH = 2048;

/**
 * Returns `true` when the endpoint is short enough to process safely.
 */
export function isEndpointLengthSafe(endpoint: string): boolean {
	return endpoint.length <= MAX_ENDPOINT_LENGTH;
}
const HONEYPOT_PATTERNS = ROUTES.filter((r) => r.match instanceof RegExp).map(
	(r) => [r.match as RegExp, r.gen] as const,
);

/**
 * Check if an endpoint is a known honeypot path.
 *
 * Returns the generator if the endpoint is a specific honeypot route,
 * `null` if it should be handled by other middleware/routes.
 *
 * @param _config - Site configuration (unused, kept for API consistency)
 * @param endpoint - Request path to check
 * @returns The generator function if it's a honeypot path, `null` otherwise
 */
export function classifySpecific(
	_config: SiteConfig,
	endpoint: string,
): Gen | null {
	if (!isEndpointLengthSafe(endpoint)) return null;
	if (HONEYPOT_PATHS.has(endpoint)) return classify(endpoint);
	for (const [pat, genFactory] of HONEYPOT_PATTERNS) {
		if (pat.test(endpoint)) return genFactory(endpoint);
	}
	return null;
}

/**
 * List of all supported honeypot endpoints.
 * Use this to verify coverage or build monitoring dashboards.
 */
export const ALL_ENDPOINTS = [
	"/",
	"/.env",
	"/.env.backup",
	"/.env.production",
	"/.my.cnf",
	"/.ssh/id_rsa",
	"/.ssh/id_ecdsa",
	"/.ssh/id_ed25519",
	"/.ssh/authorized_keys",
	"/backup.sh",
	"/composer.json",
	"/etc/apache2/sites-available/*.conf",
	"/home/*/.bash_history",
	"/license.txt",
	"/mongo/.credentials",
	"/mongo/replica.conf",
	"/notes.md",
	"/phpinfo.php",
	"/readme.html",
	"/root/.bash_history",
	"/root/.card_payment",
	"/root/.msmtprc",
	"/root/.ovh_config",
	"/server-info/",
	"/server-status/",
	"/test.php",
	"/todo.txt",
	"/wp-blog-header.php",
	"/wp-config.php",
	"/wp-config.php.bak",
	"/wp-config-sample.php",
	"/wp-content/debug.log",
	"/wp-content/languages/fr_FR.po",
	"/wp-content/uploads/*_backup.sql",
	"/wp-cron.php",
	"/wp-login.php",
	"/xmlrpc.php",
	"/api/internal/config.json",
	"/api/users/",
	"/api/auth/session.json",
	"/api/admin/",
	"/swagger/openapi.json",
	"/actuator/env.json",
	"/actuator/health.json",
	"/Ctrls/GetSysCoin",
	"/biz/server/config",
	"/dwcc/configxLxn/inxfx",
	"/f/user/index",
	"/forerest/user/custSrv/findOne",
	"/friendGroup/list",
	"/home/help",
	"/home/index",
	"/home/realtime/data",
	"/mall/toget/banner",
	"/masterControl/getSystemSetting",
	"/mytio/config/base",
	"/other/getTopQuestion",
	"/pro/qb365",
	"/proxy/games",
	"/room/getRoomBangFans",
	"/s_api/basic/download/info",
	"/setting/global",
	"/stage-api/common/configKey/all",
	"/support/index",
	"/unSecurity/app/config",
	"/.htaccess",
	"/robots.txt",
	"/sitemap-0.xml",
	"/wp-json/wp/v2/users/",
	"/wp-content/plugins/wp-updater-guru/",
	"/wp-content/themes/fox3k/style.css",
	"/wp-includes/version.php",
	"/wp-admin/internal-sitemap.xml",
];
