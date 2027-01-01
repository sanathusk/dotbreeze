import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Command } from "commander";
import { type DotbreezeConfig, dotbreezeConfigSchema } from "../config/schema.ts";
import { DEFAULT_CONFIG_FILENAME } from "../constants.ts";
import { isToolInstalled, topologicalSortModules } from "../lib/depends.ts";
import { resolveModulePlatformConfig } from "../lib/modules.ts";
import { expandHome } from "../utils/path.ts";

export type DiagnosticSeverity = "error" | "warning";

export interface DoctorDiagnostic {
  severity: DiagnosticSeverity;
  code: string;
  message: string;
}

export interface DoctorReport {
  ok: boolean;
  diagnostics: DoctorDiagnostic[];
}

export interface DoctorCommandOptions {
  json: boolean;
  dotfilesDir: string;
  platform?: NodeJS.Platform;
  checkSymlink?: () => void;
  isGitInstalled?: () => boolean;
  isGitRepo?: (dir: string) => boolean;
}

function defaultCheckSymlink(): void {
  const dir = mkdtempSync(join(tmpdir(), "dotbreeze-doctor-"));
  try {
    const target = join(dir, "target");
    const link = join(dir, "link");
    writeFileSync(target, "", "utf8");
    symlinkSync(target, link);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function defaultIsGitRepo(dotfilesDir: string): boolean {
  try {
    execFileSync("git", ["-C", dotfilesDir, "rev-parse", "--is-inside-work-tree"], {
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

function checkWindowsSymlink(
  platform: NodeJS.Platform,
  diagnostics: DoctorDiagnostic[],
  probe: () => void,
): void {
  if (platform !== "win32") return;

  try {
    probe();
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "EPERM") {
      diagnostics.push({
        severity: "error",
        code: "WINDOWS_SYMLINK_EPERM",
        message:
          "Symlink creation failed with EPERM. Enable Windows Developer Mode (Settings -> System -> For developers) or run as Administrator.",
      });
    } else {
      const msg = err instanceof Error ? err.message : String(err);
      diagnostics.push({
        severity: "warning",
        code: "WINDOWS_SYMLINK_CHECK_FAILED",
        message: `Could not verify Windows symlink capability: ${msg}`,
      });
    }
  }
}

function inspectDotJson(
  dotfilesDir: string,
  diagnostics: DoctorDiagnostic[],
): DotbreezeConfig | null {
  const configPath = join(dotfilesDir, DEFAULT_CONFIG_FILENAME);
  if (!existsSync(configPath)) {
    diagnostics.push({
      severity: "error",
      code: "DOT_JSON_MISSING",
      message: `Config file not found at ${configPath}. Run "dotbreeze init" first.`,
    });
    return null;
  }

  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(configPath, "utf8"));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    diagnostics.push({
      severity: "error",
      code: "DOT_JSON_INVALID_SYNTAX",
      message: `Invalid JSON syntax in ${configPath}: ${msg}`,
    });
    return null;
  }

  if (typeof raw === "object" && raw !== null && !("$schema" in raw)) {
    diagnostics.push({
      severity: "warning",
      code: "DOT_JSON_MISSING_SCHEMA",
      message: `Missing "$schema" property in ${configPath}.`,
    });
  }

  const parsed = dotbreezeConfigSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => {
        const path = issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
        return `${path}${issue.message}`;
      })
      .join("; ");
    diagnostics.push({
      severity: "error",
      code: "DOT_JSON_INVALID_SCHEMA",
      message: `Invalid schema in ${configPath}: ${issues}`,
    });
    return null;
  }

  return parsed.data;
}

function checkModules(
  config: DotbreezeConfig,
  dotfilesDir: string,
  platform: NodeJS.Platform,
  diagnostics: DoctorDiagnostic[],
): void {
  const modules = config.modules ?? {};
  const moduleNames = Object.keys(modules);

  for (const moduleName of moduleNames) {
    const entry = modules[moduleName];
    if (!entry) continue;
    const resolved = resolveModulePlatformConfig(entry, platform);

    for (const src of Object.keys(resolved.links)) {
      const srcPath = resolve(dotfilesDir, src);
      if (!existsSync(srcPath)) {
        diagnostics.push({
          severity: "error",
          code: "LINK_SOURCE_MISSING",
          message: `Module "${moduleName}" references missing link source: ${srcPath}`,
        });
      }
    }

    for (const dep of resolved.depends) {
      if (!(dep in modules)) {
        diagnostics.push({
          severity: "error",
          code: "DEPENDS_MISSING",
          message: `Module "${moduleName}" depends on unknown module "${dep}".`,
        });
      }
    }
  }

  try {
    topologicalSortModules(moduleNames, config, platform);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    diagnostics.push({
      severity: "error",
      code: "DEPENDS_CYCLE",
      message: msg,
    });
  }
}

/**
 * Executes `dotbreeze doctor` diagnostics and prints human-readable or JSON output.
 */
export async function runDoctor(options: DoctorCommandOptions): Promise<DoctorReport> {
  const platform = options.platform ?? process.platform;
  const dotfilesDir = expandHome(options.dotfilesDir);
  const diagnostics: DoctorDiagnostic[] = [];

  const dotfilesExists = existsSync(dotfilesDir);
  if (!dotfilesExists) {
    diagnostics.push({
      severity: "error",
      code: "DOTFILES_DIR_MISSING",
      message: `Dotfiles directory not found at ${dotfilesDir}.`,
    });
  }

  const gitInstalled = (options.isGitInstalled ?? (() => isToolInstalled("git", platform)))();
  if (!gitInstalled) {
    diagnostics.push({
      severity: "warning",
      code: "GIT_NOT_FOUND",
      message: "git not found in PATH; version control checks skipped.",
    });
  } else if (dotfilesExists) {
    const inGitRepo = (options.isGitRepo ?? defaultIsGitRepo)(dotfilesDir);
    if (!inGitRepo) {
      diagnostics.push({
        severity: "warning",
        code: "NOT_A_GIT_REPO",
        message: `Dotfiles directory ${dotfilesDir} is not a git repository.`,
      });
    }
  }

  checkWindowsSymlink(platform, diagnostics, options.checkSymlink ?? defaultCheckSymlink);

  if (dotfilesExists) {
    const config = inspectDotJson(dotfilesDir, diagnostics);
    if (config) {
      checkModules(config, dotfilesDir, platform, diagnostics);
    }
  }

  const report: DoctorReport = {
    ok: !diagnostics.some((d) => d.severity === "error"),
    diagnostics,
  };

  if (options.json) {
    console.log(JSON.stringify(report, null, 2));
  } else if (diagnostics.length === 0) {
    console.log("No issues found.");
  } else {
    for (const d of diagnostics) {
      const label = d.severity === "error" ? "ERROR" : "WARN";
      console.log(`[${label}] ${d.code}: ${d.message}`);
    }
  }

  if (!report.ok) {
    process.exitCode = 1;
  }

  return report;
}

/**
 * Registers the `doctor` subcommand on the root CLI program.
 */
export function registerDoctorCommand(program: Command): void {
  program
    .command("doctor")
    .description("Diagnose dotbreeze configuration and environment issues")
    .option("--json", "Output diagnostics as JSON", false)
    .action(async (cmdOpts: { json: boolean }) => {
      const globalOpts = program.opts<{ dotfiles: string }>();
      await runDoctor({
        json: cmdOpts.json,
        dotfilesDir: globalOpts.dotfiles,
      });
    });
}
