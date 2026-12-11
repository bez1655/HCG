import type { Context } from "telegraf";
import { describe, expect, it, vi } from "vitest";
import { registerInfoHandler } from "./playerInfo";

function fake() {
  const reply = vi.fn(async () => {});
  const getChat = vi.fn(async () => ({ id: -123, type: "group" }));
  const sendMessage = vi.fn(async () => {});
  const ctx = {
    chat: { id: 1, type: "private" },
    message: { text: "/info@hcg_bot @Example_1" },
    reply,
    telegram: { getChat, sendMessage },
  } as unknown as Context;
  return { ctx, reply, getChat, sendMessage };
}
const fetch = vi.fn(async () =>
  Response.json({ title: "History", notice: "UTC", lines: Array(200).fill("синтетическая запись") })
);

describe("info report delivery", () => {
  it.each([{ targetId: undefined }, { targetId: "@public_chat" }])(
    "keeps all pages in DM when no separate destination is authorized",
    async (options) => {
      const t = fake();
      await registerInfoHandler({ fetch, ...options })(t.ctx);
      expect(t.getChat).not.toHaveBeenCalled();
      expect(t.sendMessage).not.toHaveBeenCalled();
      expect(t.reply.mock.calls.length).toBeGreaterThan(2);
      expect(t.reply).toHaveBeenLastCalledWith(expect.stringContaining("Копия не отправлена"));
    }
  );

  it("reports partial delivery without losing or resending the complete DM report", async () => {
    const t = fake();
    t.sendMessage.mockImplementationOnce(async () => {});
    t.sendMessage.mockRejectedValueOnce(new Error("synthetic delivery error"));
    await registerInfoHandler({ fetch, targetId: "-123" })(t.ctx);
    expect(t.sendMessage.mock.calls).toHaveLength(2);
    expect(t.sendMessage).toHaveBeenCalledWith("-123", expect.stringContaining("History"), {
      protect_content: true,
    });
    expect(t.reply).toHaveBeenLastCalledWith(expect.stringContaining("1 из 2"));
  });
});
