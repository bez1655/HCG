import type { GameLog } from "../types";

const PRIVATE_EVENT_ID = /^(bonus_|win_|drop_|rpg_)/;
const PRIVATE_EVENT_TEXT = /приз|бонус|купон|HAP-|кристалл|скидк/i;

function maskIdentities(message: string): string {
  return message
    .replace(/через Telegram Bot\s+@?[A-Za-z0-9_]+/gi, "администратором")
    .replace(/одобрено в Telegram:\s+@?[A-Za-z0-9_]+/gi, "одобрено администратором")
    .replace(/\s*\(@[A-Za-z0-9_]{3,32}\)/g, "")
    .replace(/\s*\(через Telegram Bot [^)]+\)/gi, "")
    .replace(/@[A-Za-z0-9_]{3,32}/g, "игрок");
}

export function logsForPlayers(logs: GameLog[]): GameLog[] {
  return logs.flatMap(({ id, type, timestamp, message, publicRollMessage }) => {
    if (type === "admin" || PRIVATE_EVENT_ID.test(id)) return [];
    // A movement still belongs in the public journal even when the admin's
    // copy includes a prize. Legacy records without a safe projection keep
    // the conservative filtering rule; never return the private text.
    const safeText =
      type === "roll" && id.startsWith("roll_") ? (publicRollMessage ?? message) : message;
    if (PRIVATE_EVENT_TEXT.test(safeText)) return [];
    return [{ id, type, timestamp, message: maskIdentities(safeText) }];
  });
}
