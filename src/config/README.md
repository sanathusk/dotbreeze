# config

## Overview

Configuration schema definitions, JSON Schema generation, and runtime config loading for `dotbreeze` (`dot.json`).

## Interface

- `[schema.ts:DEFAULT_DOT_SCHEMA_URL]` - Default `$schema` URL for `dot.json`.
- `[schema.ts:installsConfigSchema]`, `[schema.ts:dotfileCapabilitiesSchema]`, `[schema.ts:dotfileEntryConfigSchema]`, `[schema.ts:defaultConfigSchema]`, `[schema.ts:dotbreezeConfigSchema]` - Strict Zod schemas for `dot.json` validation.
- `[schema.ts:DotfileEntryConfig]`, `[schema.ts:DefaultConfig]`, `[schema.ts:DotbreezeConfig]` - Inferred TypeScript types for `dot.json` configuration.
- `[schema.ts:generateDotJsonSchema]` - Generates a JSON Schema object from `dotbreezeConfigSchema` via `z.toJSONSchema`.
- `[loader.ts:DEFAULT_DOTFILES_DIR]` (`"~/.dotfiles"`), `[loader.ts:DEFAULT_CONFIG_FILENAME]` (`"dot.json"`) - Default dotfiles directory and config filename constants.
- `[loader.ts:GlobalOptions]`, `[loader.ts:LoadedConfig]`, `[loader.ts:RuntimeContext]` - Interfaces for CLI global options, loaded config state, and resolved runtime context.
- `[loader.ts:parseDotbreezeConfig]` - Validates a parsed config object against `dotbreezeConfigSchema`.
- `[loader.ts:loadConfig]` - Loads and validates `<dotfilesDir>/dot.json`, returning a default config with `exists: false` if missing.
- `[loader.ts:resolveRuntimeContext]` - Resolves the effective `RuntimeContext` from Commander.js global options and loaded `dot.json`.

## Invariants

- `[schema.ts:dotbreezeConfigSchema]` - All config objects are `.strict()`, rejecting unknown keys.
- `[loader.ts:loadConfig]` - Missing `dot.json` never throws; it returns `{ config: { $schema: DEFAULT_DOT_SCHEMA_URL, dotfiles: "." }, exists: false }`.
- `[loader.ts:parseDotbreezeConfig]` - Invalid config values or malformed JSON throw descriptive `Error` instances.
- `[loader.ts:resolveRuntimeContext]` - CLI-provided `--dotfiles` (`dotfilesSource === "cli"`) takes precedence over `config.dotfiles`.

## Side Effects

- `[loader.ts:loadConfig]` - Reads `<dotfilesDir>/dot.json` from disk via `existsSync` and `readFileSync`.

## Verification

- Run: `bun test`
