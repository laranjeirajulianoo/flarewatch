# Toudai Architecture Context (ICM L1 Catalog)

This is the **L1 routing and architecture catalog** for Toudai. Load only the L2 document(s) relevant to your task.

## System Constraints (Non-Negotiable)

- **Dual Runtime:** Must run identically on **Cloudflare Workers + D1** (edge, 10ms CPU free tier, 128 MB RAM) and **Node.js 22+ + SQLite** (Docker/VPS).
- **Zero Runtime Overhead:** Strict architecture and design patterns must be compile-time / modular TypeScript — never heavy DI containers, reflection, or runtime frameworks that bloat the Worker bundle or cold start.
- **No Unbounded Memory/I/O:** Always bound request bodies, SQL result sets, concurrency, and outbound fetch timeouts.

## Target Layered Architecture (Hexagonal / Clean)

Dependencies must point **strictly inward**:

```
interfaces (HTTP routes, UI) ──▶ application (use cases / services) ──▶ domain (pure rules, types, invariants)
                                               ▲
infrastructure (D1/SQLite repos, HTTP/TLS) ────┘ (implements domain/application ports)
```

| Layer | Directory | Allowed Dependencies | Forbidden Dependencies |
| :--- | :--- | :--- | :--- |
| **Domain** | `src/domain/` (`metrics.ts`, `monitor-policy.ts`, `tls-errors.ts`) & pure core (`src/security.ts`) | Only `src/domain/` & `src/types.ts` | SQL/D1, `fetch`, Hono, Node APIs, UI, `src/application/`, `src/infrastructure/`, `src/interfaces/` |
| **Application** | `src/application/` | `src/domain/`, `src/types.ts`, Port interfaces | Concrete DB adapters (`src/adapters/`), Hono `Context`, UI templates, `src/index.ts`, `src/server-node.ts` |
| **Infrastructure** | `src/infrastructure/`, `src/adapters/` | `src/domain/`, `src/application/` (ports), runtime APIs | `src/routes/`, `src/interfaces/`, `src/ui/`, `src/index.ts` |
| **Interfaces** | `src/interfaces/`, `src/routes/`, `src/ui/` | `src/application/`, `src/domain/`, `src/middleware/`, `src/ui/` | `src/adapters/`, `src/server-node.ts`, raw domain-invariant duplication |

## L2 Documents (Load On Demand)

| Document | Load When... |
| :--- | :--- |
| [`docs/architecture/standards.md`](standards.md) | Writing or reviewing any TypeScript code, design patterns, error handling, or tests |
| [`docs/architecture/refactor-plan.md`](refactor-plan.md) | Splitting legacy monolithic files (`checker.ts`, routes) or planning the next refactor phase |
| [`docs/adr/0001-layered-architecture-and-icm.md`](../adr/0001-layered-architecture-and-icm.md) | Understanding why these architecture boundaries and ICM conventions were chosen |
| [`docs/adr/TEMPLATE.md`](../adr/TEMPLATE.md) | Recording any new architectural or cross-cutting decision |

## Automated Enforcement (`pnpm run verify`)

Every change must pass all deterministic checks before finishing:
1. `tsc --noEmit` — strict TypeScript
2. `biome check` — lint, zero `any`, complexity & hygiene
3. `depcruise` — layer boundary & zero-cycle enforcement ([`.dependency-cruiser.cjs`](../../.dependency-cruiser.cjs))
4. `knip` — zero dead exports/files/dependencies
5. `node scripts/arch-guard.mjs` — max file-size ratchet (`<= 350` lines for new files), zero skipped tests / `@ts-ignore`, and ICM catalog link integrity
6. `vitest run` — unit, reliability, invariant, and contract tests
