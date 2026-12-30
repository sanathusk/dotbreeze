import { homedir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";

/**
 * Expands a leading `~` or `~/` to the user's home directory and resolves the path.
 */
export function expandHome(inputPath: string, home: string = homedir()): string {
  if (inputPath === "~") {
    return resolve(home);
  }
  if (inputPath.startsWith("~/") || inputPath.startsWith("~\\")) {
    return resolve(join(home, inputPath.slice(2)));
  }
  return resolve(inputPath);
}

/**
 * Collapses a path inside the user's home directory to a `~/`-prefixed path.
 * Returns the resolved absolute path unchanged if it is outside `home`.
 */
export function collapseHome(inputPath: string, home: string = homedir()): string {
  const resolvedInput = resolve(inputPath);
  const resolvedHome = resolve(home);
  if (resolvedInput === resolvedHome) {
    return "~";
  }
  const rel = relative(resolvedHome, resolvedInput);
  if (rel.length > 0 && !isAbsolute(rel) && rel !== ".." && !rel.startsWith(`..${sep}`)) {
    return `~/${rel.split(sep).join("/")}`;
  }
  return resolvedInput;
}
