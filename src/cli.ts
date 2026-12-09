import { Command } from "commander";
import { getPackageVersion } from "./utils/version.ts";

/**
 * Builds the root Commander.js program for the dotbreeze CLI.
 */
export function createProgram(): Command {
  const program = new Command();

  program
    .name("dotbreeze")
    .description("A dotfiles manager CLI that makes dotfile management a breeze")
    .version(getPackageVersion(), "-V, --version", "Print version");

  return program;
}
