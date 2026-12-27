# Incremental Architecture Refactor Plan (ICM L2)

This roadmap moves Toudai from its current flat layout to strict Hexagonal/Clean Architecture **in safe, verifiable phases** without breaking existing routes, tests, or Workers/Docker builds.

Each phase must end with `pnpm run verify` + `pnpm run build:node` green and a tightened ratchet in `scripts/arch-guard.mjs`.

## Phase 0 — Foundation & Guardrails (Current)
- [x] ICM L0/L1/L2 context catalogs (`AGENTS.md`, `docs/architecture/`, `docs/adr/`)
- [x] Deterministic `scripts/arch-guard.mjs` (350-line budget for new files, ratchet for legacy files, anti-skip, ICM link walk-test)
- [x] Strict layer rules in `.dependency-cruiser.cjs` covering `src/domain/`, `src/application/`, `src/infrastructure/`, `src/interfaces/`

## Phase 1 — Decompose `src/checker.ts` (880 lines → modular domain + application + infra)
- Extract pure domain logic into `src/domain/`:
  - `src/domain/tls-errors.ts` (TLS/network error classification)
  - `src/domain/monitor-state.ts` (state transition & failure threshold rules)
  - Move `src/metrics.ts` → `src/domain/metrics.ts` (re-export if needed during transition)
- Extract infrastructure probes into `src/infrastructure/`:
  - `src/infrastructure/http-prober.ts`
  - `src/infrastructure/ssl-inspector.ts`
  - `src/infrastructure/peer-client.ts`
- Extract use-case orchestration into `src/application/`:
  - `src/application/check-cycle.ts`
  - `src/application/heartbeat-service.ts`
  - `src/application/retention-service.ts`
- Remove `src/checker.ts` from the ratchet allowlist once below 350 lines (or replaced by thin facade).

## Phase 2 — Repository Layer & Thin HTTP Routes
- Create `src/infrastructure/repositories/` (`monitor-repo.ts`, `incident-repo.ts`, `check-log-repo.ts`, `settings-repo.ts`, `alert-repo.ts`).
- Extract application services (`monitor-service.ts`, `status-service.ts`, `config-import-service.ts`).
- Slim down `src/routes/admin-monitors.ts` (675 lines), `src/routes/public.ts` (580 lines), and `src/routes/admin-settings.ts` (530 lines) to thin HTTP adapters (<= 350 lines each).
- Add D1 ↔ SQLite **adapter contract test suite** (`tests/adapter-contract.test.ts`).

## Phase 3 — UI Safety & Modularization
- Introduce a tiny zero-dependency escaping tagged-template helper (`html\`...\`` + explicit `raw(...)`) to replace convention-based manual `esc()` + `innerHTML`.
- Split oversized UI files (`src/ui/styles.ts`, `src/ui/admin-page.ts`, `src/ui/admin-scripts/monitors.ts`) under the 350-line ceiling.
- Enable coverage thresholds in Vitest for `src/domain/` (>= 90%).
