# Roadmap

## Baseline: v1.2.0 (released)

- 160 passing tests, five framework adapters and ESM/CommonJS package validation.
- Cloudflare Workers smoke tests and automated npm publication.
- Core and local HTTP benchmark scripts.

## Next milestone: v2.0.0 (release candidate)

### Deployment validation

- [x] Install the published npm package in a clean environment.
- [ ] Validate application route isolation in a controlled staging deployment.
- [x] Verify documented configuration and upgrade instructions.

### Public synthetic configuration

- [x] Document deployment-managed, persistent public fixture configuration per domain.
- [x] Validate isolation between configured instances and stability across restarts.
- [x] Evaluate explicit fixture updates without automatic rotation or real credentials.
- [x] Generate clearly non-operational public test fixtures on explicit initialization, scoped to each configured domain.
- [x] Define deployment-managed persistence and consistent reuse across requests, restarts and templates.
- [x] Support optional explicit fixture rotation and verify Node.js and Cloudflare Workers compatibility.
- [x] Test generated fixture isolation, stability and non-operational properties.

### HTTP correctness

- [x] Expand status, content type and method contract coverage.
- [x] Test malformed request inputs and framework-specific edge cases.
- [x] Verify Fastify plugin registration and encapsulation.

### Performance

- [x] Compare published v1.1.2 and v1.2.0 under identical benchmark conditions.
- [x] Measure cold starts, warm requests, memory and CPU usage.
- [x] Document reproducible results and investigate regressions.

### Security and maintenance

- [x] Review request handling, proxy trust, logging and resource bounds.
- [x] Review embedded assets for accidental sensitive data and executable content.
- [x] Recheck dependencies and package contents.

### Release checklist

- [ ] Compare against the actual npm publication commit and package archive.
- [ ] Update changelog and version files.
- [ ] Pass the full CI battery before creating a release tag.
- [ ] Verify automated npm publication and the latest dist-tag.

No release date is committed. Generated fixtures must be non-operational public test data; real credentials and detection-evasion optimizations are outside the scope.

Release remains pending final CI, package comparison and review of the unresolved GitGuardian alert. Staging deployment has not been performed.
