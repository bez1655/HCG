import type { Player } from "../types";

export function normalizePlayerQuery(value?: string): string {
  return (value || "").trim().replace(/^@+/, "").toLocaleLowerCase().normalize("NFKC");
}

export function telegramHandle(player: Player): string {
  const handle = player.telegramUsername || (player.name.startsWith("@") ? player.name : "");
  return handle ? "@" + handle.replace(/^@+/, "") : "";
}

export function adminPlayerTitle(player: Player): string {
  return player.alias || player.name || telegramHandle(player);
}

export function findAdminPlayers(players: Player[], query: string): Player[] {
  const needle = normalizePlayerQuery(query);
  if (!needle) return [];
  return players
    .flatMap((player) => {
      if (player.role !== "player") return [];
      const fields = [
        player.name,
        player.alias,
        player.previousAlias,
        player.telegramUsername,
        ...(player.previousHandles || []),
      ].map(normalizePlayerQuery);
      const rank = fields.includes(needle)
        ? 0
        : fields.some((s) => s.startsWith(needle))
          ? 1
          : fields.some((s) => s.includes(needle))
            ? 2
            : -1;
      return rank < 0 ? [] : [{ player, rank }];
    })
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        adminPlayerTitle(a.player).localeCompare(adminPlayerTitle(b.player), "ru") ||
        a.player.id.localeCompare(b.player.id)
    )
    .map(({ player }) => player);
}
