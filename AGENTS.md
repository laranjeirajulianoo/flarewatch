---
description: Project-wide agent guardrails for Toudai
---

# Toudai Agent Guidelines

## Post-Push CI Verification (Mandatory)

Whenever you push one or more commits (`git push`), **do not finish the task until every triggered GitHub Actions workflow has passed**:

1. Use the full 40-char SHA (`SHA=$(git rev-parse HEAD)` — short SHAs return `[]` in `gh run list --commit`).
2. Poll briefly until runs appear for `$SHA`, then run `gh run watch <id> --exit-status` for every triggered workflow (e.g., `CI`, `Deploy GitHub Pages`).
3. If any job fails, inspect logs with `gh run view <id> --log-failed`, fix the issue, push again, and re-verify until green.
4. Report the verified workflow outcomes (or note if no workflows were triggered) in your final response.

## Mandatory Quality Gates (Trigger Matrix)

Before opening a PR, cutting a release, or finishing a non-trivial feature/refactor, invoke the matching skill(s):

- **`appsec-security-gate`**: Whenever adding or modifying public/auth endpoints, session/token handling, outbound HTTP/webhook/proxy calls, file/JSON import or upload routes, raw HTML/DOM rendering, or Dockerfiles.
- **`engineering-quality-gate`**: Whenever changing core domain logic, data aggregation/metrics/compaction, storage/runtime adapters, background jobs/crons, or when any modified source file exceeds ~450 lines.
- **`frontend-ui-ux-gate`**: Whenever creating or changing UI screens, dashboards, charts, status badges/metrics, forms, or layout/CSS. Always verify rendered screenshots for both visual craft and semantic data consistency.

Skip these gates for trivial changes (typos, docs-only edits, comments, or 1-2 line non-behavioral tweaks).

