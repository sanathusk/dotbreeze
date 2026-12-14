import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runStatus } from "../../src/commands/status.ts";

describe("dotbreeze status", () => {
  let rootDir: string;
  let dotfilesDir: string;
  let homeDir: string;
  let logSpy: ReturnType<typeof spyOn>;
  let logs: string[];

  beforeEach(() => {
    rootDir = mkdtempSync(join(tmpdir(), "dotbreeze-status-"));
    dotfilesDir = join(rootDir, "dotfiles");
    homeDir = join(rootDir, "home");
    mkdirSync(dotfilesDir, { recursive: true });
    mkdirSync(homeDir, { recursive: true });

    logs = [];
    logSpy = spyOn(console, "log").mockImplementation((...args: unknown[]) => {
      logs.push(args.map(String).join(" "));
    });
  });

  afterEach(() => {
    logSpy.mockRestore();
    rmSync(rootDir, { recursive: true, force: true });
  });

  function writeConfig(modules: Record<string, unknown>) {
    writeFileSync(join(dotfilesDir, "dot.json"), JSON.stringify({ modules }, null, 2));
  }

  it("reports per-module summary counts and inline anomalies", async () => {
    const zshrc = join(dotfilesDir, "zsh", ".zshrc");
    const zshenv = join(dotfilesDir, "zsh", ".zshenv");
    const brokenSrc = join(dotfilesDir, "zsh", ".zprofile");
    mkdirSync(join(dotfilesDir, "zsh"), { recursive: true });
    writeFileSync(zshrc, "# zshrc");
    writeFileSync(zshenv, "# zshenv");

    const destZshrc = join(homeDir, ".zshrc");
    const destZshenv = join(homeDir, ".zshenv");
    const destZprofile = join(homeDir, ".zprofile");
    const destUnlinked = join(homeDir, ".zlogin");
    writeFileSync(join(dotfilesDir, "zsh", ".zlogin"), "# zlogin");

    symlinkSync(zshrc, destZshrc);
    writeFileSync(destZshenv, "regular file conflict");
    symlinkSync(brokenSrc, destZprofile); // dangling symlink

    writeConfig({
      zsh: {
        links: {
          "zsh/.zshrc": [destZshrc],
          "zsh/.zshenv": [destZshenv],
          "zsh/.zprofile": [destZprofile],
          "zsh/.zlogin": [destUnlinked],
        },
      },
    });

    const reports = await runStatus(["zsh"], {
      all: false,
      verbose: false,
      json: false,
      dotfilesDir,
    });

    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({
      module: "zsh",
      total: 4,
      linked: 1,
      unlinked: 1,
      broken: 1,
      conflict: 1,
      error: 0,
    });

    expect(logs[0]).toBe("zsh: 1/4 linked");
    expect(logs.some((line) => line.includes("[conflict]"))).toBe(true);
    expect(logs.some((line) => line.includes("[broken]"))).toBe(true);
    expect(logs.some((line) => line.includes("[linked]"))).toBe(false);
    expect(logs.some((line) => line.includes("[unlinked]"))).toBe(false);
  });

  it("includes linked entries when --verbose is set", async () => {
    const vimrc = join(dotfilesDir, "vim", ".vimrc");
    mkdirSync(join(dotfilesDir, "vim"), { recursive: true });
    writeFileSync(vimrc, '" vimrc');
    const destVimrc = join(homeDir, ".vimrc");
    symlinkSync(vimrc, destVimrc);

    writeConfig({
      vim: {
        links: {
          "vim/.vimrc": [destVimrc],
        },
      },
    });

    await runStatus([], {
      all: true,
      verbose: true,
      json: false,
      dotfilesDir,
    });

    expect(logs).toEqual(["vim: 1/1 linked", `  [linked] ${vimrc} -> ${destVimrc}`]);
  });

  it("outputs JSON when --json is set and errors if no modules or --all are given", async () => {
    const vimrc = join(dotfilesDir, "vim", ".vimrc");
    mkdirSync(join(dotfilesDir, "vim"), { recursive: true });
    writeFileSync(vimrc, '" vimrc');
    const destVimrc = join(homeDir, ".vimrc");
    symlinkSync(vimrc, destVimrc);

    writeConfig({
      vim: {
        links: {
          "vim/.vimrc": [destVimrc],
        },
      },
    });

    await expect(
      runStatus([], { all: false, verbose: false, json: true, dotfilesDir }),
    ).rejects.toThrow("Specify module names or --all when using --json.");

    await runStatus([], { all: true, verbose: false, json: true, dotfilesDir });
    const parsed = JSON.parse(logs[0] ?? "{}") as {
      modules: Array<{ module: string; linked: number }>;
    };
    expect(parsed.modules).toHaveLength(1);
    expect(parsed.modules[0]?.module).toBe("vim");
    expect(parsed.modules[0]?.linked).toBe(1);
  });

  it("throws on unknown module names and missing config", async () => {
    writeConfig({ vim: { links: {} } });

    await expect(
      runStatus(["nonexistent"], { all: false, verbose: false, json: false, dotfilesDir }),
    ).rejects.toThrow("Unknown module(s) in dot.json: nonexistent");

    await expect(
      runStatus(["vim"], {
        all: false,
        verbose: false,
        json: false,
        dotfilesDir: join(rootDir, "missing"),
      }),
    ).rejects.toThrow("Config file not found");
  });
});
