import { describe, it, expect } from "vitest";
import { getPlayerAchievements, getConfirmedLaps } from "./achievements";
import { CellType, GameState, Player } from "../types";

function mockPlayer(partial: Partial<Player> = {}): Player {
  return {
    id: "p1",
    name: "CyberRunner",
    role: "player",
    cell: 10,
    color: "#00ffaa",
    isOnline: true,
    lastRoll: null,
    skipNextTurn: false,
    ...partial,
  };
}

function mockGameState(players: Player[]): GameState {
  return {
    players,
    cells: [
      { id: 0, name: "Start", type: CellType.START, description: "", value: 0, x: 0, y: 0 },
      {
        id: 64,
        name: "Core",
        type: CellType.FINISH,
        description: "",
        value: 13800,
        x: 100,
        y: 100,
      },
    ],
    logs: [],
    chatMessages: [],
    turnRequestUserId: null,
    boardImage: null,
    calibrationMode: false,
    selectedCalibrationCellId: null,
    turnStatus: "waiting_roll",
    currentPlayerId: players[0]?.id || "",
  };
}

describe("getConfirmedLaps & Core Key Achievement", () => {
  it("returns 0 for brand new player", () => {
    const p = mockPlayer();
    expect(getConfirmedLaps(p)).toBe(0);
  });

  it("returns confirmedLaps if explicitly present on player", () => {
    const p = mockPlayer({ confirmedLaps: 2, lapsCompleted: 2 });
    expect(getConfirmedLaps(p)).toBe(2);
  });

  it("derives confirmed lap from redeemed MEGA-CRYSTAL in prizeLog", () => {
    const p = mockPlayer({
      lapsCompleted: 1,
      prizeLog: [
        {
          at: Date.now(),
          name: "МЕГА-КРИСТАЛЛ",
          extra: "МЕГА-КРИСТАЛЛ",
          cellId: 64,
          redeemed: true,
        },
      ],
    });
    expect(getConfirmedLaps(p)).toBe(1);
  });

  it("awards core_key achievement with top priority when laps are confirmed", () => {
    const p = mockPlayer({ confirmedLaps: 1, lapsCompleted: 1 });
    const state = mockGameState([p]);
    const achs = getPlayerAchievements(p, state);
    const coreKey = achs.find((a) => a.id === "core_key");
    expect(coreKey).toBeDefined();
    expect(coreKey?.name).toContain("Ключ Ядра");
    expect(coreKey?.priority).toBe(-1);
    expect(achs[0].id).toBe("core_key");
  });

  it("awards core_key_pending achievement when lap completed but awaiting admin confirmation", () => {
    const p = mockPlayer({ lapsCompleted: 1, confirmedLaps: 0 });
    const state = mockGameState([p]);
    const achs = getPlayerAchievements(p, state);
    const pending = achs.find((a) => a.id === "core_key_pending");
    expect(pending).toBeDefined();
    expect(pending?.name).toContain("ожидает");
  });
});
