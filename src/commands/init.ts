import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Command } from "commander";
import {
  DEFAULT_CONFIG_FILENAME,
  DEFAULT_DOT_SCHEMA_URL,
  type DotbreezeConfig,
  type GlobalOptions,
} from "../config/loader.ts";
import { expandHome } from "../utils/path.ts";

export interface InitOptions {
  repo?: string;
  dotfilesDir: string;
  dryRun: boolean;
}

const STARTER_CONFIG: DotbreezeConfig = {
  $schema: DEFAULT_DOT_SCHEMA_URL,
  dotfiles: ".",
  default: {},
  modules: {},
};

/**
 * Executes `dotbreeze init [REPO]` to initialize the dotfiles directory,
 * git repository, and starter `config.json`.
 */
export function runInit(options: InitOptions): void {
  const { repo, dotfilesDir, dryRun } = options;
  const configPath = join(dotfilesDir, DEFAULT_CONFIG_FILENAME);

  if (dryRun) {
    if (!existsSync(dotfilesDir)) {
      console.log(`[dry-run] Would create dotfiles directory: ${dotfilesDir}`);
    }
    console.log(`[dry-run] Would run git init in: ${dotfilesDir}`);
    if (repo) {
      console.log(`[dry-run] Would add git remote origin: ${repo}`);
    }
    if (!existsSync(configPath)) {
      console.log(`[dry-run] Would create starter config: ${configPath}`);
    } else {
      console.log(`[dry-run] Config already exists, skipping: ${configPath}`);
    }
    return;
  }

  if (!existsSync(dotfilesDir)) {
    mkdirSync(dotfilesDir, { recursive: true });
    console.log(`Created dotfiles directory: ${dotfilesDir}`);
  }

  const gitDir = join(dotfilesDir, ".git");
  if (!existsSync(gitDir)) {
    const initResult = Bun.spawnSync(["git", "init"], {
      cwd: dotfilesDir,
      stdout: "pipe",
      stderr: "pipe",
    });
    if (initResult.exitCode !== 0) {
      const stderr = initResult.stderr.toString().trim();
      throw new Error(
        `git init failed in ${dotfilesDir}: ${stderr || `exit code ${initResult.exitCode}`}`,
      );
    }
    console.log(`Initialized git repository in ${dotfilesDir}`);
  } else {
    console.log(`Git repository already initialized in ${dotfilesDir}`);
  }

  if (repo) {
    const remoteResult = Bun.spawnSync(["git", "remote", "add", "origin", repo], {
      cwd: dotfilesDir,
      stdout: "pipe",
      stderr: "pipe",
    });
    if (remoteResult.exitCode !== 0) {
      const stderr = remoteResult.stderr.toString().trim();
      throw new Error(
        `git remote add origin failed: ${stderr || `exit code ${remoteResult.exitCode}`}`,
      );
    }
    console.log(`Added git remote origin: ${repo}`);
  }

  if (!existsSync(configPath)) {
    mkdirSync(dirname(configPath), { recursive: true });
    writeFileSync(configPath, `${JSON.stringify(STARTER_CONFIG, null, 2)}\n`, "utf8");
    console.log(`Created starter config: ${configPath}`);
  } else {
    console.log(`Config already exists: ${configPath}`);
  }
}

/**
 * Registers the `init [REPO]` subcommand on the root Commander.js program.
 */
export function registerInitCommand(program: Command): void {
  program
    .command("init [REPO]")
    .description("Initialize a dotfiles repository and starter dot.json")
    .action((repo: string | undefined, _cmdOpts: unknown, command: Command) => {
      const opts = command.optsWithGlobals<GlobalOptions>();
      const dotfilesDir = expandHome(opts.dotfiles);

      runInit({
        repo,
        dotfilesDir,
        dryRun: opts.dryRun,
      });
    });
}
