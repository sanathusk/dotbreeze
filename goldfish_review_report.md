# Goldfish Review Resolution Report (Stage 7)

| Finding                                                                | Classification | Resolution                                                                                                 |
| :--------------------------------------------------------------------- | :------------- | :--------------------------------------------------------------------------------------------------------- |
| Missing `## Risks & Mitigations` section (Blocker)                     | `PROPOSE FIX`  | Added `## Risks & Mitigations` covering Windows symlink privileges, partial-run state, and path traversal. |
| `command` field not in `dot.schema.json` (Major)                       | `PROPOSE FIX`  | Removed `command` reference; uses module name (or `installs` entries) for `which`/`where` check.           |
| Broken foreign symlink during `--backup` (Major)                       | `PROPOSE FIX`  | Specified fallback: copy the symlink itself to `.backup` and warn on `ENOENT`.                             |
| `--backup` vs. `--force` contradiction in Overview/CLI/Testing (Major) | `PROPOSE FIX`  | Clarified that conflicts fail unless `--force` is passed, and `--backup` applies when used with `--force`. |
| Platform override merge order & `Open Questions` phrasing (Nit)        | `PROPOSE FIX`  | Specified `top-level + all + OS-specific` precedence and simplified `Open Questions` to `None.`.           |
