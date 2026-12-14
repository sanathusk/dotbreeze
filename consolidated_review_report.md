# Consolidated Review Report: `design_draft.md`

## Prioritized Action Items

### 🔴 Blockers

1. **Add a "Risks & Mitigations" section to `FeatureRange`**
   - _Citation:_ [design_draft.md](file:///Users/sanath/git_views_sanath/dotbreeze/design_draft.md) (`## Technical Plan` / `## Alternatives Considered`, lines 30–83)
   - _Action:_ Add a dedicated `## Risks & Mitigations` section in `FeatureRange` covering failure modes (broken/circular symlinks, `EACCES` permission errors, partial module failures) and constraints.

### 🟡 Majors

1. **Define exact `inspectModuleStatus` state-classification precedence and canonicalization**
   - _Citation:_ [design_draft.md](file:///Users/sanath/git_views_sanath/dotbreeze/design_draft.md) (`### Component Changes`, item 3, lines 57–64; `## Detailed Implementation`, item 2, lines 89–95)
   - _Action:_ Specify the exact evaluation order (e.g., `lstatSync(destPath)` first, then `srcPath` check) to resolve overlaps between `broken` and `conflict` (dangling symlink to wrong target) and `unlinked` vs `broken` (missing `destPath` + missing `srcPath`), plus how parent-directory symlinks (e.g., `/var` vs `/private/var`), root-escape checks, `error` strings, and `actualTarget` are handled.
2. **Document the `--json` output schema**
   - _Citation:_ [design_draft.md](file:///Users/sanath/git_views_sanath/dotbreeze/design_draft.md) (`## Goals`, line 20; `### Component Changes`, item 4, line 69)
   - _Action:_ Define the exact JSON field names, types, `state` enum values, and `actualTarget` null/omission rules, or drop the uncalibrated "stable" claim.
3. **Specify text output format and `CliError` messages in `src/commands/status.ts`**
   - _Citation:_ [design_draft.md](file:///Users/sanath/git_views_sanath/dotbreeze/design_draft.md) (`## Detailed Implementation`, item 3, lines 96–105)
   - _Action:_ Specify the formatting for inline `broken`/`conflict`/`error` entries and `--verbose` lines, plus `CliError` messages for `!loaded.exists` and `--json` without `<modules...>`/`--all`.
4. **Resolve unused `ModuleStatusSummary` type reference**
   - _Citation:_ [design_draft.md](file:///Users/sanath/git_views_sanath/dotbreeze/design_draft.md) (`## Detailed Implementation`, item 2, lines 90–94)
   - _Action:_ Remove `ModuleStatusSummary` from line 90 or define it alongside `LinkEntryState`, `LinkEntryStatus`, and `ModuleStatusReport`.

### 🟢 Nits

1. Standardize terminology: use "broken symlinks" instead of "broken/dangling symlinks" (line 18), drop "healthy" before `` `linked` `` (line 114), and use `*Rejected:*` instead of `*Rejected by author:* The author prefers...` (lines 76, 79, 82).
2. Refine Alternative 2's rejection rationale (lines 77–79) to state the concrete trade-off instead of circularly citing scope.
3. Clarify test scope on line 111 ("command tests" instead of "unit/integration tests") and optionally group `## Detailed Implementation` into incremental phases.

---

## Traceability Matrix

| Consolidated Item                                               | Source Stage(s) & Reviewer(s)                                                                                                                                            |
| :-------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 🔴 Blocker 1: Add Risks & Mitigations                           | Stage 7 (`egm-design` Blocker 1, `egm-structural` Major 1)                                                                                                               |
| 🟡 Major 1: `inspectModuleStatus` precedence & canonicalization | Stage 6 (`egm-comprehension` Nit 2–3), Stage 7 (`egm-design` Major 2), Stage 9 (`egm-implementation-readiness` Major 1)                                                  |
| 🟡 Major 2: Document `--json` schema                            | Stage 7 (`egm-design` Major 3, `egm-style` Nit 1)                                                                                                                        |
| 🟡 Major 3: Text format & `CliError` messages                   | Stage 9 (`egm-implementation-readiness` Major 2)                                                                                                                         |
| 🟡 Major 4: Unused `ModuleStatusSummary`                        | Stage 5 (`egm-zoom-out` Nit 1), Stage 6 (`egm-comprehension` Nit 1), Stage 8 (`egm-zoom-out` Nit 1), Stage 9 (`egm-implementation-readiness` Major 1, `egm-style` Nit 1) |
| 🟢 Nit 1–3: Style, rationale, test scope, phasing               | Stage 7 (`egm-design` Nit 4, `egm-style` Nit 2–3), Stage 9 (`egm-implementation-readiness` Nit 3, `egm-style` Nit 2–3)                                                   |
