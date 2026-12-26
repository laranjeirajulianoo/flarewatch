# ADR-0001: Edge-Native TypeScript Runtime with Portable Node.js Adapter

- **Status:** Accepted
- **Date:** 2026-12-25

## Context
FlareWatch has two core deployment goals that pull in opposite directions:
1. Run at **$0/month on Cloudflare Workers Free Tier** (Workers + Cron Triggers + D1) with minimal cold start and bundle size.
2. Run **standalone outside Cloudflare** (local development, isolated HTTP load testing, and lightweight Docker self-hosting) without requiring a separate database server.

Several backend architectures were considered:
- **Compiled/native runtimes (e.g., Go, Rust, JVM):** strong CPU throughput, but running them on Cloudflare Workers requires either compiling to WASM (larger bundles, awkward D1/WebCrypto bindings, split tooling) or abandoning Workers Free Tier for a paid VPS/container host.
- **Split stack (edge worker + separate backend service):** doubles maintenance, deployment surfaces, and schema/validation drift.
- **Edge-native TypeScript + Web Standards (Hono):** native first-class runtime on Cloudflare Workers, while also running directly on modern Node.js LTS (22+) using the same Fetch/WebCrypto APIs.

## Decision
Build a **single runtime-agnostic TypeScript codebase** using **Hono** and standard Web APIs (`fetch`, `Request`/`Response`, `crypto.subtle`), paired with a thin D1-compatible adapter (`src/adapters/sqlite-d1.ts`) backed by Node.js's built-in `node:sqlite` (Node 22.13+, Node 24 LTS recommended) for non-Cloudflare deployments.

## Consequences
- **Positive:** One codebase powers Cloudflare Workers, local Node.js, and a hardened non-root Alpine Docker image (~128 KB minified bundle) with zero external database dependencies.
- **Positive:** Uptime monitoring is overwhelmingly I/O-bound (outbound HTTP probes and indexed SQLite/D1 queries), where JS/V8 runtime overhead is negligible compared to network latency.
- **Positive:** Layer boundaries are enforced automatically via `dependency-cruiser` (routes and core modules cannot import Node-specific adapters).
- **Trade-off:** CPU-intensive workloads are not the target of this runtime. If FlareWatch ever adds a standalone distributed probe binary for constrained edge hardware, that probe can be implemented as a separate compiled binary communicating over the existing HTTP API.
