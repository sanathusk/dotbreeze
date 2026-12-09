import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Command } from "commander";
import { z } from "zod";
import { expandHome } from "../utils/path.ts";

export const DEFAULT_DOTFILES_DIR = "~/.dotfiles";
export const DEFAULT_CONFIG_FILENAME = "config.json";

export const linkTypeSchema = z.enum(["symbolic", "hard"]);

export const dotfileEntryConfigSchema = z.object({
  links: z.record(z.string(), z.string()).optional(),
  linkType: linkTypeSchema.optional(),
  depends: z.array(z.string()).optional(),
});

export const dotbreezeConfigSchema = z.object({
  dotfiles: z.string().optional(),
  linkType: linkTypeSchema.optional(),
  dots: z.record(z.string(), dotfileEntryConfigSchema).optional(),
});

export type LinkType = z.infer<typeof linkTypeSchema>;
export type DotfileEntryConfig = z.infer<typeof dotfileEntryConfigSchema>;
export type DotbreezeConfig = z.infer<typeof dotbreezeConfigSchema>;

export interface GlobalOptions {
  dotfiles: string;
  config?: string;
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
 * Loads and validates a dotbreeze JSON configuration file.
 *
 * When `configPath` is explicitly provided, a missing file throws an error.
 * Otherwise, `<dotfilesDir>/config.json` is checked and an empty config is returned if absent.
 */
export function loadConfig(options: {
  configPath?: string;
  dotfilesDir: string;
}): LoadedConfig {
  const expandedDotfiles = expandHome(options.dotfilesDir);
  const explicit = options.configPath !== undefined;
  const resolvedPath = explicit
    ? expandHome(options.configPath!)
    : join(expandedDotfiles, DEFAULT_CONFIG_FILENAME);

  if (!existsSync(resolvedPath)) {
    if (explicit) {
      throw new Error(`Config file not found: ${resolvedPath}`);
    }
    return {
      config: {},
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
 * Resolves the effective runtime context from parsed Commander.js global options and config.
 */
export function resolveRuntimeContext(program: Command): RuntimeContext {
  const opts = program.opts<GlobalOptions>();
  const dotfilesSource = program.getOptionValueSource("dotfiles");
  const initialDotfilesDir = expandHome(opts.dotfiles ?? DEFAULT_DOTFILES_DIR);

  const loaded = loadConfig({
    configPath: opts.config,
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
