import type { GameLog, Player, PrizeRecord } from "../types";
import { classifyLogMessage, type PlayerMove } from "./playerHistory";

export interface InfoMove extends PlayerMove {
  moveId?: string;
  prize?: Pick<PrizeRecord, "at" | "name" | "cellId">;
}

const prizeLabels: Record<string, string> = {
  "МАЛЫЙ ЭНЕРГОКРИСТАЛЛ": "ПОЛОВИНА КРИСТАЛЛА",
  "МАЛЫЙ КРИСТАЛЛ": "ПОЛОВИНА КРИСТАЛЛА",
  "ПОЛОВИНА КРИСТАЛЛА": "ПОЛОВИНА КРИСТАЛЛА",
  ЭНЕРГОКРИСТАЛЛ: "ЭНЕРГОКРИСТАЛЛ",
  КРИСТАЛЛ: "КРИСТАЛЛ",
  "МЕГА-КРИСТАЛЛ": "МЕГА-КРИСТАЛЛ",
  "КРИПТО-БОНУС": "КРИПТО-БОНУС",
  "ТЕНЕВАЯ ТРАНЗАКЦИЯ": "ТЕНЕВАЯ ТРАНЗАКЦИЯ",
  "БИТКОИН-ФЕРМА": "БИТКОИН-ФЕРМА",
  "ХАКЕРСКИЙ КОНТРАКТ": "ХАКЕРСКИЙ КОНТРАКТ",
  "КРИПТО-ДЖЕКПОТ": "КРИПТО-ДЖЕКПОТ",
  "МАКСИМАЛЬНАЯ ПРИБЫЛЬ": "МАКСИМАЛЬНАЯ ПРИБЫЛЬ",
};

function prizeLabel(name: unknown): string {
  if (typeof name !== "string") return "Название приза не подтверждено";
  const key = name.trim().toUpperCase();
  if (Object.hasOwn(prizeLabels, key)) return prizeLabels[key];
  const discount = name.trim().match(/^Скидка (\d{1,2})% в Hapstore$/i);
  return discount ? `Скидка ${Number(discount[1])}% в Hapstore` : "Название приза не подтверждено";
}
const ISSUED_COUPON = /^HAP-[0-9A-F]{32}$/;
function safePercent(n: unknown): number | undefined {
  return typeof n === "number" && Number.isInteger(n) && n > 0 && n <= 100 ? n : undefined;
}
function couponInfo(prize: PrizeRecord): { code: string; discountPercent?: number } | null {
  const title =
    typeof prize.name === "string" ? prize.name.match(/^Скидка (\d{1,3})% в Hapstore$/) : null;
  const legacyPercent = title ? safePercent(Number(title[1])) : undefined;
  if (typeof prize.coupon?.code === "string" && ISSUED_COUPON.test(prize.coupon.code)) {
    return {
      code: prize.coupon.code,
      discountPercent: safePercent(prize.coupon.discountPercent) ?? legacyPercent,
    };
  }
  // Old drops stored the issued token in extra. Other prize extras, notes, or
  // raw game-log strings never qualify as a coupon.
  if (
    typeof prize.extra === "string" &&
    ISSUED_COUPON.test(prize.extra) &&
    (prize.source === "drop" || legacyPercent !== undefined)
  ) {
    return { code: prize.extra, discountPercent: legacyPercent };
  }
  return null;
}
function time(at: unknown) {
  return typeof at === "number" && Number.isFinite(at) && at >= 1e11 && at <= 1e14 ? at : 0;
}
function cell(id: unknown) {
  return typeof id === "number" && Number.isInteger(id) && id >= 0 && id <= 64 ? id : null;
}
function iso(at: number) {
  return at ? new Date(at).toISOString().replace("T", " ").replace("Z", " UTC") : "дата неизвестна";
}
function key(move: InfoMove) {
  return JSON.stringify([move.at, move.kind, move.steps, move.toCell]);
}
function legacyMoves(logs: GameLog[], player: Player): InfoMove[] {
  const identities = [player.name, player.alias].filter(Boolean).map((s) => s?.trim());
  const seen = new Set<string>();
  return logs.flatMap((log) => {
    if (!log || typeof log.message !== "string" || log.type !== "roll") return [];
    const actor = log.message.match(
      /^🎲\s+(.+?)\s+выбросил\s+\d+\s+и переместился на клетку\s+\d+/i
    )?.[1];
    if (!actor || !identities.includes(actor)) return [];
    const move = classifyLogMessage(log.message);
    if (!move || move.kind !== "roll") return [];
    const id = typeof log.id === "string" ? log.id : "";
    const moveId = [log.moveId, id].find(
      (value) => typeof value === "string" && /^roll_[\da-f-]{36}$/i.test(value)
    );
    const identity = moveId || "";
    if (identity && seen.has(identity)) return [];
    if (identity) seen.add(identity);
    const at =
      time(log.at) ||
      (/^roll_\d{13}$/.test(id) ? time(Number(id.slice(5))) : 0) ||
      (/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(log.timestamp)
        ? time(Date.parse(log.timestamp))
        : 0);
    return [
      {
        ...move,
        at,
        timeLabel: "",
        fromCell: null,
        moveId,
      },
    ];
  });
}

export function buildPlayerInfo(
  handle: string,
  player: Player,
  journal: InfoMove[],
  logs: GameLog[],
  allowAlias = true
) {
  const canonical = journal.filter((m) => ["roll", "admin", "restart", "skip"].includes(m.kind));
  const historical = legacyMoves(logs, allowAlias ? player : { ...player, alias: undefined });
  const knownIds = new Set(canonical.map((m) => m.moveId).filter(Boolean));
  const count = (rows: InfoMove[]) => {
    const n = new Map<string, number>();
    for (const row of rows)
      if (row.at && row.kind === "roll") n.set(key(row), (n.get(key(row)) ?? 0) + 1);
    return n;
  };
  const nCanonical = count(canonical);
  const nArchive = count(historical);
  const moves = [
    ...canonical,
    ...historical.filter(
      (m) =>
        !(m.moveId && knownIds.has(m.moveId)) &&
        !(m.at && nCanonical.get(key(m)) === 1 && nArchive.get(key(m)) === 1)
    ),
  ].sort((a, b) => (time(a.at) || Infinity) - (time(b.at) || Infinity));
  const rows: { at: number; line: string; couponCode?: string }[] = [];
  const moveNumbers = new Map<string, number>();
  let rollNumber = 0;
  moves.forEach((move) => {
    const at = time(move.at);
    const where = `${cell(move.fromCell) ?? "?"} → ${cell(move.toCell) ?? "?"}`;
    const n = move.kind === "roll" ? ++rollNumber : null;
    if (n && move.moveId) moveNumbers.set(move.moveId, n);
    const what =
      n !== null
        ? `Ход №${n}: 🎲 ${Number.isInteger(move.steps) && Number(move.steps) > 0 && Number(move.steps) <= 12 ? move.steps : "?"} · ${where}`
        : move.kind === "skip"
          ? "Пропуск хода"
          : move.kind === "restart"
            ? `Новый круг: ${where}`
            : `Перемещение администратором: ${where}`;
    rows.push({
      at,
      line: `[${iso(at)}] ${what}${move.prize ? `\n  🎁 Получен в этом ходу: ${prizeLabel(move.prize.name)}` : ""}`,
    });
  });
  const snapshots = new Set(canonical.flatMap((m) => (m.moveId && m.prize ? [m.moveId] : [])));
  for (const prize of Array.isArray(player.prizeLog) ? player.prizeLog : []) {
    if (
      !prize ||
      prize.name === "Ключ ядра" ||
      (prize.sourceMoveId && prize.source === "roll" && snapshots.has(prize.sourceMoveId))
    )
      continue;
    const at = time(prize.at);
    const num = prize.sourceMoveId ? moveNumbers.get(prize.sourceMoveId) : undefined;
    const coupon = couponInfo(prize);
    const label = coupon
      ? `Купон · ${coupon.discountPercent === undefined ? "размер скидки не сохранился" : `скидка ${coupon.discountPercent}%`}`
      : prizeLabel(prize.name);
    rows.push({
      at,
      ...(coupon ? { couponCode: coupon.code } : {}),
      line: `[${iso(at)}] 🎁 ${label}${cell(prize.cellId) !== null ? ` · клетка ${cell(prize.cellId)}` : ""} · ${num ? `после хода №${num}` : "связь с ходом не подтверждена"}`,
    });
  }
  rows.sort((a, b) => (a.at || Infinity) - (b.at || Infinity));
  return {
    title: `📜 История @${handle} · ходов в записи: ${rollNumber}`,
    lines: rows.map((row) => row.line),
    couponCodes: rows.flatMap((row, index) =>
      row.couponCode ? [{ index, code: row.couponCode }] : []
    ),
    notice:
      "Записи без точной даты идут в конце. Старые журналы могут быть неполными; неподтверждённые призы не привязаны к ходу.",
  };
}
