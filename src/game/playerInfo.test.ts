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
      [old(`roll_${base}`), { ...old(`roll_${base + 10}`), moveId: id }]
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

it("takes only issued coupon fields and preserves known or unknown discount without guessing", () => {
  const a = "HAP-" + "A".repeat(32);
  const b = "HAP-" + "B".repeat(32);
  const c = "HAP-" + "C".repeat(32);
  const d = "HAP-" + "D".repeat(32);
  const e = "HAP-" + "E".repeat(32);
  const report = buildPlayerInfo(
    "tester",
    {
      ...player,
      prizeLog: [
        { at: base, name: "Скидка 10% в Hapstore", extra: a, redeemed: false },
        {
          at: base + 1,
          name: "Скидка 10% в Hapstore",
          coupon: { code: b, discountPercent: 15 },
          redeemed: false,
        },
        { at: base + 2, name: "Купон", source: "drop", extra: c, redeemed: false },
        { at: base + 3, name: "КРИСТАЛЛ", extra: d, redeemed: false },
        { at: base + 4, name: "Скидка 80% в Hapstore", extra: e, redeemed: false },
      ],
    },
    [],
    []
  );
  expect(report.lines[0]).toContain("скидка 10%");
  expect(report.lines[1]).toContain("скидка 15%");
  expect(report.lines[2]).toContain("размер скидки не сохранился");
  expect(report.lines[4]).toContain("Название приза не подтверждено");
  expect(report.lines.join(" ")).not.toContain("HAP-");
  expect(report.couponCodes).toEqual([
    { index: 0, code: a },
    { index: 1, code: b },
    { index: 2, code: c },
  ]);
});
