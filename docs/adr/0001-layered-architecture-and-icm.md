# ADR-0001: Adopt Layered Architecture, Deterministic Guardrails, and ICM

- **Status:** Accepted
- **Date:** 2026-12-27

## Context
Toudai is primarily authored and maintained with AI coding agents across multiple sessions. Without explicit architectural boundaries, file-size budgets, and scoped context catalogs, modules tend to accumulate mixed responsibilities (e.g., `src/checker.ts` reaching 880 lines and route handlers mixing validation, SQL, and domain calculations), and agents risk loading stale or noisy context.

## Decision
1. **Adopt ICM (Interpretable Context Methodology)** using three lightweight primitives:
   - **Catalogs:** `AGENTS.md` (L0 routing table) and `docs/architecture/CONTEXT.md` (L1 architecture map) pointing to focused L2 documents.
   - **Shelf:** `docs/adr/` for immutable architecture decision records copied from `docs/adr/TEMPLATE.md`.
   - **Phased Sequence:** `docs/architecture/refactor-plan.md` guiding incremental refactoring without breaking production.
2. **Adopt Hexagonal / Layered Architecture** (`interfaces → application → domain ← infrastructure`) with zero-overhead TypeScript patterns (Ports & Adapters, Repository, Strategy, `Result<T, E>`).
3. **Enforce guardrails deterministically in `pnpm run verify`:**
   - `scripts/arch-guard.mjs`: 350-line cap on new `src/` files, non-growing ratchet on legacy oversized files, zero `.skip`/`.only`/`@ts-ignore`, and ICM catalog link validation (walk-test).
   - `.dependency-cruiser.cjs`: unidirectional layer rules for both legacy and new directories.
   - `biome.json`: strict linting with zero `any` and cognitive-complexity guardrails.

## Consequences
- **Positive:** AI agents orient deterministically from `AGENTS.md` (L0) with minimal token waste, regressions in file size or layer boundaries fail CI immediately, and runtime performance on Cloudflare Workers stays unchanged.
- **Trade-offs:** Legacy oversized files must be refactored incrementally in Phases 1–3; new features touching legacy files must extract new logic into clean modules rather than expanding ratcheted files.
- **Enforcement:** `pnpm run verify` (`typecheck`, `lint`, `arch:check`, `arch:guard`, `deadcode`, `test`).
