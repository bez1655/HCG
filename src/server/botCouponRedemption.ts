import type { Player } from "../types";

export function redeemExactBotCoupon(players: readonly Player[], raw: unknown, now = Date.now()) {
  const code = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  if (!/^HAP-[A-Z0-9]{1,32}$/.test(code))
    return { success: false as const, status: 400, error: "Укажи точный код HAP-…" };
  const matches = players
    .filter((p) => p.role === "player")
    .flatMap((player) =>
      (player.prizeLog ?? []).filter((row) => row.extra === code).map((row) => ({ player, row }))
    );
  if (matches.length === 0)
    return { success: false as const, status: 404, error: "Промокод не найден." };
  if (matches.length !== 1)
    return { success: false as const, status: 409, error: "Код неоднозначен. Ничего не списано." };
  const { player, row } = matches[0];
  if (row.redeemed) return { success: true as const, alreadyRedeemed: true, player, row };
  row.redeemed = true;
  row.redeemedAt = now;
  return { success: true as const, alreadyRedeemed: false, player, row };
}
