import { homedir } from "node:os";
import { join, resolve } from "node:path";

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
