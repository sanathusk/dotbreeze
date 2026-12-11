# utils

## Overview

Shared filesystem path and package metadata utilities for `dotbreeze`.

## Interface

- `[path.ts:expandHome]` - Expands a leading `~`, `~/`, or `~\` to `home` (default `homedir()`) and resolves the resulting path.
- `[version.ts:getPackageVersion]` - Reads and validates the `version` field from `package.json` (defaulting to `../../package.json` relative to `import.meta.url`).

## Invariants

- `[path.ts:expandHome]` - Always returns an absolute resolved path via `path.resolve`.
- `[version.ts:getPackageVersion]` - Throws an `Error` if `package.json` is missing a non-empty string `version` field.

## Side Effects

- `[version.ts:getPackageVersion]` - Reads `package.json` from disk via `readFileSync`.

## Verification

- Run: `bun test`
