import type { Command } from "commander";
import { loadConfig } from "../config/loader.ts";
import { inspectModuleStatus, type ModuleStatusReport } from "../lib/linker.ts";
import { resolveTargetModules } from "../lib/modules.ts";
import { CliError } from "../utils/errors.ts";
import { expandHome } from "../utils/path.ts";

export interface StatusCommandOptions {
  all: boolean;
  verbose: boolean;
  json: boolean;
  dotfilesDir: string;
}

/**
 * Executes `dotbreeze status [DOTS...]` end-to-end.
 */
export async function runStatus(
  dotsArgs: string[],
  options: StatusCommandOptions,
): Promise<ModuleStatusReport[]> {
  const dotfilesDir = expandHome(options.dotfilesDir);
  const loaded = loadConfig({ dotfilesDir });

  if (!loaded.exists) {
    throw new CliError(
      `Config file not found at ${loaded.configPath}. Run "dotbreeze init" first.`,
    );
  }

  if (options.json && dotsArgs.length === 0 && !options.all) {
    throw new CliError("Specify module names or --all when using --json.");
  }

  const selected = await resolveTargetModules(loaded.config, dotsArgs, {
    all: options.all,
    promptMessage: "Select modules to check:",
  });

  const reports = selected.map((moduleName) =>
    inspectModuleStatus(moduleName, loaded.config, dotfilesDir),
  );

  if (options.json) {
    console.log(JSON.stringify({ modules: reports }, null, 2));
    return reports;
  }

  if (reports.length === 0) {
    console.log("No modules selected to check.");
    return reports;
  }

  for (const report of reports) {
    console.log(`${report.module}: ${report.linked}/${report.total} linked`);
    for (const file of report.files) {
      const isAnomaly =
        file.state === "broken" || file.state === "conflict" || file.state === "error";
      if (options.verbose || isAnomaly) {
        const suffix = file.actualTarget
          ? ` (points to ${file.actualTarget})`
          : file.error
            ? ` (${file.error})`
            : "";
        console.log(`  [${file.state}] ${file.srcPath} -> ${file.destPath}${suffix}`);
      }
    }
  }

  return reports;
}

/**
 * Registers the `status` subcommand on the root CLI program.
 */
export function registerStatusCommand(program: Command): void {
  program
    .command("status [DOTS...]")
    .description("Show link status of dotfile modules")
    .option("-a, --all", "Check status of all configured modules", false)
    .option("-v, --verbose", "Show per-file status details", false)
    .option("--json", "Output status as JSON", false)
    .action(async (dots: string[], cmdOpts: { all: boolean; verbose: boolean; json: boolean }) => {
      const globalOpts = program.opts<{ dotfiles: string }>();
      await runStatus(dots, {
        all: cmdOpts.all,
        verbose: cmdOpts.verbose,
        json: cmdOpts.json,
        dotfilesDir: globalOpts.dotfiles,
      });
    });
}
