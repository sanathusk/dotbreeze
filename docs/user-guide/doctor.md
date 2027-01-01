# `dotbreeze doctor`

Diagnose configuration, environment, and module issues in your `dotbreeze` setup without modifying your dotfiles or symlinks.

## Usage

```sh
dotbreeze doctor [options]
```

## Options

| Flag                        | Description                                     |
| :-------------------------- | :---------------------------------------------- |
| `--json`                    | Output diagnostics as structured JSON.          |
| `-d, --dotfiles <DOTFILES>` | Path to the dotfiles directory (global option). |

## What It Checks

- **Dotfiles directory**: Verifies that the target dotfiles directory exists (`error` if missing).
- **Git status (optional)**: Checks whether `git` is available in `PATH` and whether the dotfiles directory is a git repository (`warning` if missing, since `dotbreeze` works without version control).
- **`dot.json` configuration**: Checks that `dot.json` exists (`error`), parses as valid JSON (`error`), includes `$schema` (`warning` if missing), and passes Zod schema validation (`error`).
- **Module & dependency semantics**: Checks for missing source files in `links` (`error`), unknown `depends` references (`error`), and cyclic `depends` references (`error`).
- **Windows symlink capability**: On Windows (`win32`), probes symlink creation in a temporary directory and reports `EPERM` as an `error` with instructions to enable Windows Developer Mode or run as Administrator.

## Output & Exit Codes

- Prints `[ERROR] <CODE>: <message>` and `[WARN] <CODE>: <message>` lines in human-readable mode, or `No issues found.` when clean.
- With `--json`, prints:

```json
{
  "ok": true,
  "diagnostics": [
    {
      "severity": "warning",
      "code": "NOT_A_GIT_REPO",
      "message": "Dotfiles directory /path/to/dotfiles is not a git repository."
    }
  ]
}
```

- Exits with code `1` if any `error`-severity diagnostic is present, and `0` when only warnings or no issues are found.
