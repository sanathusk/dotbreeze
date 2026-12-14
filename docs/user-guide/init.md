# `dotbreeze init`

Initialize a dotfiles repository, set up Git (with an optional remote), and create a starter `dot.json` configuration file.

## Usage

```sh
dotbreeze init [REPO] [options]
```

- **`dotbreeze init`**: Creates the dotfiles directory (if missing), initializes a Git repository, and writes a starter `dot.json`.
- **`dotbreeze init <REPO>`**: Also adds `<REPO>` as the `origin` Git remote.

## Options

| Flag                        | Description                                                                       |
| :-------------------------- | :-------------------------------------------------------------------------------- |
| `-f, --force`               | Overwrite an existing `dot.json` if present.                                      |
| `-b, --backup`              | Back up an existing `dot.json` to `<name>.<timestamp>.backup` before overwriting. |
| `-d, --dotfiles <DOTFILES>` | Path to the dotfiles directory (global option).                                   |
| `-r, --dry-run`             | Preview actions without modifying the filesystem (global option).                 |

## Examples

```sh
# Initialize in the default dotfiles directory
dotbreeze init

# Initialize with a remote repository
dotbreeze init https://github.com/example/dotfiles.git

# Preview initialization without making changes
dotbreeze init --dry-run
```
