import type { SiteConfig } from "./types.js";

/**
 * A deliberately non-operational configuration for integration tests.
 * This function has no side effects and never generates usable credentials.
 * Persist the seed in deployment configuration to reproduce fixtures across restarts.
 */
export function createTestFixture(domain: string, seed = "default", revision = 0): SiteConfig {
  const normalized = domain.trim().toLowerCase();
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(normalized)) {
    throw new TypeError("Fixture domain must be a valid DNS hostname");
  }
  if (typeof seed !== "string" || seed.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(seed)) {
    throw new TypeError("Fixture seed must be 1-128 ASCII letters, digits, underscores or hyphens");
  }
  if (!Number.isSafeInteger(revision) || revision < 0) {
    throw new TypeError("Fixture revision must be a nonnegative safe integer");
  }

  // Stable bounded string hash; not cryptographic, secret, or suitable for authentication.
  const input = JSON.stringify([normalized, seed, revision]);
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash = Math.imul(hash ^ input.charCodeAt(i), 16777619) >>> 0;
  }
  const id = hash.toString(16).padStart(8, "0");
  return {
    domain: normalized,
    siteName: `TEST_FIXTURE_${id}`,
    dbName: `test_fixture_${id}`,
    dbUser: `test_user_${id}`,
    dbPassword: `NON_OPERATIONAL_TEST_ONLY_${id}`,
    adminEmail: `fixture-${id}@example.invalid`,
    vpsIp: "192.0.2.1",
    themeName: `test_theme_${id}`,
  };
}
