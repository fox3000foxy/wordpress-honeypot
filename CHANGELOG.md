# Changelog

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
