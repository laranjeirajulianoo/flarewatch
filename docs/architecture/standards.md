# Engineering Standards & Design Patterns (ICM L2)

Load this document before authoring or reviewing non-trivial code in Toudai.

## 1. Clean Code & Module Budgets

- **File size limit:** Every new source file under `src/` must stay **<= 350 lines** (enforced by `scripts/arch-guard.mjs`). Legacy files above 350 lines are locked under a strict ratchet — they may shrink, never grow.
- **Single responsibility:** One cohesive capability per file (e.g., `http-probe.ts`, `ssl-inspector.ts`, `peer-verifier.ts`, `uptime-calculator.ts`), never multi-concern monoliths.
- **Small, readable functions:** Extract pure helper functions when a block exceeds ~40–50 lines or nests more than 3 levels deep. Prefer early returns over deep `if/else` trees.
- **Explicit types at boundaries:** Zero `any` (`biome` error). Validate external inputs (HTTP JSON, YAML imports, env vars, headers) at the edge and pass typed domain objects inward.

## 2. Design Patterns (Use Where They Pay Off)

Apply classic patterns cleanly with plain TypeScript functions/interfaces (zero runtime overhead):

1. **Ports & Adapters (Hexagonal):**
   - Define lightweight port interfaces (`MonitorRepository`, `IncidentRepository`, `HttpFetcher`, `TlsInspector`, `Clock`) in `src/domain/` or `src/application/`.
   - Inject ports into use cases via a plain `deps` object (or default to production adapters at the composition root in `src/index.ts` / `src/server-node.ts`).
2. **Repository Pattern:**
   - Keep SQL queries inside dedicated repository modules (`src/infrastructure/repositories/`), never scattered across HTTP route handlers or domain logic.
   - Any behavior that differs between Cloudflare D1 and Node SQLite must be covered by shared **adapter contract tests**.
3. **Strategy Pattern:**
   - Use a typed registry/map of strategies for polymorphic behaviors instead of growing `if/else` or `switch` ladders:
     - Alert channels (`discord`, `telegram`, `slack`, `generic`)
     - Config importers (`toudai`, `uptime-kuma`, `upptime`)
     - Monitor evaluators (`http`, `heartbeat`)
4. **Result Pattern (`Result<T, E>`):**
   - Expected domain/validation failures return `{ ok: true; value: T } | { ok: false; error: E }` instead of throwing untyped exceptions. Reserve `throw` for truly unexpected infrastructure failures.
5. **Single-Flight / Cache Coalescing:**
   - Preserve in-flight request deduplication for hot public read paths (`/api/status`) and bounded TTL caching.

## 3. System Design & Reliability Rules

- **Domain invariants:** Metrics (uptime, downtime, latency percentiles, SLA status) must be computed by **one shared pure domain module** (`src/metrics.ts` / `src/domain/metrics.ts`) so admin, public status, and badges can never disagree.
- **Fail-safe boundaries:**
  - Outbound HTTP calls must enforce SSRF validation (`validateExternalUrl`), bounded timeouts, and safe redirects (`redirect: "manual"`).
  - Outbound probe/proxy endpoints must enforce allowlists, least-privilege methods (`GET`/`HEAD`), and rate limits.
  - Import/upload endpoints must enforce streaming body-size caps before parsing into memory.
- **Observability:** Background/cron entrypoints must emit structured JSON logs (`event`, `ok`, `duration_ms`, `error`) and never swallow failures silently.

## 4. Testing Standards

- **Pure domain tests:** Fast, deterministic unit tests with injected clocks/inputs.
- **Invariant tests:** Explicitly test cross-module invariants (e.g., log compaction must never skew time-based uptime; failed check timeouts must never skew latency percentiles).
- **Contract tests:** Run the same behavioral test suite against storage adapters to guarantee D1 ↔ SQLite parity.
- **Zero anti-tamper:** Never add `.skip`, `.only`, `test.todo`, `@ts-ignore`, or `@ts-nocheck`.
