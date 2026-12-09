import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pkg from "../package.json";
import { getPackageVersion } from "../src/utils/version.ts";

describe("getPackageVersion", () => {
  test("reads the version from package.json", () => {
    expect(getPackageVersion()).toBe(pkg.version);
  });

  test("throws when version is missing or empty", () => {
    const dir = mkdtempSync(join(tmpdir(), "dotbreeze-version-test-"));
    try {
      const missingPath = join(dir, "missing.json");
      writeFileSync(missingPath, JSON.stringify({ name: "dotbreeze" }), "utf8");
      expect(() => getPackageVersion(missingPath)).toThrow(
        "Missing or invalid 'version' field in package.json",
      );

      const emptyPath = join(dir, "empty.json");
      writeFileSync(emptyPath, JSON.stringify({ version: "   " }), "utf8");
      expect(() => getPackageVersion(emptyPath)).toThrow(
        "Missing or invalid 'version' field in package.json",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
