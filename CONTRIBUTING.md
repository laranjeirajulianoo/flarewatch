# Contributing to FlareWatch

Thanks for your interest in contributing! FlareWatch is designed to stay small, portable (Cloudflare Workers + Node.js/Docker), and backed by deterministic quality gates.

## Local Setup

Requires **Node.js 22+** (Node 24 LTS recommended) and **pnpm 12+**.

```bash
pnpm install
cp .env.example .dev.vars
pnpm run db:migrate:local
pnpm run dev
```

## Before Opening a Pull Request

Every PR must pass the automated gates cleanly (no skipped tests, no blanket lint suppressions):

```bash
pnpm run verify       # typecheck + biome lint + dependency-cruiser + knip + unit tests
pnpm run test:stress  # concurrency & DB stress suite
```

If your change touches UI, CSS, or themes, also run:

```bash
pnpm run ui:audit     # Playwright + axe WCAG 2.1 AA + 4-viewport overflow check
```

## Architecture & Style Rules

- **Clean Architecture boundaries** are enforced by `.dependency-cruiser.cjs`:
  - `src/routes/` must stay runtime-agnostic (no Node-only imports).
  - `src/ui/` must stay pure (no route, DB, or runtime imports).
  - Core domain modules must not import upper layers.
- **Formatting & linting:** handled by Biome (`npx biome check --write src tests scripts`).
- **Commits:** use Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`).
- **Adding a Theme:** add a validated JSON file under `themes/` following [docs/THEMING.md](docs/THEMING.md), ensuring all text/status pairs meet WCAG 2.1 AA contrast (`>= 4.5:1`).
- **Major architectural changes:** read [`docs/adr/`](docs/adr/) first and propose a new ADR for significant trade-offs.
