# `dotbreeze status`

Inspect the link status of configured dotfile modules without modifying the filesystem.

## Usage

```sh
dotbreeze status [DOTS...] [options]
```

- **`dotbreeze status <module1> [module2 ...]`**: Check one or more specific modules.
- **`dotbreeze status --all`**: Check all modules configured in `dot.json`.
- **`dotbreeze status`** (no arguments): Opens an interactive module selector in a terminal. Errors in non-interactive environments (such as CI or piped input).

## Options

| Flag                        | Description                                                                              |
| :-------------------------- | :--------------------------------------------------------------------------------------- |
| `-a, --all`                 | Check status of all configured modules.                                                  |
| `-v, --verbose`             | Show per-file `source -> destination` details for all entries, including `linked` files. |
| `--json`                    | Output status as JSON (`{ "modules": [...] }`). Requires `<DOTS...>` or `--all`.         |
| `-d, --dotfiles <DOTFILES>` | Path to the dotfiles directory (global option).                                          |

## Output & Link States

By default, `dotbreeze status` prints a summary line per module (`<module>: <linked>/<total> linked`) and lists any anomalous entries (`broken`, `conflict`, `error`) inline:

```text
zsh: 2/4 linked
  [broken] /path/to/dotfiles/zsh/.zprofile -> /home/user/.zprofile (points to /path/to/dotfiles/zsh/.zprofile)
  [conflict] /path/to/dotfiles/zsh/.zshenv -> /home/user/.zshenv
```

Each configured link is classified into one of five states:

- **`linked`**: Destination is a symlink pointing to the expected source file, and the source file exists.
- **`unlinked`**: Destination does not exist.
- **`broken`**: Destination is a dangling symlink, or the source file is missing.
- **`conflict`**: Destination exists as a regular file, directory, or a symlink pointing to a different target.
- **`error`**: Source path escapes the dotfiles root, or a filesystem error (such as `EACCES`) occurred.

## JSON Output

Passing `--json` prints a machine-readable report containing per-module counts and the full `files` array (independent of `--verbose`):

```json
{
  "modules": [
    {
      "module": "vim",
      "total": 1,
      "linked": 1,
      "unlinked": 0,
      "broken": 0,
      "conflict": 0,
      "error": 0,
      "files": [
        {
          "srcPath": "/path/to/dotfiles/vim/.vimrc",
          "destPath": "/home/user/.vimrc",
          "state": "linked"
        }
      ]
    }
  ]
}
```

## Exit Codes

- **`0`**: Command completed successfully (even if modules are unlinked, broken, or have conflicts).
- **Non-zero**: Invalid usage (e.g., `--json` without module names or `--all`), missing `dot.json`, unknown module name, or non-interactive invocation without arguments.
