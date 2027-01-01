import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runImport } from "../../src/commands/import.ts";
import { DEFAULT_DOT_SCHEMA_URL, type DotbreezeConfig } from "../../src/config/loader.ts";
import { dotfileEntryConfigSchema } from "../../src/config/schema.ts";
import { resolveModulePlatformConfig, validatePlatform } from "../../src/lib/modules.ts";
import { collapseHome } from "../../src/utils/path.ts";

interface ExampleTable {
  headers: string[];
  rows: Record<string, string>[];
}

function unescapeCell(cell: string): string {
  return cell.trim().replace(/\\\|/g, "|");
}

function parseExamples(featureContent: string, scenarioTitle: string): ExampleTable {
  const start = featureContent.indexOf(scenarioTitle);
  if (start === -1) {
    throw new Error(`Scenario not found in feature file: ${scenarioTitle}`);
  }
  const rest = featureContent.slice(start);
  const examplesIdx = rest.indexOf("Examples:");
  if (examplesIdx === -1) {
    throw new Error(`Examples table not found for scenario: ${scenarioTitle}`);
  }
  const tableLines: string[] = [];
  for (const rawLine of rest.slice(examplesIdx).split("\n").slice(1)) {
    const line = rawLine.trim();
    if (!line.startsWith("|")) {
      if (tableLines.length > 0) break;
      continue;
    }
    tableLines.push(line);
  }

  const parseRow = (line: string): string[] =>
    line
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split(/(?<!\\)\|/)
      .map(unescapeCell);

  const headers = parseRow(tableLines[0] ?? "");
  const rows = tableLines.slice(1).map((line) => {
    const cells = parseRow(line);
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h] = cells[i] ?? "";
    });
    return row;
  });

  return { headers, rows };
}

function parseDocString(featureContent: string, scenarioTitle: string): string {
  const start = featureContent.indexOf(scenarioTitle);
  if (start === -1) {
    throw new Error(`Scenario not found in feature file: ${scenarioTitle}`);
  }
  const rest = featureContent.slice(start);
  const match = rest.match(/"""json\n([\s\S]*?)\n\s*"""/);
  if (!match?.[1]) {
    throw new Error(`JSON docstring not found for scenario: ${scenarioTitle}`);
  }
  return match[1];
}

const featurePath = join(import.meta.dir, "..", "..", "features", "platform-selectors.feature");
const featureContent = readFileSync(featurePath, "utf8");

describe("Feature: Multi-platform selectors in dot.json", () => {
  describe("Scenario Outline: Valid platform selectors are accepted and canonicalized", () => {
    const { rows } = parseExamples(
      featureContent,
      "Valid platform selectors are accepted and canonicalized",
    );
    for (const row of rows) {
      it(`accepts "${row.input}" as "${row.canonical}"`, () => {
        expect(validatePlatform(row.input)).toBe(row.canonical);
      });
    }
  });

  describe("Scenario Outline: Invalid and malformed platform selectors are rejected", () => {
    const { rows } = parseExamples(
      featureContent,
      "Invalid and malformed platform selectors are rejected",
    );
    for (const row of rows) {
      it(`rejects "${row.input}"`, () => {
        expect(() => validatePlatform(row.input)).toThrow(/Invalid --platform value/);
      });
    }
  });

  it("Scenario: Schema accepts compound and negated selectors alongside top-level capabilities", () => {
    const json = parseDocString(
      featureContent,
      "Schema accepts compound and negated selectors alongside top-level capabilities",
    );
    const parsed = dotfileEntryConfigSchema.safeParse(JSON.parse(json));
    expect(parsed.success).toBe(true);
  });

  describe("Scenario Outline: Schema rejects unknown and invalid selector keys", () => {
    const { rows } = parseExamples(
      featureContent,
      "Schema rejects unknown and invalid selector keys",
    );
    for (const row of rows) {
      it(`rejects key "${row.key}"`, () => {
        const parsed = dotfileEntryConfigSchema.safeParse({ [row.key]: { installs: ["x"] } });
        expect(parsed.success).toBe(false);
      });
    }
  });

  it("Scenario: Schema rejects duplicate canonical selectors in the same module", () => {
    const parsed = dotfileEntryConfigSchema.safeParse({
      "darwin|linux": { installs: ["a"] },
      "linux|darwin": { installs: ["b"] },
    });
    expect(parsed.success).toBe(false);
  });

  it("Scenario: Resolution order merges matching blocks deterministically", () => {
    const json = parseDocString(
      featureContent,
      "Resolution order merges matching blocks deterministically",
    );
    const entry = dotfileEntryConfigSchema.parse(JSON.parse(json));

    const darwin = resolveModulePlatformConfig(entry, "darwin");
    expect(darwin.links["a.conf"]).toEqual(["~/.a-darwin"]);
    expect(darwin.depends).toEqual(["dep-top", "dep-all", "dep-3os", "dep-darwin"]);
    expect(darwin.installs).toEqual(["inst-top", "inst-all", "inst-not-win", "inst-dl", "inst-dw"]);

    const linux = resolveModulePlatformConfig(entry, "linux");
    expect(linux.links["a.conf"]).toEqual(["~/.a-dl"]);
    expect(linux.installs).toEqual(["inst-top", "inst-all", "inst-not-win", "inst-dl"]);

    const windows = resolveModulePlatformConfig(entry, "win32");
    expect(windows.links["a.conf"]).toEqual(["~/.a-dw"]);
    expect(windows.installs).toEqual(["inst-top", "inst-all", "inst-dw"]);
  });

  describe("import scenarios", () => {
    let tempDir: string;
    let dotfilesDir: string;
    let sourceDir: string;

    beforeEach(() => {
      tempDir = mkdtempSync(join(tmpdir(), "dotbreeze-feature-"));
      dotfilesDir = join(tempDir, "dotfiles");
      sourceDir = join(tempDir, "source");
      mkdirSync(dotfilesDir, { recursive: true });
      mkdirSync(sourceDir, { recursive: true });

      const config: DotbreezeConfig = {
        $schema: DEFAULT_DOT_SCHEMA_URL,
        dotfiles: ".",
        modules: {},
      };
      writeFileSync(join(dotfilesDir, "dot.json"), `${JSON.stringify(config, null, 2)}\n`);
    });

    afterEach(() => {
      rmSync(tempDir, { recursive: true, force: true });
    });

    it("Scenario: Importing with a non-canonical compound platform writes the canonical key", () => {
      const file = join(sourceDir, "starship.toml");
      writeFileSync(file, "add_newline = false\n");

      runImport("prompt", [file], {
        force: false,
        platform: "linux|darwin",
        dryRun: false,
        dotfilesDir,
      });

      const updated = JSON.parse(readFileSync(join(dotfilesDir, "dot.json"), "utf8"));
      expect(updated.modules.prompt["darwin|linux"].links).toEqual({
        "prompt/starship.toml": collapseHome(file),
      });
      expect(updated.modules.prompt["linux|darwin"]).toBeUndefined();
    });

    it("Scenario: Importing with a negated platform writes under the negated selector block", () => {
      const file = join(sourceDir, "brew.sh");
      writeFileSync(file, "#!/bin/sh\n");

      runImport("prompt", [file], {
        force: false,
        platform: "!windows",
        dryRun: false,
        dotfilesDir,
      });

      const updated = JSON.parse(readFileSync(join(dotfilesDir, "dot.json"), "utf8"));
      expect(updated.modules.prompt["!windows"].links).toEqual({
        "prompt/brew.sh": collapseHome(file),
      });
    });
  });
});
