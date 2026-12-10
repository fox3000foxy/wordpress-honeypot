import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const WWW = join(import.meta.dirname, "..", "www");
const OUT = join(import.meta.dirname, "..", "src", "files.generated.ts");

/**
 * Explicit allowlist of www/ files embedded into the published bundle.
 *
 * Every entry is demonstrably served by the middleware: it is either a value
 * of FILE_MAP in src/core.ts, reachable through WILDCARD_FILES, or loaded in
 * tests via loadWww. Everything else under www/ stays on disk for the raw-www
 * static deployment but is NOT embedded. That keeps the npm package small and
 * keeps non-served content out of the public MockupPaths API — in particular:
 *
 * - CLAUDE.md: decoy prompt-injection bait, never served, must stay out of
 *   the bundle so agent consumers cannot load it through the public API.
 * - package.json / package-lock.json: package manifests, no route serves them
 *   ("/package.json" is answered programmatically by the generic .json rule).
 * - _next/, _assets/: build leftovers / local analytics. No decoy page
 *   references them (third-party tracking was removed from wp-login.php,
 *   wp-admin/index.html and phpinfo.php) and no route serves them.
 * - *.map, *.zip and other build artifacts: never served; the backup zip is
 *   binary and cannot be faithfully embedded as a UTF-8 module string.
 * - api/*.json, actuator/*.json, swagger/openapi.json, wp-json/*.json: these
 *   exist for static-hosting parity and are answered programmatically by the
 *   middleware, never loaded from disk.
 * - Remaining plugin/theme/admin copies: not loaded by any route (generic
 *   .php/.html/.css/.js rules generate responses programmatically).
 *
 * NOTE: composer.json looks like a package manifest but IS served through the
 * "/composer.json" honeypot route, so it stays embedded. Removing an entry
 * that a route still loads changes that route's response to 404 — keep this
 * list in sync with src/core.ts (tests/conformance/build-files.test.ts
 * enforces the served-set independently of this list).
 */
const SERVED_FILES: readonly string[] = [
	".env.backup",
	".env.production",
	".htaccess",
	".my.cnf",
	".ssh/authorized_keys",
	".ssh/id_ecdsa",
	".ssh/id_ed25519",
	".ssh/id_rsa",
	"backup.sh",
	// Served via the "/composer.json" honeypot route (see note above).
	"composer.json",
	"etc/apache2/sites-available/fox3000foxy.conf",
	"home/fox3000foxy/.bash_history",
	"index.html",
	"index.php",
	"license.txt",
	"mongo/.credentials",
	"mongo/replica.conf",
	"notes.md",
	"phpinfo.php",
	"phpmyadmin/index.php",
	"readme.html",
	"robots.txt",
	"root/.bash_history",
	"root/.card_payment",
	"root/.msmtprc",
	"root/.ovh_config",
	"server-info/index.html",
	"server-status/index.html",
	"sitemap-0.xml",
	"test.php",
	"todo.txt",
	"wp-activate.php",
	"wp-admin/internal-sitemap.xml",
	"wp-blog-header.php",
	"wp-comments-post.php",
	"wp-config-sample.php",
	"wp-config.php",
	"wp-config.php.bak",
	"wp-content/debug.log",
	"wp-content/languages/fr_FR.po",
	"wp-content/uploads/fox3k_backup.sql",
	"wp-cron.php",
	"wp-includes/version.php",
	"wp-links-opml.php",
	"wp-load.php",
	"wp-login.php",
	"wp-mail.php",
	"wp-settings.php",
	"wp-signup.php",
	"wp-trackback.php",
	"xmlrpc.php",
];

/** Patterns that must never be embedded, even if added to SERVED_FILES. */
const NEVER_EMBED: readonly RegExp[] = [
	/\.map$/i,
	/\.zip$/i,
	/(^|\/)CLAUDE\.md$/i,
	/(^|\/)(package\.json|package-lock\.json)$/i,
	/(^|\/)_next\//,
	/(^|\/)_assets\//,
];

function walk(dir: string): string[] {
	const entries = readdirSync(dir, { withFileTypes: true });
	const files: string[] = [];
	for (const e of entries) {
		const full = join(dir, e.name);
		if (e.isDirectory()) {
			files.push(...walk(full));
		} else if (e.isFile()) {
			files.push(full);
		} else {
			throw new Error(`Unsupported asset type: ${relative(WWW, full)}`);
		}
	}
	return files;
}

function toIdentifier(rel: string): string {
	const clean = rel.replace(/^\//, "");
	const ext = clean.includes(".") ? clean.split(".").pop()! : "";
	const base = clean.replace(/\.[^.]+$/, "");
	const withExt = ext ? `${base}_${ext}` : base;
	const id = withExt.replace(/[^a-zA-Z0-9]/g, "_");
	return id.startsWith("_") ? id : `_${id}`;
}

mkdirSync(join(import.meta.dirname, "..", "src"), { recursive: true });

for (const rel of SERVED_FILES) {
	if (NEVER_EMBED.some((re) => re.test(rel))) {
		throw new Error(`Refusing to embed non-served asset: ${rel}`);
	}
	if (!existsSync(join(WWW, rel))) {
		throw new Error(
			`Served asset missing from www/: ${rel} — refusing to build a bundle with 404 routes`,
		);
	}
}

const served = new Set(SERVED_FILES.map((rel) => `/${rel}`));
const skipped: string[] = [];
for (const f of walk(WWW)) {
	const rel = `/${f.slice(WWW.length + 1)}`;
	if (!served.has(rel)) skipped.push(rel);
}

const entries: string[] = [];
const mockEntries: string[] = [];
const pathLiterals: string[] = [];

for (const rel of SERVED_FILES) {
	const withSlash = `/${rel}`;
	const f = join(WWW, rel);
	const content = readFileSync(f, "utf-8");
	const escaped = content
		.replace(/\\/g, "\\\\")
		.replace(/`/g, "\\`")
		.replace(/\$/g, "\\$");
	entries.push(`\t${JSON.stringify(withSlash)}: \`${escaped}\``);

	const key = toIdentifier(withSlash);
	mockEntries.push(`\t/** ${withSlash} */\n\t${key}: ${JSON.stringify(withSlash)}`);
	pathLiterals.push(JSON.stringify(withSlash));
}

const pathType = pathLiterals.join(" | ");

const out = `// AUTO-GENERATED by scripts/build-files.ts — do not edit manually
// Source: explicit SERVED_FILES allowlist in scripts/build-files.ts (${SERVED_FILES.length} files)

export const FILES: Record<string, string> = {
${entries.join(",\n")}
};

/**
 * Union of all valid www/ file paths.
 * Use with {@link loadWww} or {@link wwwExists} for type-safe access.
 */
export type MockupPath = ${pathType};

/**
 * Named constants for all www/ file paths.
 *
 * @example
 * \`\`\`ts
 * import { loadWww, MockupPaths } from "wordpress-honeypot";
 *
 * const content = loadWww(MockupPaths._wp_login_php, config);
 * \`\`\`
 */
export const MockupPaths = {
${mockEntries.join(",\n")}
} as const;
`;

writeFileSync(OUT, out);
console.log(
	`Generated ${OUT} (${SERVED_FILES.length} files, ${(Buffer.byteLength(out) / 1024).toFixed(1)} KB, ${skipped.length} non-served files excluded)`,
);
for (const rel of skipped.sort()) console.log(`  excluded (not served): ${rel}`);
