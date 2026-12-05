# PicForge documentation

PicForge is a browser-only image toolbox: one inbox for image compression, Android
Motion Photo extraction and composition and iOS Live Photo conversion, with an
in-page headless API and WebMCP tools for agents. The working package version is
**0.46.0**; package metadata does not establish a release or deployment.

These documents describe the current implementation and its operating constraints.
Validation commands specify how to check a checkout, not a claim that it has passed.

| Document | Contents |
| --- | --- |
| [Rewrite roadmap](roadmap.md) | Decisions, phases and deferred items for the rewrite |
| [Headless API](headless-api.md) | `window.picforge`: operations, outcomes and error codes |
| [Architecture](architecture.md) | Packages, processing paths, ownership, assets and deployment |
| [Validation](validation.md) | Required checks, browser/media prerequisites and evidence boundaries |
| [Performance](performance/README.md) | Reusable engine, codec and application measurement commands |
| [Animation](animation-pipeline.md) | GIF/APNG to animated WebP, timing and resource limits |
| [HEIC assets](heif-build.md) | Pinned decoder, integrity checks and deliberate rebuilds |
| [Brand](design/brand.md) | SVG master, generated assets and reproduction |
| [README screenshots](assets/readme/README.md) | Capture contract and provenance of the README images |

See [Contributing](../CONTRIBUTING.md) for development,
[AGENTS.md](../AGENTS.md) for repository constraints,
[media fixtures](../sample/README.md) for approved test inputs and
[Security](../SECURITY.md) for vulnerability reporting.
