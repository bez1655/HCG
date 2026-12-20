import { describe, expect, it } from "vitest";
import type { GameLog } from "../types";
import { logsForPlayers } from "./publicLog.server";

const roll: GameLog = {
  id: "roll_1",
  type: "roll",
  timestamp: "10.12.2026 12:00",
  publicRollMessage: "🎲 Сайфер выбросил 4 и переместился на клетку 4.",
  message:
    "🎲 Сайфер выбросил 4 и переместился на клетку 4. Скидка и купон HAP-TEST для @fake_handle",
};

describe("public movement journal", () => {
  it("keeps a prize-winning move without exposing its private effect or handle", () => {
    expect(logsForPlayers([roll])).toEqual([
      {
        id: roll.id,
        type: roll.type,
        timestamp: roll.timestamp,
        message: roll.publicRollMessage,
      },
    ]);
    expect(roll.message).toContain("HAP-TEST");
  });

  it("does not reveal a legacy roll whose only available text contains a prize", () => {
    expect(logsForPlayers([{ ...roll, publicRollMessage: undefined }])).toEqual([]);
  });

  it("does not publish private system or admin records even with a projection field", () => {
    expect(
      logsForPlayers([
        { ...roll, type: "admin" },
        { ...roll, id: "win_1" },
        { ...roll, id: "system_1", type: "system" },
      ])
    ).toEqual([]);
  });

  it("still masks handles in a legacy non-prize movement record", () => {
    expect(
      logsForPlayers([
        { ...roll, publicRollMessage: undefined, message: "🎲 @fake_handle выбросил 2." },
      ])[0].message
    ).toBe("🎲 игрок выбросил 2.");
  });
});
