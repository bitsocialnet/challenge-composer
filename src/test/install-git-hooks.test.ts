// @vitest-environment node
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

it("allows installing in a linked worktree without writing into its shared Git directory", () => {
  const root = mkdtempSync(join(tmpdir(), "composer-hooks-"));
  try {
    mkdirSync(join(root, "scripts"));
    mkdirSync(join(root, ".githooks"));
    const installer = join(root, "scripts", "install-git-hooks.mjs");
    copyFileSync("scripts/install-git-hooks.mjs", installer);
    writeFileSync(join(root, ".githooks", "pre-push"), "#!/bin/sh\nexit 0\n");
    const pointer = "gitdir: ../main/.git/worktrees/preview\n";
    writeFileSync(join(root, ".git"), pointer);
    execFileSync(process.execPath, [installer], { cwd: root, stdio: "pipe" });
    expect(readFileSync(join(root, ".git"), "utf8")).toBe(pointer);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});
