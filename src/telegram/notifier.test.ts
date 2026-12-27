import { beforeEach, describe, expect, it, vi } from "vitest";
import { sendFullRollReport, sendGroupMessage, sendRollReportToWorkgroup } from "./notifier";

const { telegram, callTelegram } = vi.hoisted(() => ({
  telegram: {
    adminUsername: "@fixture_admin",
    botToken: ["test", "token"].join("-"),
    groupChatId: "-100100",
    reportWorkgroupId: undefined as string | undefined,
  },
  callTelegram: vi.fn(),
}));

vi.mock("../config/env", () => ({ telegram }));
vi.mock("./transport", () => ({ callTelegram }));

describe("roll report workgroup", () => {
  beforeEach(() => {
    telegram.groupChatId = "-100100";
    telegram.reportWorkgroupId = undefined;
    callTelegram.mockReset().mockResolvedValue({
      ok: true,
      body: '{"ok":true,"result":{"message_id":1}}',
    });
  });

  it.each([undefined, "@public", "42", "-9007199254740992"])(
    "does not fall back to another chat when the workgroup setting is %s",
    async (value) => {
      telegram.reportWorkgroupId = value;
      await sendRollReportToWorkgroup("<b>Отчёт</b>");
      expect(callTelegram).not.toHaveBeenCalled();
    }
  );

  it("sends the original HTML only once if both settings point to the working group", async () => {
    telegram.reportWorkgroupId = telegram.groupChatId;
    const full = "<b>Отчёт @fixture</b>\nПромокод: SYNTHETIC";
    await sendGroupMessage("Сокращённое движение");
    await sendRollReportToWorkgroup(full);
    expect(callTelegram).toHaveBeenCalledExactlyOnceWith("test-token", "sendMessage", {
      chat_id: telegram.groupChatId,
      text: full,
      parse_mode: "HTML",
    });
  });
  it("uses the same pages for a long formatted report without truncating it", async () => {
    telegram.reportWorkgroupId = "-100101";
    await sendFullRollReport("<b>" + "🎲".repeat(3000) + "</b>\nФинал");
    const payloads = callTelegram.mock.calls.map((args) => args[2]);
    const dm = payloads.filter((m) => m.chat_id === telegram.adminUsername).map((m) => m.text);
    const group = payloads
      .filter((m) => m.chat_id === telegram.reportWorkgroupId)
      .map((m) => m.text);
    expect(group.length).toBeGreaterThan(1);
    expect(dm).toEqual(group);
    expect(group.every((page) => page.length <= 3500)).toBe(true);
    expect(group.join("").replace(/<\/?b>/g, "")).toBe("🎲".repeat(3000) + "\nФинал");
  });
});
