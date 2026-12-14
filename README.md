# dotbreeze Blueprint

## System Overview

A dot files manager that makes dot file manager a breeze. `dotbreeze` is a Bun + TypeScript CLI built with Commander.js and Zod for initializing and managing dotfiles repositories via `dot.json`.

## Local Interface & Invariants

- `[index.ts]` - Executable Bun entrypoint (`#!/usr/bin/env bun`) that invokes `createProgram().parse(process.argv)`.

## Subdirectories & System Boundaries

- `src`: [./src/README.md](./src/README.md) - Core CLI program assembly, subcommands (`commands`), configuration schema/loader (`config`), and utilities (`utils`).

## Global Invariants

- `[src/config/schema.ts:dotbreezeConfigSchema]` - `dot.json` configuration is strictly validated against the Zod schema (no unknown keys).
- `[src/commands/init.ts:runInit]` - `--dry-run` prevents all filesystem and git mutations across command execution.

## Global Side Effects

- `[src/commands/init.ts:runInit]` - Creates dotfiles directories, initializes `.git` repositories, configures git `origin` remotes, and writes `dot.json` on disk.
- `[src/config/loader.ts:loadConfig]`, `[src/utils/version.ts:getPackageVersion]` - Reads `dot.json` and `package.json` from disk.

## System Verification

- Run: `bun test`

## Installation (Homebrew)

```bash
brew install sanathusk/tap/dotbreeze
```
