import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createProgram } from "../src/cli.ts";
import {
  DEFAULT_DOT_SCHEMA_URL,
  generateDotJsonSchema,
  loadConfig,
  resolveRuntimeContext,
} from "../src/config/loader.ts";
import { expandHome } from "../src/utils/path.ts";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "dotbreeze-config-test-"));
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

describe("expandHome", () => {
  test("expands ~ and ~/ paths against provided home directory", () => {
    expect(expandHome("~", "/tmp/test-home")).toBe(resolve("/tmp/test-home"));
    expect(expandHome("~/.dotfiles", "/tmp/test-home")).toBe(resolve("/tmp/test-home/.dotfiles"));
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
    expect(loaded.config).toEqual({ $schema: DEFAULT_DOT_SCHEMA_URL, dotfiles: "." });
    expect(loaded.configPath).toBe(join(dir, "dot.json"));
  });

  test("loads default <dotfiles>/dot.json when present", () => {
    const dir = makeTempDir();
    const configPath = join(dir, "dot.json");
    writeFileSync(
      configPath,
      JSON.stringify({
        default: {},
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
    expect(loaded.config.default).toEqual({});
    expect(loaded.config.modules?.zsh?.links).toEqual({ ".zshrc": "~/.zshrc" });
  });

  test("throws on invalid JSON", () => {
    const dir = makeTempDir();
    writeFileSync(join(dir, "dot.json"), "{ invalid json");

    expect(() =>
      loadConfig({
        dotfilesDir: dir,
      }),
    ).toThrow("Invalid JSON");
  });

  test("throws when root value is not a JSON object", () => {
    const dir = makeTempDir();
    writeFileSync(join(dir, "dot.json"), "[]");

    expect(() =>
      loadConfig({
        dotfilesDir: dir,
      }),
    ).toThrow("Invalid config in");
  });

  test("throws when modules entry has invalid links or depends", () => {
    const dir = makeTempDir();
    writeFileSync(
      join(dir, "dot.json"),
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
      }),
    ).toThrow("modules.zsh.links");
  });

  test("rejects unknown keys in root, default, and modules entries", () => {
    const rootDir = makeTempDir();
    writeFileSync(join(rootDir, "dot.json"), JSON.stringify({ unknownKey: true }));
    expect(() => loadConfig({ dotfilesDir: rootDir })).toThrow("Invalid config in");

    const defaultDir = makeTempDir();
    writeFileSync(join(defaultDir, "dot.json"), JSON.stringify({ default: { extra: "nope" } }));
    expect(() => loadConfig({ dotfilesDir: defaultDir })).toThrow("Invalid config in");

    const moduleDir = makeTempDir();
    writeFileSync(
      join(moduleDir, "dot.json"),
      JSON.stringify({ modules: { zsh: { links: {}, unknownProp: 1 } } }),
    );
    expect(() => loadConfig({ dotfilesDir: moduleDir })).toThrow("Invalid config in");
  });

  test("allows optional $schema property in dot.json", () => {
    const dir = makeTempDir();
    writeFileSync(
      join(dir, "dot.json"),
      JSON.stringify({
        $schema: "./schemas/dot.schema.json",
        default: {},
      }),
    );

    const loaded = loadConfig({ dotfilesDir: dir });
    expect(loaded.config.$schema).toBe("./schemas/dot.schema.json");
    expect(loaded.config.default).toEqual({});
  });

  test("supports Rotz dot.json fields: installs, multi-destination links, and OS selectors", () => {
    const dir = makeTempDir();
    writeFileSync(
      join(dir, "dot.json"),
      JSON.stringify({
        modules: {
          zsh: {
            links: { ".zshrc": ["~/.zshrc", "~/.zshrc.backup"] },
            installs: ["brew install zsh", "chsh -s $(which zsh)"],
            depends: ["git"],
            darwin: { installs: ["brew install zsh"] },
          },
        },
      }),
    );

    const loaded = loadConfig({ dotfilesDir: dir });
    expect(loaded.config.modules?.zsh?.links?.[".zshrc"]).toEqual(["~/.zshrc", "~/.zshrc.backup"]);
    expect(loaded.config.modules?.zsh?.installs).toEqual([
      "brew install zsh",
      "chsh -s $(which zsh)",
    ]);
    expect(loaded.config.modules?.zsh?.darwin?.installs).toEqual(["brew install zsh"]);
  });
});

describe("generateDotJsonSchema", () => {
  test("matches the checked-in schemas/dot.schema.json", () => {
    const schemaPath = resolve(import.meta.dir, "../schemas/dot.schema.json");
    const checkedIn = JSON.parse(readFileSync(schemaPath, "utf8"));
    expect(generateDotJsonSchema()).toEqual(checkedIn);
  });
});

describe("resolveRuntimeContext", () => {
  test("uses dotfilesDir/dot.json when --dotfiles is passed on CLI", () => {
    const dir = makeTempDir();
    const program = createProgram();
    program.exitOverride();
    program.parseOptions(["node", "dotbreeze", "--dotfiles", dir, "--dry-run"]);

    const ctx = resolveRuntimeContext(program);
    expect(ctx.dotfilesDir).toBe(resolve(dir));
    expect(ctx.configPath).toBe(join(dir, "dot.json"));
    expect(ctx.configExists).toBe(false);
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
