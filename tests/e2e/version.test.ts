import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { $ } from "bun";
import pkg from "../../package.json";

const ROOT_DIR = resolve(import.meta.dir, "../..");
const BINARY_PATH = join(ROOT_DIR, "dist", "dotbreeze");

describe("E2E: version flag", () => {
  let tempDir: string;

  beforeAll(async () => {
    const result = await $`bun run binary:build`.cwd(ROOT_DIR).nothrow();
    if (result.exitCode !== 0) {
      throw new Error(`Failed to build binary: ${result.stderr.toString()}`);
    }
    if (!existsSync(BINARY_PATH)) {
      throw new Error(`Compiled binary not found at ${BINARY_PATH}`);
    }
  });

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "dotbreeze-e2e-"));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  test("outputs package version with --version", async () => {
    const result = await $`${BINARY_PATH} --version`.cwd(tempDir).nothrow();
    expect(result.exitCode).toBe(0);
    expect(result.text().trim()).toBe(pkg.version);
  });

  test("outputs package version with -V", async () => {
    const result = await $`${BINARY_PATH} -V`.cwd(tempDir).nothrow();
    expect(result.exitCode).toBe(0);
    expect(result.text().trim()).toBe(pkg.version);
  });
});
