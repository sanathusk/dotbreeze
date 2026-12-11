# `dotbreeze link [DOTS...]` (`TASK-14`)

- **Author:** Sanath Kumar U
- **Date:** 2026-12-11
- **Status:** Draft

## The Problem

Users managing dotfiles with `dotbreeze` need a reliable way to symlink their configured modules from `<dotfiles>/<module>/` into their target locations on disk. Today, `dotbreeze` lacks a `link` command, forcing users to create symlinks manually or rely on ad-hoc scripts that do not respect `dot.json` module definitions, platform-specific overrides, or `depends` relationships. Manual linking also risks accidentally overwriting existing configuration files without a backup or leaving partial state when a dependency is missing.

## Overview

`dotbreeze link [DOTS...]` reads module definitions from `dot.json` and creates symlinks from each module's source files (`<dotfiles>/<module>/`) to their configured destination paths. Users can pass one or more exact module names (space-separated, with quotes for names containing spaces), pass `--all` to link all modules, or omit `[DOTS...]` to pick modules interactively from an alphabetically sorted `inquirer` multi-select prompt.

The command is safe by default: it skips symlinks that already point to the expected source, auto-creates missing parent directories, and fails on conflicting files unless `--force` is passed. When `--backup` is used with `--force`, existing target files or directories are copied to `<name>.<timestamp>.backup` in the destination folder before replacement, with rollback if symlink creation fails. Modules with `depends` are topologically sorted and validated so missing or unlinked dependencies are caught early.

## Goals

- **Exact Module Linking**: Match one or more space-separated exact module names in `dot.json` (supporting quoted names with spaces), support `--all` to link all modules, or present an alphabetically sorted `inquirer` multi-select prompt when `[DOTS...]` is omitted (failing fast in non-interactive mode). Fail fast if any unknown module name is passed.
- **Idempotent Symlink Creation**: Create symlinks from `<dotfiles>/<module>/` to configured destinations, auto-creating missing parent directories and skipping symlinks that already point to the expected source.
- **Safe Overwrites & Backups**: Fail on conflicting targets by default; support `--force` to overwrite and global `--backup` to copy existing targets to `<name>.<timestamp>.backup` (with rollback on `symlink()` failure).
- **Dependency Integrity**: Topologically sort matched modules by `depends`, detect cycles, and fail fast in non-interactive mode on unlinked dependencies unless `--allow-unlinked-dependencies` is passed.
- **Operational Visibility**: Support `--dry-run` to preview all planned filesystem actions without mutating disk, and respect `--dotfiles`.

## Non-Goals

- **Glob Pattern Matching**: `[DOTS...]` uses exact module name matching only; glob patterns are out of scope.
- **Non-Symlink Link Types**: Hardlinks and copy-based linking (`linkType`) are not supported; `dotbreeze link` creates symlinks only.
- **Config-Level Backup Policies**: `auto_create_backup` in `dot.json` is out of scope; backups are controlled via the `--backup` CLI flag.
- **Backup Lifecycle Management**: Automatic backup pruning, retention policies, and `dotbreeze restore` are out of scope.
- **Unlinking**: Removing symlinks (`dotbreeze unlink`) is tracked separately in `TASK-27`.

## Technical Plan

### Architecture & Execution Flow

`src/commands/link.ts` acts as a thin CLI adapter that delegates to focused, testable helpers for module resolution, dependency graph validation, and filesystem linking.

```mermaid
flowchart TD
    A["CLI: dotbreeze link [DOTS...]"] --> B["Load & validate dot.json"]
    B --> C["Resolve exact module names (--all, args, or inquirer multi-select)"]
    C -->|Unknown module| ERR1["Fail fast with error"]
    C --> D["Topological sort by depends + cycle check"]
    D -->|Cycle detected| ERR2["Fail fast with cycle path"]
    D --> E["Pre-flight depends check"]
    E -->|Unlinked & !allow-unlinked-dependencies| ERR3["Interactive prompt or non-TTY fail fast"]
    E --> F["Per link entry: check idempotency"]
    F -->|Already points to source| SKIP["Skip (idempotent)"]
    F -->|Conflict & !force & !backup| ERR4["Fail on conflict"]
    F -->|Conflict & backup| BK["Copy target to <name>.<timestamp>.backup"]
    BK --> SYM["Create symlink (rollback backup on error)"]
    F -->|No conflict or force| SYM
```

### Key Components & File Changes

1. **CLI Command (`src/commands/link.ts`)**:
   - Register `dotbreeze link [DOTS...]` with options:
     - `--all`: Link all modules in `dot.json` without prompting.
     - `-f, --force`: Replace conflicting files, symlinks, or directories.
     - `--backup`: Global flag; when used with `--force`, copy existing non-idempotent targets to `<name>.<timestamp>.backup` in the destination folder before overwriting.
     - `--allow-unlinked-dependencies`: Skip prompting/failing when a `depends` module is installed but not yet linked.
     - `--dry-run`: Log planned actions (`CREATE_DIR`, `LINK`, `SKIP_IDEMPOTENT`, `BACKUP`, `OVERWRITE`) without mutating disk.
     - `--dotfiles`: Override the dotfiles root directory.
   - Remove `linkType` / `-l, --link-type` references (symlinks only).

2. **Module & Platform Resolution**:
   - If `[DOTS...]` is provided (one or more space-separated module names, quoted if containing spaces), verify every name exists in `dot.json` `modules`; fail fast on any unknown module name.
   - If `[DOTS...]` is omitted and `--all` is passed, select all modules.
   - If `[DOTS...]` is omitted and `--all` is not passed, present an `inquirer` multi-select list of all module names sorted alphabetically in ascending order (or fail fast in non-interactive mode).
   - Resolve platform-specific `links` and `depends` overrides (`darwin`, `linux`, `windows`, `all`) as defined in [schemas/dot.schema.json](file:///Users/sanath/git_views_sanath/dotbreeze/schemas/dot.schema.json) (merging top-level + `all` + OS-specific overrides, with OS-specific taking precedence) for each selected module, using `<dotfiles>/<module>/` as the source root.

3. **Dependency Graph & Pre-Flight Validation**:
   - Topologically sort selected modules by `depends` so dependencies are linked before dependents. Detect and fail fast on cycles, printing the cycle path.
   - **Dependency state definitions**:
     - _Installed_: Verified by checking if the dependency's module name (or `installs` entries) is on `PATH` using `which` (Unix) or `where` (Windows).
     - _Linked_: All tracked `links` for that dependency module already exist as symlinks pointing to their expected sources.
   - Check `depends` modules not in the current run:
     - If not installed, prompt the user to install dependencies first (or fail fast in non-interactive mode).
     - If installed but unlinked, prompt to link dependencies first or proceed; in non-interactive mode without `--allow-unlinked-dependencies`, fail fast with a non-zero exit code naming the target module, the unlinked dependency, and `--allow-unlinked-dependencies`.

4. **Idempotent Linking, Backup & Rollback**:
   - **Idempotency first**: If the destination is already a symlink pointing to the exact expected source, skip it immediately (even if `--backup` or `--force` is passed).
   - **Parent directories**: Auto-create missing parent directories (`mkdir -p`) before linking.
   - **Backup & Rollback**: `--backup` does **not** imply `--force`; `--backup` without `--force` still fails on conflict. When both `--force` and `--backup` are passed and any existing non-idempotent file, directory, or foreign symlink exists at the destination path (`<name>`), copy the dereferenced target (actual file or directory, not a symlink) to `<name>.<timestamp>.backup` using `yyyy-mm-dd-hh-mm-ss` format (with an incremental suffix if a collision occurs within the same second) before removing/replacing `<name>`. If a foreign symlink is dangling/broken (`ENOENT` on dereference), copy the symlink itself to `.backup` and warn. If `symlink()` fails after backup, restore the backup to `<name>` before surfacing the error.

## Alternatives Considered

- **Glob pattern matching for `[DOTS...]` vs. exact module names**:
  - _Alternative_: Support glob patterns (e.g., `zsh*`, default `**`) when matching module names in `dot.json`.
  - _Why rejected_: Exact module name matching is simpler, avoids silent zero-match globs, and fails fast on typos.
- **Defaulting to all modules when `[DOTS...]` is omitted vs. `--all` + interactive multi-select**:
  - _Alternative_: Link all modules in `dot.json` whenever `[DOTS...]` is omitted.
  - _Why rejected_: Linking all modules by default has a high blast radius and risks accidental linking; requiring `--all` or an interactive `inquirer` multi-select prompt makes bulk linking explicit.
- **`auto_create_backup` config array in `dot.json` vs. `--backup` CLI flag**:
  - _Alternative_: Add `auto_create_backup: ["on_force_link_only", "on_link"]` to `dot.json`.
  - _Why rejected_: Coupling declarative config to CLI flags introduces precedence ambiguity and risks silent overwrites without `--force`; a global `--backup` flag is simpler and explicit.
- **Segregated backup directory vs. in-place `<name>.<timestamp>.backup`**:
  - _Alternative_: Store backups in a central directory such as `~/.local/share/dotbreeze/backups/<timestamp>/`.
  - _Why rejected_: In-place `<name>.<timestamp>.backup` files are simpler to locate and inspect; a segregated store can be revisited later if directory pollution becomes an issue.
- **`--allow-unlinked-dependents` vs. `--allow-unlinked-dependencies`**:
  - _Alternative_: Name the flag `--allow-unlinked-dependents`.
  - _Why rejected_: Modules listed in `depends` are _dependencies_, not _dependents_; `--allow-unlinked-dependencies` matches the `depends` terminology.

## Testing & Verification

- **Unit & Integration Tests**:
  - Exact module name matching (single, multiple space-separated, quoted names with spaces, unknown module name error).
  - `--all` flag vs. omitted `[DOTS...]` interactive `inquirer` multi-select (sorted ascending) vs. non-interactive fail-fast.
  - Idempotent symlink skipping (including when `--backup` or `--force` is passed).
  - Parent directory auto-creation (`mkdir -p`).
  - Conflict handling: fail without `--force`, overwrite with `--force`, copy actual file/directory to `<name>.<timestamp>.backup` with `--force --backup`, and rollback if `symlink()` fails.
  - Topological `depends` sorting, cycle detection, and `--allow-unlinked-dependencies` in non-interactive mode.
  - `--dry-run` (verifies zero filesystem mutations) and `--dotfiles` override.

## Rollout & Migration

- No `dot.json` schema migration is required (`auto_create_backup` was not added).
- `linkType` / `-l, --link-type` is removed; `dotbreeze link` creates symlinks only.
- Existing non-interactive scripts that link partial module sets with unlinked `depends` must pass `--allow-unlinked-dependencies` or link dependencies first.

## Risks & Mitigations

- **Windows Symlink Privileges**: Creating symlinks on Windows may fail without Developer Mode or Administrator privileges (`EPERM`). _Mitigation_: Surface an actionable error message instructing the user to enable Developer Mode or run with elevated privileges.
- **Partial-Run State**: If linking fails mid-batch across multiple modules, earlier modules remain linked. _Mitigation_: Topological sorting ensures dependencies are linked first, and `--backup` rollback restores any displaced target if `symlink()` fails.
- **Path Traversal**: A misconfigured `links` entry could reference sources outside `<dotfiles>/<module>/`. _Mitigation_: Resolve and validate source paths against `<dotfiles>/<module>/` before linking.

## Open Questions

- None.

## Detailed Implementation Plan

### 1. Module & Platform Resolution (`src/lib/modules.ts` or helper)

- Load and validate `dot.json` using the existing Zod config loader.
- Implement `resolveTargetModules(config, dotsArgs, { all, isInteractive })`:
  - If `dotsArgs.length > 0`: verify every exact module name exists in `config.modules`; throw a clear error listing any unknown names.
  - Else if `all`: return all module names from `config.modules`.
  - Else if `isInteractive`: prompt with `inquirer` checkbox (multi-select) using `Object.keys(config.modules).sort()` in ascending alphabetical order.
  - Else: fail fast with a non-zero exit code instructing the user to pass module names or `--all`.
- Implement `resolveModulePlatformConfig(moduleConfig, platform)` merging `top-level` + `all` + OS-specific (`darwin` | `linux` | `windows`) `links` and `depends`.

### 2. Dependency Graph & Pre-Flight Validation (`src/lib/depends.ts`)

- Topologically sort selected modules by `depends`; detect cycles and fail fast with the cycle path.
- For any `depends` module not in the current run:
  - Check **installed** state via `which` (Unix) / `where` (Windows) on module name or `installs` entries.
  - Check **linked** state by verifying all resolved `links` for that dependency already point to their expected sources.
  - If unlinked and `!allowUnlinkedDependencies`: prompt in interactive mode, or fail fast in non-interactive mode naming the target module, unlinked dependency, and `--allow-unlinked-dependencies`.

### 3. Idempotent Linking, Backup & Rollback (`src/lib/linker.ts`)

- Resolve each `links` entry source against `<dotfiles>/<module>/` and validate it does not escape the module root.
- **Idempotency check first**: if destination is already a symlink pointing to the exact expected source, log `SKIP_IDEMPOTENT` and continue.
- Auto-create missing parent directories (`mkdir -p`) unless `--dry-run`.
- If destination exists (non-idempotent file, directory, or foreign symlink):
  - Fail if `!force`.
  - If `force && backup`: copy dereferenced target (or symlink itself if `ENOENT` on dangling symlink, with warning) to `<name>.<yyyy-mm-dd-hh-mm-ss>.backup` (incrementing `.1`, `.2` on same-second collision).
  - Remove destination and create symlink; if `symlink()` fails after backup, restore the `.backup` to `<name>` before rethrowing.
- Respect `--dry-run` by logging planned actions (`CREATE_DIR`, `LINK`, `SKIP_IDEMPOTENT`, `BACKUP`, `OVERWRITE`) without mutating disk.

### 4. CLI Command Registration (`src/commands/link.ts` & `src/index.ts`)

- Register `dotbreeze link [DOTS...]` with `--all`, `-f, --force`, `--backup`, `--allow-unlinked-dependencies`, `--dry-run`, and `--dotfiles`.
- Wire `src/commands/link.ts` to the helpers above and register it in `src/index.ts`.

### 5. Tests (`tests/link.test.ts`)

- Cover exact module matching, `--all`, non-interactive fail-fast, topological `depends` sorting, cycle detection, `--allow-unlinked-dependencies`, idempotent skipping, `--force`, `--force --backup` (including dangling symlinks and rollback), and `--dry-run`.
