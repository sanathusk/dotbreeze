import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { confirm, input } from "@inquirer/prompts";
import type { Command } from "commander";
import {
  DEFAULT_DOT_SCHEMA_URL,
  type DotbreezeConfig,
  type GlobalOptions,
  getDefaultConfigFilename,
} from "../config/loader.ts";
import { createBackup, formatBackupTimestamp } from "../lib/linker.ts";
import { expandHome } from "../utils/path.ts";

export interface InitOptions {
  repo?: string;
  dotfilesDir: string;
  dryRun: boolean;
  force?: boolean;
  backup?: boolean;
  yes?: boolean;
  now?: Date;
  confirmInitGit?: () => Promise<boolean>;
  promptRepoUrl?: () => Promise<string | undefined>;
}

const STARTER_CONFIG: DotbreezeConfig = {
  $schema: DEFAULT_DOT_SCHEMA_URL,
  dotfiles: ".",
  default: {},
  modules: {},
};

/**
 * Executes `dotbreeze init [REPO]` to initialize the dotfiles directory,
 * git repository, and starter `dot.json`.
 */
export async function runInit(options: InitOptions): Promise<void> {
  const {
    repo,
    dotfilesDir,
    dryRun,
    force = false,
    backup = false,
    yes = false,
    now,
    confirmInitGit = () =>
      confirm({
        message: `Initialize a git repository in ${dotfilesDir}?`,
        default: true,
      }),
    promptRepoUrl = () =>
      input({
        message: "GitHub repository URL (optional, press Enter to skip):",
      }),
  } = options;
  const configPath = join(dotfilesDir, getDefaultConfigFilename());
  const timestamp = formatBackupTimestamp(now);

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
      if (backup) {
        console.log(`[dry-run] BACKUP: ${configPath} -> ${configPath}.${timestamp}.backup`);
      }
      if (force) {
        console.log(`[dry-run] Would overwrite starter config: ${configPath}`);
      } else {
        console.log(
          `[dry-run] Config already exists, skipping: ${configPath} (pass --force to overwrite)`,
        );
      }
    }
    return;
  }

  if (!existsSync(dotfilesDir)) {
    mkdirSync(dotfilesDir, { recursive: true });
    console.log(`Created dotfiles directory: ${dotfilesDir}`);
  }

  const gitDir = join(dotfilesDir, ".git");
  let gitInitialized = existsSync(gitDir);
  let resolvedRepo = repo?.trim() || undefined;

  if (!gitInitialized) {
    const shouldInitGit = yes ? true : await confirmInitGit();
    if (shouldInitGit) {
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
      gitInitialized = true;

      if (!resolvedRepo && !yes) {
        const promptedRepo = await promptRepoUrl();
        resolvedRepo = promptedRepo?.trim() || undefined;
      }
    } else {
      console.log("Skipped git repository initialization.");
    }
  } else {
    console.log(`Git repository already initialized in ${dotfilesDir}`);
  }

  if (resolvedRepo && gitInitialized) {
    const remoteResult = Bun.spawnSync(["git", "remote", "add", "origin", resolvedRepo], {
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
    console.log(`Added git remote origin: ${resolvedRepo}`);
  }

  if (!existsSync(configPath)) {
    mkdirSync(dirname(configPath), { recursive: true });
    writeFileSync(configPath, `${JSON.stringify(STARTER_CONFIG, null, 2)}\n`, "utf8");
    console.log(`Created starter config: ${configPath}`);
  } else {
    if (backup) {
      const backupPath = createBackup(configPath, timestamp);
      console.log(`Backed up existing config to: ${backupPath}`);
    }
    if (force) {
      writeFileSync(configPath, `${JSON.stringify(STARTER_CONFIG, null, 2)}\n`, "utf8");
      console.log(`Overwrote starter config: ${configPath}`);
    } else {
      console.log(`Config already exists: ${configPath} (pass --force to overwrite)`);
    }
  }
}

/**
 * Registers the `init [REPO]` subcommand on the root Commander.js program.
 */
export function registerInitCommand(program: Command): void {
  program
    .command("init [REPO]")
    .description("Initialize a dotfiles repository and starter dot.json")
    .option("-f, --force", "Overwrite existing dot.json if present", false)
    .option(
      "-b, --backup",
      "Back up existing dot.json to <name>.<timestamp>.backup before overwriting",
      false,
    )
    .option("-y, --yes", "Initialize git repository without prompting", false)
    .action(
      async (
        repo: string | undefined,
        cmdOpts: { force: boolean; backup: boolean; yes: boolean },
        command: Command,
      ) => {
        const opts = command.optsWithGlobals<GlobalOptions>();
        const dotfilesDir = expandHome(opts.dotfiles);

        await runInit({
          repo,
          dotfilesDir,
          dryRun: opts.dryRun,
          force: cmdOpts.force,
          backup: cmdOpts.backup,
          yes: cmdOpts.yes,
        });
      },
    );
}
