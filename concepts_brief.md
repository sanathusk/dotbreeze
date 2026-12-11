# `dotbreeze link [DOTS...]` (`TASK-14`)

- **Author:** Sanath Kumar U
- **Date:** 2026-12-11

## Overview

Implement `dotbreeze link [DOTS...]` in `src/commands/link.ts` to match exact module names in `dot.json` (defaulting to all modules when `[DOTS...]` is omitted, and failing fast if a named module is not found) and create symlinks from `<dotfiles>/<module>/` to their configured destinations. The command auto-creates missing parent directories, skips idempotent symlinks, supports `--dry-run` and `--dotfiles`, enforces `depends` checks (failing fast in non-interactive mode unless `--allow-unlinked-dependencies` is passed), and supports a global `--backup` flag that copies existing targets to `<name>.<timestamp>.backup` before overwriting.

## Analysis

Across the Goldfish review lenses, several critical design risks, contradictions, and edge cases were identified:

1. **Idempotency vs. Backup Loop & Atomic Rollback (Blocker)**:
   If `--backup` runs before the idempotency check, every `dotbreeze link --backup` invocation will back up an already-valid symlink. Additionally, if `symlink()` fails after moving/removing the original target, the user is left with no file at the destination.
   - **Resolution**: Check idempotency first—if the destination is already a symlink pointing to the exact expected source, skip it immediately even when `--backup` is passed. Use a collision-safe timestamp/suffix and restore the backup if `symlink()` fails.

2. **Dependency Graph Evaluation Order & Cycles (Major)**:
   If `dotbreeze link **` matches both module `A` and its dependency `B`, processing `A` before `B` will see `B` as unlinked and fail fast in non-interactive mode. Circular `depends` could also cause infinite loops.
   - **Resolution**: Topologically sort matched modules by `depends` before linking, detect cycles (fail fast with the cycle path), and evaluate unlinked `depends` against `(already_linked ∪ planned_to_link)`.

3. **Backup Semantics & Directory Pollution (Major)**:
   With `--backup`, backups are copies of the actual target file/directory (not symlinks) written in-place as `<name>.<timestamp>.backup`. Over time, this can accumulate files in target directories (e.g., `~/.config/`).
   - **Trade-off**: In-place `.backup` files are simple and easy to find, though they have no automatic retention/pruning.

4. **Non-Interactive Diagnostics & Dry-Run Visibility (Major)**:
   - Non-interactive `depends` failures must name the target module, the unlinked dependency, and `--allow-unlinked-dependencies`.
   - `--dry-run` should log every planned action (`CREATE_DIR`, `LINK`, `SKIP_IDEMPOTENT`, `BACKUP`, `OVERWRITE`) with exact paths without mutating disk.
   - Passing an unknown module name in `[DOTS...]` must fail fast with a clear error.

## Goals vs. Non-Goals

- **In-Scope Goals:**
  - Match exact module names in `dot.json` (defaulting to all modules when `[DOTS...]` is omitted).
  - Create symlinks from `<dotfiles>/<module>/` to configured destinations, auto-creating parent directories.
  - Skip idempotent symlinks; fail on conflicts unless `--force` or `--backup` is active.
  - Support global `--backup` flag to copy existing targets to `<name>.<timestamp>.backup` before overwriting.
  - Check `depends` modules; fail fast in non-interactive mode unless `--allow-unlinked-dependencies` is passed.
  - Respect `--dry-run` and `--dotfiles`.
- **Out-of-Scope Non-Goals:**
  - Config-level `auto_create_backup` in `dot.json`.
  - Hardlinks or copy-based linking (`linkType` is removed; symlinks only).
  - Automatic backup retention, pruning, or `dotbreeze restore` command.
  - `dotbreeze unlink` (`TASK-27`).

## Alternatives Weighed

- **Glob pattern matching for `[DOTS...]`**: Rejected by author; exact module name matching is simpler and avoids silent zero-match globs.
- **`auto_create_backup` array in `dot.json` (`on_force_link_only`, `on_link`)**: Rejected by author in favor of a simpler global `--backup` CLI flag.
- **`--allow-unlinked-dependents` flag name**: Rejected by author; renamed to `--allow-unlinked-dependencies` to match `depends` terminology.
- **Segregated backup directory vs. in-place `<name>.<timestamp>.backup`**: Author specified in-place `<name>.<timestamp>.backup` in the destination folder.

## Key Decisions & Staging for Next Steps

- `[DOTS...]` matches **exact module names** in `dot.json` (defaults to all modules when omitted; fails fast on unknown names).
- Non-interactive `depends` check **fails fast** with a non-zero exit code unless `--allow-unlinked-dependencies` is passed.
- Global `--backup` flag creates a **copy of the actual file/directory** at `<name>.<timestamp>.backup` in the destination folder (independent of `--force`).
- Idempotency check runs **before** `--backup` or `--force`; if `symlink()` fails after backup, roll back the target.
- Matched modules are **topologically sorted** by `depends` with cycle detection.
