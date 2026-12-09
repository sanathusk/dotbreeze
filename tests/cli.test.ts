import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import pkg from "../package.json";

const CLI_ENTRY = join(import.meta.dir, "..", "index.ts");

function runCli(args: string[]): { exitCode: number; stdout: string; stderr: string } {
  const result = Bun.spawnSync(["bun", "run", CLI_ENTRY, ...args], {
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    exitCode: result.exitCode,
    stdout: result.stdout.toString().trim(),
    stderr: result.stderr.toString().trim(),
  };
}

describe("dotbreeze CLI scaffold", () => {
  test("prints version from package.json on --version and -V", () => {
    for (const flag of ["--version", "-V"]) {
      const res = runCli([flag]);
      expect(res.exitCode).toBe(0);
      expect(res.stdout).toBe(pkg.version);
    }
  });

  test("prints help on --help and -h with global options", () => {
    for (const flag of ["--help", "-h"]) {
      const res = runCli([flag]);
      expect(res.exitCode).toBe(0);
      expect(res.stdout).toContain("Usage: dotbreeze");
      expect(res.stdout).toContain("-d, --dotfiles <DOTFILES>");
      expect(res.stdout).toContain("-c, --config <CONFIG>");
      expect(res.stdout).toContain("-r, --dry-run");
      expect(res.stdout).toContain("-V, --version");
      expect(res.stdout).toContain("-h, --help");
    }
  });
});
