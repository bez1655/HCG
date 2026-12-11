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
      await registerInfoHandler({ fetch, isAdmin: () => true, ...options })(t.ctx);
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
    await registerInfoHandler({ fetch, isAdmin: () => true, targetId: "-123" })(t.ctx);
    expect(t.sendMessage.mock.calls).toHaveLength(2);
    expect(t.sendMessage).toHaveBeenCalledWith("-123", expect.stringContaining("History"), {
      protect_content: true,
    });
    expect(t.reply).toHaveBeenLastCalledWith(expect.stringContaining("1 из 2"));
  });
});

describe("protected coupon report", () => {
  const valid = "HAP-" + "A".repeat(32);
  function audience({ count = 2, visible = false, user = "admin_one" } = {}) {
    const t = fake();
    const getChat = vi.fn(async () => ({
      id: -123,
      type: "supergroup",
      has_visible_history: visible,
    }));
    const getChatAdministrators = vi.fn(async () => [
      { status: "creator", user: { id: 8, username: user, is_bot: false } },
      { status: "administrator", user: { id: 17, is_bot: true } },
    ]);
    const callApi = vi.fn(async () => count);
    const getChatMember = vi.fn(async () => ({
      status: "administrator",
      user: { id: 17, is_bot: true },
    }));
    const ctx = {
      ...t.ctx,
      botInfo: { id: 17, is_bot: true },
      telegram: {
        ...t.ctx.telegram,
        getChat,
        getChatAdministrators,
        callApi,
        getChatMember,
      },
    } as unknown as Context;
    return { ...t, ctx, getChatAdministrators };
  }
  const couponFetch = async () =>
    Response.json({
      title: "History",
      notice: "UTC",
      lines: ["Купон · скидка 15%", "Купон · размер скидки не сохранился"],
      couponCodes: [
        { index: 0, code: valid },
        { index: 1, code: "HAP-not-an-issued-code" },
      ],
    });
  const deps = { fetch: couponFetch, targetId: "-123", isAdmin: (u?: string) => u === "admin_one" };
  const rendered = (calls: unknown) => JSON.stringify(calls);
  it("only sends code in DM by default while group gets safe discount", async () => {
    const t = audience();
    await registerInfoHandler(deps)(t.ctx);
    expect(rendered(t.reply.mock.calls)).toContain(valid);
    expect(rendered(t.reply.mock.calls)).not.toContain("not-an-issued-code");
    expect(rendered(t.sendMessage.mock.calls)).not.toContain(valid);
    expect(rendered(t.sendMessage.mock.calls)).toContain("скидка 15%");
    expect(t.getChatAdministrators).not.toHaveBeenCalled();
  });
  it("can send code to an explicitly enabled, fully verified admin group", async () => {
    const t = audience();
    await registerInfoHandler({ ...deps, couponAdminIds: "8" })(t.ctx);
    expect(rendered(t.sendMessage.mock.calls)).toContain(valid);
  });
  it.each([{ count: 3 }, { visible: true }, { user: "not_admin" }])(
    "redacts if membership or history cannot be trusted",
    async (options) => {
      const t = audience(options);
      await registerInfoHandler({ ...deps, couponAdminIds: "8" })(t.ctx);
      expect(rendered(t.sendMessage.mock.calls)).not.toContain(valid);
      expect(rendered(t.sendMessage.mock.calls)).toContain("скидка 15%");
    }
  );
});
