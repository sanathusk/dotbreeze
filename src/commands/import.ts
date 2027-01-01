import { cpSync, lstatSync, mkdirSync, realpathSync, rmSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import type { Command } from "commander";
import {
  type DotbreezeConfig,
  type DotfileCapabilitiesConfig,
  type DotfileEntryConfig,
  loadConfig,
  saveConfig,
} from "../config/loader.ts";
import { type PlatformScope, validateModuleName, validatePlatform } from "../lib/modules.ts";
import { CliError } from "../utils/errors.ts";
import { collapseHome, expandHome } from "../utils/path.ts";

export interface ImportCommandOptions {
  force: boolean;
  platform?: string;
  dryRun: boolean;
  dotfilesDir: string;
}

export interface ImportSummary {
  imported: number;
  overwritten: number;
}

interface PlannedImport {
  srcPath: string;
  destPath: string;
  realSrcPath: string;
  realDestPath: string;
  resolvedSrcPath: string;
  resolvedDestPath: string;
  relKey: string;
  configDest: string;
  destExists: boolean;
  configKeyExists: boolean;
}

function getTargetLinks(
  entry: DotfileEntryConfig,
  platform?: PlatformScope,
): Record<string, string | string[]> {
  if (!platform) {
    return entry.links ?? {};
  }
  return (entry[platform] as DotfileCapabilitiesConfig | undefined)?.links ?? {};
}

function setTargetLink(
  config: DotbreezeConfig,
  moduleName: string,
  relKey: string,
  configDest: string,
  platform?: PlatformScope,
): void {
  const modules = { ...(config.modules ?? {}) };
  const entry: DotfileEntryConfig = { ...(modules[moduleName] ?? {}) };

  if (!platform) {
    entry.links = {
      ...(entry.links ?? {}),
      [relKey]: configDest,
    };
  } else {
    const existingBlock = entry[platform] as DotfileCapabilitiesConfig | undefined;
    const block: DotfileCapabilitiesConfig = { ...(existingBlock ?? {}) };
    block.links = {
      ...(block.links ?? {}),
      [relKey]: configDest,
    };
    entry[platform] = block;
  }

  modules[moduleName] = entry;
  config.modules = modules;
}

function pathExists(filePath: string): boolean {
  try {
    lstatSync(filePath);
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw err;
  }
}

function resolveRealPath(filePath: string): string {
  const resolved = resolve(filePath);
  const missingSegments: string[] = [];
  let current = resolved;

  while (true) {
    try {
      return join(realpathSync(current), ...missingSegments.reverse());
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
        throw err;
      }
      const parent = dirname(current);
      if (parent === current) {
        return resolved;
      }
      missingSegments.push(basename(current));
      current = parent;
    }
  }
}

function isSameOrInsidePath(srcPath: string, destPath: string): boolean {
  if (srcPath === destPath) return true;
  const rel = relative(srcPath, destPath);
  return rel.length > 0 && !isAbsolute(rel) && rel !== ".." && !rel.startsWith(`..${sep}`);
}

/**
 * Executes `dotbreeze import <module> <paths...>` end-to-end.
 * Copies files flat into `<dotfilesDir>/<module>/<basename>` and updates `dot.json`.
 */
export function runImport(
  moduleName: string,
  pathsArgs: string[],
  options: ImportCommandOptions,
): ImportSummary {
  validateModuleName(moduleName);
  const platform = validatePlatform(options.platform);

  if (pathsArgs.length === 0) {
    throw new CliError("No paths specified to import.");
  }

  const dotfilesDir = expandHome(options.dotfilesDir);
  const loaded = loadConfig({ dotfilesDir });

  if (!loaded.exists) {
    throw new CliError(
      `Config file not found at ${loaded.configPath}. Run "dotbreeze init" first.`,
    );
  }

  const moduleDir = resolve(dotfilesDir, moduleName);
  const realDotfilesDir = resolveRealPath(dotfilesDir);
  const realModuleDir = resolveRealPath(moduleDir);
  if (!isSameOrInsidePath(realDotfilesDir, realModuleDir)) {
    throw new CliError(
      `Module directory "${moduleDir}" resolves outside the dotfiles directory "${dotfilesDir}".`,
    );
  }
  const existingEntry = loaded.config.modules?.[moduleName] ?? {};
  const existingLinks = getTargetLinks(existingEntry, platform);
  const seenBasenames = new Set<string>();
  const plans: PlannedImport[] = [];

  for (const rawPath of pathsArgs) {
    const srcPath = expandHome(rawPath);

    let stat: ReturnType<typeof lstatSync>;
    try {
      stat = lstatSync(srcPath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        throw new CliError(`Source path does not exist: ${srcPath}`);
      }
      throw err;
    }

    if (stat.isSymbolicLink()) {
      throw new CliError(`Cannot import symbolic link: ${srcPath}`);
    }

    const name = basename(srcPath);
    if (seenBasenames.has(name)) {
      throw new CliError(
        `Duplicate basename "${name}" in import arguments for module "${moduleName}".`,
      );
    }
    seenBasenames.add(name);

    const destPath = join(moduleDir, name);
    const realSrcPath = resolveRealPath(srcPath);
    const realDestPath = join(resolveRealPath(dirname(destPath)), basename(destPath));
    const resolvedSrcPath = resolve(srcPath);
    const resolvedDestPath = resolve(destPath);

    const relKey = `${moduleName}/${name}`;
    const configDest = collapseHome(srcPath);
    const destExists = pathExists(destPath);
    const configKeyExists = Object.hasOwn(existingLinks, relKey);

    if (destExists && !options.force) {
      throw new CliError(
        `Target already exists in dotfiles repo: ${destPath}. Pass --force to overwrite.`,
      );
    }

    if (configKeyExists && !options.force) {
      throw new CliError(
        `Link entry "${relKey}" already exists in dot.json for module "${moduleName}". Pass --force to overwrite.`,
      );
    }

    plans.push({
      srcPath,
      destPath,
      realSrcPath,
      realDestPath,
      resolvedSrcPath,
      resolvedDestPath,
      relKey,
      configDest,
      destExists,
      configKeyExists,
    });
  }

  for (const destPlan of plans) {
    for (const srcPlan of plans) {
      if (
        isSameOrInsidePath(srcPlan.realSrcPath, destPlan.realDestPath) ||
        isSameOrInsidePath(destPlan.realDestPath, srcPlan.realSrcPath) ||
        isSameOrInsidePath(srcPlan.resolvedSrcPath, destPlan.resolvedDestPath) ||
        isSameOrInsidePath(destPlan.resolvedDestPath, srcPlan.resolvedSrcPath)
      ) {
        throw new CliError(
          `Cannot import "${srcPlan.srcPath}" into "${destPlan.destPath}": source is the destination, an ancestor, or a descendant of it.`,
        );
      }
    }
  }

  const summary: ImportSummary = { imported: 0, overwritten: 0 };

  if (options.dryRun) {
    for (const plan of plans) {
      if (plan.destExists) {
        console.log(`[dry-run] OVERWRITE: ${plan.srcPath} -> ${plan.destPath}`);
        summary.overwritten += 1;
      } else {
        console.log(`[dry-run] COPY: ${plan.srcPath} -> ${plan.destPath}`);
        summary.imported += 1;
      }
      const scope = platform
        ? `modules.${moduleName}.${platform}.links`
        : `modules.${moduleName}.links`;
      console.log(`[dry-run] UPDATE_CONFIG: ${scope}["${plan.relKey}"] = "${plan.configDest}"`);
    }
    console.log(
      `Import complete (dry-run): ${summary.imported} imported, ${summary.overwritten} overwritten.`,
    );
    return summary;
  }

  mkdirSync(moduleDir, { recursive: true });

  const nextConfig: DotbreezeConfig = structuredClone(loaded.config);
  for (const plan of plans) {
    if (plan.destExists) {
      rmSync(plan.destPath, { recursive: true, force: true });
      summary.overwritten += 1;
    } else {
      summary.imported += 1;
    }
    cpSync(plan.srcPath, plan.destPath, { recursive: true });
    setTargetLink(nextConfig, moduleName, plan.relKey, plan.configDest, platform);
  }

  saveConfig(loaded.configPath, nextConfig);

  console.log(`Import complete: ${summary.imported} imported, ${summary.overwritten} overwritten.`);
  return summary;
}

/**
 * Registers the `import` command on the root Commander program.
 */
export function registerImportCommand(program: Command): void {
  program
    .command("import <module> <paths...>")
    .description("Copy files or directories into a dotfiles module and update dot.json")
    .option("-f, --force", "Overwrite existing files in the repo and entries in dot.json", false)
    .option(
      "--platform <platform>",
      "Add links under a platform selector block (darwin, linux, windows, all, darwin|linux, !windows)",
    )
    .action(
      (
        moduleName: string,
        pathsArgs: string[],
        cmdOpts: { force: boolean; platform?: string },
        command: Command,
      ) => {
        const globals = command.optsWithGlobals<{ dotfiles: string; dryRun: boolean }>();
        runImport(moduleName, pathsArgs, {
          force: cmdOpts.force,
          platform: cmdOpts.platform,
          dryRun: globals.dryRun,
          dotfilesDir: globals.dotfiles,
        });
      },
    );
}
