import { readFileSync } from "node:fs";
import { z } from "zod";

const DEFAULT_PACKAGE_JSON_URL = new URL("../../package.json", import.meta.url);

const packageJsonSchema = z.object({
  version: z.string().trim().min(1),
});

/**
 * Reads and validates the package version from package.json without hardcoding it.
 */
export function getPackageVersion(
  packageJsonPath: string | URL = DEFAULT_PACKAGE_JSON_URL,
): string {
  const raw = readFileSync(packageJsonPath, "utf8");
  const parsed: unknown = JSON.parse(raw);

  const result = packageJsonSchema.safeParse(parsed);
  if (!result.success) {
    throw new Error("Missing or invalid 'version' field in package.json");
  }

  return result.data.version;
}
