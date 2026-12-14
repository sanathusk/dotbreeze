import { confirm } from "@inquirer/prompts";
import type { Command } from "commander";
import { loadConfig } from "../config/loader.ts";
import {
  type UnlinkConfirmFn,
  type UnlinkPromptReason,
  type UnlinkSummary,
  unlinkModule,
} from "../lib/linker.ts";
import { resolveTargetModules } from "../lib/modules.ts";
import { CliError } from "../utils/errors.ts";
import { expandHome } from "../utils/path.ts";

export interface UnlinkCommandOptions {
  all: boolean;
  replaceWithCopy: boolean;
  dryRun: boolean;
  dotfilesDir: string;
  confirm?: UnlinkConfirmFn;
}

function defaultConfirmPrompt(): UnlinkConfirmFn {
  return async (destPath: string, _srcPath: string, reason: UnlinkPromptReason) => {
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
      console.warn(`Warning: Skipping ${reason} at ${destPath} (non-interactive terminal).`);
      return false;
    }
    return confirm({
      message: `Remove ${reason} at ${destPath}?`,
      default: false,
    });
  };
}

/**
 * Executes `dotbreeze unlink [DOTS...]` end-to-end.
 */
export async function runUnlink(
  dotsArgs: string[],
  options: UnlinkCommandOptions,
): Promise<UnlinkSummary> {
  const dotfilesDir = expandHome(options.dotfilesDir);
  const loaded = loadConfig({ dotfilesDir });

  if (!loaded.exists) {
    throw new CliError(
      `Config file not found at ${loaded.configPath}. Run "dotbreeze init" first.`,
    );
  }

  const selected = await resolveTargetModules(loaded.config, dotsArgs, {
    all: options.all,
    promptMessage: "Select modules to unlink:",
  });

  if (selected.length === 0) {
    console.log("No modules selected to unlink.");
    return { unlinked: 0, copied: 0, skipped: 0 };
  }

  const confirmFn = options.confirm ?? defaultConfirmPrompt();
  const totals: UnlinkSummary = { unlinked: 0, copied: 0, skipped: 0 };

  for (const mod of selected) {
    const res = await unlinkModule(mod, loaded.config, dotfilesDir, {
      replaceWithCopy: options.replaceWithCopy,
      dryRun: options.dryRun,
      confirm: confirmFn,
    });
    totals.unlinked += res.unlinked;
    totals.copied += res.copied;
    totals.skipped += res.skipped;
  }

  console.log(
    `Unlink complete: ${totals.unlinked} unlinked, ${totals.copied} copied, ${totals.skipped} skipped.`,
  );
  return totals;
}

/**
 * Registers the `unlink` command on the root Commander program.
 */
export function registerUnlinkCommand(program: Command): void {
  program
    .command("unlink [DOTS...]")
    .description("Remove symlinks created by dotbreeze link")
    .option("--all", "Unlink all modules in dot.json without prompting", false)
    .option(
      "--replace-with-copy",
      "Replace removed links with standalone copies of the source files",
      false,
    )
    .action(
      async (
        dotsArgs: string[],
        cmdOpts: {
          all: boolean;
          replaceWithCopy: boolean;
        },
        command: Command,
      ) => {
        const globals = command.optsWithGlobals<{ dotfiles: string; dryRun: boolean }>();
        await runUnlink(dotsArgs ?? [], {
          all: cmdOpts.all,
          replaceWithCopy: cmdOpts.replaceWithCopy,
          dryRun: globals.dryRun,
          dotfilesDir: globals.dotfiles,
        });
      },
    );
}
