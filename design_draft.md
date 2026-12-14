# Design Doc: `dotbreeze status` Command

- **Author:** Sanath Kumar U
- **Date:** 2026-12-14
- **Status:** Draft

## Overview

`dotbreeze status` is a read-only CLI command that reports whether configured dotfile modules are linked, unlinked, broken, or blocked by existing files. It supports `dotbreeze status <modules...>`, `dotbreeze status --all`, and no-argument invocation (which opens an interactive module selector in a terminal and errors in non-interactive environments). By default, it prints a per-module summary (such as `3/3 linked`) with broken symlinks and file conflicts shown inline. Passing `--verbose` adds per-file source and destination paths for all entries, and passing `--json` outputs a stable machine-readable JSON report.

## The Problem

Today, verifying whether `dotbreeze` modules are linked requires manually visiting each destination directory and checking symlinks one by one. There is no single command to see which modules are linked, which are pending, or where a broken symlink or existing file conflict is blocking a link.

## Goals

- Provide a read-only `dotbreeze status` command supporting `<modules...>`, `--all`, and interactive module selection when no arguments are given (erroring in non-TTY environments).
- Report per-module linked counts (`X/Y linked`) by default, surfacing broken symlinks and file conflicts inline.
- Support `--verbose` for full per-file details (`source -> destination` and state) including healthy links.
- Support `--json` for machine-readable output with a stable schema, erroring immediately if no `<modules...>` or `--all` is provided.
- Exit `0` whenever `status` runs successfully (even when modules are unlinked, broken, or conflicted), and exit non-zero only on usage errors, missing config, unknown modules, or non-interactive no-arg errors.
- Share read-only path resolution and symlink inspection logic with `src/lib/linker.ts` so `status` and `link` classify files identically.

## Non-Goals

- Creating, repairing, or removing symlinks (handled by `dotbreeze link`).
- Watching filesystem state continuously.
- Scanning or reporting unmanaged files outside configured module entries.

## Technical Plan

### Architecture & Data Flow

`dotbreeze status` reuses the existing config loading (`loadConfig`), module selection (`resolveTargetModules`), and platform resolution (`resolveModulePlatformConfig`) pipelines, while extracting read-only link inspection into a shared helper in `src/lib/linker.ts`.

```mermaid
flowchart TD
    A["CLI: dotbreeze status [modules...] [--all] [--verbose] [--json]"] --> B{"--json and no modules/--all?"}
    B -- Yes --> C["Throw CliError (no interactive prompt)"]
    B -- No --> D["resolveTargetModules(config, args, { all, promptMessage })"]
    D --> E["inspectModuleStatus(moduleName, entry, rootDir, platform)"]
    E --> F{"--json?"}
    F -- Yes --> G["Print stable JSON schema (modules + files)"]
    F -- No --> H["Print per-module summary (X/Y linked) + inline anomalies"]
    H --> I{"--verbose?"}
    I -- Yes --> J["Also print healthy linked source -> destination entries"]
    I -- No --> K["Exit 0"]
    J --> K
```

### Component Changes

1. **CLI Registration (`src/cli.ts`)**:
   - Register `registerStatusCommand(program)` alongside `registerLinkCommand`.
   - Global `-d, --dotfiles <DOTFILES>` continues to apply; global `--dry-run` is a no-op because `status` is read-only.
2. **Module Selection (`src/lib/modules.ts`)**:
   - Add an optional `promptMessage?: string` to `ResolveTargetModulesOptions` so `status` prompts `"Select modules to check:"` instead of `"Select modules to link:"`.
3. **Shared Read-Only Inspection (`src/lib/linker.ts`)**:
   - Extract a read-only `inspectModuleStatus` function that iterates over `resolveModulePlatformConfig(entry, platform)` and classifies each `(srcPath, destPath)` pair in strict evaluation order:
     1. **Root-escape check:** If `srcPath` escapes `rootDir`, classify as `error` (`error: "source path escapes dotfiles root"`).
     2. **Destination stat (`lstatSync(destPath)`):** If `ENOENT`, classify as `unlinked`. If any other stat error (e.g., `EACCES`), classify as `error` with `error: err.message`.
     3. **Symlink check (`stat.isSymbolicLink()`):**
        - Resolve `actualTarget = resolve(dirname(destPath), readlinkSync(destPath))`.
        - If `!existsSync(destPath)` (dangling symlink) or `!existsSync(srcPath)`, classify as `broken` (include `actualTarget`).
        - If `actualTarget === srcPath` (or canonical `realpathSync` matches when parent dirs are symlinked), classify as `linked`.
        - Otherwise, classify as `conflict` (include `actualTarget`).
     4. **Non-symlink at destination:** Classify as `conflict`.
   - Return per-module summary counts (`total`, `linked`, `unlinked`, `broken`, `conflict`, `error`) and the full `files` array (`srcPath`, `destPath`, `state`, and optional `actualTarget` / `error`).
4. **Status Command (`src/commands/status.ts`)**:
   - Guard `--json` with no `<modules...>` and no `--all` by throwing a `CliError` immediately before calling `resolveTargetModules` (preventing interactive prompts from corrupting JSON output).
   - In text mode, print each module's summary (`<module>: <linked>/<total> linked`) and list any `broken`, `conflict`, or `error` entries inline (`  [<state>] <srcPath> -> <destPath>`). When `--verbose` is set, print all file entries, including `linked` entries.
   - In `--json` mode, serialize `{ modules: ModuleStatusReport[] }` to `stdout` (independent of `--verbose`), omitting `actualTarget` and `error` when not applicable.
   - Exit `0` on completion.

## Risks & Mitigations

- **Permission errors (`EACCES`) on destination directories:** Caught per-entry and reported as `error` state rather than crashing the entire `status` run.
- **Circular or dangling symlinks:** `lstatSync` + `readlinkSync` inspects links without following them into infinite loops; `!existsSync(destPath)` safely detects dangling targets.
- **Parent-directory symlinks (e.g., `/var` vs `/private/var` on macOS):** Comparing canonicalized parent paths when `existsSync` succeeds prevents false `conflict` reports.

## Alternatives Considered

1. **Default no-argument `dotbreeze status` to `--all`:**
   - _Rationale:_ Avoids non-TTY errors and matches `git status` / `docker ps` conventions.
   - _Rejected:_ Interactive module selection on no-arg invocation is preferred for parity with `dotbreeze link`.
2. **Defer `--json` until a concrete consumer exists:**
   - _Rationale:_ Avoids committing to and maintaining a machine-readable JSON schema before it is needed.
   - _Rejected:_ Upfront JSON schema maintenance is accepted in exchange for immediate scripting and automation support.
3. **Exit non-zero when unlinked, broken, or conflicted files are found:**
   - _Rationale:_ Allows CI scripts to fail on drift via exit code alone.
   - _Rejected:_ `status` is informational and exits `0` when it runs successfully (matching `git status`), reserving non-zero exit codes for usage, config, unknown-module, or non-TTY errors.

## Detailed Implementation

1. **`src/lib/modules.ts` (Modify)**
   - **What & Why:** Add an optional `promptMessage?: string` field to `ResolveTargetModulesOptions` (defaulting to `"Select modules to link:"`) so `dotbreeze status` can reuse `resolveTargetModules` with `"Select modules to check:"` without duplicating module validation, deduplication, `--all`, or interactive `checkbox` logic.

2. **`src/lib/linker.ts` (Modify)**
   - **What & Why:** Extract a read-only `inspectModuleStatus(moduleName, entry, rootDir, platform)` function and supporting types (`LinkEntryState`, `LinkEntryStatus`, `ModuleStatusReport`) so `status` and `link` share the same path-resolution, root-escape check, and symlink target comparison logic.
   - **API & Classification:**
     - `LinkEntryState`: `"linked" | "unlinked" | "broken" | "conflict" | "error"`
     - `LinkEntryStatus`: `{ srcPath: string; destPath: string; state: LinkEntryState; actualTarget?: string; error?: string }`
     - `ModuleStatusReport`: `{ module: string; total: number; linked: number; unlinked: number; broken: number; conflict: number; error: number; files: LinkEntryStatus[] }`

3. **`src/commands/status.ts` (Create)**
   - **What & Why:** Implement `registerStatusCommand(program)` and `runStatus(dotsArgs, options)` for `dotbreeze status [modules...]`.
   - **Options:** `-a, --all`, `-v, --verbose`, `--json` (plus inherited `-d, --dotfiles <DOTFILES>`).
   - **Behavior:**
     - Load config via `loadConfig({ dotfilesDir: expandHome(options.dotfilesDir) })`; throw `CliError` (`"No dotbreeze configuration found..."`) if `!loaded.exists`.
     - If `options.json` is set and neither `dotsArgs.length > 0` nor `options.all` is provided, throw `CliError` (`"Specify module names or --all when using --json."`) immediately so no interactive prompt is triggered.
     - Resolve target modules via `resolveTargetModules(loaded.config, dotsArgs, { all: options.all, promptMessage: "Select modules to check:" })`.
     - Inspect each module via `inspectModuleStatus(...)`.
     - If `options.json` is set, print `{ modules: ModuleStatusReport[] }` to `stdout` (independent of `--verbose`).
     - Otherwise, print `<module>: <linked>/<total> linked` and list any `broken`, `conflict`, or `error` entries inline (`  [<state>] <srcPath> -> <destPath>`); if `--verbose` is set, print all entries, including `linked` entries.

4. **`src/cli.ts` (Modify)**
   - **What & Why:** Import and call `registerStatusCommand(program)` inside `createProgram()` to expose `dotbreeze status`.

5. **`tests/commands/status.test.ts` (Create)**
   - **What & Why:** Add command tests covering:
     - `<modules...>` and `--all` summary counts (`X/Y linked`).
     - Inline reporting of `broken` (dangling symlink / missing source) and `conflict` (existing file/dir or wrong-target symlink) in default mode.
     - `--verbose` per-file output including `linked` entries.
     - `--json` schema output and immediate error when `--json` is passed without `<modules...>` or `--all`.
     - Non-interactive (non-TTY) error when no arguments are passed.
     - Unknown module error handling and `0` exit code on successful status runs.

6. **`README.md` (Modify)**
   - **What & Why:** Document `dotbreeze status [modules...]`, `--all`, `--verbose`, and `--json` in the CLI usage section.
