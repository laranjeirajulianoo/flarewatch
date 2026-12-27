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
