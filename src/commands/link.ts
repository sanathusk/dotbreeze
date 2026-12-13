import type { Command } from "commander";
import { loadConfig } from "../config/loader.ts";
import { topologicalSortModules, validateDependencies } from "../lib/depends.ts";
import { type LinkSummary, linkModule } from "../lib/linker.ts";
import { resolveTargetModules } from "../lib/modules.ts";
import { CliError } from "../utils/errors.ts";
import { expandHome } from "../utils/path.ts";

export interface LinkCommandOptions {
  all: boolean;
  force: boolean;
  backup: boolean;
  allowUnlinkedDependencies: boolean;
  dryRun: boolean;
  dotfilesDir: string;
}

/**
 * Executes `dotbreeze link [DOTS...]` end-to-end.
 */
export async function runLink(
  dotsArgs: string[],
  options: LinkCommandOptions,
): Promise<LinkSummary> {
  const dotfilesDir = expandHome(options.dotfilesDir);
  const loaded = loadConfig({ dotfilesDir });

  if (!loaded.exists) {
    throw new CliError(
      `Config file not found at ${loaded.configPath}. Run "dotbreeze init" first.`,
    );
  }

  const selected = await resolveTargetModules(loaded.config, dotsArgs, {
    all: options.all,
  });

  if (selected.length === 0) {
    console.log("No modules selected to link.");
    return { linked: 0, skipped: 0, backedUp: 0 };
  }

  const sorted = topologicalSortModules(selected, loaded.config);

  await validateDependencies(sorted, loaded.config, dotfilesDir, {
    allowUnlinkedDependencies: options.allowUnlinkedDependencies,
  });

  const totals: LinkSummary = { linked: 0, skipped: 0, backedUp: 0 };
  for (const mod of sorted) {
    const res = linkModule(mod, loaded.config, dotfilesDir, {
      force: options.force,
      backup: options.backup,
      dryRun: options.dryRun,
    });
    totals.linked += res.linked;
    totals.skipped += res.skipped;
    totals.backedUp += res.backedUp;
  }

  console.log(
    `Link complete: ${totals.linked} linked, ${totals.skipped} skipped, ${totals.backedUp} backed up.`,
  );
  return totals;
}

/**
 * Registers the `link` command on the root Commander program.
 */
export function registerLinkCommand(program: Command): void {
  program
    .command("link [DOTS...]")
    .description("Symlink dotfiles modules to their configured destinations")
    .option("--all", "Link all modules in dot.json without prompting", false)
    .option("-f, --force", "Replace existing files, symlinks, or directories", false)
    .option(
      "-b, --backup",
      "Back up existing targets to <name>.<timestamp>.backup before overwriting",
      false,
    )
    .option(
      "--allow-unlinked-dependencies",
      "Allow linking even if dependent modules are not yet linked",
      false,
    )
    .action(
      async (
        dotsArgs: string[],
        cmdOpts: {
          all: boolean;
          force: boolean;
          backup: boolean;
          allowUnlinkedDependencies: boolean;
        },
        command: Command,
      ) => {
        const globals = command.optsWithGlobals<{ dotfiles: string; dryRun: boolean }>();
        await runLink(dotsArgs ?? [], {
          all: cmdOpts.all,
          force: cmdOpts.force,
          backup: cmdOpts.backup,
          allowUnlinkedDependencies: cmdOpts.allowUnlinkedDependencies,
          dryRun: globals.dryRun,
          dotfilesDir: globals.dotfiles,
        });
      },
    );
}
