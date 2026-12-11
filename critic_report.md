# Stage 7: Critic Review

## Design Critic Findings

1. **Blocker — Missing `Risks & Mitigations` section (Standard Compliance Gap)**
   - **Affected Scope:** `design_draft.md` vs. `feature-spec-standard.md` ("Risks & Limits").
   - **Finding & Recommendation:** The spec omits a dedicated `## Risks & Mitigations` section. Add one covering failure modes such as Windows symlink permission requirements, partial-run state if linking fails partway through a dependency-ordered batch, and path traversal/escaping `<dotfiles>/<module>/`.

2. **Major — `command` field referenced in spec does not exist in `dot.schema.json`**
   - **Affected Scope:** `design_draft.md` (`Dependency state definitions` and `Rollout & Migration`) vs. `schemas/dot.schema.json`.
   - **Finding & Recommendation:** `dot.schema.json` defines `links`, `installs`, and `depends` on module objects, but has no `command` property. Either remove the `command` reference (and rely on module name / `installs`) or explicitly add `command` to `dot.schema.json` and update `Rollout & Migration`.

3. **Major — Dereferencing a broken foreign symlink during `--backup` is unhandled**
   - **Affected Scope:** `design_draft.md` (`Backup & Rollback`).
   - **Finding & Recommendation:** If `<name>` is a dangling/broken foreign symlink, dereferencing it will fail (`ENOENT`). Specify the fallback behavior (e.g., copy the symlink itself or warn and remove without dereferencing).

4. **Nit — Platform override merge/precedence rules are underspecified**
   - **Affected Scope:** `design_draft.md` (`Module & Platform Resolution`).
   - **Finding & Recommendation:** State the exact precedence/merge order for top-level, `all`, and OS-specific `links`/`depends` blocks.

## Structural Findings

1. **Major — Missing Required Section: `Risks & Mitigations` (`Risks & Limits`)**
   - **Affected Scope:** Document structure.
   - **Finding & Recommendation:** `feature-spec-standard.md` mandates a dedicated `Risks & Mitigations` section calling out constraints, failure modes, security implications, and scalability limits.

## Style Findings

1. **Major — `Overview` vs. `Idempotent Linking, Backup & Rollback` contradiction**
   - **Finding & Recommendation:** `Overview` says `"fails on conflicting files unless --force or --backup is passed"`, which contradicts `"--backup does not imply --force"`. Clarify that conflicts fail unless `--force` is passed.

2. **Major — `Key Components & File Changes §1` & `Testing & Verification` omit `--force` requirement for `--backup`**
   - **Finding & Recommendation:** Clarify `"when used with --force"` in both places.

3. **Nit — `Open Questions` process meta-commentary**
   - **Finding & Recommendation:** Replace `"None remaining for TASK-14 design drafting; ready for Goldfish review and implementation planning."` with `"None."`
