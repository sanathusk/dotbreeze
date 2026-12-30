import { checkbox } from "@inquirer/prompts";
import type { DotbreezeConfig, DotfileEntryConfig } from "../config/loader.ts";
import { CliError } from "../utils/errors.ts";

export const VALID_PLATFORMS = ["darwin", "linux", "windows", "all"] as const;
export type PlatformKey = "darwin" | "linux" | "windows";
export type PlatformScope = (typeof VALID_PLATFORMS)[number];

/**
 * Validates that a module name is a single path segment without `/` or `\`.
 */
export function validateModuleName(moduleName: string): void {
  if (
    moduleName.length === 0 ||
    moduleName === "." ||
    moduleName === ".." ||
    moduleName.includes("/") ||
    moduleName.includes("\\")
  ) {
    throw new CliError(
      `Invalid module name "${moduleName}". Must be a single path segment without "/" or "\\".`,
    );
  }
}

/**
 * Validates an optional platform scope (`darwin`, `linux`, `windows`, or `all`).
 */
export function validatePlatform(platform?: string): PlatformScope | undefined {
  if (platform === undefined) return undefined;
  if (!(VALID_PLATFORMS as readonly string[]).includes(platform)) {
    throw new CliError(
      `Invalid --platform value "${platform}". Expected one of: ${VALID_PLATFORMS.join(", ")}.`,
    );
  }
  return platform as PlatformScope;
}

export interface ResolvedModuleConfig {
  links: Record<string, string[]>;
  depends: string[];
  installs: string[];
}

export function getCurrentPlatformKey(platform: NodeJS.Platform = process.platform): PlatformKey {
  if (platform === "win32") return "windows";
  if (platform === "darwin") return "darwin";
  return "linux";
}

function normalizeLinks(links?: Record<string, string | string[]>): Record<string, string[]> {
  if (!links) return {};
  const result: Record<string, string[]> = {};
  for (const [src, dest] of Object.entries(links)) {
    result[src] = Array.isArray(dest) ? [...dest] : [dest];
  }
  return result;
}

/**
 * Merges top-level, `all`, and OS-specific (`darwin` | `linux` | `windows`)
 * `links`, `depends`, and `installs` for a module.
 */
export function resolveModulePlatformConfig(
  entry: DotfileEntryConfig,
  platform: NodeJS.Platform = process.platform,
): ResolvedModuleConfig {
  const osKey = getCurrentPlatformKey(platform);
  const allBlock = entry.all;
  const osBlock = entry[osKey];

  const links: Record<string, string[]> = {
    ...normalizeLinks(entry.links),
    ...normalizeLinks(allBlock?.links),
    ...normalizeLinks(osBlock?.links),
  };

  const depends = Array.from(
    new Set([...(entry.depends ?? []), ...(allBlock?.depends ?? []), ...(osBlock?.depends ?? [])]),
  );

  const installs = Array.from(
    new Set([
      ...(entry.installs ?? []),
      ...(allBlock?.installs ?? []),
      ...(osBlock?.installs ?? []),
    ]),
  );

  return { links, depends, installs };
}

export interface ResolveTargetModulesOptions {
  all: boolean;
  isInteractive?: boolean;
  promptMessage?: string;
  promptSelect?: (sortedModules: string[]) => Promise<string[]>;
}

/**
 * Resolves exact module names from CLI args, `--all`, or interactive `inquirer` multi-select.
 */
export async function resolveTargetModules(
  config: DotbreezeConfig,
  dotsArgs: string[],
  options: ResolveTargetModulesOptions,
): Promise<string[]> {
  const allModuleNames = Object.keys(config.modules);

  if (dotsArgs.length > 0) {
    const unknown = dotsArgs.filter((name) => !Object.hasOwn(config.modules, name));
    if (unknown.length > 0) {
      throw new Error(`Unknown module(s) in dot.json: ${unknown.join(", ")}`);
    }
    return Array.from(new Set(dotsArgs));
  }

  if (options.all) {
    return allModuleNames;
  }

  const isInteractive =
    options.isInteractive ?? Boolean(process.stdin.isTTY && process.stdout.isTTY);
  if (!isInteractive) {
    throw new Error(
      "No module names specified in non-interactive mode. Pass module names or --all.",
    );
  }

  const sorted = [...allModuleNames].sort((a, b) => a.localeCompare(b));
  if (sorted.length === 0) {
    return [];
  }

  if (options.promptSelect) {
    return options.promptSelect(sorted);
  }

  return checkbox({
    message: options.promptMessage ?? "Select modules to link:",
    choices: sorted.map((name) => ({ name, value: name })),
  });
}
