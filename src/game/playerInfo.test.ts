import { describe, expect, it } from "vitest";
import type { GameLog, Player } from "../types";
import { buildPlayerInfo, type InfoMove } from "./playerInfo";

const base = Date.UTC(2026, 11, 11, 12);
const roll = (at: number, moveId?: string): InfoMove => ({
  at,
  timeLabel: "",
  kind: "roll",
  fromCell: 0,
  toCell: 6,
  steps: 6,
  note: "HAP-PRIVATE-DO-NOT-SEND",
  moveId,
});
const player = { name: "@tester", alias: "Герой", prizeLog: [] } as unknown as Player;
const old = (id: string, actor = "Герой"): GameLog => ({
  id,
  timestamp: "12:00",
  message: `🎲 ${actor} выбросил 6 и переместился на клетку 6.`,
  type: "roll",
});

describe("player info DTO", () => {
  it("preserves equal rolls within one second, across laps, and in ambiguous legacy history", () => {
    const report = buildPlayerInfo(
      "tester",
      player,
      [roll(base), roll(base), roll(base + 86_400_000)],
      [old(`roll_${base}`), old(`roll_${base}`), old("unknown"), old("false-match", "Другой Герой")]
    );
    expect(report.title).toContain("6");
    expect(report.lines).toHaveLength(6);
    expect(report.lines.at(-1)).toContain("дата неизвестна");
    expect(JSON.stringify(report)).not.toContain("HAP-PRIVATE");
  });

  it("deduplicates an exact move ID and only a unique exact legacy mirror", () => {
    const id = "roll_12345678-1111-2222-3333-123456789abc";
    const report = buildPlayerInfo(
      "tester",
      player,
      [roll(base), roll(base + 10, id)],
      [old(`roll_${base}`), old(id)]
    );
    expect(report.lines).toHaveLength(2);
  });

  it("ties current awards and delayed drops only to their source move, not their date", () => {
    const r = roll(base, "stable-move");
    r.prize = { name: "МАЛЫЙ ЭНЕРГОКРИСТАЛЛ", at: base, cellId: 10 };
    const report = buildPlayerInfo(
      "tester",
      {
        ...player,
        prizeLog: [
          {
            name: "МАЛЫЙ ЭНЕРГОКРИСТАЛЛ",
            at: base,
            cellId: 10,
            redeemed: false,
            sourceMoveId: "stable-move",
            source: "roll",
          },
          {
            name: "Скидка 5% в Hapstore",
            at: base + 2000,
            redeemed: true,
            extra: "HAP-FAKE-SECRET",
            sourceMoveId: "stable-move",
            source: "drop",
          },
          { name: "HAP-ACCIDENTAL-SECRET", at: base, redeemed: false },
        ],
      },
      [r],
      []
    );
    expect(report.lines).toHaveLength(3);
    expect(report.lines[0]).toContain("Получен в этом ходу: ПОЛОВИНА КРИСТАЛЛА");
    expect(report.lines[1]).toContain("связь с ходом не подтверждена");
    expect(report.lines[2]).toContain("после хода №1");
    expect(JSON.stringify(report)).not.toContain("SECRET");
  });
});
