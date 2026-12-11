# src

## Overview

Core source tree for the `dotbreeze` CLI, assembling the root Commander.js program and delegating to command handlers, configuration loading, and shared utilities.

## Interface

- `[cli.ts:createProgram]` - Builds and configures the root Commander.js `Command` with global `--dotfiles` and `--dry-run` options, version from `package.json`, and registered subcommands.
- `./commands/README.md` - CLI subcommand registration and execution (`init`).
- `./config/README.md` - Zod schemas, JSON Schema generation, and `dot.json` loading.
- `./utils/README.md` - Path expansion and package version utilities.

## Invariants

- `[cli.ts:createProgram]` - Global `--dotfiles` defaults to `DEFAULT_DOTFILES_DIR` (`"~/.dotfiles"`) and `--dry-run` defaults to `false`.
- `[cli.ts:createProgram]` - CLI version is read dynamically from `package.json` via `getPackageVersion()`.

## Side Effects

- `[cli.ts:createProgram]` - Reads `package.json` synchronously via `getPackageVersion()` when constructing the program.

## Verification

- Run: `bun test`
