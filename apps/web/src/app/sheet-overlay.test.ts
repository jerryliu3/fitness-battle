import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const appDir = dirname(fileURLToPath(import.meta.url));

describe("sheet overlay chrome", () => {
  it("defines a single canonical .sheet-overlay in globals.css", () => {
    const globals = readFileSync(join(appDir, "globals.css"), "utf8");
    expect(globals).toMatch(/\.sheet-overlay[\s\S]*position:\s*fixed/);
    expect(globals).toMatch(/--sheet-overlay-scrim/);
    expect(globals).toMatch(/prefers-reduced-transparency: reduce/);
  });

  it("does not redefine .sheet-overlay in shell or focus stylesheets", () => {
    const shell = readFileSync(join(appDir, "../shell/shell.css"), "utf8");
    const focus = readFileSync(join(appDir, "../features/focus/focus.css"), "utf8");
    expect(shell).not.toMatch(/\.sheet-overlay\b/);
    expect(focus).not.toMatch(/\.sheet-overlay\b/);
  });
});