import { execFileSync } from "node:child_process";
import { lstatSync, readlinkSync } from "node:fs";
import { join, resolve } from "node:path";
import { confirm } from "@inquirer/prompts";
import type { DotbreezeConfig } from "../config/loader.ts";
import { expandHome } from "../utils/path.ts";
import { resolveModulePlatformConfig } from "./modules.ts";

/**
 * Topologically sorts selected modules by `depends` so dependencies are linked first.
 * Throws if a dependency cycle is detected.
 */
export function topologicalSortModules(
  selectedModules: string[],
  config: DotbreezeConfig,
  platform: NodeJS.Platform = process.platform,
): string[] {
  const selectedSet = new Set(selectedModules);
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const sorted: string[] = [];

  function visit(name: string, stack: string[]): void {
    if (visited.has(name)) return;
    if (visiting.has(name)) {
      const cycleStart = stack.indexOf(name);
      const cyclePath = [...stack.slice(cycleStart), name].join(" -> ");
      throw new Error(`Dependency cycle detected: ${cyclePath}`);
    }

    visiting.add(name);
    const entry = config.modules[name];
    if (entry) {
      const { depends } = resolveModulePlatformConfig(entry, platform);
      for (const dep of depends) {
        if (selectedSet.has(dep)) {
          visit(dep, [...stack, name]);
        }
      }
    }
    visiting.delete(name);
    visited.add(name);
    sorted.push(name);
  }

  for (const name of selectedModules) {
    visit(name, []);
  }

  return sorted;
}

/**
 * Checks whether a tool/command is available on PATH using `which` or `where`.
 */
export function isToolInstalled(
  tool: string,
  platform: NodeJS.Platform = process.platform,
): boolean {
  const cmd = platform === "win32" ? "where" : "which";
  try {
    execFileSync(cmd, [tool], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

/**
 * Checks whether all tracked `links` for a module already exist as symlinks
 * pointing to their expected sources.
 */
export function isModuleLinked(
  moduleName: string,
  config: DotbreezeConfig,
  dotfilesDir: string,
  platform: NodeJS.Platform = process.platform,
): boolean {
  const entry = config.modules[moduleName];
  if (!entry) return false;

  const { links } = resolveModulePlatformConfig(entry, platform);
  const entries = Object.entries(links);
  if (entries.length === 0) return true;

  const moduleRoot = resolve(dotfilesDir, moduleName);
  for (const [srcRel, destinations] of entries) {
    const expectedSrc = resolve(moduleRoot, srcRel);
    for (const destRaw of destinations) {
      const dest = resolve(expandHome(destRaw));
      try {
        const stat = lstatSync(dest);
        if (!stat.isSymbolicLink()) return false;
        const actualTarget = resolve(join(dest, ".."), readlinkSync(dest));
        if (actualTarget !== expectedSrc) return false;
      } catch {
        return false;
      }
    }
  }
  return true;
}

export interface ValidateDependenciesOptions {
  allowUnlinkedDependencies: boolean;
  isInteractive?: boolean;
  platform?: NodeJS.Platform;
  promptConfirm?: (message: string) => Promise<boolean>;
}

/**
 * Validates `depends` for all selected modules. Fails fast in non-interactive mode
 * if any external dependency is unlinked and `--allow-unlinked-dependencies` is not set.
 */
export async function validateDependencies(
  sortedModules: string[],
  config: DotbreezeConfig,
  dotfilesDir: string,
  options: ValidateDependenciesOptions,
): Promise<void> {
  if (options.allowUnlinkedDependencies) return;

  const platform = options.platform ?? process.platform;
  const plannedSet = new Set(sortedModules);
  const isInteractive =
    options.isInteractive ?? Boolean(process.stdin.isTTY && process.stdout.isTTY);

  for (const mod of sortedModules) {
    const entry = config.modules[mod];
    if (!entry) continue;
    const { depends } = resolveModulePlatformConfig(entry, platform);

    for (const dep of depends) {
      if (plannedSet.has(dep)) continue;
      if (!Object.hasOwn(config.modules, dep)) continue;

      if (!isModuleLinked(dep, config, dotfilesDir, platform)) {
        const installed = isToolInstalled(dep, platform);
        const stateLabel = installed ? "installed but not linked" : "not installed or linked";
        if (!isInteractive) {
          throw new Error(
            `Module "${mod}" depends on "${dep}" (${stateLabel}). Link "${dep}" first or pass --allow-unlinked-dependencies.`,
          );
        }

        const proceed = options.promptConfirm
          ? await options.promptConfirm(
              `Module "${mod}" depends on "${dep}" (${stateLabel}). Proceed anyway?`,
            )
          : await confirm({
              message: `Module "${mod}" depends on "${dep}" (${stateLabel}). Proceed anyway?`,
              default: false,
            });

        if (!proceed) {
          throw new Error(`Aborted linking "${mod}" due to unlinked dependency "${dep}".`);
        }
      }
    }
  }
}
