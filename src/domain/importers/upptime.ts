import type { ToudaiConfigPayload } from "./types.js";

function unquoteYaml(raw: string): string {
  const s = raw.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).trim();
  }
  return s;
}

function stripYamlComment(line: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === "#" && !inSingle && !inDouble && (i === 0 || line[i - 1] === " " || line[i - 1] === "\t")) {
      return line.slice(0, i);
    }
  }
  return line;
}

function parseFirstStatusCode(raw: string): number {
  const cleaned = unquoteYaml(raw).replace(/^\[|\]$/g, "");
  const first = cleaned.split(",")[0]?.trim() ?? "";
  const num = Number.parseInt(first, 10);
  if (Number.isFinite(num) && num >= 100 && num <= 599) return num;
  return 200;
}

interface UpptimeSiteDraft {
  name?: string;
  url?: string;
  method?: string;
  expectedStatusCodes?: number[];
  maxResponseTime?: number;
  check?: string;
}

/**
 * Converts an Upptime `.upptimerc.yml` config into a Toudai schema_version: 1 payload.
 * Uses a focused line-based parser so zero runtime YAML dependencies are required.
 */
export function convertUpptimeConfig(yamlText: string): ToudaiConfigPayload {
  const settings: Record<string, string> = {};
  const monitors: Array<Record<string, unknown>> = [];
  const skipped: string[] = [];
  const sites: UpptimeSiteDraft[] = [];

  let section: "none" | "sites" | "status-website" = "none";
  let currentSite: UpptimeSiteDraft | null = null;
  let inExpectedStatusList = false;

  const commitSite = () => {
    if (currentSite) {
      sites.push(currentSite);
      currentSite = null;
    }
    inExpectedStatusList = false;
  };

  for (const rawLine of yamlText.split(/\r?\n/)) {
    const line = stripYamlComment(rawLine).trimEnd();
    if (!line.trim()) continue;

    const indent = line.length - line.trimStart().length;
    const trimmed = line.trim();

    if (indent === 0 && !trimmed.startsWith("-")) {
      commitSite();
      if (trimmed.startsWith("sites:")) section = "sites";
      else if (trimmed.startsWith("status-website:")) section = "status-website";
      else section = "none";
      continue;
    }

    if (section === "status-website") {
      if (trimmed.startsWith("name:")) {
        const title = unquoteYaml(trimmed.slice("name:".length));
        if (title) settings.site_title = title.slice(0, 60);
      }
      continue;
    }

    if (section !== "sites") continue;

    if (trimmed.startsWith("- ")) {
      const rest = trimmed.slice(2).trim();
      if (inExpectedStatusList && currentSite && !rest.includes(":")) {
        const code = Number.parseInt(unquoteYaml(rest), 10);
        if (Number.isFinite(code) && code >= 100 && code <= 599) {
          currentSite.expectedStatusCodes = currentSite.expectedStatusCodes ?? [];
          currentSite.expectedStatusCodes.push(code);
        }
        continue;
      }
      commitSite();
      currentSite = {};
      if (rest.startsWith("name:")) currentSite.name = unquoteYaml(rest.slice("name:".length));
      else if (rest.startsWith("url:")) currentSite.url = unquoteYaml(rest.slice("url:".length));
      else if (rest.startsWith("method:")) currentSite.method = unquoteYaml(rest.slice("method:".length)).toUpperCase();
      else if (rest.startsWith("check:")) currentSite.check = unquoteYaml(rest.slice("check:".length)).toLowerCase();
      continue;
    }

    if (!currentSite) continue;

    if (trimmed.startsWith("name:")) {
      inExpectedStatusList = false;
      currentSite.name = unquoteYaml(trimmed.slice("name:".length));
    } else if (trimmed.startsWith("url:")) {
      inExpectedStatusList = false;
      currentSite.url = unquoteYaml(trimmed.slice("url:".length));
    } else if (trimmed.startsWith("method:")) {
      inExpectedStatusList = false;
      currentSite.method = unquoteYaml(trimmed.slice("method:".length)).toUpperCase();
    } else if (trimmed.startsWith("check:")) {
      inExpectedStatusList = false;
      currentSite.check = unquoteYaml(trimmed.slice("check:".length)).toLowerCase();
    } else if (trimmed.startsWith("maxResponseTime:")) {
      inExpectedStatusList = false;
      const val = Number(unquoteYaml(trimmed.slice("maxResponseTime:".length)));
      if (Number.isFinite(val) && val > 0) currentSite.maxResponseTime = Math.round(val);
    } else if (trimmed.startsWith("expectedStatusCodes:")) {
      const rest = trimmed.slice("expectedStatusCodes:".length).trim();
      if (rest) {
        inExpectedStatusList = false;
        currentSite.expectedStatusCodes = [parseFirstStatusCode(rest)];
      } else {
        inExpectedStatusList = true;
      }
    }
  }
  commitSite();

  for (const s of sites) {
    const name = (s.name ?? "").trim();
    if (!name) {
      skipped.push("site (missing name)");
      continue;
    }
    if (s.check && s.check !== "http" && s.check !== "https") {
      skipped.push(`site "${name}" (unsupported check: ${s.check})`);
      continue;
    }
    const url = (s.url ?? "").trim();
    if (!url) {
      skipped.push(`site "${name}" (missing url)`);
      continue;
    }
    const mon: Record<string, unknown> = {
      name: name.slice(0, 100),
      type: "http",
      url,
      method: s.method || "GET",
      expected_status: s.expectedStatusCodes?.[0] ?? 200,
      expected_body: null,
      interval_sec: 60,
      grace_sec: 60,
      failure_threshold: 2,
      check_ssl: url.startsWith("https://") ? 1 : 0,
      is_public: 1,
      is_paused: 0,
    };
    if (s.maxResponseTime) {
      mon.timeout_ms = Math.min(Math.max(s.maxResponseTime, 1000), 25000);
    }
    monitors.push(mon);
  }

  return {
    schema_version: 1,
    settings,
    monitors,
    alert_channels: [],
    custom_themes: [],
    skipped,
  };
}
