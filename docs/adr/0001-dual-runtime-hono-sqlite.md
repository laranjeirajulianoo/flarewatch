# ADR-0001: Single-Codebase TypeScript + Hono for Cloudflare Workers and Node 22

- **Status:** Accepted
- **Date:** 2026-12-25

## Context
FlareWatch needs to run at **$0 on Cloudflare Workers Free Tier** (Workers + Cron Triggers + D1) while also supporting **local development, Docker self-hosting, and isolated HTTP stress testing** outside Cloudflare. We evaluated migrating the backend to Rust.

## Decision
Keep the backend in **TypeScript + Hono** with a thin D1-compatible adapter (`src/adapters/sqlite-d1.ts`) backed by Node 22's native `node:sqlite`.

## Consequences
- **Positive:** One portable codebase runs on both Cloudflare Workers and standalone Node 22 / Docker (~125 KB minified bundle). No WASM cold-start penalty or double maintenance.
- **Positive:** Architecture boundaries are enforced deterministically by `dependency-cruiser` (routes never import Node adapters; core domain modules never import routes or UI).
- **Trade-off:** CPU-bound work would be faster in Rust, but uptime monitoring is overwhelmingly I/O-bound (HTTP checks + SQLite/D1 queries). If a dedicated lightweight probe agent is ever needed in the future, it can be written in Rust separately.
