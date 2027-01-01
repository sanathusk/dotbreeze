import { describe, expect, it } from "bun:test";
import { dotfileEntryConfigSchema } from "../src/config/schema.ts";
import {
  isValidPlatformSelector,
  parsePlatformSelector,
  resolveModulePlatformConfig,
  validatePlatform,
} from "../src/lib/modules.ts";

describe("platform selectors", () => {
  it("accepts valid single, all, pipe OR, and negation selectors", () => {
    const valid = [
      "darwin",
      "linux",
      "windows",
      "all",
      "darwin|linux",
      "linux|darwin",
      "darwin|windows",
      "linux|windows",
      "darwin|linux|windows",
      "windows|linux|darwin",
      "!darwin",
      "!linux",
      "!windows",
    ];
    for (const selector of valid) {
      expect(isValidPlatformSelector(selector)).toBe(true);
    }
  });

  it("canonicalizes pipe-delimited selectors into darwin, linux, windows order", () => {
    expect(validatePlatform("linux|darwin")).toBe("darwin|linux");
    expect(validatePlatform("windows|linux|darwin")).toBe("darwin|linux|windows");
    expect(validatePlatform("!windows")).toBe("!windows");
    expect(validatePlatform("all")).toBe("all");
    expect(parsePlatformSelector("linux|darwin")?.targets).toEqual(["darwin", "linux"]);
    expect(parsePlatformSelector("!windows")?.targets).toEqual(["darwin", "linux"]);
  });

  it("rejects invalid and malformed selectors", () => {
    const invalid = [
      "",
      "freebsd",
      "darwin|",
      "|darwin",
      "darwin|darwin",
      "!all",
      "all|darwin",
      "!darwin|linux",
      "darwin|!linux",
      "!(darwin|linux)",
      "!!windows",
      "Darwin",
      "ALL",
      "darwin | linux",
    ];
    for (const selector of invalid) {
      expect(isValidPlatformSelector(selector)).toBe(false);
      expect(() => validatePlatform(selector)).toThrow(/Invalid --platform value/);
    }
  });
});

describe("resolveModulePlatformConfig", () => {
  it("merges blocks in deterministic order: top-level -> all -> 3-os -> !<os> -> sorted | -> exact", () => {
    const entry = dotfileEntryConfigSchema.parse({
      links: { "a.conf": "~/.a-top" },
      depends: ["dep-top"],
      installs: ["inst-top"],
      all: {
        links: { "a.conf": "~/.a-all" },
        depends: ["dep-all", "dep-top"],
        installs: ["inst-all"],
      },
      "darwin|linux|windows": {
        links: { "a.conf": "~/.a-3os" },
        depends: ["dep-3os"],
      },
      "!windows": {
        links: { "a.conf": "~/.a-not-win" },
        installs: ["inst-not-win"],
      },
      "darwin|linux": {
        links: { "a.conf": "~/.a-dl" },
        installs: ["inst-dl"],
      },
      "darwin|windows": {
        links: { "a.conf": "~/.a-dw" },
        installs: ["inst-dw"],
      },
      darwin: {
        links: { "a.conf": "~/.a-darwin" },
        depends: ["dep-darwin"],
      },
    });

    const resolvedDarwin = resolveModulePlatformConfig(entry, "darwin");
    expect(resolvedDarwin.links["a.conf"]).toEqual(["~/.a-darwin"]);
    expect(resolvedDarwin.depends).toEqual(["dep-top", "dep-all", "dep-3os", "dep-darwin"]);
    expect(resolvedDarwin.installs).toEqual([
      "inst-top",
      "inst-all",
      "inst-not-win",
      "inst-dl",
      "inst-dw",
    ]);

    const resolvedLinux = resolveModulePlatformConfig(entry, "linux");
    expect(resolvedLinux.links["a.conf"]).toEqual(["~/.a-dl"]);
    expect(resolvedLinux.installs).toEqual(["inst-top", "inst-all", "inst-not-win", "inst-dl"]);

    const resolvedWin = resolveModulePlatformConfig(entry, "win32");
    expect(resolvedWin.links["a.conf"]).toEqual(["~/.a-dw"]);
    expect(resolvedWin.installs).toEqual(["inst-top", "inst-all", "inst-dw"]);
  });
});

describe("dotfileEntryConfigSchema", () => {
  it("accepts compound and negated keys alongside top-level capabilities", () => {
    const parsed = dotfileEntryConfigSchema.safeParse({
      links: { ".zshrc": "~/.zshrc" },
      installs: ["starship"],
      depends: ["zsh"],
      "darwin|linux": {
        installs: ["brew install starship"],
      },
      "!windows": {
        links: { "config.toml": "~/.config/starship.toml" },
      },
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects unknown and invalid selector keys", () => {
    expect(dotfileEntryConfigSchema.safeParse({ freebsd: { installs: ["x"] } }).success).toBe(
      false,
    );
    expect(dotfileEntryConfigSchema.safeParse({ foo: { installs: ["x"] } }).success).toBe(false);
    expect(dotfileEntryConfigSchema.safeParse({ "darwin|": { installs: ["x"] } }).success).toBe(
      false,
    );
  });

  it("rejects duplicate canonical selectors in the same module", () => {
    const parsed = dotfileEntryConfigSchema.safeParse({
      "darwin|linux": { installs: ["a"] },
      "linux|darwin": { installs: ["b"] },
    });
    expect(parsed.success).toBe(false);
  });
});
