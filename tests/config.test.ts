import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createProgram } from "../src/cli.ts";
import { loadConfig, resolveRuntimeContext } from "../src/config/loader.ts";
import { expandHome } from "../src/utils/path.ts";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "dotbreeze-config-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("expandHome", () => {
  test("expands ~ and ~/ paths against provided home directory", () => {
    expect(expandHome("~", "/tmp/test-home")).toBe(resolve("/tmp/test-home"));
    expect(expandHome("~/.dotfiles", "/tmp/test-home")).toBe(
      resolve("/tmp/test-home/.dotfiles"),
    );
  });

  test("resolves absolute paths without modifying them", () => {
    expect(expandHome("/var/tmp/dots", "/tmp/test-home")).toBe(resolve("/var/tmp/dots"));
  });
});

describe("loadConfig", () => {
  test("returns empty config when default config.json does not exist", () => {
    const dir = makeTempDir();
    const loaded = loadConfig({ dotfilesDir: dir });
    expect(loaded.exists).toBe(false);
    expect(loaded.config).toEqual({});
    expect(loaded.configPath).toBe(join(dir, "dot.json"));
  });

  test("loads default <dotfiles>/dot.json when present", () => {
    const dir = makeTempDir();
    const configPath = join(dir, "dot.json");
    writeFileSync(
      configPath,
      JSON.stringify({
        default: {
          linkType: "symbolic",
        },
        modules: {
          zsh: {
            links: { ".zshrc": "~/.zshrc" },
          },
        },
      }),
    );

    const loaded = loadConfig({ dotfilesDir: dir });
    expect(loaded.exists).toBe(true);
    expect(loaded.configPath).toBe(configPath);
    expect(loaded.config.default?.linkType).toBe("symbolic");
    expect(loaded.config.modules?.zsh?.links).toEqual({ ".zshrc": "~/.zshrc" });
  });

  test("throws when explicit configPath does not exist", () => {
    const dir = makeTempDir();
    expect(() =>
      loadConfig({
        dotfilesDir: dir,
        configPath: join(dir, "missing.json"),
      }),
    ).toThrow("Config file not found");
  });

  test("throws on invalid JSON", () => {
    const dir = makeTempDir();
    const configPath = join(dir, "bad.json");
    writeFileSync(configPath, "{ invalid json");

    expect(() =>
      loadConfig({
        dotfilesDir: dir,
        configPath,
      }),
    ).toThrow("Invalid JSON");
  });

  test("throws when root value is not a JSON object", () => {
    const dir = makeTempDir();
    const configPath = join(dir, "array.json");
    writeFileSync(configPath, "[]");

    expect(() =>
      loadConfig({
        dotfilesDir: dir,
        configPath,
      }),
    ).toThrow("Invalid config in");
  });

  test("throws on invalid default.linkType", () => {
    const dir = makeTempDir();
    const configPath = join(dir, "invalid-link-type.json");
    writeFileSync(configPath, JSON.stringify({ default: { linkType: "copy" } }));

    expect(() =>
      loadConfig({
        dotfilesDir: dir,
        configPath,
      }),
    ).toThrow("default.linkType");
  });

  test("throws when modules entry has invalid links or depends", () => {
    const dir = makeTempDir();
    const configPath = join(dir, "invalid-modules.json");
    writeFileSync(
      configPath,
      JSON.stringify({
        modules: {
          zsh: {
            links: { ".zshrc": 123 },
          },
        },
      }),
    );

    expect(() =>
      loadConfig({
        dotfilesDir: dir,
        configPath,
      }),
    ).toThrow("modules.zsh.links");
  });
});

describe("resolveRuntimeContext", () => {
  test("uses config.dotfiles when --dotfiles is not passed on CLI", () => {
    const dir = makeTempDir();
    const configPath = join(dir, "custom.json");
    const configuredDots = join(dir, "my-dots");
    writeFileSync(configPath, JSON.stringify({ dotfiles: configuredDots }));

    const program = createProgram();
    program.exitOverride();
    program.parseOptions(["node", "dotbreeze", "--config", configPath, "--dry-run"]);

    const ctx = resolveRuntimeContext(program);
    expect(ctx.dotfilesDir).toBe(resolve(configuredDots));
    expect(ctx.configPath).toBe(configPath);
    expect(ctx.configExists).toBe(true);
    expect(ctx.dryRun).toBe(true);
  });

  test("CLI --dotfiles overrides config.dotfiles", () => {
    const dir = makeTempDir();
    const configPath = join(dir, "custom.json");
    const configuredDots = join(dir, "config-dots");
    const cliDots = join(dir, "cli-dots");
    writeFileSync(configPath, JSON.stringify({ dotfiles: configuredDots }));

    const program = createProgram();
    program.exitOverride();
    program.parseOptions(["node", "dotbreeze", "-d", cliDots, "-c", configPath]);

    const ctx = resolveRuntimeContext(program);
    expect(ctx.dotfilesDir).toBe(resolve(cliDots));
    expect(ctx.dryRun).toBe(false);
  });
});
