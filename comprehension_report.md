# Stage 6: Comprehension Test

**What this proposes**
This document proposes adding a read-only `dotbreeze status` CLI command that reports whether configured dotfile modules are `linked`, `unlinked`, `broken`, `conflict`, or `error`. It supports specifying `<modules...>`, `--all`, or no arguments (which opens an interactive module selector in a TTY and errors in non-interactive environments), and provides `--verbose` for per-file details and `--json` for machine-readable output (which errors immediately if no `<modules...>` or `--all` is given). It exits `0` on any successful status run—even when anomalies are found—and shares read-only path-resolution and symlink-inspection logic with `src/lib/linker.ts`.

**How the existing system works, per this document**
Per this document, `dotbreeze` currently has a `dotbreeze link` command registered in `src/cli.ts`, config loading via `loadConfig`, module selection via `resolveTargetModules` in `src/lib/modules.ts` (which currently hardcodes or defaults to `"Select modules to link:"`), and platform/path/symlink handling in `src/lib/linker.ts` (via `resolveModulePlatformConfig` and existing root-escape and symlink-target comparison logic). Currently, there is no command to inspect link status without manually checking destination directories.

### Comprehension Findings

1. **Severity**: Nit
   **Affected Scope**: Detailed Implementation, item 2 (`src/lib/linker.ts`), line 90
   **Discrepancy Description & Rationale**: The document lists `ModuleStatusSummary` among the supporting types to extract (`LinkEntryState`, `LinkEntryStatus`, `ModuleStatusSummary`, `ModuleStatusReport`), but only defines `LinkEntryState`, `LinkEntryStatus`, and `ModuleStatusReport` in lines 92–94. It is unclear what fields `ModuleStatusSummary` contains or how it differs from `ModuleStatusReport`.

2. **Severity**: Nit
   **Affected Scope**: Detailed Implementation, item 2 (`src/lib/linker.ts`), line 90
   **Discrepancy Description & Rationale**: The phrase "root-escape check" is used without defining what constitutes a root escape or how `inspectModuleStatus` reports one (e.g., whether it maps to the `error` state or throws).

3. **Severity**: Nit
   **Affected Scope**: Technical Plan, item 3 (`src/lib/linker.ts`), lines 61–62
   **Discrepancy Description & Rationale**: `unlinked` is defined as "`destPath` does not exist (`ENOENT`)", and `broken` is defined as "`destPath` is a symlink whose resolved target does not exist (`!existsSync(destPath)`), or `srcPath` is missing." If both `destPath` does not exist and `srcPath` is missing, the precedence between `unlinked` and `broken` is not explicitly stated.
