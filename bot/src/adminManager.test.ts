import { describe, expect, it, vi } from "vitest";
import type { Context } from "telegraf";
import { AdminManager } from "./adminManager.js";

vi.mock("./config.js", () => ({
  config: { dataDir: "/synthetic-data", adminUsername: "@qa_admin" },
}));
vi.mock("fs", () => ({
  default: { existsSync: () => true, readFileSync: () => '["@second_admin"]' },
}));

const manager = new AdminManager();

function fake(
  sender: { id: number; username?: string; is_bot?: boolean },
  type = "private",
  id = sender.id
) {
  const getChat = vi.fn().mockResolvedValue({ type: "private", id, username: "qa_admin" });
  const ctx = {
    from: { username: "qa_non_admin" },
    callbackQuery: { from: { is_bot: false, ...sender } },
    chat: { type, id },
    telegram: { getChat },
  } as unknown as Context;
  return { ctx, getChat };
}

describe("admin callback identity", () => {
  it("uses the callback actor and returns the canonical listed handle", async () => {
    const { ctx, getChat } = fake({ id: 21, username: "Second_Admin" });
    await expect(manager.callbackAdminHandle(ctx)).resolves.toBe("@second_admin");
    expect(getChat).not.toHaveBeenCalled();
  });

  it("recovers a missing handle only from the same private Telegram ID", async () => {
    const { ctx, getChat } = fake({ id: 21 });
    await expect(manager.callbackAdminHandle(ctx)).resolves.toBe("@qa_admin");
    expect(getChat).toHaveBeenCalledExactlyOnceWith(21);
  });

  it.each([
    { type: "private", id: 22, username: "qa_admin" },
    { type: "group", id: 21, username: "qa_admin" },
    { type: "private", id: 21, username: "ordinary_user" },
  ])("rejects a response outside the verified admin identity: %o", async (peer) => {
    const { ctx, getChat } = fake({ id: 21 });
    getChat.mockResolvedValue(peer);
    await expect(manager.callbackAdminHandle(ctx)).resolves.toBeUndefined();
  });

  it("does not recover a username from a group or someone else's DM", async () => {
    for (const { ctx, getChat } of [
      fake({ id: 21 }, "group", -42),
      fake({ id: 21 }, "private", 42),
    ]) {
      await expect(manager.callbackAdminHandle(ctx)).resolves.toBeUndefined();
      expect(getChat).not.toHaveBeenCalled();
    }
  });

  it("preserves existing group authorization by listed username", async () => {
    const { ctx, getChat } = fake({ id: 21, username: "qa_admin" }, "supergroup", -42);
    await expect(manager.callbackAdminHandle(ctx)).resolves.toBe("@qa_admin");
    expect(getChat).not.toHaveBeenCalled();
  });
});
