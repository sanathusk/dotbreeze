import { readFileSync } from "node:fs";

const DEFAULT_PACKAGE_JSON_URL = new URL("../../package.json", import.meta.url);

/**
 * Reads and validates the package version from package.json without hardcoding it.
 */
export function getPackageVersion(packageJsonPath: string | URL = DEFAULT_PACKAGE_JSON_URL): string {
  const raw = readFileSync(packageJsonPath, "utf8");
  const parsed: unknown = JSON.parse(raw);

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("version" in parsed) ||
    typeof parsed.version !== "string" ||
    parsed.version.trim().length === 0
  ) {
    throw new Error("Missing or invalid 'version' field in package.json");
  }

  return parsed.version.trim();
}
