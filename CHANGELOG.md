# Changelog

## Unreleased

### Fixed

- Preserve application route exclusions and adapter domain fallbacks.
- Guard route table lookups against inherited object properties.
- Isolate static cache keys and keep template substitutions literal.
- Validate detected request domains and handle forwarded header arrays.
- Preserve core response headers and XML content types.
- Restore missing static assets and reject non-regular build inputs.
- Correct CommonJS asset compilation.
- Update the npm lockfile and vulnerable development dependency.

### Testing and tooling

- Add core, cache, adapter and framework integration regression tests.
- Validate installed ESM and CommonJS package entry points on Node 22 and 24.
- Generate assets before CI checks and run Biome without Bun.
- Add reproducible core and local HTTP benchmarks.

### Security documentation

- Clarify that template configuration is public fictional data, not real credentials.
- Document forwarded header trust and safe handling of hit metadata.

