# Roadmap

## Baseline: v1.2.0 (released)

- 160 passing tests, five framework adapters and ESM/CommonJS package validation.
- Cloudflare Workers smoke tests and automated npm publication.
- Core and local HTTP benchmark scripts.

## Next milestone: v1.3.0 (tentative)

### Deployment validation

- [ ] Install the published npm package in a clean environment.
- [ ] Validate application route isolation in a controlled staging deployment.
- [ ] Verify documented configuration and upgrade instructions.

### Public synthetic configuration

- [ ] Document deployment-managed, persistent public fixture configuration per domain.
- [ ] Validate isolation between configured instances and stability across restarts.
- [ ] Evaluate explicit fixture updates without automatic rotation or real credentials.
- [ ] Generate clearly non-operational public test fixtures automatically at initialization, scoped to each configured domain.
- [ ] Define deployment-managed persistence and consistent reuse across requests, restarts and templates.
- [ ] Support optional explicit fixture rotation and verify Node.js and Cloudflare Workers compatibility.
- [ ] Test generated fixture isolation, stability and non-operational properties.

### HTTP correctness

- [ ] Expand status, content type and method contract coverage.
- [ ] Test malformed request inputs and framework-specific edge cases.
- [ ] Verify Fastify plugin registration and encapsulation.

### Performance

- [ ] Compare published v1.1.2 and v1.2.0 under identical benchmark conditions.
- [ ] Measure cold starts, warm requests, memory and CPU usage.
- [ ] Document reproducible results and investigate regressions.

### Security and maintenance

- [ ] Review request handling, proxy trust, logging and resource bounds.
- [ ] Review embedded assets for accidental sensitive data and executable content.
- [ ] Recheck dependencies and package contents.

### Release checklist

- [ ] Compare against the actual npm publication commit and package archive.
- [ ] Update changelog and version files.
- [ ] Pass the full CI battery before creating a release tag.
- [ ] Verify automated npm publication and the latest dist-tag.

No release date is committed. Generated fixtures must be non-operational public test data; real credentials and detection-evasion optimizations are outside the scope.
