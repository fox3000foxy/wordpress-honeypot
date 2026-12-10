# Changelog

## 2.0.0 (unreleased)

### Breaking changes

- Forwarded host detection is opt-in via `trustProxy`; explicit domains still take precedence.
- Hit events redact query strings and fragments from URLs, endpoints and referers, strip control characters and bound field lengths. Counter keys use sanitized endpoints.
- Paths longer than 2048 characters pass through to the application.
- Embedded assets are restricted to the served-file allowlist; consumers of the raw asset API must review the reduced path set.

### Runtime and security

- Validate malformed host headers and request paths; preserve application route isolation.
- Align HEAD responses and conditional response handling across all five adapters. Matching validators return 304 for GET/HEAD and 412 for other methods.
- Add weak ETags and response security headers; remove unstable Last-Modified values.
- Remove third-party tracking from affected pages and document proxy trust and logging migration.
- Add explicit, deterministic, non-operational public test fixtures with deployment-managed settings and revisions. No automatic rotation or storage is provided.

### Tests and tooling

- Expand coverage from 160 to 256 tests, including malformed inputs, encoded paths, Fastify encapsulation, fixture persistence, asset allowlist and log sanitization.
- Verify clean builds, ESM/CommonJS imports and local Cloudflare Workers compatibility.
- Record reproducible published-version benchmarks, including cold processes and route-specific measurements; no general speedup is claimed.
- Document migration from 1.2.0 and maintain the release roadmap.

### Validation limits

- Real staging deployment has not been performed. GitGuardian reports an unresolved alert; its individual findings have not been independently confirmed.

## 1.2.0

### Runtime fixes

- Fix domain fallback across Express, Fastify, Hono, Koa and Node HTTP adapters.
- Normalize detected DNS hostnames and reject malformed values. IPv6 literals and Unicode hostnames are not accepted by automatic detection; configure the domain explicitly when needed.
- Handle array-valued forwarded IP headers and preserve core response headers across adapters.
- Return the correct XML content type and restore missing index and sitemap assets.
- Guard route and asset lookups against inherited object properties.
- Prevent template cache key collisions and treat replacement values literally.
- Enforce cache and hit counter limits; preserve existing counters when a known endpoint is hit at capacity.

### Packaging and compatibility

- Fix CommonJS compilation of embedded assets and adapter imports.
- Reject non-regular files during asset generation.
- Include this changelog in the npm package.
- Document Cloudflare Workers Node compatibility requirements.
- Synchronize lockfiles and update development dependencies, including the vulnerable transitive body-parser dependency.
- Remove the Bun requirement from lint and formatting commands.

### Testing and tooling

- Add regression tests for core responses, cache isolation, counters, forwarded headers and application route exclusions.
- Exercise all five adapters with framework integration tests, including GET/HEAD and application method isolation.
- Verify explicit fixture stability across cache eviction, independent processes and ESM/CommonJS formats.
- Test all six installed package entry points in both module formats on Node 22 and 24.
- Add a Cloudflare Workers runtime smoke test to CI.
- Generate assets before CI checks and run the test battery on main pushes.
- Add reproducible core and local HTTP benchmark scripts. No comparative speedup is claimed.

### Security and configuration documentation

- Clarify that template configuration is public fictional data, never real credentials.
- Document configuration lifetime, forwarded header trust and safe handling of hit metadata.
- Correct the documented hit endpoint field and asset count wording.

Explicit fixture values remain deployment-managed; automatic generation or rotation is not included.
