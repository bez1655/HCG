import { afterEach, describe, expect, it, vi } from "vitest";
import {
  formatGroupRollReport,
  formatIssuedCouponReport,
  formatRollReport,
  type RollRecord,
} from "../game/rollReport";
import { generateDropBoxOptions, issueDropCoupon } from "../game/dropBoxes.server";
import { deliverRollBatch } from "./reportChat";
import { sendPrivateTurnReport, turnReportReplacesGroupRoll } from "./notifier";

const target = "-1001234567890";
const { telegram, callTelegram } = vi.hoisted(() => ({
  telegram: {
    botToken: "fixture",
    groupChatId: "",
    infoReportChatId: "",
    infoReportCouponAdminIds: "",
  },
  callTelegram: vi.fn(),
}));
vi.mock("../config/env", () => ({ telegram }));
vi.mock("./transport", () => ({ callTelegram }));

afterEach(() => {
  telegram.groupChatId = "";
  telegram.infoReportChatId = "";
  telegram.infoReportCouponAdminIds = "";
  callTelegram.mockReset();
});

const rolls: RollRecord[] = [
  { steps: 4, fromCell: 2, landedCell: 6, finalCell: 8, extraRoll: true },
  {
    steps: 2,
    fromCell: 8,
    landedCell: 10,
    finalCell: 10,
    awardedBonus: { name: "ПОЛОВИНА КРИСТАЛЛА", extra: "HAP-SYNTHETIC", cellId: 10, receivedAt: 1 },
  },
];
const input = { playerName: "Игрок <тест>", rolls, turnsRemaining: 0 };

function getChatResponse(overrides: object = {}) {
  return {
    ok: true,
    body: JSON.stringify({
      ok: true,
      result: { id: Number(target), type: "supergroup", ...overrides },
    }),
  };
}

const bot = { id: 12345, is_bot: true };
const human = { id: 321, is_bot: false };
const humanAdmin = { user: human, status: "creator" };
const botAdmin = { user: bot, status: "administrator" };

function apiResponse(result: unknown) {
  return { ok: true, body: JSON.stringify({ ok: true, result }) };
}

function mockCouponTarget(input?: {
  visibleHistory?: boolean;
  count?: number;
  adminId?: number;
  ownsAdmin?: boolean;
}) {
  callTelegram.mockImplementation((_token, method) => {
    if (method === "getChat")
      return Promise.resolve(getChatResponse({ has_visible_history: input?.visibleHistory }));
    if (method === "getMe") return Promise.resolve(apiResponse(bot));
    if (method === "getChatMember") {
      return Promise.resolve(
        apiResponse(input?.ownsAdmin === false ? { ...botAdmin, status: "member" } : botAdmin)
      );
    }
    if (method === "getChatAdministrators") {
      return Promise.resolve(
        apiResponse([
          botAdmin,
          { ...humanAdmin, user: { ...human, id: input?.adminId ?? human.id } },
        ])
      );
    }
    if (method === "getChatMemberCount") return Promise.resolve(apiResponse(input?.count ?? 2));
    return Promise.resolve(apiResponse({ message_id: 1 }));
  });
}

describe("issued coupons in automatic reports", () => {
  it("uses the actual issued value or the exact legacy generated title, not a note", () => {
    const [option] = generateDropBoxOptions();
    expect([10, 15]).toContain(option.discountPercent);
    const issued = issueDropCoupon(option);
    expect(issued.discountPercent).toBe(option.discountPercent);
    expect(issued.promoCode).toMatch(/^HAP-[0-9A-F]{32}$/);
    const legacy = { title: "Скидка 15% в Hapstore", description: "", type: "promo" as const };
    expect(issueDropCoupon(legacy).discountPercent).toBe(15);
    expect(
      issueDropCoupon({ ...legacy, title: "Обещали 15% в Hapstore" }).discountPercent
    ).toBeUndefined();
  });

  it("formats time, actual discount and reveals the code only on the explicit protected variant", () => {
    const report = {
      playerName: "alias",
      cellId: 10,
      at: 1000,
      discountPercent: 15,
      code: "HAP-SYNTHETIC",
    };
    expect(formatIssuedCouponReport(report, false)).toContain(
      "1970-01-01 00:00:01 UTC · клетка 10"
    );
    expect(formatIssuedCouponReport(report, false)).toContain("Скидка: <b>15%</b>");
    expect(formatIssuedCouponReport(report, false)).not.toContain("HAP-SYNTHETIC");
    expect(formatIssuedCouponReport(report, true)).toContain("<code>HAP-SYNTHETIC</code>");
  });

  it("publishes the protected code only to a private supergroup of allowlisted admins and our admin bot", async () => {
    telegram.infoReportChatId = target;
    telegram.infoReportCouponAdminIds = "321";
    mockCouponTarget();
    expect(await sendPrivateTurnReport(["discount"], ["discount HAP-SYNTHETIC"])).toBe(1);
    expect(callTelegram).toHaveBeenLastCalledWith("fixture", "sendMessage", {
      chat_id: target,
      text: "discount HAP-SYNTHETIC",
      parse_mode: "HTML",
      protect_content: true,
    });
  });

  it.each([{ count: 3 }, { adminId: 222 }, { ownsAdmin: false }, { visibleHistory: true }])(
    "redacts coupon with unverifiable audience %j",
    async (metadata) => {
      telegram.infoReportChatId = target;
      telegram.infoReportCouponAdminIds = "321";
      mockCouponTarget(metadata);
      expect(await sendPrivateTurnReport(["discount"], ["discount HAP-SYNTHETIC"])).toBe(1);
      expect(callTelegram.mock.calls.filter(([, method]) => method === "sendMessage")).toEqual([
        [
          "fixture",
          "sendMessage",
          { chat_id: target, text: "discount", parse_mode: "HTML", protect_content: true },
        ],
      ]);
    }
  );

  it("never looks up membership or exposes the code without an explicit allowlist", async () => {
    telegram.infoReportChatId = target;
    mockCouponTarget();
    expect(await sendPrivateTurnReport(["discount"], ["discount HAP-SYNTHETIC"])).toBe(1);
    expect(callTelegram.mock.calls.map(([, method]) => method)).toEqual(["getChat", "sendMessage"]);
  });
});

describe("automatic HCG turn reports", () => {
  it("uses the legacy layout in the closed chat without raw prize extras", () => {
    const groupText = formatGroupRollReport(input).join("\n");
    expect(groupText).toContain("СЕРИЯ ХОДОВ: Игрок &lt;тест&gt;");
    expect(groupText).toContain("<b>1.</b>");
    expect(groupText).toContain("<b>2.</b>");
    expect(groupText).toContain("клетка 6 ➔ 8");
    expect(groupText).toContain("дополнительный бросок");
    expect(groupText).toContain("К ВЫДАЧЕ: ПОЛОВИНА КРИСТАЛЛА");
    expect(groupText).toContain("Ходы закончились");
    expect(groupText).not.toContain("HAP-SYNTHETIC");
    expect(formatRollReport(input)).toContain("HAP-SYNTHETIC");
  });

  it("does not truncate large reports and retains the no-prize footer", () => {
    const repeats = Array.from({ length: 250 }, () => rolls[0]);
    const pages = formatGroupRollReport({ ...input, rolls: repeats });
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.every((page) => page.length <= 3900)).toBe(true);
    expect(pages.join("\n").match(/<b>\d+\.<\/b>/g)).toHaveLength(250);
    expect(pages.at(-1)).toContain("Призов нет");
    expect(pages.at(-1)).toContain("Ходы закончились");
    expect(formatGroupRollReport({ ...input, rolls: [] })).toEqual([]);
  });

  it("never uses the generic movement chat as the implicit report destination", async () => {
    telegram.groupChatId = target;
    expect(turnReportReplacesGroupRoll()).toBe(false);
    expect(await sendPrivateTurnReport(["report"])).toBe(0);
    expect(callTelegram).not.toHaveBeenCalled();
  });

  it("validates the explicit closed group before protected delivery", async () => {
    telegram.groupChatId = target;
    telegram.infoReportChatId = target;
    callTelegram
      .mockResolvedValueOnce(getChatResponse())
      .mockResolvedValueOnce({ ok: true, body: '{"result":{"message_id":1}}' });
    expect(turnReportReplacesGroupRoll()).toBe(true);
    expect(await sendPrivateTurnReport(["report"])).toBe(1);
    expect(callTelegram).toHaveBeenNthCalledWith(1, "fixture", "getChat", { chat_id: target });
    expect(callTelegram).toHaveBeenNthCalledWith(2, "fixture", "sendMessage", {
      chat_id: target,
      text: "report",
      parse_mode: "HTML",
      protect_content: true,
    });
  });

  it.each([
    { username: "public_group" },
    { active_usernames: ["public_group"] },
    { linked_chat_id: 123 },
    { type: "channel" },
    { id: -1009876543210 },
  ])("rejects unexpected/private-incompatible Telegram metadata %j", async (metadata) => {
    telegram.infoReportChatId = target;
    callTelegram.mockResolvedValueOnce(getChatResponse(metadata));
    expect(await sendPrivateTurnReport(["report"])).toBe(0);
    expect(callTelegram).toHaveBeenCalledTimes(1);
  });

  it("sends one detailed report, or falls back to safe movement without duplicate sends", async () => {
    const sendAdmin = vi.fn().mockResolvedValue(undefined);
    const sendPublic = vi.fn().mockResolvedValue(undefined);
    const sendPrivate = vi.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    const delivery = {
      administratorReport: "full",
      closedChatReport: ["redacted"],
      publicFallback: ["safe one", "safe two"],
      sendAdmin,
      sendPrivate,
      sendPublic,
    };
    await deliverRollBatch(delivery);
    expect(sendAdmin).toHaveBeenCalledExactlyOnceWith("full");
    expect(sendPrivate).toHaveBeenCalledExactlyOnceWith(["redacted"]);
    expect(sendPublic).not.toHaveBeenCalled();
    await deliverRollBatch(delivery);
    expect(sendPublic.mock.calls).toEqual([["safe one"], ["safe two"]]);
  });
});
