import { beforeEach, describe, expect, it, vi } from "vitest";
import { sendGroupMessage, sendRollReportToWorkgroup } from "./notifier";

const { telegram, callTelegram } = vi.hoisted(() => ({
  telegram: {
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
});
