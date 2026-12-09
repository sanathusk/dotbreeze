import { Command } from "commander";
import { DEFAULT_DOTFILES_DIR } from "./config/loader.ts";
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
    .option("-d, --dotfiles <DOTFILES>", "Path to dotfiles directory", DEFAULT_DOTFILES_DIR)
    .option("-c, --config <CONFIG>", "Path to JSON config file")
    .option("-r, --dry-run", "Preview changes without modifying filesystem", false);

  return program;
}
