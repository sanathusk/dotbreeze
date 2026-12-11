import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInit } from "../src/commands/init.ts";
import { dotbreezeConfigSchema } from "../src/config/loader.ts";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "dotbreeze-init-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("runInit", () => {
  test("creates dotfiles directory, initializes git repo, and writes starter config.json", () => {
    const root = makeTempDir();
    const dotfilesDir = join(root, "dotfiles");
    const configPath = join(dotfilesDir, "dot.json");

    runInit({
      dotfilesDir,
      configPath,
      dryRun: false,
    });

    expect(existsSync(dotfilesDir)).toBe(true);
    expect(existsSync(join(dotfilesDir, ".git"))).toBe(true);
    expect(existsSync(configPath)).toBe(true);

    const parsed = dotbreezeConfigSchema.parse(JSON.parse(readFileSync(configPath, "utf8")));
    expect(parsed).toEqual({ default: { linkType: "symbolic" }, modules: {} });
  });

  test("adds origin remote when repo is provided", () => {
    const root = makeTempDir();
    const dotfilesDir = join(root, "dotfiles");
    const configPath = join(dotfilesDir, "dot.json");
    const repoUrl = "https://github.com/example/dotfiles.git";

    runInit({
      repo: repoUrl,
      dotfilesDir,
      configPath,
      dryRun: false,
    });

    const remote = Bun.spawnSync(["git", "remote", "get-url", "origin"], {
      cwd: dotfilesDir,
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(remote.exitCode).toBe(0);
    expect(remote.stdout.toString().trim()).toBe(repoUrl);
  });

  test("does not modify filesystem when dryRun is true", () => {
    const root = makeTempDir();
    const dotfilesDir = join(root, "dotfiles");
    const configPath = join(dotfilesDir, "dot.json");

    runInit({
      repo: "https://github.com/example/dotfiles.git",
      dotfilesDir,
      configPath,
      dryRun: true,
    });

    expect(existsSync(dotfilesDir)).toBe(false);
    expect(existsSync(configPath)).toBe(false);
  });

  test("respects custom configPath outside dotfilesDir", () => {
    const root = makeTempDir();
    const dotfilesDir = join(root, "dotfiles");
    const configPath = join(root, "custom", "my-config.json");

    runInit({
      dotfilesDir,
      configPath,
      dryRun: false,
    });

    expect(existsSync(join(dotfilesDir, ".git"))).toBe(true);
    expect(existsSync(configPath)).toBe(true);
    expect(existsSync(join(dotfilesDir, "dot.json"))).toBe(false);
  });
});

describe("dotbreeze init CLI", () => {
  test("initializes dotfiles via CLI flags", () => {
    const root = makeTempDir();
    const dotfilesDir = join(root, "dotfiles");
    const configPath = join(root, "config.json");

    const result = Bun.spawnSync(
      ["bun", "run", "index.ts", "init", "--dotfiles", dotfilesDir, "--config", configPath],
      {
        cwd: process.cwd(),
        stdout: "pipe",
        stderr: "pipe",
      },
    );

    expect(result.exitCode).toBe(0);
    expect(existsSync(join(dotfilesDir, ".git"))).toBe(true);
    expect(existsSync(configPath)).toBe(true);
  });
});
