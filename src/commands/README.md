# commands

## Overview

CLI subcommand registration and execution handlers for `dotbreeze`.

## Interface

- `[init.ts:InitOptions]` - Options interface (`repo?`, `dotfilesDir`, `dryRun`) for initializing a dotfiles repository.
- `[init.ts:runInit]` - Initializes the dotfiles directory, runs `git init`, optionally adds `origin` remote, and writes starter `dot.json`.
- `[init.ts:registerInitCommand]` - Registers the `init [REPO]` subcommand on a Commander.js `Command` instance.

## Invariants

- `[init.ts:runInit]` - When `dryRun` is `true`, no filesystem or git mutations are performed; intended actions are logged to stdout.
- `[init.ts:runInit]` - Existing `.git` directories and existing `dot.json` files are preserved and never overwritten.
- `[init.ts:runInit]` - Throws an `Error` if `git init` or `git remote add origin` exits with a non-zero exit code.

## Side Effects

- `[init.ts:runInit]` - Creates `dotfilesDir` and parent directories on disk (`mkdirSync`), writes starter `dot.json` (`writeFileSync`), and spawns `git init` and `git remote add origin` subprocesses via `Bun.spawnSync` when `dryRun` is `false`.
- `[init.ts:runInit]` - Writes status and dry-run messages to `console.log`.

## Verification

- Run: `bun test`
