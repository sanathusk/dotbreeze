# Command Conventions (`src/commands`)

All CLI commands exposed by `dotbreeze` **must** be defined inside `src/commands/`.

## Rules

1. **One file per command, matching the exposed command name:**
   - Each exposed subcommand must live in `src/commands/<command-name>.ts` (e.g., `init` → `src/commands/init.ts`, `link` → `src/commands/link.ts`).
2. **No inline command definitions in `src/cli.ts`:**
   - `src/cli.ts` should only configure the root program (name, description, version, global options) and register commands imported from `src/commands/`.
3. **Self-contained command modules:**
   - Each command file should export its Commander `Command` (or a `register<Name>Command(program: Command)` helper) along with its arguments, options, description, and action wiring.
