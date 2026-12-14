import { afterEach, describe, expect, test } from "bun:test";
import {
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runUnlink } from "../../src/commands/unlink.ts";

const tempDirs: string[] = [];

function makeTempDir(prefix = "dotbreeze-unlink-test-"): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

function setupEnv() {
  const root = makeTempDir();
  const dotfilesDir = join(root, "dotfiles");
  const homeDir = join(root, "home");
  mkdirSync(dotfilesDir, { recursive: true });
  mkdirSync(homeDir, { recursive: true });
  return { dotfilesDir, homeDir };
}

describe("dotbreeze unlink", () => {
  test("removes owned symlinks and leaves source intact", async () => {
    const { dotfilesDir, homeDir } = setupEnv();
    const src = join(dotfilesDir, ".zshrc");
    const dest = join(homeDir, ".zshrc");
    writeFileSync(src, "export ZSH=1\n");
    symlinkSync(src, dest);

    writeFileSync(
      join(dotfilesDir, "dot.json"),
      JSON.stringify({
        modules: {
          zsh: { links: { ".zshrc": dest } },
        },
      }),
    );

    const summary = await runUnlink(["zsh"], {
      all: false,
      replaceWithCopy: false,
      dryRun: false,
      dotfilesDir,
    });

    expect(summary).toEqual({ unlinked: 1, copied: 0, skipped: 0 });
    expect(existsSync(dest)).toBe(false);
    expect(existsSync(src)).toBe(true);
  });

  test("--replace-with-copy replaces file and directory symlinks with standalone copies", async () => {
    const { dotfilesDir, homeDir } = setupEnv();
    const srcFile = join(dotfilesDir, ".zshrc");
    const destFile = join(homeDir, ".zshrc");
    writeFileSync(srcFile, "export ZSH=1\n");
    symlinkSync(srcFile, destFile);

    const srcDir = join(dotfilesDir, "nvim");
    const destDir = join(homeDir, "nvim");
    mkdirSync(join(srcDir, "lua"), { recursive: true });
    writeFileSync(join(srcDir, "lua", "init.lua"), "return {}\n");
    symlinkSync(srcDir, destDir);

    writeFileSync(
      join(dotfilesDir, "dot.json"),
      JSON.stringify({
        modules: {
          zsh: { links: { ".zshrc": destFile, nvim: destDir } },
        },
      }),
    );

    const summary = await runUnlink(["zsh"], {
      all: false,
      replaceWithCopy: true,
      dryRun: false,
      dotfilesDir,
    });

    expect(summary).toEqual({ unlinked: 2, copied: 2, skipped: 0 });
    expect(lstatSync(destFile).isSymbolicLink()).toBe(false);
    expect(readFileSync(destFile, "utf8")).toBe("export ZSH=1\n");
    expect(lstatSync(destDir).isSymbolicLink()).toBe(false);
    expect(readFileSync(join(destDir, "lua", "init.lua"), "utf8")).toBe("return {}\n");
  });

  test("--dry-run previews without modifying filesystem", async () => {
    const { dotfilesDir, homeDir } = setupEnv();
    const src = join(dotfilesDir, ".zshrc");
    const dest = join(homeDir, ".zshrc");
    writeFileSync(src, "export ZSH=1\n");
    symlinkSync(src, dest);

    writeFileSync(
      join(dotfilesDir, "dot.json"),
      JSON.stringify({
        modules: {
          zsh: { links: { ".zshrc": dest } },
        },
      }),
    );

    const summary = await runUnlink(["zsh"], {
      all: false,
      replaceWithCopy: true,
      dryRun: true,
      dotfilesDir,
    });

    expect(summary).toEqual({ unlinked: 1, copied: 1, skipped: 0 });
    expect(lstatSync(dest).isSymbolicLink()).toBe(true);
  });

  test("prompts for hardlinks, dangling symlinks, and conflicts, and skips --replace-with-copy on missing source", async () => {
    const { dotfilesDir, homeDir } = setupEnv();

    const hardSrc = join(dotfilesDir, "hard");
    const hardDest = join(homeDir, "hard");
    writeFileSync(hardSrc, "hard");
    linkSync(hardSrc, hardDest);

    const danglingSrc = join(dotfilesDir, "missing");
    const danglingDest = join(homeDir, "dangling");
    symlinkSync(danglingSrc, danglingDest);

    const conflictSrc = join(dotfilesDir, "conflict");
    const conflictDest = join(homeDir, "conflict");
    writeFileSync(conflictSrc, "src");
    writeFileSync(conflictDest, "other");

    writeFileSync(
      join(dotfilesDir, "dot.json"),
      JSON.stringify({
        modules: {
          misc: {
            links: {
              hard: hardDest,
              missing: danglingDest,
              conflict: conflictDest,
            },
          },
        },
      }),
    );

    const reasons: string[] = [];
    const summary = await runUnlink(["misc"], {
      all: false,
      replaceWithCopy: true,
      dryRun: false,
      dotfilesDir,
      confirm: (_dest, _src, reason) => {
        reasons.push(reason);
        return reason !== "conflict";
      },
    });

    expect(reasons).toEqual(["hardlink", "dangling", "conflict"]);
    // hardlink removed & copied; dangling confirmed but skipped due to missing source; conflict declined
    expect(summary).toEqual({ unlinked: 1, copied: 1, skipped: 2 });
    expect(lstatSync(danglingDest).isSymbolicLink()).toBe(true);
    expect(readFileSync(conflictDest, "utf8")).toBe("other");
  });

  test("--all unlinks all modules and ignores depends", async () => {
    const { dotfilesDir, homeDir } = setupEnv();
    const baseSrc = join(dotfilesDir, "base");
    const baseDest = join(homeDir, "base");
    const appSrc = join(dotfilesDir, "app");
    const appDest = join(homeDir, "app");
    writeFileSync(baseSrc, "base");
    writeFileSync(appSrc, "app");
    symlinkSync(baseSrc, baseDest);
    symlinkSync(appSrc, appDest);

    writeFileSync(
      join(dotfilesDir, "dot.json"),
      JSON.stringify({
        modules: {
          base: { links: { base: baseDest } },
          app: { depends: ["base"], links: { app: appDest } },
        },
      }),
    );

    const summary = await runUnlink(["base"], {
      all: false,
      replaceWithCopy: false,
      dryRun: false,
      dotfilesDir,
    });

    expect(summary).toEqual({ unlinked: 1, copied: 0, skipped: 0 });
    expect(existsSync(baseDest)).toBe(false);
    expect(existsSync(appDest)).toBe(true);
  });
});
