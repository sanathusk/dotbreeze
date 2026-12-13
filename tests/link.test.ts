import { afterEach, describe, expect, test } from "bun:test";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runLink } from "../src/commands/link.ts";
import type { DotbreezeConfig } from "../src/config/loader.ts";
import { topologicalSortModules, validateDependencies } from "../src/lib/depends.ts";
import { formatBackupTimestamp, linkModule } from "../src/lib/linker.ts";
import { resolveTargetModules } from "../src/lib/modules.ts";

const tempDirs: string[] = [];

function makeTempDir(prefix = "dotbreeze-link-test-"): string {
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

function writeDotJson(dotfilesDir: string, config: DotbreezeConfig): void {
  writeFileSync(join(dotfilesDir, "dot.json"), JSON.stringify(config, null, 2), "utf8");
}

describe("resolveTargetModules", () => {
  const config: DotbreezeConfig = {
    dotfiles: ".",
    default: {},
    modules: {
      zsh: { links: { ".zshrc": "~/.zshrc" } },
      nvim: { links: { init: "~/.config/nvim" } },
    },
  };

  test("returns exact matched modules and fails on unknown module", async () => {
    const matched = await resolveTargetModules(config, ["zsh", "zsh"], { all: false });
    expect(matched).toEqual(["zsh"]);

    await expect(resolveTargetModules(config, ["zsh", "missing"], { all: false })).rejects.toThrow(
      "Unknown module(s) in dot.json: missing",
    );
  });

  test("returns all modules when --all is passed", async () => {
    const matched = await resolveTargetModules(config, [], { all: true });
    expect(matched).toEqual(["zsh", "nvim"]);
  });

  test("fails fast in non-interactive mode when no modules or --all are provided", async () => {
    await expect(
      resolveTargetModules(config, [], { all: false, isInteractive: false }),
    ).rejects.toThrow("No module names specified in non-interactive mode");
  });

  test("prompts with sorted module names in interactive mode", async () => {
    let received: string[] = [];
    const matched = await resolveTargetModules(config, [], {
      all: false,
      isInteractive: true,
      promptSelect: async (sorted) => {
        received = sorted;
        return ["nvim"];
      },
    });
    expect(received).toEqual(["nvim", "zsh"]);
    expect(matched).toEqual(["nvim"]);
  });
});

describe("topologicalSortModules & validateDependencies", () => {
  test("sorts dependencies before dependents and detects cycles", () => {
    const config: DotbreezeConfig = {
      dotfiles: ".",
      default: {},
      modules: {
        app: { depends: ["base"] },
        base: {},
      },
    };
    expect(topologicalSortModules(["app", "base"], config)).toEqual(["base", "app"]);

    const cyclic: DotbreezeConfig = {
      dotfiles: ".",
      default: {},
      modules: {
        a: { depends: ["b"] },
        b: { depends: ["a"] },
      },
    };
    expect(() => topologicalSortModules(["a", "b"], cyclic)).toThrow(
      "Dependency cycle detected: a -> b -> a",
    );
  });

  test("fails fast in non-interactive mode for unlinked dependency unless allowed", async () => {
    const dir = makeTempDir();
    const dotfilesDir = join(dir, "dotfiles");
    mkdirSync(join(dotfilesDir, "base"), { recursive: true });
    const dest = join(dir, "base-rc");

    const config: DotbreezeConfig = {
      dotfiles: ".",
      default: {},
      modules: {
        base: { links: { rc: dest } },
        app: { depends: ["base"] },
      },
    };

    await expect(
      validateDependencies(["app"], config, dotfilesDir, {
        allowUnlinkedDependencies: false,
        isInteractive: false,
      }),
    ).rejects.toThrow("--allow-unlinked-dependencies");

    await expect(
      validateDependencies(["app"], config, dotfilesDir, {
        allowUnlinkedDependencies: true,
        isInteractive: false,
      }),
    ).resolves.toBeUndefined();
  });
});

describe("linkModule & runLink", () => {
  test("creates symlinks, auto-creates parent dirs, and skips idempotent symlinks", () => {
    const dir = makeTempDir();
    const dotfilesDir = join(dir, "dotfiles");
    mkdirSync(join(dotfilesDir, "zsh"), { recursive: true });
    writeFileSync(join(dotfilesDir, "zsh", ".zshrc"), "export ZSH=1\n");

    const dest = join(dir, "nested", "home", ".zshrc");
    const config: DotbreezeConfig = {
      dotfiles: ".",
      default: {},
      modules: {
        zsh: { links: { "zsh/.zshrc": dest } },
      },
    };

    const first = linkModule("zsh", config, dotfilesDir, {
      force: false,
      backup: false,
      dryRun: false,
    });
    expect(first).toEqual({ linked: 1, skipped: 0, backedUp: 0 });
    expect(lstatSync(dest).isSymbolicLink()).toBe(true);
    expect(readlinkSync(dest)).toBe(join(dotfilesDir, "zsh", ".zshrc"));

    const second = linkModule("zsh", config, dotfilesDir, {
      force: true,
      backup: true,
      dryRun: false,
    });
    expect(second).toEqual({ linked: 0, skipped: 1, backedUp: 0 });
  });

  test("allows different modules to link the same source file relative to dotfilesDir", () => {
    const dir = makeTempDir();
    const dotfilesDir = join(dir, "dotfiles");
    mkdirSync(join(dotfilesDir, "shared"), { recursive: true });
    writeFileSync(join(dotfilesDir, "shared", "hello.txt"), "hello\n");

    const destA = join(dir, "home", "a.txt");
    const destB = join(dir, "home", "b.txt");
    const config: DotbreezeConfig = {
      dotfiles: ".",
      default: {},
      modules: {
        modA: { links: { "shared/hello.txt": destA } },
        modB: { links: { "shared/hello.txt": destB } },
      },
    };

    expect(
      linkModule("modA", config, dotfilesDir, { force: false, backup: false, dryRun: false }),
    ).toEqual({ linked: 1, skipped: 0, backedUp: 0 });
    expect(
      linkModule("modB", config, dotfilesDir, { force: false, backup: false, dryRun: false }),
    ).toEqual({ linked: 1, skipped: 0, backedUp: 0 });

    expect(readlinkSync(destA)).toBe(join(dotfilesDir, "shared", "hello.txt"));
    expect(readlinkSync(destB)).toBe(join(dotfilesDir, "shared", "hello.txt"));
  });

  test("fails fast when source file does not exist", () => {
    const dir = makeTempDir();
    const dotfilesDir = join(dir, "dotfiles");
    mkdirSync(dotfilesDir, { recursive: true });

    const dest = join(dir, "home", "missing.txt");
    const config: DotbreezeConfig = {
      dotfiles: ".",
      default: {},
      modules: {
        test: { links: { "missing.txt": dest } },
      },
    };

    expect(() =>
      linkModule("test", config, dotfilesDir, { force: false, backup: false, dryRun: false }),
    ).toThrow(/Source file not found for module "test"/);
  });

  test("fails on conflict without --force or --backup, backs up actual file with --backup", () => {
    const dir = makeTempDir();
    const dotfilesDir = join(dir, "dotfiles");
    mkdirSync(join(dotfilesDir, "zsh"), { recursive: true });
    writeFileSync(join(dotfilesDir, "zsh", ".zshrc"), "new\n");

    const dest = join(dir, ".zshrc");
    writeFileSync(dest, "original\n");

    const config: DotbreezeConfig = {
      dotfiles: ".",
      default: {},
      modules: {
        zsh: { links: { "zsh/.zshrc": dest } },
      },
    };

    expect(() =>
      linkModule("zsh", config, dotfilesDir, { force: false, backup: false, dryRun: false }),
    ).toThrow("Pass --force to overwrite");

    const now = new Date(2026, 11, 12, 0, 15, 30);
    const ts = formatBackupTimestamp(now);
    const res = linkModule("zsh", config, dotfilesDir, {
      force: false,
      backup: true,
      dryRun: false,
      now,
    });
    expect(res).toEqual({ linked: 1, skipped: 0, backedUp: 1 });
    expect(readFileSync(`${dest}.${ts}.backup`, "utf8")).toBe("original\n");
    expect(lstatSync(dest).isSymbolicLink()).toBe(true);
  });

  test("handles dangling foreign symlink during --force --backup", () => {
    const dir = makeTempDir();
    const dotfilesDir = join(dir, "dotfiles");
    mkdirSync(join(dotfilesDir, "zsh"), { recursive: true });
    writeFileSync(join(dotfilesDir, "zsh", ".zshrc"), "new\n");

    const dest = join(dir, ".zshrc");
    symlinkSync(join(dir, "nonexistent"), dest);

    const config: DotbreezeConfig = {
      dotfiles: ".",
      default: {},
      modules: {
        zsh: { links: { "zsh/.zshrc": dest } },
      },
    };

    const now = new Date(2026, 11, 12, 0, 20, 0);
    const ts = formatBackupTimestamp(now);
    const res = linkModule("zsh", config, dotfilesDir, {
      force: true,
      backup: true,
      dryRun: false,
      now,
    });
    expect(res).toEqual({ linked: 1, skipped: 0, backedUp: 1 });
    expect(lstatSync(`${dest}.${ts}.backup`).isSymbolicLink()).toBe(true);
  });

  test("runLink respects --dry-run without mutating filesystem", async () => {
    const dir = makeTempDir();
    const dotfilesDir = join(dir, "dotfiles");
    mkdirSync(join(dotfilesDir, "zsh"), { recursive: true });
    writeFileSync(join(dotfilesDir, "zsh", ".zshrc"), "new\n");
    const dest = join(dir, "dry", ".zshrc");

    writeDotJson(dotfilesDir, {
      dotfiles: ".",
      default: {},
      modules: {
        zsh: { links: { "zsh/.zshrc": dest } },
      },
    });

    const summary = await runLink(["zsh"], {
      all: false,
      force: false,
      backup: false,
      allowUnlinkedDependencies: false,
      dryRun: true,
      dotfilesDir,
    });
    expect(summary).toEqual({ linked: 1, skipped: 0, backedUp: 0 });
    expect(existsSync(dest)).toBe(false);
  });
});
