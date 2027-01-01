import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
  existsSync,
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
import { runImport } from "../../src/commands/import.ts";
import { DEFAULT_DOT_SCHEMA_URL, type DotbreezeConfig } from "../../src/config/loader.ts";
import { collapseHome } from "../../src/utils/path.ts";

describe("import command", () => {
  let tempDir: string;
  let dotfilesDir: string;
  let sourceDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "dotbreeze-import-"));
    dotfilesDir = join(tempDir, "dotfiles");
    sourceDir = join(tempDir, "source");
    mkdirSync(dotfilesDir, { recursive: true });
    mkdirSync(sourceDir, { recursive: true });

    const initialConfig: DotbreezeConfig = {
      $schema: DEFAULT_DOT_SCHEMA_URL,
      dotfiles: ".",
      modules: {
        existing: {
          links: {
            "existing/.bashrc": "~/.bashrc",
          },
        },
      },
    };
    writeFileSync(join(dotfilesDir, "dot.json"), `${JSON.stringify(initialConfig, null, 2)}\n`);
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("imports a file and a directory flat into <module>/<basename> and updates dot.json", () => {
    const fileSrc = join(sourceDir, ".zshrc");
    writeFileSync(fileSrc, "export TEST=1\n");

    const dirSrc = join(sourceDir, "nvim");
    mkdirSync(dirSrc, { recursive: true });
    writeFileSync(join(dirSrc, "init.lua"), "vim.opt.number = true\n");

    const summary = runImport("shell", [fileSrc, dirSrc], {
      force: false,
      dryRun: false,
      dotfilesDir,
    });

    expect(summary).toEqual({ imported: 2, overwritten: 0 });
    expect(readFileSync(join(dotfilesDir, "shell", ".zshrc"), "utf8")).toBe("export TEST=1\n");
    expect(readFileSync(join(dotfilesDir, "shell", "nvim", "init.lua"), "utf8")).toBe(
      "vim.opt.number = true\n",
    );
    // Originals remain untouched
    expect(existsSync(fileSrc)).toBe(true);
    expect(existsSync(dirSrc)).toBe(true);

    const updated = JSON.parse(readFileSync(join(dotfilesDir, "dot.json"), "utf8"));
    expect(updated.modules.existing.links).toEqual({ "existing/.bashrc": "~/.bashrc" });
    expect(updated.modules.shell.links).toEqual({
      "shell/.zshrc": collapseHome(fileSrc),
      "shell/nvim": collapseHome(dirSrc),
    });
  });

  it("supports --platform flag for darwin, linux, windows, and all", () => {
    const fileSrc = join(sourceDir, "settings.json");
    writeFileSync(fileSrc, "{}\n");

    runImport("editor", [fileSrc], {
      force: false,
      platform: "darwin",
      dryRun: false,
      dotfilesDir,
    });

    const updated = JSON.parse(readFileSync(join(dotfilesDir, "dot.json"), "utf8"));
    expect(updated.modules.editor.darwin.links).toEqual({
      "editor/settings.json": collapseHome(fileSrc),
    });
    expect(updated.modules.editor.links).toBeUndefined();
  });

  it("supports compound and negated --platform selectors with canonicalization", () => {
    const fileA = join(sourceDir, "starship.toml");
    const fileB = join(sourceDir, "brew.sh");
    writeFileSync(fileA, "add_newline = false\n");
    writeFileSync(fileB, "#!/bin/sh\n");

    runImport("prompt", [fileA], {
      force: false,
      platform: "linux|darwin",
      dryRun: false,
      dotfilesDir,
    });
    runImport("prompt", [fileB], {
      force: false,
      platform: "!windows",
      dryRun: false,
      dotfilesDir,
    });

    const updated = JSON.parse(readFileSync(join(dotfilesDir, "dot.json"), "utf8"));
    expect(updated.modules.prompt["darwin|linux"].links).toEqual({
      "prompt/starship.toml": collapseHome(fileA),
    });
    expect(updated.modules.prompt["linux|darwin"]).toBeUndefined();
    expect(updated.modules.prompt["!windows"].links).toEqual({
      "prompt/brew.sh": collapseHome(fileB),
    });
  });

  it("respects --dry-run without modifying filesystem or dot.json", () => {
    const fileSrc = join(sourceDir, ".gitconfig");
    writeFileSync(fileSrc, "[user]\n");
    const beforeConfig = readFileSync(join(dotfilesDir, "dot.json"), "utf8");

    const summary = runImport("git", [fileSrc], {
      force: false,
      dryRun: true,
      dotfilesDir,
    });

    expect(summary).toEqual({ imported: 1, overwritten: 0 });
    expect(existsSync(join(dotfilesDir, "git", ".gitconfig"))).toBe(false);
    expect(readFileSync(join(dotfilesDir, "dot.json"), "utf8")).toBe(beforeConfig);
  });

  it("fails when dot.json is missing", () => {
    rmSync(join(dotfilesDir, "dot.json"));
    const fileSrc = join(sourceDir, ".zshrc");
    writeFileSync(fileSrc, "\n");

    expect(() =>
      runImport("shell", [fileSrc], { force: false, dryRun: false, dotfilesDir }),
    ).toThrow(/Config file not found/);
  });

  it("fails for invalid module names", () => {
    const fileSrc = join(sourceDir, ".zshrc");
    writeFileSync(fileSrc, "\n");

    for (const badName of ["", ".", "..", "a/b", "a\\b"]) {
      expect(() =>
        runImport(badName, [fileSrc], { force: false, dryRun: false, dotfilesDir }),
      ).toThrow(/Invalid module name/);
    }
  });

  it("fails for invalid --platform values", () => {
    const fileSrc = join(sourceDir, ".zshrc");
    writeFileSync(fileSrc, "\n");

    expect(() =>
      runImport("shell", [fileSrc], {
        force: false,
        platform: "freebsd",
        dryRun: false,
        dotfilesDir,
      }),
    ).toThrow(/Invalid --platform value/);
  });

  it("fails when importing a missing path", () => {
    expect(() =>
      runImport("shell", [join(sourceDir, "missing")], {
        force: false,
        dryRun: false,
        dotfilesDir,
      }),
    ).toThrow(/Source path does not exist/);
  });

  it("fails when importing a symbolic link", () => {
    const target = join(sourceDir, "real");
    const link = join(sourceDir, "link");
    writeFileSync(target, "data\n");
    symlinkSync(target, link);

    expect(() => runImport("shell", [link], { force: false, dryRun: false, dotfilesDir })).toThrow(
      /Cannot import symbolic link/,
    );
  });

  it("fails on duplicate basenames in the same invocation", () => {
    const dirA = join(sourceDir, "a");
    const dirB = join(sourceDir, "b");
    mkdirSync(dirA, { recursive: true });
    mkdirSync(dirB, { recursive: true });
    const fileA = join(dirA, "config");
    const fileB = join(dirB, "config");
    writeFileSync(fileA, "a");
    writeFileSync(fileB, "b");

    expect(() =>
      runImport("app", [fileA, fileB], { force: false, dryRun: false, dotfilesDir }),
    ).toThrow(/Duplicate basename/);
  });

  it("fails on existing target without --force and cleanly replaces with --force", () => {
    const existingDir = join(dotfilesDir, "app", "config");
    mkdirSync(existingDir, { recursive: true });
    writeFileSync(join(existingDir, "stale.txt"), "old");

    const fileSrc = join(sourceDir, "config");
    writeFileSync(fileSrc, "new content");

    expect(() => runImport("app", [fileSrc], { force: false, dryRun: false, dotfilesDir })).toThrow(
      /Target already exists/,
    );

    const summary = runImport("app", [fileSrc], {
      force: true,
      dryRun: false,
      dotfilesDir,
    });

    expect(summary).toEqual({ imported: 0, overwritten: 1 });
    expect(readFileSync(join(dotfilesDir, "app", "config"), "utf8")).toBe("new content");
  });

  it("fails when link entry already exists in dot.json without --force", () => {
    const fileSrc = join(sourceDir, ".bashrc");
    writeFileSync(fileSrc, "# bashrc\n");

    expect(() =>
      runImport("existing", [fileSrc], { force: false, dryRun: false, dotfilesDir }),
    ).toThrow(/already exists in dot\.json/);
  });

  it("rejects self-import and ancestor-import even with --force", () => {
    const selfFile = join(dotfilesDir, "shell", ".zshrc");
    mkdirSync(join(dotfilesDir, "shell"), { recursive: true });
    writeFileSync(selfFile, "keep me");

    expect(() =>
      runImport("shell", [selfFile], { force: true, dryRun: false, dotfilesDir }),
    ).toThrow(/source is the destination, an ancestor, or a descendant/);
    expect(readFileSync(selfFile, "utf8")).toBe("keep me");

    expect(() =>
      runImport("shell", [dotfilesDir], { force: true, dryRun: false, dotfilesDir }),
    ).toThrow(/source is the destination, an ancestor, or a descendant/);
  });

  it("rejects importing a descendant path inside the destination even with --force", () => {
    const nestedDir = join(dotfilesDir, "app", "config", "nested");
    const nestedConfig = join(nestedDir, "config");
    mkdirSync(nestedDir, { recursive: true });
    writeFileSync(nestedConfig, "nested content");

    expect(() =>
      runImport("app", [nestedConfig], { force: true, dryRun: false, dotfilesDir }),
    ).toThrow(/source is the destination, an ancestor, or a descendant/);
    expect(readFileSync(nestedConfig, "utf8")).toBe("nested content");
  });

  it("rejects self-import through a symlinked dotfiles directory even with --force", () => {
    const selfFile = join(dotfilesDir, "shell", ".zshrc");
    mkdirSync(join(dotfilesDir, "shell"), { recursive: true });
    writeFileSync(selfFile, "keep me via real path");

    const linkedDotfilesDir = join(tempDir, "dotfiles-link");
    symlinkSync(dotfilesDir, linkedDotfilesDir);

    expect(() =>
      runImport("shell", [selfFile], {
        force: true,
        dryRun: false,
        dotfilesDir: linkedDotfilesDir,
      }),
    ).toThrow(/source is the destination, an ancestor, or a descendant/);
    expect(readFileSync(selfFile, "utf8")).toBe("keep me via real path");
  });

  it("allows forced import when destination is a symlink pointing to the source", () => {
    const fileSrc = join(sourceDir, "config");
    writeFileSync(fileSrc, "real content");
    const moduleDir = join(dotfilesDir, "app");
    mkdirSync(moduleDir, { recursive: true });
    symlinkSync(fileSrc, join(moduleDir, "config"));

    const summary = runImport("app", [fileSrc], {
      force: true,
      dryRun: false,
      dotfilesDir,
    });

    expect(summary).toEqual({ imported: 0, overwritten: 1 });
    expect(readFileSync(join(moduleDir, "config"), "utf8")).toBe("real content");
    expect(readFileSync(fileSrc, "utf8")).toBe("real content");
  });

  it("rejects forced import when source path traverses a destination directory symlink", () => {
    const outsideDir = join(sourceDir, "outside");
    const nestedDir = join(outsideDir, "nested");
    mkdirSync(nestedDir, { recursive: true });
    const nestedFile = join(nestedDir, "config");
    writeFileSync(nestedFile, "nested content");

    const moduleDir = join(dotfilesDir, "app");
    mkdirSync(moduleDir, { recursive: true });
    const destLink = join(moduleDir, "config");
    symlinkSync(outsideDir, destLink);

    expect(() =>
      runImport("app", [join(destLink, "nested", "config")], {
        force: true,
        dryRun: false,
        dotfilesDir,
      }),
    ).toThrow(/source is the destination, an ancestor, or a descendant/i);

    expect(lstatSync(destLink).isSymbolicLink()).toBe(true);
    expect(readFileSync(nestedFile, "utf8")).toBe("nested content");
  });

  it("detects dangling symlink at destination as existing target", () => {
    const fileSrc = join(sourceDir, ".zshrc");
    writeFileSync(fileSrc, "content");
    const moduleDir = join(dotfilesDir, "shell");
    mkdirSync(moduleDir, { recursive: true });
    symlinkSync(join(tempDir, "nonexistent"), join(moduleDir, ".zshrc"));

    expect(() =>
      runImport("shell", [fileSrc], { force: false, dryRun: false, dotfilesDir }),
    ).toThrow(/Target already exists/);
  });

  it("collapseHome handles home itself, outside home, and ..-prefixed children", () => {
    const fakeHome = join(tempDir, "home");
    expect(collapseHome(fakeHome, fakeHome)).toBe("~");
    expect(collapseHome(join(tempDir, "other", "file"), fakeHome)).toBe(
      join(tempDir, "other", "file"),
    );
    expect(collapseHome(join(fakeHome, "..foo"), fakeHome)).toBe("~/..foo");
  });
});
