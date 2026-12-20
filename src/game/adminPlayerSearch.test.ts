import { describe, expect, it } from "vitest";
import type { Player } from "../types";
import { findAdminPlayers, adminPlayerTitle, telegramHandle } from "./adminPlayerSearch";

function p(id: string, name: string, extra: Partial<Player> = {}): Player {
  return {
    id,
    name,
    role: "player",
    cell: 0,
    color: "#ffffff",
    isOnline: false,
    lastRoll: null,
    skipNextTurn: false,
    ...extra,
  };
}
const players = [
  p("1", "@tanapali", {
    alias: "Неон",
    telegramUsername: "tanapali",
    previousHandles: ["@old_name"],
  }),
  p("2", "@tanapali2", { alias: "Кибер", telegramUsername: "tanapali2" }),
  p("3", "@tanapali_admin", { role: "admin" }),
  p("4", "Игрок без Telegram"),
];
describe("admin player search", () => {
  it("finds by handle with or without @ and ranks exact matches first", () => {
    expect(findAdminPlayers(players, " @TANAPALI ").map((p) => p.id)).toEqual(["1", "2"]);
    expect(
      findAdminPlayers(players, "tana")
        .map((p) => p.id)
        .sort()
    ).toEqual(["1", "2"]);
  });
  it("searches alias and previous handles without exposing admins", () => {
    expect(findAdminPlayers(players, "НЕО")[0]?.id).toBe("1");
    expect(findAdminPlayers(players, "old_name")[0]?.id).toBe("1");
    expect(findAdminPlayers(players, "tanapali_admin")).toEqual([]);
  });
  it("handles empty, unknown and manual accounts", () => {
    expect(findAdminPlayers(players, " @ ")).toEqual([]);
    expect(findAdminPlayers(players, "missing")).toEqual([]);
    expect(findAdminPlayers(players, "без Telegram")[0]?.id).toBe("4");
    expect(telegramHandle(players[3])).toBe("");
    expect(adminPlayerTitle(players[0])).toBe("Неон");
    expect(telegramHandle(players[0])).toBe("@tanapali");
  });
  it("finds players in a list larger than 100 and keeps duplicate aliases distinct", () => {
    const many = Array.from({ length: 150 }, (_, i) =>
      p(String(i), "@user_" + i, { alias: "Герой" })
    );
    expect(findAdminPlayers(many, "user_149").map((p) => p.id)).toEqual(["149"]);
    expect(findAdminPlayers(many, "Герой")).toHaveLength(150);
  });
});
