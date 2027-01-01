import { checkbox } from "@inquirer/prompts";
import type { DotbreezeConfig, DotfileEntryConfig } from "../config/loader.ts";
import { CliError } from "../utils/errors.ts";

export const PLATFORM_KEYS = ["darwin", "linux", "windows"] as const;
export const VALID_PLATFORMS = ["darwin", "linux", "windows", "all"] as const;
export type PlatformKey = (typeof PLATFORM_KEYS)[number];
export type PlatformScope = string;

const CAPABILITY_KEYS = new Set(["links", "installs", "depends"]);

export interface ParsedPlatformSelector {
  raw: string;
  canonical: string;
  targets: PlatformKey[];
  isNegation: boolean;
  specificity: 1 | 2 | 3;
}

/**
 * Parses and validates a platform selector:
 * - `all`
 * - exact OS key: `darwin`, `linux`, `windows`
 * - `|`-delimited distinct OS keys with no whitespace: e.g. `darwin|linux`
 * - single-OS negation: `!darwin`, `!linux`, `!windows`
 *
 * Returns `null` if the selector is invalid.
 */
export function parsePlatformSelector(selector: string): ParsedPlatformSelector | null {
  if (selector.length === 0) return null;

  if (selector === "all") {
    return {
      raw: selector,
      canonical: "all",
      targets: [...PLATFORM_KEYS],
      isNegation: false,
      specificity: 3,
    };
  }

  if (selector.startsWith("!")) {
    const target = selector.slice(1);
    if (!(PLATFORM_KEYS as readonly string[]).includes(target)) {
      return null;
    }
    const excluded = target as PlatformKey;
    return {
      raw: selector,
      canonical: selector,
      targets: PLATFORM_KEYS.filter((k) => k !== excluded),
      isNegation: true,
      specificity: 2,
    };
  }

  const parts = selector.split("|");
  const seen = new Set<PlatformKey>();
  for (const part of parts) {
    if (!(PLATFORM_KEYS as readonly string[]).includes(part)) {
      return null;
    }
    const key = part as PlatformKey;
    if (seen.has(key)) {
      return null;
    }
    seen.add(key);
  }

  const sorted = PLATFORM_KEYS.filter((k) => seen.has(k));
  return {
    raw: selector,
    canonical: sorted.join("|"),
    targets: sorted,
    isNegation: false,
    specificity: sorted.length as 1 | 2 | 3,
  };
}

/**
 * Returns `true` if `selector` is a valid platform selector.
 */
export function isValidPlatformSelector(selector: string): boolean {
  return parsePlatformSelector(selector) !== null;
}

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
 * Validates and canonicalizes an optional platform selector (`darwin`, `linux`,
 * `windows`, `all`, `darwin|linux`, `!windows`, etc.).
 */
export function validatePlatform(platform?: string): PlatformScope | undefined {
  if (platform === undefined) return undefined;
  const parsed = parsePlatformSelector(platform);
  if (!parsed) {
    throw new CliError(
      `Invalid --platform value "${platform}". Expected darwin, linux, windows, all, a |-delimited combination (e.g. darwin|linux), or !<os> (e.g. !windows).`,
    );
  }
  return parsed.canonical;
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

function compareSelectors(a: ParsedPlatformSelector, b: ParsedPlatformSelector): number {
  if (a.specificity !== b.specificity) {
    return b.specificity - a.specificity;
  }
  if (a.specificity === 3) {
    if (a.canonical === "all") return -1;
    if (b.canonical === "all") return 1;
  }
  if (a.specificity === 2 && a.isNegation !== b.isNegation) {
    return a.isNegation ? -1 : 1;
  }
  return a.canonical.localeCompare(b.canonical);
}

interface CapabilityBlock {
  links?: Record<string, string | string[]>;
  depends?: string[];
  installs?: string[];
}

/**
 * Merges top-level and all matching platform selector blocks for a module
 * in deterministic order:
 * 1. Top-level (`links`, `depends`, `installs`)
 * 2. Specificity 3: `all`, then `darwin|linux|windows`
 * 3. Specificity 2: `!<os>` negation blocks, then sorted `|`-selectors
 * 4. Specificity 1: exact OS key (`darwin`, `linux`, `windows`)
 */
export function resolveModulePlatformConfig(
  entry: DotfileEntryConfig,
  platform: NodeJS.Platform = process.platform,
): ResolvedModuleConfig {
  const osKey = getCurrentPlatformKey(platform);
  const matchingBlocks: Array<{ parsed: ParsedPlatformSelector; block: CapabilityBlock }> = [];

  for (const [key, value] of Object.entries(entry)) {
    if (CAPABILITY_KEYS.has(key) || !value || typeof value !== "object") {
      continue;
    }
    const parsed = parsePlatformSelector(key);
    if (!parsed?.targets.includes(osKey)) {
      continue;
    }
    matchingBlocks.push({ parsed, block: value as CapabilityBlock });
  }

  matchingBlocks.sort((a, b) => compareSelectors(a.parsed, b.parsed));

  const links: Record<string, string[]> = normalizeLinks(entry.links);
  const dependsList: string[] = [...(entry.depends ?? [])];
  const installsList: string[] = [...(entry.installs ?? [])];

  for (const { block } of matchingBlocks) {
    Object.assign(links, normalizeLinks(block.links));
    if (block.depends) dependsList.push(...block.depends);
    if (block.installs) installsList.push(...block.installs);
  }

  return {
    links,
    depends: Array.from(new Set(dependsList)),
    installs: Array.from(new Set(installsList)),
  };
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
