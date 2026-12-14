import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInit } from "../src/commands/init.ts";
import { DEFAULT_DOT_SCHEMA_URL, dotbreezeConfigSchema } from "../src/config/loader.ts";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "dotbreeze-init-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("runInit", () => {
  test("creates dotfiles directory, initializes git repo, and writes starter dot.json", async () => {
    const root = makeTempDir();
    const dotfilesDir = join(root, "dotfiles");
    const configPath = join(dotfilesDir, "dot.json");

    await runInit({
      dotfilesDir,
      dryRun: false,
      yes: true,
    });

    expect(existsSync(dotfilesDir)).toBe(true);
    expect(existsSync(join(dotfilesDir, ".git"))).toBe(true);
    expect(existsSync(configPath)).toBe(true);

    const parsed = dotbreezeConfigSchema.parse(JSON.parse(readFileSync(configPath, "utf8")));
    expect(parsed).toEqual({
      $schema: DEFAULT_DOT_SCHEMA_URL,
      dotfiles: ".",
      default: {},
      modules: {},
    });
  });

  test("adds origin remote when repo is provided", async () => {
    const root = makeTempDir();
    const dotfilesDir = join(root, "dotfiles");
    const repoUrl = "https://github.com/example/dotfiles.git";

    await runInit({
      repo: repoUrl,
      dotfilesDir,
      dryRun: false,
      yes: true,
    });

    const remote = Bun.spawnSync(["git", "remote", "get-url", "origin"], {
      cwd: dotfilesDir,
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(remote.exitCode).toBe(0);
    expect(remote.stdout.toString().trim()).toBe(repoUrl);
  });

  test("does not modify filesystem or prompt when dryRun is true", async () => {
    const root = makeTempDir();
    const dotfilesDir = join(root, "dotfiles");
    const configPath = join(dotfilesDir, "dot.json");
    let prompted = false;

    await runInit({
      repo: "https://github.com/example/dotfiles.git",
      dotfilesDir,
      dryRun: true,
      confirmInitGit: async () => {
        prompted = true;
        return true;
      },
      promptRepoUrl: async () => {
        prompted = true;
        return "https://github.com/example/other.git";
      },
    });

    expect(prompted).toBe(false);
    expect(existsSync(dotfilesDir)).toBe(false);
    expect(existsSync(configPath)).toBe(false);
  });

  test("prompts for git init and repo URL when repo is omitted", async () => {
    const root = makeTempDir();
    const dotfilesDir = join(root, "dotfiles");
    const repoUrl = "https://github.com/example/prompted.git";

    await runInit({
      dotfilesDir,
      dryRun: false,
      confirmInitGit: async () => true,
      promptRepoUrl: async () => repoUrl,
    });

    expect(existsSync(join(dotfilesDir, ".git"))).toBe(true);
    const remote = Bun.spawnSync(["git", "remote", "get-url", "origin"], {
      cwd: dotfilesDir,
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(remote.exitCode).toBe(0);
    expect(remote.stdout.toString().trim()).toBe(repoUrl);
  });

  test("skips adding origin remote when repo URL prompt is empty", async () => {
    const root = makeTempDir();
    const dotfilesDir = join(root, "dotfiles");

    await runInit({
      dotfilesDir,
      dryRun: false,
      confirmInitGit: async () => true,
      promptRepoUrl: async () => "   ",
    });

    expect(existsSync(join(dotfilesDir, ".git"))).toBe(true);
    const remote = Bun.spawnSync(["git", "remote", "get-url", "origin"], {
      cwd: dotfilesDir,
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(remote.exitCode).not.toBe(0);
  });

  test("skips git init, repo URL prompt, and remote add when user declines git init", async () => {
    const root = makeTempDir();
    const dotfilesDir = join(root, "dotfiles");
    const configPath = join(dotfilesDir, "dot.json");
    let urlPrompted = false;

    await runInit({
      repo: "https://github.com/example/dotfiles.git",
      dotfilesDir,
      dryRun: false,
      confirmInitGit: async () => false,
      promptRepoUrl: async () => {
        urlPrompted = true;
        return "https://github.com/example/other.git";
      },
    });

    expect(urlPrompted).toBe(false);
    expect(existsSync(join(dotfilesDir, ".git"))).toBe(false);
    expect(existsSync(configPath)).toBe(true);
  });

  test("skips prompts when .git already exists", async () => {
    const root = makeTempDir();
    const dotfilesDir = join(root, "dotfiles");
    await runInit({ dotfilesDir, dryRun: false, yes: true });

    let prompted = false;
    await runInit({
      dotfilesDir,
      dryRun: false,
      confirmInitGit: async () => {
        prompted = true;
        return true;
      },
      promptRepoUrl: async () => {
        prompted = true;
        return "https://github.com/example/other.git";
      },
    });

    expect(prompted).toBe(false);
  });
});

describe("dotbreeze init CLI", () => {
  test("initializes dotfiles via CLI flags with --yes", () => {
    const root = makeTempDir();
    const dotfilesDir = join(root, "dotfiles");
    const configPath = join(dotfilesDir, "dot.json");

    const result = Bun.spawnSync(
      ["bun", "run", "index.ts", "init", "--yes", "--dotfiles", dotfilesDir],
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
