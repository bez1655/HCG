// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { atomicWrite, atomicWriteSyncChecked } from "./files";

describe("checked state writes", () => {
  it("does not allow a queued old file to replace an acknowledged newer file", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hcg-state-write-"));
    try {
      const file = path.join(dir, "state.json");
      const older = atomicWrite(file, '{"revision":1}');
      atomicWriteSyncChecked(file, '{"revision":2}');
      await older;
      expect(JSON.parse(fs.readFileSync(file, "utf8"))).toEqual({ revision: 2 });
      expect(fs.readdirSync(dir)).toEqual(["state.json"]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("reports failed replacement rather than accepting an unwritten revision", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hcg-state-write-"));
    try {
      const destination = path.join(dir, "state.json");
      fs.mkdirSync(destination);
      expect(() => atomicWriteSyncChecked(destination, '{"revision":2}')).toThrow();
      expect(fs.statSync(destination).isDirectory()).toBe(true);
      expect(fs.readdirSync(dir)).toEqual(["state.json"]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
