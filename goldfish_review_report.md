# Goldfish Annotated Review Report

**Target:** `design_draft.md` (`full file`)

## Prioritized Findings & AI Suggestions

### [Issue 1] [`egm-design`, `egm-structural`] - Severity: Blocker

-   **Affected Scope:** [design_draft.md#L30-L83](file:///Users/sanath/git_views_sanath/dotbreeze/design_draft.md#L30-L83) (`## Technical Plan` / `## Alternatives Considered`)
-   **Discrepancy Description:** Missing `## Risks & Mitigations` section in `FeatureRange`.
-   **Rationale:** `feature-spec-standard.md` requires the specification to explicitly call out constraints, failure modes, and mitigations.
-   _**AI Suggestion:**_ `PROPOSE FIX`
-   _**Justification:**_ Adding a concise `## Risks & Mitigations` section documents how `status` handles broken/circular symlinks, `EACCES` permission errors, and partial module failures.
-   _**Proposed Edit:**_
    -   Location: After `## Technical Plan` (before `## Alternatives Considered`)
    -   Change: Insert `## Risks & Mitigations` covering `EACCES` permission errors, circular/dangling symlinks, and parent-directory symlink canonicalization.

### [Issue 2] [`egm-design`, `egm-implementation-readiness`, `egm-comprehension`] - Severity: Major

-   **Affected Scope:** [design_draft.md#L57-L64](file:///Users/sanath/git_views_sanath/dotbreeze/design_draft.md#L57-L64) (`### Component Changes`, item 3) & [design_draft.md#L89-L95](file:///Users/sanath/git_views_sanath/dotbreeze/design_draft.md#L89-L95) (`## Detailed Implementation`, item 2)
-   **Discrepancy Description:** Ambiguous precedence and edge cases in `inspectModuleStatus` classification rules.
-   **Rationale:** Dangling symlinks pointing to a different target, missing `srcPath` + missing `destPath`, root-escape checks, `error` strings, and `actualTarget` population need an explicit evaluation order.
-   _**AI Suggestion:**_ `PROPOSE FIX`
-   _**Justification:**_ Specifying the exact evaluation order (1. root-escape check -> `error`, 2. `lstatSync(destPath)` `ENOENT` -> `unlinked`, 3. `lstatSync` other error -> `error`, 4. symlink check + `existsSync(destPath)` + `srcPath` comparison -> `linked` / `broken` / `conflict`, 5. non-symlink -> `conflict`) removes all ambiguity.
-   _**Proposed Edit:**_
    -   Location: `### Component Changes` item 3 and `## Detailed Implementation` item 2
    -   Change: Add the explicit 5-step evaluation order and `actualTarget` / `error` field rules.

### [Issue 3] [`egm-design`, `egm-style`] - Severity: Major

-   **Affected Scope:** [design_draft.md#L20](file:///Users/sanath/git_views_sanath/dotbreeze/design_draft.md#L20) (`## Goals`) & [design_draft.md#L69](file:///Users/sanath/git_views_sanath/dotbreeze/design_draft.md#L69) (`### Component Changes`, item 4)
-   **Discrepancy Description:** `--json` commits to a "stable" schema without defining the schema.
-   **Rationale:** Downstream consumers need exact field names, types, and `actualTarget` omission/null rules.
-   _**AI Suggestion:**_ `PROPOSE FIX`
-   _**Justification:**_ Documenting the exact `{ modules: ModuleStatusReport[] }` JSON structure in `### Component Changes` item 4 makes the contract explicit.
-   _**Proposed Edit:**_
    -   Location: `### Component Changes` item 4
    -   Change: Add the exact JSON schema example and note that `actualTarget` and `error` are omitted when not applicable.

### [Issue 4] [`egm-implementation-readiness`] - Severity: Major

-   **Affected Scope:** [design_draft.md#L96-L105](file:///Users/sanath/git_views_sanath/dotbreeze/design_draft.md#L96-L105) (`## Detailed Implementation`, item 3)
-   **Discrepancy Description:** Text output format for inline anomalies / `--verbose` lines and exact `CliError` messages are unspecified.
-   **Rationale:** Implementer needs concrete formatting and error strings for `!loaded.exists` and `--json` without `<modules...>`/`--all`.
-   _**AI Suggestion:**_ `PROPOSE FIX`
-   _**Justification:**_ Defining the exact text line format (`  [state] srcPath -> destPath`) and `CliError` messages prevents guesswork.
-   _**Proposed Edit:**_
    -   Location: `## Detailed Implementation` item 3
    -   Change: Specify text line format and `CliError` messages.

### [Issue 5] [`egm-zoom-out`, `egm-comprehension`, `egm-implementation-readiness`, `egm-style`] - Severity: Major

-   **Affected Scope:** [design_draft.md#L90-L94](file:///Users/sanath/git_views_sanath/dotbreeze/design_draft.md#L90-L94) (`## Detailed Implementation`, item 2)
-   **Discrepancy Description:** `ModuleStatusSummary` is listed on line 90 but never defined.
-   **Rationale:** Unused type name creates confusion.
-   _**AI Suggestion:**_ `PROPOSE FIX`
-   _**Justification:**_ Remove `ModuleStatusSummary` from line 90.
-   _**Proposed Edit:**_
    -   Location: `## Detailed Implementation` item 2, line 90
    -   Change: Remove `ModuleStatusSummary` from the type list.

### [Issue 6] [`egm-style`, `egm-design`] - Severity: Nit

-   **Affected Scope:** [design_draft.md#L18](file:///Users/sanath/git_views_sanath/dotbreeze/design_draft.md#L18), [design_draft.md#L76-L82](file:///Users/sanath/git_views_sanath/dotbreeze/design_draft.md#L76-L82), [design_draft.md#L111-L114](file:///Users/sanath/git_views_sanath/dotbreeze/design_draft.md#L111-L114)
-   **Discrepancy Description:** Minor style nits ("broken/dangling symlinks", "_Rejected by author:_ The author prefers...", "unit/integration tests", "healthy `linked` entries").
-   **Rationale:** Tightening wording improves consistency.
-   _**AI Suggestion:**_ `PROPOSE FIX`
-   _**Justification:**_ Quick, low-risk wording cleanups.
-   _**Proposed Edit:**_
    -   Location: Lines 18, 76–82, 111–114
    -   Change: Standardize on "broken symlinks", "_Rejected:_", "command tests", and "`linked` entries".
