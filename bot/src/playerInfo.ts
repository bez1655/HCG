import type { Context } from "telegraf";
import { configuredReportChatId } from "./reportAudience.js";

import { splitReport } from "./reportPayload.js";

export function splitInfoReport(title: string, lines: string[], notice: string): string[] {
  const body = lines.length ? lines : ["Подтверждённых записей пока нет."];
  return splitReport(`${title}\n${notice}\n\n${body.join("\n\n")}`);
}

const ISSUED_COUPON = /^HAP-[0-9A-F]{32}$/;
type InfoReport = {
  title: string;
  lines: string[];
  notice: string;
  couponCodes?: { index: number; code: string }[];
};

function reportWithCodes(report: InfoReport) {
  const codes = new Map<number, string>();
  for (const row of report.couponCodes || []) {
    if (
      Number.isInteger(row.index) &&
      row.index >= 0 &&
      row.index < report.lines.length &&
      typeof row.code === "string" &&
      ISSUED_COUPON.test(row.code)
    )
      codes.set(row.index, row.code);
  }
  return report.lines.map((line, index) => {
    const code = codes.get(index);
    return code ? `${line} · код: ${code}` : line;
  });
}

export function registerInfoHandler(deps: {
  fetch: (pathname: string) => Promise<Response>;
  targetId?: string;
  isAdmin: (username?: string) => boolean;
}) {
  return async (ctx: Context) => {
    const destination = configuredReportChatId(deps.targetId);
    const groupRequest = ctx.chat?.type !== "private";
    const isGroup = ctx.chat?.type === "group" || ctx.chat?.type === "supergroup";
    if (
      !ctx.from ||
      ctx.from.is_bot ||
      (groupRequest
        ? !isGroup || !destination || String(ctx.chat?.id) !== destination
        : ctx.from.id !== ctx.chat?.id || !deps.isAdmin(ctx.from.username))
    ) {
      await ctx.reply(
        "Команда /info доступна администратору в личке или в настроенной рабочей группе."
      );
      return;
    }
    const message = ctx.message && "text" in ctx.message ? ctx.message.text : "";
    const target = message.match(/^\/info(?:@[a-z0-9_]+)?\s+@?([a-z0-9_]{5,32})\s*$/i)?.[1];
    if (!target) {
      await ctx.reply("Использование: /info @username");
      return;
    }

    let report;
    try {
      const res = await deps.fetch(`/api/admin/player-info?target=${encodeURIComponent(target)}`);
      if (res.status === 404 || res.status === 409) {
        await ctx.reply(
          res.status === 404 ? "Игрок не найден." : "Найдено несколько игроков с этим именем."
        );
        return;
      }
      if (!res.ok) throw new Error("Report unavailable");
      report = (await res.json()) as InfoReport;
    } catch {
      await ctx.reply("Не удалось получить историю игрока. Повторите позже.");
      return;
    }
    const privateLines = reportWithCodes(report);
    const pages = splitInfoReport(report.title, privateLines, report.notice);
    for (const page of pages) await ctx.reply(page, groupRequest ? {} : { protect_content: true });
  };
}
