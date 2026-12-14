# `dotbreeze status` Command

- **Author:** Sanath Kumar U
- **Date:** 2026-12-14

## Overview

`dotbreeze status` is a read-only CLI command that reports whether configured dotfile modules are linked, unlinked, broken, or blocked by existing files. It accepts `<modules...>`, `--all`, or no arguments (which opens an interactive module selector in a terminal and errors in non-interactive environments). By default it prints a per-module summary (such as `3/3 linked`) with indicators for broken symlinks and file conflicts. Passing `--verbose` prints per-file source and destination paths, and passing `--json` outputs machine-readable JSON.

## Analysis

### Codebase Reuse & Architecture

The codebase already has the building blocks for `status`:

- `src/cli.ts` and `src/commands/link.ts`: `createProgram()` registers commands via `register*Command(program)` and provides global `-d, --dotfiles <DOTFILES>`. `loadConfig({ dotfilesDir })` and `expandHome` handle configuration loading and `CliError` reporting.
- `src/lib/modules.ts`: `resolveTargetModules(config, dotsArgs, { all })` already handles `<modules...>` validation, deduplication, `--all`, interactive `checkbox` selection, and non-TTY errors. It only needs an optional `promptMessage` parameter so `status` does not prompt `"Select modules to link:"`. `resolveModulePlatformConfig(entry, platform)` resolves platform-specific link maps.
- `src/lib/linker.ts`: `linkModule` already resolves `srcPath`, `destPath`, and compares `resolve(dirname(destPath), readlinkSync(destPath)) === srcPath`. Extracting a shared, read-only `inspectModuleStatus` helper from `linker.ts` prevents drift between `link` and `status`.

### Key Risks & Trade-Offs Identified

1. **Interactive Mode vs. `--json` / Scripting (Blocker):** Running `dotbreeze status --json` without `<modules...>` or `--all` would trigger an interactive prompt in a TTY (corrupting JSON stdout) or fail in CI. The command must never launch an interactive prompt when `--json` is set—either by requiring `<modules...>`/`--all` with `--json`, or by defaulting `--json` with no arguments to `--all`.
2. **Exit Code Semantics (Major):** It is currently unspecified whether `status` should exit `0` when drift/conflicts exist (like `git status`) or exit non-zero (e.g., `1` for drift/broken/conflict, `2` for usage/non-TTY errors) so scripts can gate on it.
3. **Symlink State Classification & Terminology (Major):** "Broken/dangling" and "file-conflict" need exact definitions. Using `lstatSync` + `existsSync` + `readlinkSync` yields five distinct states:
   - `linked`: `destPath` is a symlink resolving to `srcPath`, and `srcPath` exists.
   - `unlinked`: `destPath` does not exist (`ENOENT`).
   - `broken`: `destPath` is a symlink whose target does not exist (dangling), or `srcPath` is missing.
   - `conflict`: `destPath` exists as a regular file, directory, or a symlink pointing to a different target.
   - `error`: filesystem permission error (e.g., `EACCES`).
4. **Default Output Signal vs. Noise (Inventive Catalyst / Zoom-Out):** Showing only `2/3 linked` forces users to re-run with `--verbose` to see _which_ file failed. Collapsing healthy modules to one line (`3/3 linked`) while surfacing anomalous entries inline (or keeping `--verbose` for all healthy paths) avoids a second command run.
5. **Stable `--json` Schema:** `--verbose` should not change the `--json` schema; `--json` should always emit a consistent structure containing module summaries and per-file entries (`srcPath`, `destPath`, `state`, and `actualTarget` when applicable).

## Goals vs. Non-Goals

- **In-Scope Goals:**
  - `dotbreeze status <modules...>`, `dotbreeze status --all`, and interactive selection when no arguments are given (erroring in non-TTY environments).
  - Per-module summary by default (`X/Y linked`, plus broken/conflict indicators).
  - `--verbose` flag for per-file details (`source -> destination` and state).
  - `--json` flag for machine-readable output.
  - Shared read-only inspection logic with `linker.ts` so counts and rules match `link` 1:1.
- **Out-of-Scope Non-Goals:**
  - Modifying, repairing, or creating symlinks (that remains `dotbreeze link`).
  - Watching filesystem state continuously.
  - Scanning unmanaged files outside configured module entries.

## Alternatives Weighed

- **Default no-argument `dotbreeze status` to `--all` (proposed by Zoom-Out / Inventive Catalyst):** Avoids non-TTY errors and matches `git status`. _Not chosen yet_ because the author requested parity with `dotbreeze link` (interactive picker on no args, error in non-TTY). Worth revisiting for `--json` specifically.
- **Defer `--json` until a concrete consumer exists (proposed by Zoom-Out):** Reduces initial schema maintenance. _Not chosen_ because the author explicitly included `--json` in scope.
- **Separate inspection logic in `status.ts` (rejected):** Would duplicate path-escape checks, platform resolution, and symlink comparison from `src/lib/linker.ts`.

## Key Decisions & Staging for Next Steps

The following decisions are resolved for `/egm-draft`:

1. **Exit codes:** Exit `0` whenever `status` runs successfully (even if modules are unlinked, broken, or conflicted, matching `git status`). Exit non-zero only on usage errors, missing config, unknown modules, or non-interactive no-arg errors.
2. **`--json` without args:** `dotbreeze status --json` without `<modules...>` or `--all` errors immediately (never launches an interactive prompt).
3. **Anomalies in default output:** Broken symlinks and file conflicts are shown inline under the module summary by default; `--verbose` adds all healthy `linked` file paths.
