# Stage 6: Comprehension Test

## Feature Spec Paraphrase

This document proposes adding a `dotbreeze link [DOTS...]` command (`TASK-14`) to create symlinks from module source directories (`<dotfiles>/<module>/`) to destination paths defined in `dot.json`. Users can specify exact module names, pass `--all` to link every module, or omit arguments to choose from an alphabetically sorted `inquirer` multi-select prompt (failing fast in non-interactive mode). The command auto-creates missing parent directories, skips symlinks that already point to the expected source, and fails on conflicting targets unless `--force` or `--backup` is passed (where `--backup` copies the existing target to `<name>.<timestamp>.backup` and rolls back if `symlink()` fails). It also topologically sorts selected modules by `depends`, detects cycles, and validates unlinked dependencies unless `--allow-unlinked-dependencies` is provided.

## Detailed Implementation Plan Paraphrase

DetailedRange is N/A.

## Comprehension Gaps, Undefined Terms, and Ambiguities

1. **Major — Undefined Term / Assumed Knowledge (`installed` vs. `linked` in Section 3)**:
   - The document states: "If not installed, prompt the user to install dependencies first..." and "If installed but unlinked, prompt to link dependencies first or proceed...".
   - It is unclear what "installed" means for a `dotbreeze` module versus "linked", and how `dotbreeze` determines whether a module is installed or linked.

2. **Major — Ambiguity in `--backup` + `--force` interaction and foreign symlink backup (Section 4)**:
   - It is unclear what happens if a foreign symlink is backed up: does "copy the actual file or directory (not a symlink)" mean dereferencing the symlink target, or something else? What if the foreign symlink is broken/dangling?
   - Also, it is not explicitly stated whether `--backup` implies `--force` (overwriting after backup) or if `--backup` without `--force` still fails on conflict.

3. **Nit — Undefined Term (`dot.json` schema / `links` / `depends` structure)**:
   - `dot.json`, `modules`, `links`, and `depends` (including platform-specific overrides `darwin`, `linux`, `windows`, `all`) are referenced throughout without a brief inline example or link to a schema/reference.

4. **Nit — Ambiguity in `<timestamp>` format and collision-safe suffix**:
   - `<name>.<timestamp>.backup` mentions "(using a collision-safe timestamp/suffix)", but does not specify the timestamp format or how collisions are resolved.
