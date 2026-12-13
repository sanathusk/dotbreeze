import { CliError } from "../utils/errors.ts";
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readlinkSync,
  renameSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { CliError } from "../utils/errors.ts";
import { dirname, relative, resolve } from "node:path";
import type { DotbreezeConfig } from "../config/loader.ts";
import { CliError } from "../utils/errors.ts";
import { expandHome } from "../utils/path.ts";
import { CliError } from "../utils/errors.ts";
import { resolveModulePlatformConfig } from "./modules.ts";

export interface LinkModuleOptions {
  force: boolean;
  backup: boolean;
  dryRun: boolean;
  platform?: NodeJS.Platform;
  now?: Date;
}

export interface LinkSummary {
  linked: number;
  skipped: number;
  backedUp: number;
}

/**
 * Formats a Date as `yyyy-mm-dd-hh-mm-ss`.
 */
export function formatBackupTimestamp(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join("-");
}

function getUniqueBackupPath(destPath: string, timestamp: string): string {
  const base = `${destPath}.${timestamp}.backup`;
  if (!existsSync(base)) return base;
  let counter = 1;
  while (existsSync(`${base}.${counter}`)) {
    counter += 1;
  }
  return `${base}.${counter}`;
}

export function createBackup(destPath: string, timestamp: string): string {
  const backupPath = getUniqueBackupPath(destPath, timestamp);
  const stat = lstatSync(destPath);

  if (stat.isSymbolicLink()) {
    try {
      cpSync(destPath, backupPath, { recursive: true, dereference: true });
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "ENOENT") {
        console.warn(`Warning: Dangling symlink at ${destPath}; backing up symlink itself.`);
        cpSync(destPath, backupPath, { recursive: true, dereference: false });
      } else {
        throw err;
      }
    }
  } else {
    cpSync(destPath, backupPath, { recursive: true, dereference: true });
  }

  return backupPath;
}

/**
 * Links all configured `links` for a single module.
 */
export function linkModule(
  moduleName: string,
  config: DotbreezeConfig,
  dotfilesDir: string,
  options: LinkModuleOptions,
): LinkSummary {
  const entry = config.modules[moduleName];
  if (!entry) {
    throw new Error(`Unknown module: ${moduleName}`);
  }

  const { links } = resolveModulePlatformConfig(entry, options.platform);
  const rootDir = resolve(dotfilesDir);
  const summary: LinkSummary = { linked: 0, skipped: 0, backedUp: 0 };
  const timestamp = formatBackupTimestamp(options.now);

  for (const [srcRel, destinations] of Object.entries(links)) {
    const srcPath = resolve(rootDir, srcRel);
    const relFromRoot = relative(rootDir, srcPath);
    if (relFromRoot.startsWith("..") || relFromRoot === "") {
      throw new Error(
        `Invalid link source "${srcRel}" in module "${moduleName}": escapes module root.`,
      );
    }
    if (!existsSync(srcPath)) {
      throw new CliError(
        `Source file not found for module "${moduleName}": ${srcPath} (from "${srcRel}").`,
      );
    }

    for (const destRaw of destinations) {
      const destPath = resolve(expandHome(destRaw));
      const parentDir = dirname(destPath);

      // 1. Idempotency check first
      let destExists = false;
      try {
        const stat = lstatSync(destPath);
        destExists = true;
        if (stat.isSymbolicLink()) {
          const currentTarget = resolve(parentDir, readlinkSync(destPath));
          if (currentTarget === srcPath) {
            if (options.dryRun) {
              console.log(`[dry-run] SKIP_IDEMPOTENT: ${destPath} -> ${srcPath}`);
            }
            summary.skipped += 1;
            continue;
          }
        }
      } catch {
        destExists = false;
      }

      // 2. Conflict check
      if (destExists && !options.force && !options.backup) {
        throw new CliError(
          `Target already exists at ${destPath}. Pass --force to overwrite (--backup to back up first).`,
        );
      }

      if (options.dryRun) {
        if (!existsSync(parentDir)) {
          console.log(`[dry-run] CREATE_DIR: ${parentDir}`);
        }
        if (destExists && options.backup) {
          console.log(`[dry-run] BACKUP: ${destPath} -> ${destPath}.${timestamp}.backup`);
        }
        if (destExists && (options.force || options.backup)) {
          console.log(`[dry-run] OVERWRITE: ${destPath}`);
        }
        console.log(`[dry-run] LINK: ${destPath} -> ${srcPath}`);
        summary.linked += 1;
        continue;
      }

      // 3. Ensure parent directory exists
      if (!existsSync(parentDir)) {
        mkdirSync(parentDir, { recursive: true });
      }

      // 4. Backup & remove if needed, then symlink with rollback
      let backupPath: string | undefined;
      if (destExists && (options.force || options.backup)) {
        if (options.backup) {
          backupPath = createBackup(destPath, timestamp);
          summary.backedUp += 1;
        }
        rmSync(destPath, { recursive: true, force: true });
      }

      try {
        symlinkSync(srcPath, destPath);
        summary.linked += 1;
      } catch (err) {
        if (backupPath && existsSync(backupPath)) {
          try {
            renameSync(backupPath, destPath);
          } catch {
            // Best-effort rollback
          }
        }
        throw err;
      }
    }
  }

  return summary;
}
