# `dotbreeze link`

Symlink configured dotfile modules from your dotfiles directory to their target destinations.

## Usage

```sh
dotbreeze link [DOTS...] [options]
```

- **`dotbreeze link <module1> [module2 ...]`**: Link one or more specific modules.
- **`dotbreeze link --all`**: Link all modules configured in `dot.json` without prompting.
- **`dotbreeze link`** (no arguments): Opens an interactive module selector in a terminal. Errors in non-interactive environments.

## Options

| Flag                            | Description                                                                  |
| :------------------------------ | :--------------------------------------------------------------------------- |
| `--all`                         | Link all modules in `dot.json` without prompting.                            |
| `-f, --force`                   | Replace existing files, symlinks, or directories at the destination.         |
| `-b, --backup`                  | Back up existing targets to `<name>.<timestamp>.backup` before overwriting.  |
| `--allow-unlinked-dependencies` | Allow linking even if dependent modules are not yet linked.                  |
| `-d, --dotfiles <DOTFILES>`     | Path to the dotfiles directory (global option).                              |
| `-r, --dry-run`                 | Preview symlink operations without modifying the filesystem (global option). |

## Examples

```sh
# Link specific modules
dotbreeze link zsh vim

# Link all modules, backing up any existing files at destinations
dotbreeze link --all --backup

# Preview what would be linked without making changes
dotbreeze link --all --dry-run
```
