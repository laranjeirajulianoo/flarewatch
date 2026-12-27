import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const ROOT = process.cwd();
const DEFAULT_MAX_LINES = 350;

/**
 * Ratchet ceiling for legacy oversized files scheduled for phased refactoring
 * (see docs/architecture/refactor-plan.md). These files may shrink, NEVER grow.
 * Any file not listed here MUST stay <= DEFAULT_MAX_LINES (350).
 */
const LEGACY_MAX_LINES = new Map([
  ["src/checker.ts", 879],
  ["src/routes/admin-monitors.ts", 666],
  ["src/routes/public.ts", 618],
  ["src/routes/admin-settings.ts", 524],
  ["src/ui/admin-scripts/monitors.ts", 507],
  ["src/ui/styles.ts", 493],
  ["src/ui/admin-page.ts", 461],
  ["src/importers.ts", 426],
]);

const IGNORED_SRC_FILES = new Set(["src/generated-themes.ts"]);

const ANTI_TAMPER_RULES = [
  { name: "skipped/focused test", regex: /\b(?:it|test|describe)\.(?:skip|only|todo)\s*\(/ },
  { name: "TypeScript suppression", regex: /@ts-(?:ignore|nocheck)\b/ },
];

const ICM_CATALOGS = ["AGENTS.md", "docs/architecture/CONTEXT.md"];

function walkTsFiles(dir) {
  const results = [];
  if (!existsSync(dir)) return results;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...walkTsFiles(full));
    } else if (entry.endsWith(".ts")) {
      results.push(full);
    }
  }
  return results;
}

const errors = [];

// 1. File-size budget & legacy ratchet
const srcFiles = walkTsFiles(join(ROOT, "src"));
let checkedSrcCount = 0;
for (const absPath of srcFiles) {
  const rel = relative(ROOT, absPath).replaceAll("\\", "/");
  if (IGNORED_SRC_FILES.has(rel)) continue;
  checkedSrcCount++;

  const content = readFileSync(absPath, "utf8");
  const lines = content.split("\n").length - (content.endsWith("\n") ? 1 : 0);
  const ceiling = LEGACY_MAX_LINES.get(rel) ?? DEFAULT_MAX_LINES;

  if (lines > ceiling) {
    const kind = LEGACY_MAX_LINES.has(rel)
      ? `legacy ratchet ceiling (${ceiling})`
      : `max file budget (${DEFAULT_MAX_LINES})`;
    errors.push(`[size] ${rel}: ${lines} lines exceeds ${kind}. Extract cohesive modules instead of growing this file.`);
  }
}

// 2. Anti-tamper check across src/ and tests/
const allCodeFiles = [...srcFiles, ...walkTsFiles(join(ROOT, "tests"))];
for (const absPath of allCodeFiles) {
  const rel = relative(ROOT, absPath).replaceAll("\\", "/");
  if (IGNORED_SRC_FILES.has(rel)) continue;
  const content = readFileSync(absPath, "utf8");
  const lines = content.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const rule of ANTI_TAMPER_RULES) {
      if (rule.regex.test(line)) {
        errors.push(`[anti-tamper] ${rel}:${i + 1} contains forbidden ${rule.name}: ${line.trim()}`);
      }
    }
  }
}

// 3. ICM catalog walk-test (every local markdown link in L0/L1 catalogs must resolve)
let checkedLinks = 0;
const mdLinkRegex = /\[[^\]]+\]\(([^)]+)\)/g;
for (const catalogRel of ICM_CATALOGS) {
  const catalogAbs = resolve(ROOT, catalogRel);
  if (!existsSync(catalogAbs)) {
    errors.push(`[icm] Missing required catalog file: ${catalogRel}`);
    continue;
  }
  const content = readFileSync(catalogAbs, "utf8");
  for (const match of content.matchAll(mdLinkRegex)) {
    const rawTarget = match[1].trim();
    if (
      rawTarget.startsWith("http://") ||
      rawTarget.startsWith("https://") ||
      rawTarget.startsWith("file://") ||
      rawTarget.startsWith("#")
    ) {
      continue;
    }
    const cleanTarget = rawTarget.split("#")[0].split("?")[0];
    if (!cleanTarget) continue;
    checkedLinks++;
    const resolvedTarget = resolve(dirname(catalogAbs), cleanTarget);
    if (!existsSync(resolvedTarget)) {
      errors.push(`[icm] Broken link in ${catalogRel}: "${rawTarget}" does not exist.`);
    }
  }
}

if (errors.length > 0) {
  console.error(`[arch-guard] FAILED with ${errors.length} violation(s):`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(
  `[arch-guard] OK (${checkedSrcCount} src files within size budget/ratchet, ${allCodeFiles.length} files anti-tamper clean, ${checkedLinks} ICM links verified).`,
);
