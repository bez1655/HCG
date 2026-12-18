/**
 * Durable file writes.
 *
 * A plain fs.writeFile truncates the destination immediately, so a crash — or
 * simply the process exiting before the async callback ran — left an empty or
 * half-written file behind. That is how state and password hashes were lost on
 * redeploy. Every write here goes to a temporary file and is then renamed,
 * which is atomic on POSIX filesystems.
 */
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { createLogger, errorContext } from "../utils/logger";

const log = createLogger("Storage");

// A debounced async snapshot must never replace a newer acknowledged write.
const generations = new Map<string, number>();
const begin = (file: string): number => {
  const next = (generations.get(file) ?? 0) + 1;
  generations.set(file, next);
  return next;
};
const temporary = (file: string) => `${file}.${randomUUID()}.tmp`;
const discardTemporary = (tmp: string) => {
  try {
    fs.unlinkSync(tmp);
  } catch {
    // Only the writer's own temporary file is eligible for cleanup.
  }
};

/** Atomically replace one local file; throw before commit on write failures. */
export function atomicWriteSyncChecked(file: string, contents: string): void {
  const tmp = temporary(file);
  try {
    const fd = fs.openSync(tmp, "wx", 0o600);
    try {
      fs.writeFileSync(fd, contents, "utf-8");
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, file);
    begin(file);
  } catch (error) {
    discardTemporary(tmp);
    throw error;
  }
}

/** Best-effort writes for existing callers; acknowledged writes use the checked variant above. */
export function atomicWrite(file: string, contents: string, sync = false): Promise<void> | void {
  const fail = (err: unknown) =>
    log.error("Failed to write file", { file: path.basename(file), ...errorContext(err) });
  if (sync) {
    try {
      atomicWriteSyncChecked(file, contents);
    } catch (error) {
      fail(error);
    }
    return;
  }
  const tmp = temporary(file);
  const generation = begin(file);
  return new Promise<void>((resolve) => {
    fs.writeFile(tmp, contents, { encoding: "utf-8", flag: "wx", mode: 0o600 }, (error) => {
      try {
        if (error) throw error;
        // The check and rename are one synchronous step. An older queued
        // rename cannot complete after a newer write has already been accepted.
        if (generations.get(file) === generation) fs.renameSync(tmp, file);
        else discardTemporary(tmp);
      } catch (error) {
        discardTemporary(tmp);
        fail(error);
      } finally {
        resolve();
      }
    });
  });
}

/** Read and parse a JSON file, returning null when absent or unreadable. */
export function readJson<T>(file: string): T | null {
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf-8")) as T;
  } catch (err) {
    log.error("Failed to read file", { file: path.basename(file), ...errorContext(err) });
    return null;
  }
}

/** Ensure a directory exists; logs instead of throwing. */
export function ensureDir(dir: string): void {
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch (err) {
    log.error("Unable to create directory", { dir, ...errorContext(err) });
  }
}
