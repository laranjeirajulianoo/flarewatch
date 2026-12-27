# Incremental Architecture Refactor Plan (ICM L2)

This roadmap moves Toudai from its current flat layout to strict Hexagonal/Clean Architecture **in safe, verifiable phases** without breaking existing routes, tests, or Workers/Docker builds.

Each phase must end with `pnpm run verify` + `pnpm run build:node` green and a tightened ratchet in `scripts/arch-guard.mjs`.

## Phase 0 — Foundation & Guardrails (Current)
- [x] ICM L0/L1/L2 context catalogs (`AGENTS.md`, `docs/architecture/`, `docs/adr/`)
- [x] Deterministic `scripts/arch-guard.mjs` (350-line budget for new files, ratchet for legacy files, anti-skip, ICM link walk-test)
- [x] Strict layer rules in `.dependency-cruiser.cjs` covering `src/domain/`, `src/application/`, `src/infrastructure/`, `src/interfaces/`

## Phase 1 — Decompose `src/checker.ts` (879 lines → modular domain + application + infra) — Done
- [x] Pure domain modules under `src/domain/`:
  - `src/domain/tls-errors.ts` (TLS/network error classification)
  - `src/domain/monitor-policy.ts` (heartbeat, silence, failure threshold, compact-log policy)
  - `src/domain/metrics.ts` (time-based uptime/downtime calculation)
- [x] Infrastructure probes under `src/infrastructure/`:
  - `src/infrastructure/http-prober.ts`
  - `src/infrastructure/ssl-inspector.ts`
  - `src/infrastructure/peer-client.ts`
- [x] Use-case orchestration under `src/application/`:
  - `src/application/incident-lifecycle.ts`
  - `src/application/check-cycle.ts`
- [x] Replaced `src/checker.ts` with a thin 15-line compatibility facade and removed it from `scripts/arch-guard.mjs` ratchet.

## Phase 2 — Application Services, Thin HTTP Routes & Adapter Contract Tests — Done
- [x] Extracted application services under `src/application/`:
  - `src/application/monitor-metrics-service.ts` (admin monitor listing & windowed metrics)
  - `src/application/status-service.ts` (public status, branding & SVG badges)
  - `src/application/peer-probe-service.ts` (hardened peer probe verification)
  - `src/application/config-transfer-service.ts` (export/import & streaming body-size cap)
- [x] Slimmed `src/routes/admin-monitors.ts`, `src/routes/public.ts`, and `src/routes/admin-settings.ts` below 350 lines each and removed all three from `scripts/arch-guard.mjs` ratchet.
- [x] Added D1 ↔ SQLite adapter contract test suite (`tests/adapter-contract.test.ts`) to `pnpm test`.

## Phase 3 — UI Safety, Strategy Importers & Zero Legacy Ratchet — Done
- [x] Added zero-dependency auto-escaping `html\`...\`` + explicit `raw(...)` helper (`src/ui/html.ts`), adopted in `src/ui/shared.ts` and unit-tested in `tests/domain.test.ts`.
- [x] Decomposed `src/importers.ts` into Strategy modules under `src/domain/importers/` (`types.ts`, `uptime-kuma.ts`, `upptime.ts`).
- [x] Split oversized UI files under 350 lines (`src/ui/styles/base.ts` + `detail.ts`, `src/ui/admin-sections/appearance-and-drawer.ts`, `src/ui/admin-scripts/monitor-detail.ts`).
- [x] Emptied `LEGACY_MAX_LINES` in `scripts/arch-guard.mjs` — **100% of `src/` files are now <= 350 lines**.
