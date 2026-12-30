import { Command } from "commander";
import { registerDoctorCommand } from "./commands/doctor.ts";
import { registerImportCommand } from "./commands/import.ts";
import { registerInitCommand } from "./commands/init.ts";
import { registerLinkCommand } from "./commands/link.ts";
import { registerStatusCommand } from "./commands/status.ts";
import { registerUnlinkCommand } from "./commands/unlink.ts";
import { getDefaultDotfilesDir } from "./config/loader.ts";
import { getPackageVersion } from "./utils/version.ts";

/**
 * Builds the root Commander.js program for the dotbreeze CLI.
 */
export function createProgram(): Command {
  const program = new Command();

  program
    .name("dotbreeze")
    .description("A dotfiles manager CLI that makes dotfile management a breeze")
    .version(getPackageVersion(), "-V, --version", "Print version")
    .option("-d, --dotfiles <DOTFILES>", "Path to dotfiles directory", getDefaultDotfilesDir())
    .option("-r, --dry-run", "Preview changes without modifying filesystem", false);

  registerDoctorCommand(program);
  registerImportCommand(program);
  registerInitCommand(program);
  registerLinkCommand(program);
  registerStatusCommand(program);
  registerUnlinkCommand(program);

  return program;
}
