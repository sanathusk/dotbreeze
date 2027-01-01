import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Command } from "commander";
import type { z } from "zod";
import { DEFAULT_CONFIG_FILENAME, DEFAULT_DOTFILES_DIR } from "../constants.ts";
import { expandHome } from "../utils/path.ts";
import { DEFAULT_DOT_SCHEMA_URL, type DotbreezeConfig, dotbreezeConfigSchema } from "./schema.ts";

export {
  DEFAULT_DOT_SCHEMA_URL,
  type DefaultConfig,
  type DotbreezeConfig,
  type DotfileCapabilitiesConfig,
  type DotfileEntryConfig,
  defaultConfigSchema,
  dotbreezeConfigSchema,
  dotfileEntryConfigSchema,
  generateDotJsonSchema,
} from "./schema.ts";

export function getDefaultDotfilesDir(): string {
  return DEFAULT_DOTFILES_DIR;
}

export function getDefaultConfigFilename(): string {
  return DEFAULT_CONFIG_FILENAME;
}

export interface GlobalOptions {
  dotfiles: string;
  dryRun: boolean;
}

export interface LoadedConfig {
  config: DotbreezeConfig;
  configPath: string;
  exists: boolean;
}

export interface RuntimeContext {
  dotfilesDir: string;
  configPath: string;
  configExists: boolean;
  dryRun: boolean;
  config: DotbreezeConfig;
}

function formatZodIssues(issues: z.ZodIssue[]): string {
  return issues
    .map((issue) => {
      const path = issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
      return `${path}${issue.message}`;
    })
    .join("; ");
}

/**
 * Validates a parsed config object using the Zod schema.
 */
export function parseDotbreezeConfig(raw: unknown, configPath: string): DotbreezeConfig {
  const result = dotbreezeConfigSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(`Invalid config in ${configPath}: ${formatZodIssues(result.error.issues)}`);
  }
  return result.data;
}

/**
 * Loads and validates `<dotfilesDir>/dot.json`.
 *
 * Returns a default config if `dot.json` does not exist.
 */
export function loadConfig(options: { dotfilesDir: string }): LoadedConfig {
  const expandedDotfiles = expandHome(options.dotfilesDir);
  const resolvedPath = join(expandedDotfiles, DEFAULT_CONFIG_FILENAME);

  if (!existsSync(resolvedPath)) {
    return {
      config: { $schema: DEFAULT_DOT_SCHEMA_URL, dotfiles: "." },
      configPath: resolvedPath,
      exists: false,
    };
  }

  let rawText: string;
  try {
    rawText = readFileSync(resolvedPath, "utf8");
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to read config file ${resolvedPath}: ${message}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid JSON in config file ${resolvedPath}: ${message}`);
  }

  return {
    config: parseDotbreezeConfig(parsed, resolvedPath),
    configPath: resolvedPath,
    exists: true,
  };
}

/**
 * Validates and writes a `DotbreezeConfig` object to `configPath` as formatted JSON.
 */
export function saveConfig(configPath: string, config: DotbreezeConfig): void {
  const validated = parseDotbreezeConfig(config, configPath);
  writeFileSync(configPath, `${JSON.stringify(validated, null, 2)}\n`, "utf8");
}

/**
 * Resolves the effective runtime context from parsed Commander.js global options and config.
 */
export function resolveRuntimeContext(program: Command): RuntimeContext {
  const opts = program.opts<GlobalOptions>();
  const dotfilesSource = program.getOptionValueSource("dotfiles");
  const initialDotfilesDir = expandHome(opts.dotfiles ?? DEFAULT_DOTFILES_DIR);

  const loaded = loadConfig({
    dotfilesDir: initialDotfilesDir,
  });

  const dotfilesDir =
    dotfilesSource !== "cli" && loaded.config.dotfiles
      ? expandHome(loaded.config.dotfiles)
      : initialDotfilesDir;

  return {
    dotfilesDir,
    configPath: loaded.configPath,
    configExists: loaded.exists,
    dryRun: Boolean(opts.dryRun),
    config: loaded.config,
  };
}
