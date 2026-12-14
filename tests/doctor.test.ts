import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runDoctor } from "../src/commands/doctor.ts";
import { DEFAULT_DOT_SCHEMA_URL } from "../src/config/schema.ts";

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "dotbreeze-doctor-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  process.exitCode = 0;
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("dotbreeze doctor", () => {
  it("reports ok when dotfiles dir, dot.json, git, and links are valid", async () => {
    const dir = createTempDir();
    writeFileSync(join(dir, ".bashrc"), "# bashrc\n", "utf8");
    writeFileSync(
      join(dir, "dot.json"),
      JSON.stringify({
        $schema: DEFAULT_DOT_SCHEMA_URL,
        modules: {
          bash: { links: { ".bashrc": "~/.bashrc" } },
        },
      }),
      "utf8",
    );

    const logSpy = spyOn(console, "log").mockImplementation(() => {});
    const report = await runDoctor({
      json: false,
      dotfilesDir: dir,
      platform: "linux",
      isGitInstalled: () => true,
      isGitRepo: () => true,
    });
    logSpy.mockRestore();

    expect(report.ok).toBe(true);
    expect(report.diagnostics).toEqual([]);
  });

  it("reports error when dotfiles directory does not exist", async () => {
    const dir = join(createTempDir(), "nonexistent");
    const logSpy = spyOn(console, "log").mockImplementation(() => {});
    const report = await runDoctor({
      json: false,
      dotfilesDir: dir,
      platform: "linux",
      isGitInstalled: () => true,
    });
    logSpy.mockRestore();

    expect(report.ok).toBe(false);
    expect(
      report.diagnostics.some((d) => d.code === "DOTFILES_DIR_MISSING" && d.severity === "error"),
    ).toBe(true);
  });

  it("reports warning when git is missing or directory is not a git repo", async () => {
    const dir = createTempDir();
    writeFileSync(
      join(dir, "dot.json"),
      JSON.stringify({ $schema: DEFAULT_DOT_SCHEMA_URL }),
      "utf8",
    );

    const logSpy = spyOn(console, "log").mockImplementation(() => {});
    const noGit = await runDoctor({
      json: false,
      dotfilesDir: dir,
      platform: "linux",
      isGitInstalled: () => false,
    });
    expect(noGit.ok).toBe(true);
    expect(noGit.diagnostics).toHaveLength(1);
    expect(noGit.diagnostics[0]?.code).toBe("GIT_NOT_FOUND");
    expect(noGit.diagnostics[0]?.severity).toBe("warning");

    const notRepo = await runDoctor({
      json: false,
      dotfilesDir: dir,
      platform: "linux",
      isGitInstalled: () => true,
      isGitRepo: () => false,
    });
    logSpy.mockRestore();

    expect(notRepo.ok).toBe(true);
    expect(notRepo.diagnostics).toHaveLength(1);
    expect(notRepo.diagnostics[0]?.code).toBe("NOT_A_GIT_REPO");
    expect(notRepo.diagnostics[0]?.severity).toBe("warning");
  });

  it("reports dot.json missing, invalid syntax, missing $schema, and invalid Zod schema", async () => {
    const dir = createTempDir();
    const logSpy = spyOn(console, "log").mockImplementation(() => {});

    // Missing dot.json
    const missing = await runDoctor({
      json: false,
      dotfilesDir: dir,
      platform: "linux",
      isGitInstalled: () => true,
      isGitRepo: () => true,
    });
    expect(missing.ok).toBe(false);
    expect(missing.diagnostics.some((d) => d.code === "DOT_JSON_MISSING")).toBe(true);

    // Invalid JSON syntax
    writeFileSync(join(dir, "dot.json"), "{ invalid json", "utf8");
    const badJson = await runDoctor({
      json: false,
      dotfilesDir: dir,
      platform: "linux",
      isGitInstalled: () => true,
      isGitRepo: () => true,
    });
    expect(badJson.ok).toBe(false);
    expect(badJson.diagnostics.some((d) => d.code === "DOT_JSON_INVALID_SYNTAX")).toBe(true);

    // Missing $schema (warning) + invalid Zod field (error)
    writeFileSync(join(dir, "dot.json"), JSON.stringify({ unknownKey: 123 }), "utf8");
    const badSchema = await runDoctor({
      json: false,
      dotfilesDir: dir,
      platform: "linux",
      isGitInstalled: () => true,
      isGitRepo: () => true,
    });
    logSpy.mockRestore();

    expect(badSchema.ok).toBe(false);
    expect(
      badSchema.diagnostics.some(
        (d) => d.code === "DOT_JSON_MISSING_SCHEMA" && d.severity === "warning",
      ),
    ).toBe(true);
    expect(
      badSchema.diagnostics.some(
        (d) => d.code === "DOT_JSON_INVALID_SCHEMA" && d.severity === "error",
      ),
    ).toBe(true);
  });

  it("reports missing link source, missing depends, and cyclic depends", async () => {
    const dir = createTempDir();
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, "dot.json"),
      JSON.stringify({
        $schema: DEFAULT_DOT_SCHEMA_URL,
        modules: {
          a: { links: { "missing-file": "~/.missing" }, depends: ["b", "ghost"] },
          b: { depends: ["a"] },
        },
      }),
      "utf8",
    );

    const logSpy = spyOn(console, "log").mockImplementation(() => {});
    const report = await runDoctor({
      json: false,
      dotfilesDir: dir,
      platform: "linux",
      isGitInstalled: () => true,
      isGitRepo: () => true,
    });
    logSpy.mockRestore();

    expect(report.ok).toBe(false);
    const codes = report.diagnostics.map((d) => d.code);
    expect(codes).toContain("LINK_SOURCE_MISSING");
    expect(codes).toContain("DEPENDS_MISSING");
    expect(codes).toContain("DEPENDS_CYCLE");
  });

  it("checks Windows symlink capability and handles EPERM and non-EPERM errors", async () => {
    const dir = createTempDir();
    writeFileSync(
      join(dir, "dot.json"),
      JSON.stringify({ $schema: DEFAULT_DOT_SCHEMA_URL }),
      "utf8",
    );

    const logSpy = spyOn(console, "log").mockImplementation(() => {});
    const epermReport = await runDoctor({
      json: false,
      dotfilesDir: dir,
      platform: "win32",
      isGitInstalled: () => true,
      isGitRepo: () => true,
      checkSymlink: () => {
        const err = new Error("operation not permitted") as NodeJS.ErrnoException;
        err.code = "EPERM";
        throw err;
      },
    });
    expect(epermReport.ok).toBe(false);
    expect(
      epermReport.diagnostics.some(
        (d) => d.code === "WINDOWS_SYMLINK_EPERM" && d.severity === "error",
      ),
    ).toBe(true);

    const eaccesReport = await runDoctor({
      json: false,
      dotfilesDir: dir,
      platform: "win32",
      isGitInstalled: () => true,
      isGitRepo: () => true,
      checkSymlink: () => {
        const err = new Error("permission denied") as NodeJS.ErrnoException;
        err.code = "EACCES";
        throw err;
      },
    });
    logSpy.mockRestore();

    expect(eaccesReport.ok).toBe(true);
    expect(
      eaccesReport.diagnostics.some(
        (d) => d.code === "WINDOWS_SYMLINK_CHECK_FAILED" && d.severity === "warning",
      ),
    ).toBe(true);
  });

  it("outputs structured JSON when --json is enabled", async () => {
    const dir = createTempDir();
    writeFileSync(
      join(dir, "dot.json"),
      JSON.stringify({ $schema: DEFAULT_DOT_SCHEMA_URL }),
      "utf8",
    );

    const output: string[] = [];
    const logSpy = spyOn(console, "log").mockImplementation((msg: unknown) => {
      output.push(String(msg));
    });

    await runDoctor({
      json: true,
      dotfilesDir: dir,
      platform: "linux",
      isGitInstalled: () => true,
      isGitRepo: () => true,
    });
    logSpy.mockRestore();

    expect(output).toHaveLength(1);
    const parsed = JSON.parse(output[0] ?? "{}") as { ok: boolean; diagnostics: unknown[] };
    expect(parsed).toEqual({ ok: true, diagnostics: [] });
  });
});
