# EGM-Lite Checklist: Multi-Platform Selectors in `dot.json`

**Spec Review Status:** Verified [✅ LGTM]
**Baseline Commit:** `b276d2c` (pre-existing untracked: `egm_lite_checklist.md`, `todo.md`)

## Tasks

- [x] [`src/lib/modules.ts`](file:///Users/sanath/git_views_sanath/dotbreeze/src/lib/modules.ts#L5-L185): Add platform selector parsing, validation, matching, and canonicalization helpers:
  - **Valid grammar:** exact lowercase OS keys (`darwin`, `linux`, `windows`), `all`, `|`-delimited distinct OS keys with no whitespace (`darwin|linux`, `darwin|linux|windows` at specificity 3), or single-OS negation (`!darwin`, `!linux`, `!windows`).
  - **Rejected:** `!darwin|linux`, `darwin|!linux`, `!(darwin|linux)`, `!!windows`, uppercase/whitespace variants (`Darwin`, `darwin | linux`), `all` inside `|`, `!all`, duplicate OS names (`darwin|darwin`), unknown OS names (`freebsd`), and trailing/leading pipes (`darwin|`).
  - **Canonicalization:** Sort `|`-delimited OS names in `darwin`, `linux`, `windows` order (`linux|darwin` → `darwin|linux`).
  - Update `validatePlatform` to validate and return the canonical selector string.
  - Update `resolveModulePlatformConfig` to merge matching blocks in this exact deterministic order:
    1. Top-level (`links`, `depends`, `installs`)
    2. Specificity 3: `all`, then `darwin|linux|windows`
    3. Specificity 2: `!<os>` negation blocks before `|`-selectors, then lexicographical order of canonical selector (`darwin|linux` < `darwin|windows` < `linux|windows`)
    4. Specificity 1: exact OS key (`darwin`, `linux`, `windows`)
- [x] [`src/config/schema.ts`](file:///Users/sanath/git_views_sanath/dotbreeze/src/config/schema.ts#L1-L86): Update `dotfileEntryConfigSchema` to accept valid platform selector keys while keeping `links`, `installs` (`z.array(z.string())`), and `depends` as distinct top-level capability fields, rejecting unknown non-selector keys (`freebsd`, `foo`), and rejecting duplicate canonical selectors within the same module (e.g. both `linux|darwin` and `darwin|linux`). Verify `generateDotJsonSchema()` (`z.toJSONSchema`) preserves selector key pattern validation and strictness in the emitted JSON Schema.
- [x] [`src/commands/import.ts`](file:///Users/sanath/git_views_sanath/dotbreeze/src/commands/import.ts#L40-L80): Update `getTargetLinks`, `setTargetLink`, and `--platform` option description so `dotbreeze import --platform` canonicalizes valid compound and negated platform selectors before both lookup and write (so `linux|darwin` and `darwin|linux` always target `modules.<name>.darwin|linux.links`).
- [x] [`schemas/dot.schema.json`](file:///Users/sanath/git_views_sanath/dotbreeze/schemas/dot.schema.json): Regenerate JSON Schema from `dotbreezeConfigSchema` via [`scripts/generate-schema.ts`](file:///Users/sanath/git_views_sanath/dotbreeze/scripts/generate-schema.ts) and confirm selector key pattern validation and strictness are present in the output.
- [x] Tests (`tests/`): Add unit tests covering:
  - Selector validation (all valid forms + rejected edge cases: `freebsd`, `darwin|`, `darwin|darwin`, `!all`, `all|darwin`, `!darwin|linux`, `darwin|!linux`, `!(darwin|linux)`, `!!windows`, `Darwin`, `darwin | linux`).
  - Canonicalization (`linux|darwin` → `darwin|linux`).
  - `resolveModulePlatformConfig` deterministic specificity and tie-breaking order (`top-level` → `all` → `darwin|linux|windows` → `!<os>` → sorted `|`-selectors → exact OS key), link overrides, and `depends`/`installs` deduplication.
  - `dotfileEntryConfigSchema` accepting compound/negated keys, rejecting invalid/unknown keys (`freebsd`, `foo`), and rejecting duplicate canonical selectors (`linux|darwin` + `darwin|linux`).
  - [`tests/commands/import.test.ts`](file:///Users/sanath/git_views_sanath/dotbreeze/tests/commands/import.test.ts): `--platform` with `linux|darwin` (written canonically as `darwin|linux`) and `!windows`, plus invalid selector error handling.
- [x] Run test suite and schema generation check to verify all changes pass.

## Pre-Review Exclusions & Accepted Decisions

- `installs` remains `z.array(z.string())` (single string form explicitly excluded by user).

## Unverified Blind-Spot Risks & Deferred Empirical Tests

- **`[⏳ ACK]`** Exact tie-breaking rules from the [Rotz OS-specific configuration docs](https://volllly.github.io/rotz/docs/configuration/os-specific-configuration) for overlapping equal-specificity selectors (e.g. `darwin|linux` vs `!windows` or `darwin|windows`) could not be fetched directly. The deterministic order defined in Task 1 and unit tests in Task 5 cover this contract.

---

### 🔍 Assumption Lifecycle Legend:

- `[⚠️ UNVERIFIED]`: Siloed external contract. Requires indisputable evidence to verify.
- `[⏳ ACK]`: Acknowledged assumption. Factual evidence unavailable; risk accepted and opaque-box empirical test strictly scheduled.
