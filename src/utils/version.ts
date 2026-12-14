import { readFileSync } from "node:fs";
import { z } from "zod";
import pkg from "../../package.json" with { type: "json" };

const packageJsonSchema = z.object({
  version: z.string().trim().min(1),
});

/**
 * Reads and validates the package version from package.json without hardcoding it.
 */
export function getPackageVersion(packageJsonPath?: string | URL): string {
  const parsed: unknown =
    packageJsonPath === undefined ? pkg : JSON.parse(readFileSync(packageJsonPath, "utf8"));

  const result = packageJsonSchema.safeParse(parsed);
  if (!result.success) {
    throw new Error("Missing or invalid 'version' field in package.json");
  }

  return result.data.version;
}
